# Email Code Autofill

Some sites email you a sign-in code every single time. This Chrome extension gets the code from your inbox, types it in, and presses the button for you.

![The extension's popup, turned off and on, and the note it shows on a sign-in page](docs/screenshot.png)

- **One click to set up.** Turn it on once for each site.
- **Fast.** It looks for the code more than twice a second at first, and does nothing on sites you haven't turned on.
- **Private.** There is no server and no tracking. Your mail never leaves your browser.
- **No Gmail tab needed.** It uses the Gmail sign-in you already have in Chrome.

> **Early version.** It works with Gmail on a real sign-in page. Outlook, Yahoo, iCloud, AOL and Proton have only been tested on imitation inboxes, so reports are welcome.

## Install

Works in Chrome, and should work in other Chromium browsers such as Edge and Brave.

1. On this page, click **Code**, then **Download ZIP**.
2. Unzip it and move the folder somewhere permanent. Chrome runs the extension from there.
3. Open `chrome://extensions` and turn on **Developer mode**.
4. Click **Load unpacked** and choose the **`extension`** folder inside. Choose the folder, not the zip.
5. Click the puzzle icon in the toolbar and pin **Email Code Autofill**.

## Email services

| Service | How the code is read |
| --- | --- |
| Gmail, personal or school | In the background, with no tab |
| Outlook, Outlook.com, Hotmail, Yahoo, iCloud, AOL, Proton | In a background tab that opens and then closes |
| Another webmail site | The same way, from the address you enter |

Stay signed in to your email in the same browser.

## Turn it on for a site

1. Sign in to the site until it asks for the code.
2. Click the extension's icon and pick where your codes arrive.
3. Click **Turn on for this site**, then **Allow**.

Next time, the code fills in by itself. To type the code in but press the button yourself, change it under **Settings**.

## What it handles

| Situation | What happens |
| --- | --- |
| Gmail groups many code emails together | It takes the newest one |
| The site sends the same code twice | It is accepted again |
| The code lands in Gmail's Promotions, Social or Updates | Found like any other |
| A Gmail filter moves it out of the inbox | Found within a few seconds |
| The computer's clock is wrong | It goes by the mail server's clock |
| The code goes to Gmail's spam folder | Spam is checked after a few seconds |
| The email is slow | It keeps looking for 5 minutes |
| You opened the email yourself | Found if it is showing in a Gmail tab |
| Several Google accounts | Choose the address under **Settings** |
| One box per digit | Each box is filled |
| The page will not take the code | It shows the code with a **Copy** button |
| Codes keep being refused | It stops pressing the button after 3 quick tries |
| The code goes to your phone or an app | It stays out of the way |
| You are offline or signed out | It says so |

It also knows common wording for codes in several languages, including Spanish, French, German and Chinese.

## What it can't do

- **Junk folders outside Gmail:** it can only look in Gmail's spam folder.
- **Sign-in links:** it only handles codes, not "click this link to sign in" emails.
- **Texts and authenticator apps:** it only reads email.
- **Code boxes embedded from another site:** these are not filled.
- **Firefox:** not supported. For Safari, iPhone and iPad, see below.

## Safari, iPhone and iPad

You may not need an extension there. Since iOS 17 and macOS Sonoma, Safari can fill in codes that arrive in Apple's **Mail** app. Add your email account to Mail and try that first.

This extension has not been tested in Safari. On a Mac you can [load the `extension` folder as a temporary extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension), but Safari removes it after 24 hours or when you quit. A lasting version, or one for iPhone and iPad, has to be packaged as an Apple app.

## Privacy and safety

It reads mail only while a code box is waiting on a site you turned on, or when you check the connection in Settings. See [PRIVACY.md](PRIVACY.md).

**Use it only on your own computer.** An emailed code is a second check that it's really you. With this extension, anyone who can use your Chrome profile gets that code filled in too.

Check that your school or employer allows tools like this.

## Troubleshooting

- **It keeps saying "Getting the code from your email":** open **Settings** and click **Check my inbox connection**. With several Google accounts, check that the right address is chosen.
- **Nothing appears on the code page:** click the icon. If it offers **Turn on for this site**, the page is at a new address and needs turning on once.
- **It stopped after you moved the folder:** load the folder again from its new place.

Still stuck? [Open an issue](../../issues/new/choose). Leave out your codes, address and password.

## How it works

| File | Job |
| --- | --- |
| `content.js` | Finds the code box on sites you turned on, and fills it |
| `background.js` | Decides which site may ask for a code, and reads the inbox |
| `gmail.js` | Finds new mail in Gmail's feed and opens the newest message in it |
| `codes.js` | Picks the code out of the text |
| `clock.js` | Corrects for a computer clock that is wrong |
| `providers.js` | The email services and their addresses |
| `popup.*` | The window behind the toolbar icon |

Gmail's feed is documented by Google [for Workspace accounts](https://developers.google.com/workspace/gmail/gmail_inbox_feed). It also worked with a personal account when we tried it. The page used to open a message is not documented, so Google could change either one.

See [CONTRIBUTING.md](CONTRIBUTING.md) to run the tests.

## License

[MIT](LICENSE). Not affiliated with Google, Microsoft or Apple.
