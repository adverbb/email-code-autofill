importScripts('clock.js', 'codes.js', 'gmail.js', 'providers.js');

const MINUTE = 60_000;

async function settings() {
  return { inbox: null, sites: {}, autoSubmit: true, ...(await chrome.storage.local.get(['inbox', 'sites', 'autoSubmit'])) };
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
      { id: origin, matches: [origin + '/*'], js: ['content.js'], allFrames: true, runAt: 'document_end' },
    ]);
    // Start on pages that are already open, so no reload is needed.
    for (const tab of await chrome.tabs.query({ url: origin + '/*' })) {
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
    }
  }
}

// An update may change how the fill script is set up, so register every site afresh.
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.scripting.unregisterContentScripts().catch(() => {});
  syncSites();
});
chrome.runtime.onStartup.addListener(syncSites);
chrome.permissions.onAdded.addListener(syncSites);
chrome.permissions.onRemoved.addListener(syncSites);
chrome.storage.local.onChanged.addListener((c) => c.sites && syncSites());

// ---- Reading the inbox ----

// Runs inside the webmail tab. Finds every time of day on the page, since only today's mail shows one,
// and returns the message each belongs to. That way it needs to know little about each service.
function readMessageList(now) {
  const ROW =
    'tr.zA, [data-message-id], [data-convid], [data-test-id="message-list-item"], [data-shortcut-target="item-container"], [role="option"], [role="row"], [role="listitem"], [role="treeitem"], li';
  const TIME = /^(\d{1,2}):(\d{2})\s?(?:([ap])\.?m\.?)?(?:\s*\(.*\))?$/i;

  // Without a known row: the nearest box with real text that sits among others like it.
  const guessRow = (el) => {
    for (let n = el; n.parentElement && n !== document.body; n = n.parentElement) {
      const alike = [...n.parentElement.children].filter((c) => c.tagName === n.tagName).length;
      if (alike >= 3 && n.textContent.trim().length > 25) return n;
    }
    return null;
  };

  const rows = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && rows.size < 80) {
    const t = walker.currentNode.data.trim().match(TIME);
    if (!t) continue;
    const el = walker.currentNode.parentElement;
    const row = el.closest(ROW) || guessRow(el);
    if (!row) continue;
    const hour = t[3] ? (t[1] % 12) + (/p/i.test(t[3]) ? 12 : 0) : +t[1];
    const d = new Date(now);
    d.setHours(hour, +t[2], 0, 0);
    if (d > now + 120_000) d.setDate(d.getDate() - 1);
    rows.set(row, d.getTime());
  }
  return [...rows].map(([row, time]) => {
    const parts = [];
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const s = texts.currentNode.data.trim();
      if (s && !TIME.test(s) && !/^(script|style)$/i.test(texts.currentNode.parentElement.tagName)) parts.push(s);
    }
    const sender = [...row.querySelectorAll('[email], [title*="@"]')].map((e) => e.getAttribute('email') || e.title).join(' ');
    return { text: parts.join(' ').slice(0, 2000), sender, time };
  });
}

async function readInboxTab(inbox, openIfMissing) {
  const home = Providers.homeFor(inbox);
  const tabs = await chrome.tabs.query({ url: Providers.tabsFor(inbox) });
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
      const reading = chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: readMessageList, args: [Clock.now()] });
      const frames = await Promise.race([reading, new Promise((_, fail) => setTimeout(fail, 1500, new Error('no answer')))]);
      messages.push(...frames.flatMap((f) => f.result || []));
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

// Reads new mail. `pick` finds a usable code in a list of messages.
let failingSince = 0; // when Gmail stopped answering, or 0 while it works

// The unread list is quick to read and is checked every time. The places that seldom have the code
// (an open Gmail tab, mail outside the inbox, and spam) cost more, so after the first second they are checked every 3 seconds.
let lastWideLook = 0;

async function readInbox(inbox, since, sender, pick, waited = 0) {
  if (!navigator.onLine) return { messages: [], note: 'offline' };
  if (inbox.kind !== 'gmail') {
    await Clock.ask(Providers.homeFor(inbox));
    return readInboxTab(inbox, true);
  }
  const options = {
    since,
    sender,
    hasCode: (text) => !!Codes.extractCode(text),
    looksLikeCode: Codes.looksLikeCode,
  };
  const gmail = await Gmail.readGmail(inbox.account, options).catch(() => null);
  if (gmail) failingSince = 0;
  else failingSince ||= Date.now();
  if (gmail && pick(gmail.messages)) return { ...gmail, note: 'feed' };
  // Mail that was already opened is not in the list above, so also look at a Gmail tab if there is one.
  // If Gmail keeps failing, open a tab: the person may need to sign in.
  if (gmail && waited > 1000 && Date.now() - lastWideLook < 3000) return { ...gmail, note: 'feed' };
  lastWideLook = Date.now();
  const tab = await readInboxTab(inbox, !gmail && Date.now() - failingSince > 2000);
  if (gmail && waited > 1000 && !pick(tab.messages)) {
    const look = (folder) => Gmail.readGmail(inbox.account, { ...options, folder }).catch(() => null);
    const [all, spam] = await Promise.all([look('all'), waited > 4000 ? look('spam') : null]);
    if (all && pick(all.messages)) return { ...all, note: 'feed' };
    if (spam && pick(spam.messages)) return { ...spam, note: 'spam' };
  }
  return {
    messages: [...(gmail?.messages || []), ...tab.messages],
    count: (gmail?.count || 0) + tab.messages.length,
    note: gmail ? 'feed' : tab.note,
  };
}

// ---- Messages from the popup and from enabled sites ----

async function usedCodes() {
  const { used = [] } = await chrome.storage.session.get('used');
  return used.filter((u) => Date.now() - u.at < 60 * MINUTE);
}

// Times the sign-in button was pressed lately, on one site or on all.
async function presses(origin) {
  const { presses = [] } = await chrome.storage.session.get('presses');
  return presses.filter((p) => Date.now() - p.at < 1.5 * MINUTE && (!origin || p.site === origin));
}

async function handle(msg, sender) {
  const { inbox, sites, autoSubmit } = await settings();

  if (msg.type === 'test-inbox') {
    if (!sender.url?.startsWith(chrome.runtime.getURL('')) || !inbox) return { error: 'Choose your email first.' };
    const { messages, count, note } = await readInbox(inbox, Date.now() - 15 * MINUTE, '', () => null);
    return { note, count: count ?? messages.length };
  }

  if (msg.type === 'accounts') {
    if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return { error: 'Not allowed.' };
    return { accounts: await Gmail.accounts() };
  }

  // Everything below is for the fill script, and only on sites the person turned on.
  const site = sender.tab && sites[sender.origin];
  if (!site) return { error: 'This site is not turned on.' };

  if (msg.type === 'get-code') {
    if (!inbox) return { error: 'Choose your email in the extension first.' };
    const since = Math.max(Number(msg.since) || 0, Date.now() - 15 * MINUTE); // never look back further
    const from = site.sender || '';
    const used = await usedCodes();
    const pick = (messages) => Codes.pickCode(messages, { since: Clock.toServer(since), used, sender: from });
    const { messages, count, note } = await readInbox(inbox, since, from, pick, Number(msg.waited) || 0);
    const hit = pick(messages);
    if (hit) {
      // Stop pressing the button if codes keep being refused, so the person is not locked out.
      const press = autoSubmit && (await presses(sender.origin)).length < 3;
      return { code: hit.code, until: hit.exact ? hit.time : hit.time + MINUTE, autoSubmit: press, note };
    }
    return { note, count: count ?? messages.length, alreadyUsed: !!Codes.pickCode(messages, { since: Clock.toServer(since), sender: from }) };
  }
  if (msg.type === 'used-code') {
    const entry = { code: String(msg.code), until: Number(msg.until) || Clock.now(), at: Date.now() };
    await chrome.storage.session.set({ used: [...(await usedCodes()), entry] });
    if (msg.pressed) await chrome.storage.session.set({ presses: [...(await presses()), { site: sender.origin, at: Date.now() }] });
    await closeOpenedTab();
    return {};
  }
  return { error: 'Unknown request.' };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg, sender).then(reply, () => reply({ error: 'Could not read the inbox.' }));
  return true;
});
