# Contributing

There is no build step. Load the `extension` folder in `chrome://extensions`, and click reload there after a change.

## Tests

You need Node 22 or newer and `openssl`.

```
npm install
npx playwright install chromium
npm test
```

`test/codes.test.js` checks how codes are found in text. `test/e2e.js` runs the extension in Chromium against imitation Gmail, Outlook and sign-in pages.

## A code was missed or wrong

Add the email's wording to `test/codes.test.js` with made-up digits, then change `extension/codes.js` until it passes. Never put a real code, address or name in a test or an issue.
