// Runs only on sites the person turned on. Finds the code box, asks for the code, and fills it.
(() => {
  if (globalThis.__emailCodeAutofill) return;
  globalThis.__emailCodeAutofill = true;

  const STRONG = /one[\s_-]?time|\botp|otp\b|passcode|verif\w*[\s_-]*(?:code|pin|token)|(?:security|access|auth\w*|login|sign[\s_-]?in|confirm\w*|email)[\s_-]*(?:code|pin)|2fa|mfa|two[\s_-]?factor|tfa|c[oó]digo|codice|bestätigungscode|код|验证码|驗證碼|コード|인증/i;
  const WEAK = /code|\bpin\b|token/i;
  const NOT_CODE = /zip|postal|post[\s_-]?code|promo|coupon|discount|gift|voucher|country|area[\s_-]?code|search|captcha|phone|course|class|cvv|cvc|c[oó]digo postal|backup|recovery/i;
  const PAGE_HINT = /(?:code|pin|passcode)[\s\S]{0,120}(?:e-?mail|sent)|(?:e-?mail|sent)[\s\S]{0,120}(?:code|pin|passcode)|verification code|enter (?:the|your) code/i;

  // The code went to a phone or an app, so no email is coming.
  const NOT_EMAIL = /authenticat(?:or|ion) app|text message|\bsms\b|texted|sent to your phone|phone (?:number )?ending/i;

  const visible = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 4;
  const editable = (el) => !el.disabled && !el.readOnly && /^(text|tel|number|password|)$/.test(el.getAttribute('type')?.toLowerCase() ?? '');

  function describe(el) {
    const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => id && document.getElementById(id)?.textContent);
    return [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), ...labelled, ...[...(el.labels || [])].map((l) => l.textContent)]
      .filter(Boolean)
      .join(' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  // Reading a page's visible text is slow, so keep it for a second.
  let pageText = '';
  let pageTextAt = -Infinity;
  function readPage() {
    if (performance.now() - pageTextAt > 1000) {
      pageText = document.body.innerText;
      pageTextAt = performance.now();
    }
    return pageText;
  }

  // Returns the empty box(es) for the code, or null.
  function findBoxes() {
    // Checking whether a box is visible makes the browser lay out the page, so that comes last.
    const inputs = [...document.querySelectorAll('input')].filter(editable);
    let single = inputs.filter((el) => el.maxLength === 1);
    if (single.length >= 4) single = single.filter(visible);
    if (single.length >= 4 && single.length <= 8) return single.every((el) => !el.value) ? single : null;
    for (const el of inputs) {
      if (el.value) continue;
      if (/one-time-code/.test(el.autocomplete)) {
        if (visible(el)) return [el];
        continue;
      }
      const about = describe(el);
      if (NOT_CODE.test(about)) continue;
      const strong = STRONG.test(about);
      if (!strong && (el.type === 'password' || !WEAK.test(about))) continue;
      if (visible(el) && (strong || PAGE_HINT.test(readPage()))) return [el];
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
      (b) => !b.disabled && visible(b) && /^(verify|continue|submit|next|sign ?in|log ?in|confirm|verificar|continuar|iniciar sesi[oó]n|entrar|vérifier|continuer|weiter|anmelden|bestätigen)( code| and continue)?$/i.test(label(b)),
    );
    const real = buttons.find((b) => !b.matches('a')) || buttons[0];
    if (real) real.click();
    else box.form?.requestSubmit();
  }

  // ---- A small status note in the corner of the page ----
  let host;
  let noteTimer;
  function note(text, { retry = false, copy = '', busy = false, hideAfter = 0 } = {}) {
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
    if (busy || retry || copy) {
      const x = document.createElement('button');
      x.textContent = '×';
      x.setAttribute('aria-label', 'Stop and close');
      x.style.cssText = 'font:18px/1 system-ui;margin-left:12px;color:#fff;background:none;border:0;padding:0 2px;cursor:pointer;vertical-align:middle';
      x.onclick = () => {
        run++; // stops the search
        note('');
      };
      box.append(x);
    }
    root.append(box);
    document.documentElement.append(host);
    if (hideAfter) noteTimer = setTimeout(() => host.remove(), hideAfter);
  }

  // ---- Looking for the code ----
  // Most codes come within half a minute, so look most often then.
  const pause = (waited) => (waited < 30_000 ? 400 : waited < 60_000 ? 1000 : 4000);

  let run = 0;
  let handled = null;
  async function search(boxes, lookBack = 45_000) {
    if (!boxes) return note('No empty code box found on this page.', { hideAfter: 5000 });
    const me = ++run;
    handled = boxes[0];
    const opened = Date.now();
    let started = opened; // moves on while the page is hidden, so waiting there does not count
    let askedToSignIn = false;
    let saidWhy = false;
    note('Getting the code from your email…', { busy: true });
    while (Date.now() - started < 5 * 60_000) {
      // Only the page the person is looking at may take a code, not an old one left in another tab.
      if (document.hidden) {
        const left = Date.now();
        await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
        started += Date.now() - left;
        if (me !== run) return;
      }
      let res;
      try {
        // If one check gets stuck, give up on it and ask again.
        res = await Promise.race([
          chrome.runtime.sendMessage({ type: 'get-code', since: opened - lookBack, waited: Date.now() - started }),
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
        await new Promise((r) => setTimeout(r, 30)); // lets the page react to the typing
        await chrome.runtime.sendMessage({ type: 'used-code', code: res.code, until: res.until, pressed: res.autoSubmit });
        // Never fail silently: if this page would not take the code, hand it to the person.
        const kept = boxes.map((el) => el.value).join('').replace(/\D/g, '') === res.code.replace(/\D/g, '');
        if (!typed || (!kept && boxes[0].isConnected)) return note(`Your code is ${res.code}.`, { copy: res.code });
        note(res.note === 'spam' ? 'Code filled in from your spam folder.' : 'Code filled in from your email.', { hideAfter: 4000 });
        if (res.autoSubmit) submit(boxes[0]);
        return;
      }
      if (res?.note === 'offline') {
        note('You are offline. Waiting for the connection…', { busy: true });
        saidWhy = false;
      } else if (res?.note === 'opening' && !askedToSignIn && Date.now() - started > 15_000) {
        askedToSignIn = true;
        note('Sign in to your email in the tab that just opened, then come back here.');
      } else if (!saidWhy && res && res.note !== 'opening' && Date.now() - started > 12_000) {
        saidWhy = true;
        note(res.alreadyUsed ? 'Waiting for a new code to arrive…' : res.note === 'feed' ? 'No new code yet, still looking…' : 'No new code yet, still looking… Check your junk folder too.', { busy: true });
      }
      await new Promise((r) => setTimeout(r, pause(Date.now() - started)));
      if (me !== run) return;
    }
    note('No code arrived yet.', { retry: true });
  }

  let pending;
  let quiet = 0; // checks in a row that found no code box: a busy page is then checked less often
  function check(atStart) {
    pending = undefined;
    const boxes = findBoxes();
    quiet = boxes ? 0 : quiet + 1;
    if (boxes && boxes[0] !== handled) {
      const page = readPage();
      if (NOT_EMAIL.test(page) && !/e-?mail/i.test(page)) return;
      // The email can be sent just before the page opens, and this script may start long after that
      // when the person has only now turned the site on.
      search(boxes, atStart === true ? Date.now() - performance.timeOrigin + 45_000 : undefined);
    }
  }
  new MutationObserver(() => (pending ??= setTimeout(check, quiet > 20 ? 400 : 100))).observe(document.documentElement, {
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
