importScripts('codes.js');

const MINUTE = 60_000;
const PROVIDERS = {
  gmail: { home: 'https://mail.google.com/mail/', matches: ['https://mail.google.com/*'] },
  outlook: {
    home: 'https://outlook.office.com/mail/',
    matches: ['https://outlook.office.com/*', 'https://outlook.office365.com/*', 'https://outlook.cloud.microsoft/*', 'https://outlook.live.com/*'],
  },
  outlookPersonal: { home: 'https://outlook.live.com/mail/', matches: ['https://outlook.live.com/*'] },
};

async function settings() {
  return { inbox: null, sites: {}, autoSubmit: true, ...(await chrome.storage.local.get(['inbox', 'sites', 'autoSubmit'])) };
}

function inboxSource(inbox) {
  if (inbox.kind === 'other') return { home: inbox.url, matches: [new URL(inbox.url).origin + '/*'] };
  if (inbox.kind === 'gmail') {
    const base = `https://mail.google.com/mail/u/${inbox.account || 0}/`;
    return { home: base, matches: [base + '*'] };
  }
  return PROVIDERS[inbox.kind];
}

// ---- Which sites the fill script runs on ----

let syncing = Promise.resolve();
const syncSites = () => (syncing = syncing.then(doSync, doSync));

async function doSync() {
  const { sites } = await settings();
  const registered = await chrome.scripting.getRegisteredContentScripts();
  const wanted = [];
  for (const origin of Object.keys(sites)) {
    if (await chrome.permissions.contains({ origins: [origin + '/*'] })) wanted.push(origin);
  }
  const stale = registered.filter((s) => !wanted.includes(s.id)).map((s) => s.id);
  if (stale.length) await chrome.scripting.unregisterContentScripts({ ids: stale });
  for (const origin of wanted.filter((o) => !registered.some((s) => s.id === o))) {
    await chrome.scripting.registerContentScripts([
      { id: origin, matches: [origin + '/*'], js: ['content.js'], allFrames: true, runAt: 'document_idle' },
    ]);
    // Start on pages that are already open, so no reload is needed.
    for (const tab of await chrome.tabs.query({ url: origin + '/*' })) {
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
    }
  }
}

chrome.runtime.onInstalled.addListener(syncSites);
chrome.runtime.onStartup.addListener(syncSites);
chrome.permissions.onAdded.addListener(syncSites);
chrome.permissions.onRemoved.addListener(syncSites);
chrome.storage.local.onChanged.addListener((c) => c.sites && syncSites());

// ---- Reading the inbox ----

const unescapeXml = (s) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (dec || hex) {
      const n = parseInt(dec || hex, dec ? 10 : 16);
      return n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[name] ?? all;
  });

// Gmail's own feed of unread inbox mail. Works without a Gmail tab, using the browser's sign-in.
async function readGmailFeed(account) {
  const res = await fetch(`https://mail.google.com/mail/u/${account || 0}/feed/atom`, {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const xml = await res.text();
  if (!res.ok || !xml.includes('<feed')) throw new Error('feed unavailable');
  const tag = (s, name) => unescapeXml((s.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)) || [])[1] || '');
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    text: `${tag(e, 'title')} . ${tag(e, 'summary')}`,
    sender: `${tag(e, 'name')} ${tag(e, 'email')}`,
    time: Math.max(Date.parse(tag(e, 'issued')) || 0, Date.parse(tag(e, 'modified')) || 0),
  }));
}

// Runs inside the webmail tab. Returns only messages that show a time of day, meaning they came today.
function readMessageList() {
  const rows = document.querySelectorAll(
    'tr.zA, [role="option"], [role="row"], [role="listitem"], [data-convid], [data-test-id="message-list-item"], li',
  );
  const out = [];
  for (const row of [...rows].slice(0, 60)) {
    const parts = [];
    let time = 0;
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const s = walker.currentNode.data.trim();
      if (!s) continue;
      const t = s.match(/^(\d{1,2}):(\d{2})\s?(?:([ap])\.?m\.?)?$/i);
      if (!t) {
        parts.push(s);
        continue;
      }
      const hour = t[3] ? (t[1] % 12) + (/p/i.test(t[3]) ? 12 : 0) : +t[1];
      const d = new Date();
      d.setHours(hour, +t[2], 0, 0);
      if (d > Date.now() + 120_000) d.setDate(d.getDate() - 1);
      time = d.getTime();
    }
    if (!time) continue;
    const sender = [...row.querySelectorAll('[email], [title*="@"]')].map((e) => e.getAttribute('email') || e.title).join(' ');
    out.push({ text: parts.join(' ').slice(0, 2000), sender, time });
  }
  return out;
}

async function readInboxTab(inbox, openIfMissing) {
  const { home, matches } = inboxSource(inbox);
  const tabs = await chrome.tabs.query({ url: matches });
  if (!tabs.length) {
    if (!openIfMissing) return { messages: [], note: 'no-tab' };
    // One tab at a time: if ours is still open it is loading, or waiting for the person to sign in.
    const { opened } = await chrome.storage.session.get('opened');
    const ours = opened?.home === home && (await chrome.tabs.get(opened.id).catch(() => null));
    if (!ours) {
      const tab = await chrome.tabs.create({ url: home, active: false });
      await chrome.storage.session.set({ opened: { home, id: tab.id } });
    }
    return { messages: [], note: 'opening' };
  }
  const messages = [];
  for (const tab of tabs) {
    if (tab.discarded) {
      await chrome.tabs.reload(tab.id);
      continue;
    }
    if (tab.status !== 'complete') continue; // a loading page would hold up the reply
    try {
      // Chrome can freeze a background tab, and a frozen tab never answers. So stop waiting after a moment.
      const reading = chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readMessageList });
      const [{ result }] = await Promise.race([reading, new Promise((_, fail) => setTimeout(fail, 1500, new Error('no answer')))]);
      messages.push(...(result || []));
    } catch {
      // The tab is frozen, closed, or moved to a page we may not read.
    }
  }
  return { messages, note: 'tab' };
}

// Tidies away the inbox tab this extension opened, unless the person is looking at it.
async function closeOpenedTab() {
  const { opened } = await chrome.storage.session.get('opened');
  if (!opened) return;
  await chrome.storage.session.remove('opened');
  const tab = await chrome.tabs.get(opened.id).catch(() => null);
  if (tab && !tab.active) await chrome.tabs.remove(tab.id).catch(() => {});
}

// Reads the inbox. `enough` says whether what was read so far will do, so slower places are skipped.
async function readInbox(inbox, enough = () => false) {
  if (inbox.kind !== 'gmail') return readInboxTab(inbox, true);
  const feed = await readGmailFeed(inbox.account).catch(() => null);
  if (feed && enough(feed)) return { messages: feed, note: 'feed' };
  // The feed leaves out mail that was already opened, so also look at a Gmail tab if there is one.
  // No feed means signed out, or turned off for this account: then a Gmail tab is needed.
  const tab = await readInboxTab(inbox, !feed);
  return { messages: [...(feed || []), ...tab.messages], note: feed ? 'feed' : tab.note };
}

// ---- Messages from the popup and from enabled sites ----

async function usedCodes() {
  const { used = [] } = await chrome.storage.session.get('used');
  return used.filter((u) => Date.now() - u.at < 60 * MINUTE);
}

async function handle(msg, sender) {
  const { inbox, sites, autoSubmit } = await settings();

  if (msg.type === 'test-inbox') {
    if (!sender.url?.startsWith(chrome.runtime.getURL('')) || !inbox) return { error: 'Choose your email first.' };
    const { messages, note } = await readInbox(inbox);
    return { note, count: messages.length };
  }

  // Everything below is for the fill script, and only on sites the person turned on.
  const site = sender.tab && sites[sender.origin];
  if (!site) return { error: 'This site is not turned on.' };

  if (msg.type === 'get-code') {
    if (!inbox) return { error: 'Choose your email in the extension first.' };
    // Mail lists show whole minutes, so round the start down. Never look back more than 15 minutes.
    const since = Math.floor(Math.max(Number(msg.since) || 0, Date.now() - 15 * MINUTE) / MINUTE) * MINUTE;
    const used = (await usedCodes()).map((u) => u.code);
    const pick = (messages) => Codes.pickCode(messages, { since, used, sender: site.sender || '' });
    const { messages, note } = await readInbox(inbox, pick);
    const hit = pick(messages);
    if (hit) return { code: hit.code, autoSubmit };
    return { note, count: messages.length, alreadyUsed: !!Codes.pickCode(messages, { since, sender: site.sender || '' }) };
  }
  if (msg.type === 'used-code') {
    await chrome.storage.session.set({ used: [...(await usedCodes()), { code: String(msg.code), at: Date.now() }] });
    await closeOpenedTab();
    return {};
  }
  return { error: 'Unknown request.' };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg, sender).then(reply, () => reply({ error: 'Could not read the inbox.' }));
  return true;
});
