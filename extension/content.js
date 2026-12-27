// Runs only on sites the person turned on. Finds the code box, asks for the code, and fills it.
(() => {
  if (globalThis.__emailCodeAutofill) return;
  globalThis.__emailCodeAutofill = true;

  const STRONG = /one[\s_-]?time|\botp|otp\b|passcode|verif\w*[\s_-]*(?:code|pin|token)|(?:security|access|auth\w*|login|sign[\s_-]?in|confirm\w*|email)[\s_-]*(?:code|pin)|2fa|mfa|two[\s_-]?factor|tfa/i;
  const WEAK = /code|\bpin\b|token/i;
  const NOT_CODE = /zip|postal|post[\s_-]?code|promo|coupon|discount|gift|voucher|country|area[\s_-]?code|search|captcha|phone|course|class|cvv|cvc/i;
  const PAGE_HINT = /(?:code|pin|passcode)[\s\S]{0,120}(?:e-?mail|sent)|(?:e-?mail|sent)[\s\S]{0,120}(?:code|pin|passcode)|verification code|enter (?:the|your) code/i;

  const visible = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 4;
  const editable = (el) => !el.disabled && !el.readOnly && /^(text|tel|number|password|)$/.test(el.getAttribute('type')?.toLowerCase() ?? '');

  function describe(el) {
    const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => id && document.getElementById(id)?.textContent);
    return [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), ...labelled, ...[...(el.labels || [])].map((l) => l.textContent)]
      .filter(Boolean)
      .join(' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  // Returns the empty box(es) for the code, or null.
  function findBoxes() {
    const inputs = [...document.querySelectorAll('input')].filter((el) => editable(el) && visible(el));
    const single = inputs.filter((el) => el.maxLength === 1);
    if (single.length >= 4 && single.length <= 8) return single.every((el) => !el.value) ? single : null;
    let pageHint = null;
    for (const el of inputs) {
      if (el.value) continue;
      if (/one-time-code/.test(el.autocomplete)) return [el];
      const about = describe(el);
      if (NOT_CODE.test(about)) continue;
      if (STRONG.test(about)) return [el];
      if (el.type === 'password' || !WEAK.test(about)) continue;
      pageHint ??= PAGE_HINT.test(document.body.innerText);
      if (pageHint) return [el];
    }
    return null;
  }

  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  function type(el, text) {
    el.focus();
    setValue.call(el, text); // goes past React's own value setter
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fill(boxes, code) {
    if (boxes.length === 1) type(boxes[0], code);
    else if (boxes.length === code.length) boxes.forEach((el, i) => type(el, code[i]));
    else return false;
    return true;
  }

  function submit(box) {
    const scope = box.form || document;
    const label = (b) => (b.value || b.textContent || b.getAttribute('aria-label') || '').trim();
    const buttons = [...scope.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"], a')].filter(
      (b) => !b.disabled && visible(b) && /^(verify|continue|submit|next|sign ?in|log ?in|confirm)( code| and continue)?$/i.test(label(b)),
    );
    const real = buttons.find((b) => !b.matches('a')) || buttons[0];
    if (real) real.click();
    else box.form?.requestSubmit();
  }

  // ---- A small status note in the corner of the page ----
  let host;
  let noteTimer;
  function note(text, { retry = false, copy = '', busy = false, done = false, hideAfter = 0 } = {}) {
    clearTimeout(noteTimer);
    host?.remove();
    if (!text) return;
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647';
    const root = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');
    box.setAttribute('role', 'status');
    box.style.cssText = 'font:14px/1.4 system-ui,sans-serif;background:#16302b;color:#fff;padding:10px 14px;border-radius:8px;max-width:340px;box-shadow:0 4px 16px #0004';
    box.textContent = text;
    if (busy || done) {
      // Six dots like the code boxes: they ripple while looking and light up when filled.
      const dots = document.createElement('span');
      dots.style.cssText = 'display:inline-flex;gap:5px;margin-right:10px;vertical-align:middle';
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      for (let i = 0; i < 6; i++) {
        const dot = document.createElement('span');
        dot.style.cssText = `width:7px;height:7px;border-radius:50%;background:#72dcbc;opacity:${busy ? 0.35 : 1}`;
        if (busy && !still) dot.animate({ opacity: [0.25, 1, 0.25] }, { duration: 1200, delay: i * 120, iterations: Infinity });
        dots.append(dot);
      }
      box.prepend(dots);
    }
    if (retry) {
      const b = document.createElement('button');
      b.textContent = 'Try again';
      b.style.cssText = 'font:inherit;margin-left:10px;color:#9fe5cf;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer';
      b.onclick = () => search(findBoxes(), 10 * 60_000);
      box.append(b);
    }
    if (copy) {
      const b = document.createElement('button');
      b.textContent = 'Copy code';
      b.style.cssText = 'font:inherit;margin-left:10px;color:#9fe5cf;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer';
      b.onclick = () => navigator.clipboard.writeText(copy).then(() => (b.textContent = 'Copied'));
      box.append(b);
    }
    root.append(box);
    document.documentElement.append(host);
    if (hideAfter) noteTimer = setTimeout(() => host.remove(), hideAfter);
  }

  // ---- Looking for the code ----
  let run = 0;
  let handled = null;
  async function search(boxes, lookBack = 45_000) {
    if (!boxes) return note('No empty code box found on this page.', { hideAfter: 5000 });
    const me = ++run;
    handled = boxes[0];
    const started = Date.now();
    let askedToSignIn = false;
    let saidWhy = false;
    note('Getting your code…', { busy: true });
    while (Date.now() - started < 5 * 60_000) {
      let res;
      try {
        // If one check gets stuck, give up on it and ask again.
        res = await Promise.race([
          chrome.runtime.sendMessage({ type: 'get-code', since: started - lookBack }),
          new Promise((r) => setTimeout(r, 12_000, null)),
        ]);
      } catch {
        return note(''); // the extension was updated or removed
      }
      if (me !== run) return;
      if (!boxes[0].isConnected || boxes.some((el) => el.value)) return note(''); // the person typed it, or the page moved on
      if (res?.error) return note(res.error, { retry: true });
      if (res?.code) {
        const typed = fill(boxes, res.code);
        await new Promise((r) => setTimeout(r, 100));
        await chrome.runtime.sendMessage({ type: 'used-code', code: res.code, until: res.until });
        // Never fail silently: if this page would not take the code, hand it to the person.
        const kept = boxes.map((el) => el.value).join('').replace(/\D/g, '') === res.code.replace(/\D/g, '');
        if (!typed || (!kept && boxes[0].isConnected)) return note(`Your code is ${res.code}.`, { copy: res.code });
        note('Code filled in from your email.', { done: true, hideAfter: 4000 });
        if (res.autoSubmit) submit(boxes[0]);
        return;
      }
      if (res?.note === 'opening' && !askedToSignIn && Date.now() - started > 15_000) {
        askedToSignIn = true;
        note('Sign in to your email in the tab that just opened, then come back here.');
      } else if (!saidWhy && res && res.note !== 'opening' && Date.now() - started > 12_000) {
        saidWhy = true;
        note(res.alreadyUsed ? 'Waiting for a new code to arrive…' : `No new code yet. Checked ${res.count} emails, still looking…`, { busy: true });
      }
      await new Promise((r) => setTimeout(r, Date.now() - started < 60_000 ? 1000 : 4000));
      if (me !== run) return;
    }
    note('No code arrived yet.', { retry: true });
  }

  let pending;
  function check(atStart) {
    pending = undefined;
    const boxes = findBoxes();
    if (boxes && boxes[0] !== handled) {
      // The email can be sent just before the page opens, and this script may start long after that
      // when the person has only now turned the site on.
      search(boxes, atStart === true ? Date.now() - performance.timeOrigin + 45_000 : undefined);
    }
  }
  new MutationObserver(() => (pending ??= setTimeout(check, 100))).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden', 'disabled'],
  });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== 'fill-now') return;
    const boxes = findBoxes();
    if (boxes || window === top) search(boxes, 10 * 60_000);
  });
  check(true);
})();
