// Finds a sign-in code in the text of an email. Shared by the service worker and the tests.
(function (root) {
  const KEYWORD = /verif\w*|one[\s-]?time|pass\s?code|(?:security|access|login|log-in|sign[\s-]?in|authentication|confirmation)\s+code|\b2fa\b|\bmfa\b|\botp\b|(?<!(?:promo|discount|coupon|zip|area|gift|source|dress|qr) )\bcode\b|\w*(?:ungs|heits|mal)code\b|\bpin\b|\bc[oó]digo|\bclave\b|\bcodice\b|\bkod\b|код|验证码|驗證碼|認証コード|確認コード|인증\s?번호/gi;
  const CANDIDATE = /(?<![\w$#.,:\/-])(?:[A-Z]-)?(\d(?: \d){3,7}|\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z0-9]{5,8}|(?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{6,8})(?![\w\/:-]|[.,]\d)/g;
  // The code comes straight after one of these: "code is 123456", "passcode: 123456".
  const LEAD_IN = /(?:code|pin|otp|password|c[oó]digo[^.\d]{0,30}|codice|clave|код|验证码|驗證碼|コード|번호)(?:\s+(?:is|for|to|below|here|es|est|ist|é|è)\b[^.\d]{0,40})?\s*[:：\-–]?\s*$/i;
  // Or after a longer phrase that ends in a colon: "passcode for your Student ID: 123456".
  const LONG_LEAD_IN = /\b(?:code|pin|otp|passcode)\b(?: for| to| is)\b[^.!?\d]{0,70}:\s*$/i;
  const NOT_A_CODE = /(?:ending(?: in)?|order|invoice|ticket|case|ref(?:erence)?|student id|crn|room|call|phone|zip)\s*(?:number|no\.?|id)?\s*[:#]?\s*$/i;

  function extractCode(text) {
    const s = String(text || '').replace(/[\u200b-\u200f\u034f\ufeff]/g, '').replace(/\s+/g, ' ');
    const words = [...s.matchAll(KEYWORD)].map((m) => [m.index, m.index + m[0].length]);
    if (!words.length) return null;
    let best = null;
    for (const m of s.matchAll(CANDIDATE)) {
      const start = m.index;
      const end = start + m[0].length;
      const before = s.slice(Math.max(0, start - 60), start);
      const after = s.slice(end, end + 30);
      const led = LEAD_IN.test(before) || LONG_LEAD_IN.test(s.slice(Math.max(0, start - 100), start));
      if (!led && NOT_A_CODE.test(before)) continue;
      if (/\d[ )-]$/.test(before) || /^ ?-?\d{3,}/.test(after)) continue; // phone and card numbers
      if (/[a-z]/.test(m[1]) && !/[:：]\s*$/.test(before)) continue; // lowercase codes only right after a colon
      const isYear = /^(19|20)\d\d$/.test(m[1]);
      if (isYear && !led) continue;
      const gap = Math.min(...words.map(([a, b]) => (start >= b ? start - b : Math.max(0, a - end) + 10)));
      if (gap > 160) continue;
      let score = 100 - gap / 2;
      if (led) score += 60;
      if (/^ (?:is your|as your)/i.test(after)) score += 60;
      if (m[1].replace(/\D/g, '').length === 6) score += 20;
      if (/[A-Z]/.test(m[1])) score -= 15;
      if (!best || score > best.score) best = { code: m[1].replace(/[ -]/g, ''), score };
    }
    return best;
  }

  const looksLikeCode = (text) => String(text).search(KEYWORD) >= 0;

  // Newest usable code from a list of { text, sender, time, exact }. Times that are not exact are
  // whole minutes, rounded down. `used` lists { code, until }: some sites send the same code again,
  // so a used code counts again once a newer email brings it.
  function pickCode(messages, { since, used = [], sender = '' }) {
    const want = sender.trim().toLowerCase();
    const from = (m) => (m.exact ? since : Math.floor(since / 60_000) * 60_000);
    return messages
      .filter((m) => m.time >= from(m))
      .filter((m) => !want || `${m.sender} ${m.text}`.toLowerCase().includes(want))
      .map((m) => ({ time: m.time, exact: !!m.exact, ...extractCode(m.text) }))
      .filter((m) => m.code && !used.some((u) => u.code === m.code && m.time <= u.until))
      .sort((a, b) => b.time - a.time || b.score - a.score)[0] || null;
  }

  root.Codes = { extractCode, pickCode, looksLikeCode };
  if (typeof module !== 'undefined') module.exports = root.Codes;
})(globalThis);
