# Email Code Autofill

Fills in the sign-in code a site emails you. It works on the sites you turn on, using the inbox you are already signed in to in Chrome.

> **Early version.** It has been tested against imitation Gmail, Outlook and login pages, not yet widely on real ones. Google documents the Gmail feed it uses only for Workspace accounts, so a personal Gmail may fall back to a background tab.

Not affiliated with Google or Microsoft.

## Install (once)

1. Click **Code**, then **Download ZIP** on this page. Unzip it and keep the folder somewhere permanent. Chrome runs the extension from it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `extension` folder inside it.
4. Click the puzzle icon in the toolbar and pin **Email Code Autofill**.

## Turn it on (once per site)

1. Sign in to the site as usual until it asks for the code.
2. Click the extension icon, check where your codes arrive, and click **Turn on**.
3. Choose **Allow**.

After that, codes fill in by themselves and Continue or Verify is pressed for you. You can switch off the button press under **Settings**.

## Good to know

- **Gmail** is read in the background with no Gmail tab. You need to be signed in to Gmail in Chrome.
- **Outlook and other webmail** have no such feed, so the extension opens your inbox in a background tab and closes it after filling.
- It cannot see mail in Spam, or a code that is missing from the preview of the email.
- With several Google accounts, choose the right one under **Settings**.
- Only use it on a computer that is yours. Anyone using your Chrome profile would get the codes filled in too.

## Privacy

Your mail is read only while a code box is waiting on a site you turned on. Nothing is sent anywhere except the code, which goes into that box. There is no server and no tracking. Used codes are remembered for an hour, in memory only, so an old one is not filled twice.

## Tests

```
npm install
npx playwright install chromium
npm test
```

## License

[MIT](LICENSE)
