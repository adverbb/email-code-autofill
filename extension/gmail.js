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

  async function get(url) {
    const res = await fetch(url, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Gmail answered ${res.status}`);
    return res.text();
  }
  const home = (account) => `https://mail.google.com/mail/u/${account || 0}/`;

  // The unread inbox, newest first. One entry is a whole conversation: `time` is its newest message,
  // but `preview` can be its OLDEST one. So never take a code from `preview`.
  async function readFeed(account) {
    const xml = await get(home(account) + 'feed/atom');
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

  // Conversations with something new since `since`, each with the text of its newest message.
  async function readGmail(account, { since, sender = '', hasCode, looksLikeCode }) {
    const feed = await readFeed(account);
    const fresh = feed
      .filter((e) => e.id && e.time >= since && looksLikeCode(e.preview))
      .filter((e) => `${e.sender} ${e.preview}`.toLowerCase().includes(sender.toLowerCase()))
      .sort((a, b) => b.time - a.time)
      .slice(0, 3);
    const messages = await Promise.all(
      fresh.map(async (e) => {
        const key = `${account}/${e.id}`;
        if (!read.has(key)) {
          const text = newestWithCode(await get(`${home(account)}?ui=2&view=pt&search=all&th=${e.id}`), hasCode);
          if (read.size > 50) read.clear();
          if (text) read.set(key, text);
        }
        return { text: read.get(key) || '', sender: e.sender, time: e.time, exact: true };
      }),
    );
    return { messages: messages.filter((m) => m.text), count: feed.length };
  }

  root.Gmail = { readGmail, readFeed, newestWithCode };
  if (typeof module !== 'undefined') module.exports = root.Gmail;
})(globalThis);
