// Reads recent mail from Gmail with the browser's own sign-in. No Gmail tab is needed.
(function (root) {
  const unescapeXml = (s) =>
    s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      if (dec || hex) {
        const n = parseInt(dec || hex, dec ? 10 : 16);
        return n <= 0x10ffff ? String.fromCodePoint(n) : '';
      }
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[name] ?? all;
    });

  let pausedUntil = 0; // set when Gmail says we ask too often
  async function get(url) {
    if (Date.now() < pausedUntil) throw new Error('waiting for Gmail');
    const sentAt = Date.now();
    const res = await fetch(url, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(6000) });
    Clock.learn(res, sentAt);
    if (res.status === 429) pausedUntil = Date.now() + 30_000;
    if (!res.ok) throw new Error(`Gmail answered ${res.status}`);
    return res.text();
  }
  const home = (account) => `https://mail.google.com/mail/u/${account || 0}/`;

  // Unread mail, newest first. The inbox includes the Promotions, Social, Updates and Forums tabs.
  // "all" adds mail that a filter moved out of the inbox. One entry is a whole conversation: `time` is its newest message,
  // but `preview` can be its OLDEST one. So never take a code from `preview`.
  const FEEDS = { inbox: 'feed/atom', all: 'feed/atom/%5Eall', spam: 'feed/atom/spam' };
  async function readFeed(account, folder = 'inbox') {
    const xml = await get(home(account) + FEEDS[folder]);
    if (!xml.includes('<feed')) throw new Error('not signed in');
    const tag = (s, name) => unescapeXml((s.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)) || [])[1] || '');
    return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
      id: (e.match(/message_id=([\da-f]+)/i) || [])[1] || '',
      preview: `${tag(e, 'title')} . ${tag(e, 'summary')}`,
      sender: `${tag(e, 'name')} ${tag(e, 'email')}`,
      time: Math.max(Date.parse(tag(e, 'issued')) || 0, Date.parse(tag(e, 'modified')) || 0),
    }));
  }

  // From the text of a printed conversation (oldest message first), the newest message that has a code.
  // Gmail hides a message's text when it repeats the one before, as when a site sends the same code
  // twice. Stepping back to the last message that shows a code then gives the right one.
  function newestWithCode(page, hasCode) {
    const text = unescapeXml(page.replace(/<(script|style|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '));
    const parts = text.split(/\b\d{1,2}[:.]\d{2}(?=\s*(?:[ap]\.?m\b|\s|$))/i).slice(1);
    return parts.reverse().find(hasCode) || '';
  }

  const read = new Map(); // message id -> text, so each email is opened once

  // Conversations with something new since `since` (by this computer's clock), each with the text of its newest message.
  async function readGmail(account, { since, sender = '', folder = 'inbox', hasCode, looksLikeCode }) {
    const feed = await readFeed(account, folder);
    const from = Clock.toServer(since); // the clock was learned from the answer above
    const fresh = feed
      .filter((e) => e.id && e.time >= from && looksLikeCode(e.preview))
      .filter((e) => `${e.sender} ${e.preview}`.toLowerCase().includes(sender.toLowerCase()))
      .sort((a, b) => b.time - a.time)
      .slice(0, 3);
    const messages = await Promise.all(
      fresh.map(async (e) => {
        const key = `${account}/${e.id}`;
        if (!read.has(key)) {
          const text = newestWithCode(await get(`${home(account)}?ui=2&view=pt&search=${folder === 'spam' ? 'spam' : 'all'}&th=${e.id}`), hasCode);
          if (read.size > 50) read.clear();
          if (text) read.set(key, text);
        }
        return { text: read.get(key) || '', sender: e.sender, time: e.time, exact: true };
      }),
    );
    return { messages: messages.filter((m) => m.text), count: feed.length };
  }

  // The addresses signed in to Gmail in this browser, in Gmail's own order.
  async function accounts() {
    const names = await Promise.all(
      [0, 1, 2, 3, 4, 5].map((n) =>
        get(home(n) + 'feed/atom').then((xml) => (xml.split('<entry>')[0].match(/<title>[^<]*?([^\s<]+@[^\s<]+)<\/title>/) || [])[1], () => ''),
      ),
    );
    // Gmail answers with the first account again when a number does not exist.
    return names.map((name, n) => ({ n, name })).filter((a) => a.name && names.indexOf(a.name) === a.n);
  }

  root.Gmail = { accounts, readGmail, readFeed, newestWithCode };
  if (typeof module !== 'undefined') module.exports = root.Gmail;
})(globalThis);
