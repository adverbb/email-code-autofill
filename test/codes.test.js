const {test}=require('node:test');const a=require('node:assert');
const {extractCode:x,pickCode}=require('../extension/codes.js');
const yes=[['CampusID OTP . Here is your one-time use passcode for your Student CampusID: 246810','246810'],['Here is your one-time use passcode for your Student ID: 246810','246810'],['Your verification code is 482913. It expires in 10 minutes.','482913'],['Your code: 482 913','482913'],['G-482913 is your Google verification code','482913'],
['Use 77120 as your one-time passcode','77120'],['Security code Please use the following code to sign in: 90210457','90210457'],['Your access code K7Q2M9 expires soon','K7Q2M9'],
['2026 Spring login: your passcode is 2026','2026'],['Verify your identity Call 661-555-0199 for help. Your verification code is 118822','118822'],
['One-time verification code You are receiving this email because a request was made for a one-time code that can be used for authentication. Please enter the following code for verification: 334455','334455'],
['Portal 550123 Verification code','550123'],['Here is your code 123456. Copyright 2026 College, 26455 Rockwell Canyon Rd','123456']];
for(const [t,c] of yes)test('finds '+c+' in '+t.slice(0,30),()=>a.equal(x(t)?.code,c));
for(const t of ['Your student ID: 4829131 is active. Use your PIN to sign in','Lunch at 1200 tomorrow?','Order #482913 shipped, use promo code at checkout','Spring 2026 code of conduct','Your code of conduct meeting is 12/27/2026 at 10:30','Card ending in 4829: verify your purchase of $1200.50','Verify your account by calling 661-555-0199'])test('ignores: '+t,()=>a.equal(x(t),null));
const m=(c,time,s='school')=>({text:'Your code is '+c,sender:s,time});
test('newest wins',()=>a.equal(pickCode([m('111111',5),m('222222',9)],{since:0}).code,'222222'));
test('old, used and wrong-sender skipped',()=>a.equal(pickCode([m('111111',5),m('222222',9),m('333333',1),m('444444',10,'bank')],{since:3,used:['222222'],sender:'School'}).code,'111111'));
