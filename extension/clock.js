// Computer clocks can be minutes off, which would make a new email look old. So email times are
// compared with the mail server's clock, taken from the Date header on its answers.
(function (root) {
  let offset = 0; // server time minus this computer's time, in milliseconds
  let learnedAt = 0;

  function learn(res, sentAt) {
    const server = Date.parse(res.headers.get('date') || '');
    if (!server) return;
    offset = server - (sentAt + Date.now()) / 2;
    if (Math.abs(offset) < 2000) offset = 0; // the header only has whole seconds
    learnedAt = Date.now();
  }

  // For inboxes read from a tab: ask that site for any small file, just to see its clock.
  async function ask(url) {
    if (learnedAt && Math.abs(Date.now() - learnedAt) < 10 * 60_000) return;
    learnedAt = Date.now(); // one try, even if it fails
    const sentAt = Date.now();
    const options = { credentials: 'omit', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(2000) };
    await fetch(new URL('/favicon.ico', url), options).then((res) => learn(res, sentAt), () => {});
  }

  root.Clock = { learn, ask, now: () => Date.now() + offset, toServer: (time) => time + offset };
})(globalThis);
