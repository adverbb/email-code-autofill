// The email services in the popup's list. `home` is opened when no tab with that inbox is open.
(function (root) {
  const LIST = {
    gmail: { name: 'Gmail', home: 'https://mail.google.com/mail/', origins: ['https://mail.google.com/*'] },
    outlook: {
      name: 'Outlook (school or work)',
      home: 'https://outlook.office.com/mail/',
      origins: ['https://outlook.office.com/*', 'https://outlook.office365.com/*', 'https://outlook.cloud.microsoft/*', 'https://outlook.live.com/*'],
    },
    outlookPersonal: { name: 'Outlook.com or Hotmail', home: 'https://outlook.live.com/mail/', origins: ['https://outlook.live.com/*'] },
    yahoo: { name: 'Yahoo Mail', home: 'https://mail.yahoo.com/', origins: ['https://mail.yahoo.com/*'] },
    icloud: { name: 'iCloud Mail', home: 'https://www.icloud.com/mail/', origins: ['https://www.icloud.com/*'] },
    aol: { name: 'AOL Mail', home: 'https://mail.aol.com/', origins: ['https://mail.aol.com/*'] },
    proton: { name: 'Proton Mail', home: 'https://mail.proton.me/', origins: ['https://mail.proton.me/*'] },
    other: { name: 'Another webmail site' },
  };

  // What Chrome must allow for this inbox.
  const originsFor = (inbox) => LIST[inbox.kind].origins || [new URL(inbox.url).origin + '/*'];
  const homeFor = (inbox) =>
    inbox.kind === 'other' ? inbox.url : inbox.kind === 'gmail' ? `${LIST.gmail.home}u/${inbox.account || 0}/` : LIST[inbox.kind].home;
  // Tabs that show this inbox. For Gmail, only the chosen account's.
  const tabsFor = (inbox) => (inbox.kind === 'gmail' ? [homeFor(inbox) + '*'] : originsFor(inbox));

  root.Providers = { LIST, originsFor, homeFor, tabsFor };
})(globalThis);
