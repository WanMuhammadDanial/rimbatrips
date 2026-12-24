// layout only: every step and option, desktop
import {createRequire} from 'node:module'; import {readFileSync} from 'node:fs';
const {chromium}=createRequire('/opt/npm-tools/node_modules/')('playwright'); const src=readFileSync(process.argv[2],'utf8'); const lay=src.match(/const layout = (p => p\.evaluate\([\s\S]*?\n\}\));/)[1]; const layout=eval(lay);
const b=await chromium.launch(), only=process.argv[3]?.split(',');
const mk=async()=>{const p=await (await b.newContext({viewport:{width:1440,height:860}})).newPage(); await p.route(/^https?:/,r=>r.abort()); p.on('pageerror',e=>console.log('ERR',e.message)); await p.goto('file:///root/aws/index.html#/learn/account/1'.replace('/root',process.env.HOME)); return p;};
const p0=await mk(); const {L,X}=await p0.evaluate(()=>({L:COURSE.lessons.map(l=>[l.id,l.steps.length]),X:COURSE.practice.map(l=>[l.id,l.options.length])}));
const jobs=[...L.map(x=>['l',...x]),...X.map(x=>['x',...x])].filter(j=>!only||only.includes(j[1]));
const quiet=async p=>{await p.waitForTimeout(40);await p.waitForFunction(()=>{const s=window.vx.stage;return !s.camTw&&![...s.ents.values(),...s.links.values()].some(x=>x.tw)},null,{timeout:20000,polling:50});await p.waitForTimeout(500)};
await Promise.all([0,1].map(async()=>{const p=await mk(); for(let j;(j=jobs.shift());){const [t,id,n]=j; if(t==='l') for(let i=1;i<=n;i++){await p.evaluate(h=>{location.hash=h},`#/learn/${id}/${i}`);await quiet(p);await p.screenshot({path:`shots/${id}-${i}.png`});for(const m of await layout(p))console.log(id,i,m)}
 else {await p.evaluate(h=>{location.hash=h},`#/practice/${id}`);await quiet(p);for(let i=0;i<n;i++){await p.click(`.opt[data-i="${i}"]`);await quiet(p);await p.screenshot({path:`shots/${id}-${i+1}.png`});for(const m of await layout(p))console.log(id,'opt',i+1,m)}}}}));
await b.close(); console.log('done');
