import {createRequire} from 'node:module'; const {chromium}=createRequire('/opt/npm-tools/node_modules/')('playwright');
const b=await chromium.launch(); const url='file://'+process.cwd()+'/index.html';
for(const [n,o] of [['d',{viewport:{width:1280,height:860}}],['m',{viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true}],['k',{viewport:{width:390,height:844},colorScheme:'dark',isMobile:true}]]){
 const p=await (await b.newContext(o)).newPage(); p.on('pageerror',e=>console.log('ERR',n,e.message)); await p.route(/^https?:/,r=>r.abort());
 await p.goto(url); await p.waitForTimeout(700);
 for(const h of ['plan','costs','labs','lab/network','lab/data','practice','learn/events/3','lab/pipeline','learn/login/4','practice/p-nat']){ await p.evaluate(h=>{location.hash='#/'+h},h); await p.waitForTimeout(h.startsWith('learn')?2600:500);
  const w=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,document.querySelector('#app').className]); if(w[0]>0) console.log(n,h,'overflow',w);
  await p.screenshot({path:`shots/${n}-${h.replace(/\//g,'_')}.png`}); 
  if(n==='m'&&['plan','costs','lab/network'].includes(h)) await p.screenshot({path:`shots/${n}-${h.replace(/\//g,'_')}-full.png`,fullPage:true}); }
 // back button lesson next -> lab, tick
 await p.evaluate(()=>{location.hash='#/learn/iam/6'}); await p.waitForTimeout(600); await p.click('#nextBtn'); await p.waitForTimeout(400); console.log(n,await p.evaluate(()=>location.hash)); await p.click('.tick >> nth=0'); console.log(await p.evaluate(()=>document.querySelector('.lab-step').className)); await p.reload(); await p.waitForTimeout(400); console.log(await p.evaluate(()=>document.querySelector('.lab-step').className));
}
await b.close();
