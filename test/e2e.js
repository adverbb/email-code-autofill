// Runs the extension in Chromium against imitation Gmail, Outlook and login pages.
// Usage: node e2e.js A | node e2e.js B   (see package.json; needs openssl)
process.chdir(__dirname);
const G=process.argv[2];
{
  const fs=require('fs'),b='build-'+G;
  fs.rmSync(b,{recursive:true,force:true});fs.cpSync('../extension',b,{recursive:true});
  // Chrome's permission prompt can't be clicked by a script, so the test copy gets access up front.
  const m=JSON.parse(fs.readFileSync(b+'/manifest.json'));m.host_permissions=['https://*/*'];fs.writeFileSync(b+'/manifest.json',JSON.stringify(m));
  require('child_process').execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${b}/k.pem -out ${b}/c.pem -days 2 -subj /CN=test`,{stdio:'ignore'});
}
const {chromium}=require('playwright');const https=require('https'),fs=require('fs'),path=require('path'),assert=require('assert');
const PORT={A:8443,B:8444,C:8445,D:8446,E:8447,F:8448}[G];let signedOut=false,feed=[],feedMode='ok',outlook='';const hits=[];
let prints=0,spam=[],status=200,skew=0,moved=[];const ids=new Map();const idOf=m=>{if(!ids.has(m))ids.set(m,(0x1a2b00000000+ids.size).toString(16));return ids.get(m)};
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const pages={
 '/single':'<p>We sent a code to your email</p><form onsubmit="event.preventDefault();window.sent=c.value"><label>Verification Code <input id=c></label><label><input type=checkbox>Remember me</label><button>Verify</button></form>',
 '/split':'<p>Enter code</p>'+'<input maxlength=1 class=d>'.repeat(6),
 '/spa':'<div id=r><input name=username><input type=password name=password></div><script>setTimeout(()=>r.innerHTML="<p>Enter the code we sent to your email</p><input name=credential id=c placeholder=Code>",1500)</script>',
 '/campus':'<h1>Multi-factor login required</h1><p>A One Time Passcode (OTP) was delivered to the alternate email address you provided.</p><p>Please enter the OTP. (Note: It may take 1 to 2 minutes for delivery)</p><form onsubmit="event.preventDefault();window.sent=c.value"><label for=u>Username</label><input id=u name=Ecom_User_ID readonly value="me@my.school.test"><label for=c>2nd Factor / One Time Passcode</label><input id=c type=password name=nffc autocomplete=off><button type=button aria-label="Show">👁</button><a href="#opt">One Time Passcode(OTP) Options</a><label><input type=checkbox id=rem>Remember this device?</label><button type=button onclick="window.cancelled=1">Cancel</button><button>Login</button></form>',
 '/sms':'<p>We sent a text message to your phone ending 42</p><input name=otp id=c>',
 '/links':'<p>We emailed you a code</p><input name=otp id=c><a href="#" onclick="window.sent=c.value">Continue</a>',
 '/eight':'<p>Enter code</p>'+'<input maxlength=1 class=d>'.repeat(8),
 '/plain':'<p>Checkout</p><input name=zipcode><input name=promoCode><input name=email><input name=q placeholder="Search course code">'};
const srv=https.createServer({key:fs.readFileSync('build-'+G+'/k.pem'),cert:fs.readFileSync('build-'+G+'/c.pem')},(q,s)=>{const h=q.headers.host;s.sendDate=false;s.setHeader('Date',new Date(Date.now()+skew).toUTCString());hits.push(h+q.url);
 if(h.startsWith('mail.google')&&q.url.includes('feed/atom')){
  if(feedMode==='401'){s.writeHead(401,{'WWW-Authenticate':'Basic realm="New mail feed"'});return s.end('no')}
  if(status!==200){s.writeHead(status);return s.end('')}
  const n=+q.url.match(/u\/(\d)/)[1],who=['me@gmail.test','other@gmail.test'][n]||'me@gmail.test';
  return s.end('<?xml version="1.0"?><feed><title>Gmail - Inbox for '+who+'</title>'+(q.url.includes('/spam')?spam:q.url.includes('Eall')?[...moved,...feed]:n===1?[]:feed).map(e=>{const l=e.msgs?e.msgs[0]:e,z=e.msgs?e.msgs.at(-1):e;return `<entry><title>${esc(l.t)}</title><summary>${esc(l.s)}</summary><link rel="alternate" href="http://mail.google.com/mail/u/0?account_id=x&amp;message_id=${idOf(z)}&amp;view=conv&amp;extsrc=atom"/><modified>${z.d}</modified><issued>${z.d}</issued><author><name>School</name><email>no-reply@school.test</email></author></entry>`}).join('')+'</feed>')}
 if(h.startsWith('mail.google')&&q.url.includes('view=pt')){prints++;const id=q.url.match(/th=([0-9a-f]+)/)[1];const e=(q.url.includes('search=spam')?spam:[...moved,...feed]).find(e=>idOf(e.msgs?e.msgs.at(-1):e)===id);let prev='';
  return s.end('<title>Gmail - x</title>'+(e.msgs||[e]).map(m=>{const b=m.s===prev?'[Quoted text hidden]':esc(m.s);prev=m.s;return `<table><tr><td>School &lt;no-reply@school.test&gt;</td><td>Sun, Dec 27, 2026 at 1:3${1} AM</td></tr><tr><td>${b}</td></tr></table>`}).join(''))}
 if(h.startsWith('mail.google')&&signedOut){s.writeHead(302,{location:'https://accounts.google.com/x'});return s.end()}
 s.setHeader('content-type','text/html');
 if(/^(mail\.(google|yahoo|aol|proton)|outlook|www\.icloud)/.test(h))return s.end(outlook);
 s.end('<!doctype html><body>'+(pages[q.url]||'home'))}).listen(PORT);
(async()=>{
 const ext=path.resolve('build-'+G);
 const ctx=await chromium.launchPersistentContext(fs.mkdtempSync('/tmp/p'),{channel:'chromium',headless:true,ignoreHTTPSErrors:true,args:['--no-proxy-server','--ignore-certificate-errors','--host-resolver-rules=MAP *:443 127.0.0.1:'+PORT,'--disable-extensions-except='+ext,'--load-extension='+ext]});
 const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
 const set=o=>sw.evaluate(o=>chrome.storage.local.set(o),o);
 const mail=(t,s,ago=0)=>({t,s,d:new Date(Date.now()+skew-ago).toISOString()});
 const ok=n=>console.log('PASS',n);
 const val=(p,v,sel='#c')=>p.waitForFunction(([s,v])=>document.querySelector(s)?.value===v,[sel,v],{timeout:12000});
 const p=await ctx.newPage();
 if(G==='A'){
 await p.goto('https://school.test/single');await p.waitForTimeout(1500);
 assert(!hits.some(h=>h.includes('mail.google')));ok('off site does nothing');
 await set({autoSubmit:false,inbox:{kind:'gmail',account:0},sites:{'https://school.test':{sender:''}}});
 feed=[mail('Your verification code','Your code is 999999',20*60000)];
 await p.waitForTimeout(4000);assert.equal(await p.inputValue('#c'),'');await p.screenshot({path:'build-'+G+'/busy.png'});ok('20-minute-old code ignored');
 const t0=Date.now();feed.unshift(mail('School sign-in','Hi & welcome, your verification code is 482913. Expires soon'));
 await val(p,'482913');console.log('ms from email arriving to filled:',Date.now()-t0);assert.equal(await p.evaluate(()=>window.sent),undefined);ok('fills when mail arrives, already-open page, no auto submit');
 assert(!ctx.pages().some(x=>x.url().includes('mail.google')));ok('no Gmail tab opened');
 await p.waitForTimeout(500);await p.reload();await p.waitForTimeout(4500);assert.equal(await p.inputValue('#c'),'');ok('used code not refilled');
 await set({autoSubmit:true});feed.unshift(mail('Code','Your code is 222333'));await val(p,'222333');await p.waitForFunction(()=>window.sent==='222333');ok('auto submit option');
 feed.unshift(mail('Code','Your code is 345678'));await p.goto('https://school.test/split');await p.waitForFunction(()=>[...document.querySelectorAll('.d')].map(x=>x.value).join('')==='345678');ok('six split boxes');
 await p.waitForTimeout(400);feed.unshift(mail('Code','Your code is 456789'));await p.goto('https://school.test/spa');await val(p,'456789');ok('single-page login, code box appears later');
 let n=hits.length;await p.goto('https://school.test/plain');await p.waitForTimeout(2500);assert(!hits.slice(n).some(h=>h.includes('mail.')));ok('zip/promo/search boxes ignored');
 }else if(G==='D'){
 // The school's own case: every login adds an email to one conversation.
 await set({inbox:{kind:'gmail',account:0},sites:{'https://school.test':{sender:''}}});
 const otp=c=>mail('CampusID OTP','Here is your one-time use passcode for your Student CampusID: '+c);
 const login=async(code,n)=>{await p.goto('https://school.test/campus');await p.waitForTimeout(1500);assert.equal(await p.inputValue('#c'),'',n+': filled something before the email came');
  thread.msgs=[...thread.msgs,otp(code)];feed=[thread];const t=Date.now();await p.waitForFunction(()=>window.sent,null,{timeout:9000});
  assert.equal(await p.evaluate(()=>window.sent),code);assert(!await p.evaluate(()=>window.cancelled));ok(`${n} (${Date.now()-t} ms, Login pressed, Cancel not)`);await p.waitForTimeout(500)};
 const thread={msgs:[]};
 await login('411111','1st login');await login('237000','2nd login, new code in same conversation');await login('237000','3rd login, same code sent again');await sw.evaluate(()=>chrome.storage.session.remove('presses')); // as if some minutes passed
 await login('590123','4th login, another new code');
 // Fresh install with an old conversation: must wait for the new email.
 await sw.evaluate(()=>chrome.storage.session.clear());thread.msgs=[{...otp('411111'),d:new Date(Date.now()-3*60000).toISOString()}];feed=[thread];await login('777888','fresh install, old code in conversation');
 // Slow delivery, past the first minute
 const n=prints;await p.goto('https://school.test/campus');await p.waitForTimeout(13500);await p.screenshot({path:'build-'+G+'/wait.png'});thread.msgs=[...thread.msgs,otp('606060')];await p.waitForFunction(()=>window.sent==='606060',null,{timeout:9000});ok('email 14 seconds late; emails opened: '+(prints-n));
 }else if(G==='E'){
 await set({inbox:{kind:'gmail',account:0},sites:{'https://school.test':{sender:''}}});
 const otp=c=>mail('OTP','Your one-time passcode: '+c);
 const sentIs=v=>p.waitForFunction(v=>window.sent===v,v,{timeout:12000});
 await p.goto('https://school.test/campus');spam=[otp('313131')];await sentIs('313131');ok('code in spam is found');spam=[];
 await p.goto('https://school.test/links');feed=[otp('424242')];await sentIs('424242');ok('Continue that is a link is pressed');
 let n=hits.length;await p.goto('https://school.test/sms');await p.waitForTimeout(1500);assert(!hits.slice(n).some(h=>h.includes('mail.')));ok('text-message code page is left alone');
 await p.goto('https://school.test/campus');await p.waitForTimeout(300);feed=[otp('535353')];await sentIs('535353');
 await p.goto('https://school.test/campus');await p.waitForTimeout(300);feed=[otp('646464')];await val(p,'646464');await p.waitForTimeout(600);assert.equal(await p.evaluate(()=>window.sent),undefined);ok('after 3 presses it fills but stops pressing');
 await sw.evaluate(()=>chrome.storage.session.clear());
 // Gmail hiccups must not open a tab
 feed=[];
 await p.goto('https://school.test/campus');await p.waitForTimeout(300);status=500;await p.waitForTimeout(1500);status=200;feed=[otp('757575')];await sentIs('757575');assert(!ctx.pages().some(x=>x.url().includes('mail.google')));ok('short Gmail error: no tab opened');
 // The person opened the email themselves, so it is no longer unread
 feed=[];const t=new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
 outlook=`<div data-message-id="#msg-f:1"><span email="no-reply@school.test">School</span><span class=g3>${t} (0 minutes ago)</span><div>Your one-time passcode: 868686</div></div>`;
 await p.goto('https://school.test/campus');const g=await ctx.newPage();await g.goto('https://mail.google.com/mail/u/0/#inbox/x');await p.bringToFront();await sentIs('868686');ok('email already opened in a Gmail tab');await g.close();
 // A code page left in a background tab must not take the code
 await sw.evaluate(()=>chrome.storage.session.clear());
 await p.goto('https://school.test/campus');
 // Runs in the extension's own world on the page, where document.hidden is what its script sees.
 const hide=h=>sw.evaluate(async h=>{const [t]=await chrome.tabs.query({url:'https://school.test/campus'});await chrome.scripting.executeScript({target:{tabId:t.id},args:[h],func:h=>{Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}})},h);
 await hide(true);await p.waitForTimeout(1200);feed=[otp('979797')];await p.waitForTimeout(2000);assert.equal(await p.inputValue('#c'),'');ok('hidden code page waits');
 await hide(false);await sentIs('979797');ok('and fills once shown');
 const id=sw.url().split('/')[2];const pop=await ctx.newPage();await pop.goto(`chrome-extension://${id}/popup.html`);await pop.click('summary');await pop.waitForTimeout(900);
 await pop.setViewportSize({width:320,height:300});
 const names=await pop.$$eval('#account option',o=>o.map(x=>x.textContent));assert.deepEqual(names,['me@gmail.test','other@gmail.test']);ok('settings list the real Gmail addresses');
 }else if(G==='F'){
 const otp=(c,ago)=>mail('OTP','Your one-time passcode: '+c,ago);
 const sentIs=v=>p.waitForFunction(v=>window.sent===v,v,{timeout:12000});
 const fresh=async()=>{feed=[];moved=[];spam=[];await sw.evaluate(()=>chrome.storage.session.clear());await p.goto('https://school.test/campus');await p.waitForTimeout(900)};
 await set({inbox:{kind:'gmail',account:0},sites:{'https://school.test':{sender:''}}});
 for(const [name,ms,code] of [['2.5 minutes fast',-147e3,'141414'],['8 minutes slow',480e3,'252525'],['a day fast',-864e5,'363636']]){
  skew=ms;await fresh();feed=[otp('999000',5*60000)];await p.waitForTimeout(900);assert.equal(await p.inputValue('#c'),'',name+': took an old code');
  feed=[otp(code),...feed];await sentIs(code);ok('Gmail, computer clock '+name);
 }
 skew=0;await fresh();moved=[otp('474747')];await sentIs('474747');ok('email a filter moved out of the inbox');
 const list=(c,ms)=>`<ul><li><span>School</span><span>Your code is ${c}</span><span>${new Date(Date.now()+ms).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</span></li></ul>`;
 for(const [name,ms,code] of [['5 minutes fast',-300e3,'585858'],['8 minutes slow',480e3,'696969']]){
  skew=ms;await sw.evaluate(()=>chrome.storage.session.clear());await set({inbox:{kind:'gmail',account:0}});await fresh(); // teaches it the new clock
  await set({inbox:{kind:'yahoo'}});outlook=list(code,ms);await p.goto('https://school.test/campus');await sentIs(code);ok('inbox read from a tab, computer clock '+name);
 }
 }else if(G==='C'){
 await set({autoSubmit:false,inbox:{kind:'gmail',account:0},sites:{'https://school.test':{sender:''}}});
 // A Gmail tab that never answers, like one Chrome has frozen in the background.
 outlook='<title>stuck</title><script>setTimeout(()=>{for(;;);},300)</script>';
 const g=await ctx.newPage();await g.goto('https://mail.google.com/mail/u/0/').catch(()=>{});await p.bringToFront();await p.waitForTimeout(800);
 feed=[mail('CampusID OTP','Here is your one-time use passcode for your Student CampusID: 246810')];
 await p.goto('https://school.test/single');
 await val(p,'246810').then(()=>ok('stuck Gmail tab does not hold up the code'),()=>console.log('FAIL stuck Gmail tab holds up the code'));
 feed.unshift(mail('Code','Your code is 135791'));await p.goto('https://school.test/eight');await p.waitForTimeout(1500);await p.screenshot({path:'build-'+G+'/copy.png'});
 console.log('done');process.exit(0);
 }else{
 await set({inbox:{kind:'gmail',account:0},sites:{'https://school.test':{sender:''}}});await p.waitForTimeout(300);
 // Gmail feed refused -> background tab
 feedMode='401';const now=new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
 outlook=`<table><tr class=zA><td><span email="no-reply@school.test">School</span></td><td>Verification code - Your code is 567890</td><td><span title="x"><span>${now}</span></span></td></tr><tr class=zA><td>Bank</td><td>Your code is 111222</td><td><span>Dec 20</span></td></tr></table>`;
 await p.goto('https://school.test/single');await val(p,'567890');ok('feed refused: falls back to background Gmail tab');
 await p.waitForTimeout(500);assert(!ctx.pages().some(x=>x.url().includes('mail.google')));ok('opened tab is closed after filling');
 signedOut=true;await p.goto('https://school.test/single');await p.waitForTimeout(18000);assert.equal(ctx.pages().filter(x=>x.url().includes('accounts.google')).length,1);ok('signed out: one tab only, no repeat tabs');
 await set({inbox:{kind:'outlook'}});
 outlook=`<div role=listbox><div role=option><span title="no-reply@school.test">School</span><span>Verification code</span><span>${now}</span><span>Your code is 678901</span></div></div>`;
 await p.waitForTimeout(400);await p.goto('https://school.test/single');await val(p,'678901');ok('Outlook-style list in background tab');
 const old='<div class=x><div>Bank</div><div>Your code is 999111</div><div>Dec 20</div></div>';
 for(const [kind,code,html] of [['yahoo','121212',c=>`<ul><li><a data-test-id="message-list-item"><span>School</span><span>Your code is ${c}</span><span>${now}</span></a></li><li>Bank Your code is 999111 <span>Dec 20</span></li></ul>`],
  ['icloud','232323',c=>`<iframe srcdoc='<div>${old}<div class=x><div>School</div><div>Your code is ${c}</div><div>${now}</div></div>${old}</div>'></iframe>`],
  ['aol','343434',c=>`<div>${old}<div class=x><div>School</div><div>Your code is ${c}</div><div>${now}</div></div>${old}</div>`],
  ['proton','454545',c=>`<div>${old}<div data-shortcut-target="item-container"><span>School</span><span>Your code is ${c}</span><time>${now}</time></div>${old}</div>`]]){
  await set({inbox:{kind}});await sw.evaluate(()=>chrome.storage.session.remove('presses'));outlook=html(code);await p.waitForTimeout(300);await p.goto('https://school.test/single');await val(p,code);ok('imitation '+kind+' inbox');await p.waitForTimeout(300);
 }
 // popup
 const id=sw.url().split('/')[2];const errs=[];await p.bringToFront();
 const show=async(f,tabUrl)=>{const pop=await ctx.newPage();pop.on('pageerror',e=>errs.push(e.message));await pop.addInitScript(u=>{const q=chrome.tabs.query;chrome.tabs.query=async()=>[{id:1,url:u}]},tabUrl);await pop.setViewportSize({width:320,height:f==='on'?640:400});await pop.goto(`chrome-extension://${id}/popup.html`);await pop.waitForTimeout(900);return pop};
 let pop=await show('off','https://new.test/login');assert(await pop.isVisible('#on'));await pop.screenshot({path:'build-'+G+'/off.png'});await pop.click('#on');await pop.waitForTimeout(500);assert.match(await pop.textContent('#title'),/^On for new.test/);ok('popup: one click turns a site on');
 const reg=await sw.evaluate(()=>chrome.scripting.getRegisteredContentScripts());assert(reg.some(r=>r.id==='https://new.test'));
 await pop.click('summary');await pop.click('#test');await pop.waitForTimeout(1500);console.log('inbox check says:',await pop.textContent('#status'));await pop.setViewportSize({width:320,height:640});await pop.screenshot({path:'build-'+G+'/on.png'});
 pop=await show('none','chrome://newtab/');assert(!await pop.isVisible('#on'));await pop.screenshot({path:'build-'+G+'/none.png'});assert.deepEqual(errs,[]);ok('popup: no script errors');
 }
 await ctx.close();srv.close();
})().catch(e=>{console.error('FAIL',e);process.exit(1)});
