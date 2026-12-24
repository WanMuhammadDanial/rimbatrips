/* ===== AWS course additions: plan, labs, costs (inside the engine's scope) ===== */
const MODS=window.MODULES, PH=[['Foundations','Weeks 1 to 3','Get in safely, control access, put a site online.'],['Serverless full stack','Weeks 4 to 7','A complete product that costs nothing while it sleeps.'],['Enterprise building blocks','Weeks 8 to 11','Networks, servers, SQL and containers: what most companies already run.'],['Working like an enterprise','Weeks 12 to 16','Code instead of clicks, alarms instead of luck, and your final project.']];
const KIND={free:['$0','Free'],credit:['$','Uses credits'],paid:['$$','Paid']}, CK={free:'always free or no charge',credit:'billed, your credits pay',paid:'paid, optional'};
const kb=(k,t)=>`<span class="k k-${k}">${esc(t||KIND[k][1])}</span>`;
progress.lab=progress.lab||{};
const labOf=id=>progress.lab[id]||(progress.lab[id]={}), needs=m=>m.steps.map((s,i)=>i).filter(i=>!m.steps[i].paid), labDone=m=>{const l=progress.lab[m.id]||{};return needs(m).every(i=>l[i]);};
const cmdHTML=c=>`<div class="cmd"><button type="button" class="copy">Copy</button><pre tabindex="0"><code>${c.split('\n').map(l=>/^\s*(#(?!!)|\/\/)/.test(l)?`<span class="c">${esc(l)}</span>`:esc(l)).join('\n')}</code></pre></div>`;
const REAL=/Route 53|WAF|certification/i;
const paidHTML=p=>`<div class="paidbox"><h4>PAID TOOL: ${esc(p.tool)}. ${REAL.test(p.tool)?'This is your own money.':'Your Free plan credits can cover it.'}</h4><dl><dt>Rough cost</dt><dd><strong>${md(p.cost)}</strong></dd><dt>What it is for</dt><dd>${md(p.what)}</dd><dt>Free instead</dt><dd>${md(p.skip)}</dd></dl></div>`;
function docMode(on){ $('#app').classList.toggle('doc-mode',on); if(on){ stage.show({entities:{}},{instant:true}); renderChips([],{}); state.ex=null; } }
function showDoc(tab,markup){ state.tab=tab; docMode(true); const d=$('#doc'); d.innerHTML=`<div class="doc">${markup}</div>`; d.scrollTop=0; scrollTo(0,0); renderSide();
  d.querySelectorAll('.copy').forEach(b=>b.onclick=async()=>{ try{ await navigator.clipboard.writeText(b.parentElement.querySelector('code').textContent); b.textContent='Copied'; }catch(e){ const r=document.createRange(); r.selectNodeContents(b.parentElement.querySelector('code')); const s=getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent='Selected: now copy'; } setTimeout(()=>b.textContent='Copy',1800); }); }
const box=(m,kind,name,sub)=>`<a class="${kind}" href="#/lab/${m}">${name}<small>${sub}</small></a>`;
function openPlan(){
  const hrs=MODS.reduce((a,m)=>a+m.hours,0), last=store.get(KEY+':last',null), l=last&&COURSE.lessons.find(x=>x.id===last.id);
  showDoc('plan',`<h1>From first login to enterprise fullstack on AWS</h1>
  <p class="lead">You build one product, the booking site of a made-up tour company called RimbaTrips, and grow it the way a real company would. Each week: watch an animated lesson, build it in a lab, then delete what costs money.</p>
  <div class="row"><a class="btn primary" style="flex:none" href="#/learn/${l?l.id+'/'+(last.step+1):'account/1'}">${l?'Continue: '+esc(l.title):'Start lesson 1'}</a><a class="btn" href="#/costs">What will it cost me?</a></div>
  <div class="facts"><div><b>16 weeks</b><span>5 to 6 hours a week</span></div><div><b>13 labs</b><span>${MODS.reduce((a,m)=>a+m.steps.length,0)} steps, about ${hrs} hours</span></div><div><b>$0</b><span>out of pocket on the Free plan</span></div><div><b>$1 to $5</b><span>of your free credits, if you clean up</span></div></div>
  <h2>What you will have built by week 16</h2>
  <div class="row" style="margin:0 0 4px">${kb('free','Always free')}${kb('credit','Billed, credits pay')}${kb('paid','Paid, optional')}</div>
  <div class="sys"><div class="lay">${box('web','free','CloudFront','fast copies, week 3')}${box('web','paid','Your own domain','optional, week 3')}</div><div class="dn">↓</div>
   <div class="lay">${box('web','credit','S3','Angular files, week 3')}${box('api','credit','API Gateway','the door, week 4')}${box('login','free','Cognito','login, week 6')}</div><div class="dn">↓</div>
   <div class="two"><div class="vpc" style="border-style:solid"><div class="cap">New parts: serverless</div><div class="lay">${box('api','free','Lambda','code, week 4')}${box('data','free','DynamoDB','bookings, week 5')}${box('events','free','SQS + SNS','later work, week 7')}</div></div>
   <div class="vpc"><div class="cap">The older system you inherit: private network, week 8</div><div class="lay">${box('servers','credit','Load balancer + EC2','servers, week 9')}${box('servers','credit','RDS','PostgreSQL, week 10')}${box('containers','credit','ECS Fargate','.NET API, week 11')}${box('network','paid','NAT Gateway','optional, week 8')}</div></div></div>
   <div class="base"><div class="cap">Around everything</div><div class="lay">${box('account','free','Budgets','week 1')}${box('iam','free','IAM','permissions, week 2')}${box('pipeline','free','CDK + GitHub','week 12')}${box('operate','free','CloudWatch','alarms, week 14')}${box('enterprise','free','Accounts + recovery','week 15')}</div></div></div>
  <p class="muted" style="font-size:13.5px">Tap a part to open its lab.</p>
  <h2>The route</h2>
  ${PH.map((p,i)=>`<section class="phase"><header><h3>${p[0]}</h3><span>${p[1]}</span></header><p>${p[2]}</p>${MODS.filter(m=>m.phase===i).map(m=>`<div class="unit"><div class="wk">Week ${m.week.replace('-',' to ')}</div><div><h3>${esc(m.title)}</h3><p>${esc(m.short)}</p>${kb(m.cost.kind)} ${m.steps.some(s=>s.paid)?kb('paid','Has a paid option'):''}</div><div class="go"><a class="btn" href="#/learn/${m.id}/1">${progress.done[m.id]?'✓ ':''}Lesson</a><a class="btn" href="#/lab/${m.id}">${labDone(m)?'✓ ':''}Lab</a></div></div>`).join('')}</section>`).join('')}
  <h2>The finished project</h2>
  <p>The whole of RimbaTrips also exists as working code, in <code>rimbatrips.zip</code>. It runs on your own computer for $0, with no AWS account. Unzip it, open a terminal in the folder and run:</p>
  ${cmdHTML("pip install 'moto[server]'     # a pretend AWS, needs Python 3\nnpm install\nnpm run build:web\nnpm run local                   # then open http://localhost:3000")}
  <p>Use it as the answer book: do the lab yourself, then compare. Each lab ends with the files to look at.</p>
  <h2>How to use a week</h2>
  <ul><li><strong>Day 1, 30 minutes:</strong> the animated lesson. Say the recap in your own words.</li><li><strong>Day 2, 2 to 4 hours:</strong> the lab, in one sitting, with the clean-up at the end. Type commands instead of pasting when they are short.</li><li><strong>Day 3, 1 hour:</strong> do it again from memory in the console, or answer the three "ready when" points aloud. Write one page of notes for your future self.</li><li><strong>After weeks 3, 7, 11 and 14:</strong> a practice incident from the Practice tab.</li></ul>
  <h2>What you need</h2>
  <ul><li>JavaScript or TypeScript basics and some Git. Angular appears in the front end, .NET in the containers week.</li><li>A terminal: macOS, Linux or WSL on Windows. AWS CloudShell in the browser works for most labs; week 3 needs Node.js and week 11 needs Docker on your own machine.</li><li>An email address, and a phone for the login codes. Many new accounts need no credit card.</li></ul>
  <h2>What this course does and does not make you</h2>
  <p>Finish it and you can build, deploy, secure and repair a fullstack system on AWS, and follow an enterprise design meeting. What it cannot give you is years of production traffic, large teams and old systems. The game days in weeks 14 to 16 are the nearest free substitute, so do not skip them.</p>`);
}
function openLab(id){
  const m=MODS.find(x=>x.id===id)||MODS[0], i=MODS.indexOf(m), nx=MODS[i+1], st=labOf(m.id); state.lab=m.id; store.set(KEY+':lab',m.id);
  showDoc('labs',`<p class="muted" style="margin:0"><a href="#/labs">Labs</a> / ${i+1} of ${MODS.length}, week ${m.week.replace('-',' to ')}, about ${m.hours} hours</p><h1>${esc(m.title)}</h1><p class="lead">${esc(m.short)}</p>
  <div class="row">${m.tools.map(([n,k])=>kb(k,n+': '+(k==='free'?'free':k==='credit'?'uses credits':'PAID'))).join('')}</div>
  <p><strong>Cost of this lab:</strong> ${md(m.cost.text)}</p>
  <div class="story"><p class="lbl">The situation</p><p>${md(m.scenario)}</p></div>
  <div class="row"><a class="btn" href="#/learn/${m.id}/1">Watch the diagram first</a></div>
  ${m.steps.map((s,k)=>`<section class="lab-step ${st[k]?'is-done':''}" data-k="${k}"><header><span class="num">${k+1}</span><h3>${esc(s.t)}</h3></header>${s.paid?paidHTML(s.paid):''}${s.cmd?cmdHTML(s.cmd):''}<div class="why"><b>Why</b><p>${md(s.why)}</p></div>${s.see?`<div class="see"><b>You should see</b><p>${md(s.see)}</p></div>`:''}<label class="tick"><input type="checkbox" id="t-${m.id}-${k}" ${st[k]?'checked':''}>${s.paid?'Done or read':'Done'}</label></section>`).join('')}
  <section class="clean"><h3>Clean up</h3><p>${md(m.cleanup.text)}</p>${m.cleanup.cmd?cmdHTML(m.cleanup.cmd):''}</section>
  <h2>Compare with the finished project</h2><p>Do the lab first. Then open these files in <code>rimbatrips.zip</code>:</p><ul>${m.code.map(([f,w])=>`<li><code>${esc(f)}</code><br>${md(w)}</li>`).join('')}</ul>
  <h2>How this looks at work</h2><ul>${m.work.map(w=>`<li>${md(w)}</li>`).join('')}</ul>
  <h2>You are ready to go on when you can</h2><ul>${m.ready.map(w=>`<li>${md(w)}</li>`).join('')}</ul>
  <div class="row">${nx?`<a class="btn primary" style="flex:none" href="#/learn/${nx.id}/1">Next: ${esc(nx.title)}</a>`:`<a class="btn primary" style="flex:none" href="#/practice">Practise the incidents</a>`}</div>`);
  $('#doc').querySelectorAll('.tick input').forEach((c,k)=>c.onchange=()=>{ if(c.checked) st[k]=1; else delete st[k]; saveProg(); c.closest('.lab-step').classList.toggle('is-done',c.checked); renderSide(); });
}
function openLabs(){ showDoc('labs',`<h1>Labs</h1><p class="lead">Each step has the command, the reason and what you should see. Tick steps as you go; they are remembered in this browser.</p>${MODS.map((m,i)=>`<div class="unit"><div class="wk">Week ${m.week.replace('-',' to ')}</div><div><h3>${i+1}. ${esc(m.title)}</h3><p>${esc(m.cost.text.replace(/\*\*/g,''))}</p>${kb(m.cost.kind)}</div><div class="go"><a class="btn" href="#/lab/${m.id}">${labDone(m)?'✓ Done':Object.keys(progress.lab[m.id]||{}).length?'Continue':'Open'}</a></div></div>`).join('')}`); state.lab=null; renderSide(); }
const tbl=(h,rows)=>`<table><thead><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((c,i)=>`<td data-l="${h[i]}">${md(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
function openCosts(){
  const A=(u,t)=>`<li><a href="${u}">${t}</a></li>`;
  showDoc('costs',`<h1>You can finish this for $0 of your own money</h1>
  <p class="lead">On the Free plan the labs use about $1 of credit if you do each once and delete it the same day. Allow $5 for repeats. You start with $100.</p>
  <h2>Three kinds of "free"</h2>
  ${tbl(['Kind','What it means','In this course'],[['Always free','A monthly allowance that never ends, on both plans.','Most of weeks 1 to 7 and 12 to 14'],['Credits','AWS charges for it and your credits pay. $100 at sign-up, and $20 for each of five starter activities, up to $100 more.','Servers, SQL, containers, load balancer'],['Paid','Your own money, or needs a Paid plan.','A domain, WAF, an exam. All optional, all marked in red']])}
  <h2>The clock starts on the day you sign up</h2>
  <div class="clock"><div style="flex:16;background:var(--good-wash)">Course<small>weeks 1 to 16</small></div><div style="flex:10;background:var(--warn-wash)">Spare time<small>weeks 17 to 26</small></div><div style="flex:7;background:var(--bad-wash)">Closed<small>90 days</small></div></div>
  <p>The Free plan ends after <strong>6 months or when the credits run out</strong>, whichever is first. The account then closes and AWS keeps your data for 90 days. So do not sign up until you are ready to start. Upgrading keeps the account, and from then on charges are real.</p>
  <div class="story"><p class="lbl">Have you ever had an AWS account?</p><p>Then you may not get the Free plan or the credits. The course still works: always-free limits apply to everyone, and the billed labs cost about $1 to $5 in total if you delete them the same day. Set the week 1 budget first, and skip the NAT Gateway and load balancer steps if you want to stay near $0.</p></div>
  <h2>Every tool that costs money</h2>
  <p>Rough US prices (us-east-1), before tax. "Forgotten" means left running for a month.</p>
  ${tbl(['Tool','What it is for','One lab','Forgotten','Free instead'],[
   ['NAT Gateway (week 8)','Lets private servers call out to the internet','$0.10 for 2 hours','**$37**, plus $0.045 per GB','Read the step; free S3 endpoint'],
   ['Load balancer (week 9)','Shares visitors between healthy servers','$0.13 for 4 hours','**$24**','Watch the lesson'],
   ['RDS PostgreSQL (week 9)','Managed SQL database','$0.08 for 4 hours','**$14**','PostgreSQL in Docker'],
   ['EC2 server (week 9)','A rented Linux machine','$0.05 each for 4 hours','**$10** each, with address and disk','A local virtual machine or your own VPS'],
   ['Fargate container (week 11)','Runs containers without servers','$0.05 for 3 hours','**$13** each, with address','Docker on your own machine'],
   ['Public IPv4 address','An internet address for a machine','Included above','**$3.65** each','Delete what uses it'],
   ['S3 storage (week 3)','Stores files','Under $0.05','$0.023 per GB','Nothing needed: it is tiny'],
   ['API Gateway (week 4)','The web address of your API','About $0.00','$1 per million calls','A Lambda function URL has no charge of its own'],
   ['Secrets Manager (week 9)','Stores passwords and changes them for you','Under $0.01','$0.40 per secret','Parameter Store, standard tier'],
   ['Route 53 + domain (week 3)','Your own web address','Do not buy for the course','$0.50, plus about $15 a year','The cloudfront.net address'],
   ['AWS WAF (week 14)','Blocks web attacks','Skip','Roughly $6 to $10; prices change on 1 February 2027','Throttling and least privilege'],
   ['GuardDuty (week 14)','Watches the account for break-ins','Skip','A few dollars for a small account','MFA, CloudTrail history'],
   ['ElastiCache (mentioned)','A fast in-memory cache','Skip','From about $12','Redis or Valkey in Docker'],
   ['EKS (mentioned)','Managed Kubernetes','Skip','**$73** before any servers','kind or minikube on your machine'],
   ['Transit Gateway (mentioned)','Joins many networks','Skip','About $36 per connection','Read about it'],
   ['Associate exam (week 16)','A known certificate','Optional','About $150, once','AWS Skill Builder free courses']])}
  <h2>Always-free allowances you will use</h2>
  ${tbl(['Service','Free every month'],[['Lambda','1 million requests and 400,000 GB-seconds'],['DynamoDB','25 GB, and 25 write + 25 read units in provisioned mode'],['CloudFront','1 TB out and 10 million requests (pay-as-you-go mode)'],['Cognito','10,000 users on Lite or Essentials'],['SQS / SNS','1 million requests / 1 million publishes'],['Step Functions','4,000 steps'],['CloudWatch','10 custom metrics, 10 alarms, 5 GB of logs'],['IAM, VPC, CDK, CloudFormation','No charge of their own']])}
  <h2>Four rules that prevent a surprise</h2>
  <ul><li><strong>Tag</strong> everything <code>project=rimbatrips</code> and run the leftover check after each lab.</li><li><strong>Finish what you start:</strong> open weeks 8 to 11 only when you have time to delete them the same day.</li><li><strong>Never click Upgrade</strong> to get past an error. Read what it says first.</li><li><strong>Do not turn on AWS Organizations or Control Tower:</strong> it ends your free-credit benefits.</li></ul>
  <h2>Sources and how sure this is</h2>
  <p>Free plan rules and most prices were checked on 24 December 2026. AWS changes both, so look at the service's price page before a paid step. Prices for disk storage, EKS, Transit Gateway, ElastiCache, Route 53, WAF, GuardDuty, log storage and the exam are from general knowledge and were not re-checked that day.</p>
  <ul>${A('https://aws.amazon.com/free/faqs/','AWS Free Tier questions and answers')}${A('https://aws.amazon.com/free/serverless','Always-free serverless limits')}${A('https://aws.amazon.com/en/vpc/pricing/','VPC and NAT Gateway prices')}${A('https://aws.amazon.com/elasticloadbalancing/pricing/','Load balancer prices')}${A('https://aws.amazon.com/fargate/pricing/','Fargate prices')}${A('https://www.bytebase.com/dbcost/rds/instance/db.t4g.micro/','RDS db.t4g.micro prices by Region (Bytebase)')}${A('https://aws.amazon.com/cognito/pricing','Cognito prices')}${A('https://aws.amazon.com/secrets-manager/pricing/','Secrets Manager prices')}${A('https://aws.amazon.com/waf/pricing/','WAF prices, including the 2027 change')}${A('https://builder.aws.com/content/3Mp9RzJDaVtCd39TPWUMb6HJZDC/our-top-faqs-for-the-new-aws-experience-answered','The new sign-up experience, explained by AWS')}${A('https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html','Lambda runtimes')}</ul>
  <p><strong>What was tested:</strong> the main AWS commands in the labs were run against a local AWS simulator, the Lambda code was run with a stand-in for AWS, and the CDK project was built. None of it ran in a real AWS account. The finished project passes 55 automatic tests, 6 browser tests and 4 tests of its .NET service on a laptop. Building the Docker image, running the GitHub pipeline, live web calls, the permission simulator, throttling, log search and audit history could not be tested. If a step fails, trust the error message over this page.</p>`);
}
