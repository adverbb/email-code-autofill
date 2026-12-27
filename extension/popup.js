const $ = (id) => document.getElementById(id);
const ORIGINS = {
  gmail: ['https://mail.google.com/*'],
  outlook: ['https://outlook.office.com/*', 'https://outlook.office365.com/*', 'https://outlook.cloud.microsoft/*', 'https://outlook.live.com/*'],
  outlookPersonal: ['https://outlook.live.com/*'],
};
let state;
let tab;
let origin = '';

const originsFor = (inbox) => ORIGINS[inbox.kind] || [new URL(inbox.url).origin + '/*'];
const allowed = (origins) => chrome.permissions.contains({ origins });

function chosenInbox() {
  const kind = $('kind').value;
  if (kind === 'gmail') return { kind, account: Number($('account').value) };
  if (kind !== 'other') return { kind };
  try {
    const url = new URL($('url').value.trim());
    return url.protocol === 'https:' ? { kind, url: url.href } : null;
  } catch {
    return null;
  }
}

async function render() {
  state = { inbox: null, sites: {}, autoSubmit: true, ...(await chrome.storage.local.get(['inbox', 'sites', 'autoSubmit'])) };
  const inboxOk = !!state.inbox && (await allowed(originsFor(state.inbox)));
  const on = inboxOk && !!state.sites[origin] && (await allowed([origin + '/*']));
  const host = origin && new URL(origin).host;
  document.body.classList.toggle('on', on);
  $('title').textContent = !origin ? 'Go to your sign-in page' : on ? 'Codes fill in by themselves' : 'Never type an email code here again';
  $('lead').textContent = !origin ? 'Open the page that asks for your code, then click this icon.' : on ? `On for ${host}` : `Turn on for ${host}`;
  $('kindRow').hidden = on || !origin;
  $('urlRow').hidden = on || !origin || $('kind').value !== 'other';
  $('on').hidden = on || !origin;
  $('fill').hidden = $('off').hidden = $('senderRow').hidden = !on;
  $('test').hidden = !inboxOk;
  $('accountRow').hidden = $('kind').value !== 'gmail';
  $('autoSubmit').checked = state.autoSubmit;
}

// Chrome may close this popup when it shows its permission question. So the choice is saved
// first, and the background script picks it up when the permission arrives.
$('on').onclick = async () => {
  const inbox = chosenInbox();
  if (!inbox) return ($('status').textContent = 'Enter your inbox address, starting with https://');
  chrome.storage.local.set({ inbox, sites: { ...state.sites, [origin]: { sender: '' } } });
  const ok = await chrome.permissions.request({ origins: [...originsFor(inbox), origin + '/*'] });
  $('status').textContent = ok ? '' : 'Chrome needs you to choose Allow before this can work.';
  render();
};

$('off').onclick = async () => {
  const sites = { ...state.sites };
  delete sites[origin];
  await chrome.storage.local.set({ sites });
  // Keep the permission if this site is also the inbox.
  if (!originsFor(state.inbox).includes(origin + '/*')) await chrome.permissions.remove({ origins: [origin + '/*'] }).catch(() => {});
  render();
};

$('test').onclick = async () => {
  $('status').textContent = 'Checking…';
  const res = await chrome.runtime.sendMessage({ type: 'test-inbox' });
  $('status').textContent =
    res.error ? res.error
    : res.note === 'opening' ? 'Your inbox opened in a new tab. Sign in there if asked, then check again.'
    : res.count ? `Working. It can read ${res.count} message${res.count === 1 ? '' : 's'}.`
    : res.note === 'feed' ? 'Connected to Gmail. There is no unread mail to read right now.'
    : 'Your inbox tab is open, but no mail from today was found. Check that you are signed in and the inbox is showing.';
};

$('fill').onclick = async () => {
  await chrome.tabs.sendMessage(tab.id, { type: 'fill-now' }).catch(() => {});
  window.close();
};
$('kind').onchange = render;
$('account').onchange = () => state.inbox && chrome.storage.local.set({ inbox: chosenInbox() }).then(render);
$('sender').onchange = () => {
  state.sites[origin].sender = $('sender').value.trim();
  chrome.storage.local.set({ sites: state.sites });
};
$('autoSubmit').onchange = () => chrome.storage.local.set({ autoSubmit: $('autoSubmit').checked });

$('version').textContent = `Version ${chrome.runtime.getManifest().version}`;

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url?.startsWith('https://')) origin = new URL(tab.url).origin;
  const { inbox, sites } = await chrome.storage.local.get(['inbox', 'sites']);
  if (inbox) {
    $('kind').value = inbox.kind;
    $('account').value = String(inbox.account || 0);
    $('url').value = inbox.url || '';
  }
  $('sender').value = sites?.[origin]?.sender || '';
  await render();
})();
