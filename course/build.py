import glob
t=open(glob.glob('/root/.claude/skills/synced/*/visual-explainer/assets/template.html')[0]).read()
R=lambda f:open(f).read()
def r(a,b):
    global t
    assert t.count(a)==1,(t.count(a),a[:70]); t=t.replace(a,b)
i=t.index('<!-- ====',t.index('route();')) if '<!-- ====' in t[t.index('\nroute();'):] else None
head=t[:t.rindex('<!--',0,t.index('COURSE DATA  ·'))]
t=head
r("<title>Visual Explainer</title>",'<title>AWS Fullstack course</title>\n<meta name="claude:search" content="A 16-week course on Amazon Web Services for web developers. Animated isometric diagrams explain each service, step-by-step labs give commands and reasons, and a cost page marks every paid tool. Includes practice incidents and remembers progress. Also: cloud learning roadmap, serverless and DevOps tutorial.">')
j=t.index('</style>'); t=t[:j]+R('extra.css')+t[j:]
r('<button class="tab" data-tab="learn">▤ <span>Learn</span></button>','<button class="tab" data-tab="plan"><span>Plan</span></button><button class="tab" data-tab="learn"><span>Lessons</span></button><button class="tab" data-tab="labs"><span>Labs</span></button>')
r('<button class="tab" data-tab="practice">◎ <span>Practice</span></button>','<button class="tab" data-tab="practice"><span>Practice</span></button><button class="tab" data-tab="costs"><span>Costs</span></button>')
r('<div class="stepper" id="stepper"></div>\n  </main>','<div class="stepper" id="stepper"></div>\n    <div id="doc"></div>\n  </main>')
r("/* --- routing --- */",R('views.js')+"\n/* --- routing --- */")
a=t.index("  const lessons=COURSE.lessons, ex=COURSE.practice||[];\n"); b=t.index("  $('#sideList').innerHTML=h;")
t=t[:a]+"""  const lessons=COURSE.lessons, ex=COURSE.practice||[];
  let h=PH.map((p,i)=>`<div class="side__group"><h4><span>${p[0]}</span></h4>`+MODS.filter(m=>m.phase===i).map(m=>`<a href="#/learn/${m.id}/1" class="${state.tab==='learn'&&state.lesson?.id===m.id?'is-on':''} ${progress.done[m.id]?'is-done':''}"><span class="dot"></span>${esc(m.title)}</a><a href="#/lab/${m.id}" class="sub ${state.tab==='labs'&&state.lab===m.id?'is-on':''} ${labDone(m)?'is-done':''}">Lab, week ${m.week}</a>`).join('')+'</div>').join('');
  h+=`<div class="side__group"><h4><span>Practice</span><span>${ex.length}</span></h4>`+ex.map(e=>`<a href="#/practice/${e.id}" class="${state.tab==='practice'&&state.ex?.id===e.id?'is-on':''} ${progress.ex[e.id]?'is-done':''}"><span class="dot"></span>${esc(e.title)}</a>`).join('')+'</div>';
"""+t[b:]
r("const total=lessons.length+ex.length, done=Object.keys(progress.done).length+Object.keys(progress.ex).length;","const total=lessons.length+MODS.length+ex.length, done=Object.keys(progress.done).length+MODS.filter(labDone).length+Object.keys(progress.ex).length;")
a=t.index("  else if(nextLesson){ nb.innerHTML"); b=t.index("  // goals tick off as you reach")
t=t[:a]+"  else { nb.innerHTML=`<span>Now build it: the lab</span> →`; nb.classList.add('good'); nb.onclick=()=>location.hash=`#/lab/${lesson.id}`; }\n"+t[b:]
r("""  const nextLesson=COURSE.lessons[COURSE.lessons.indexOf(lesson)+1];\n""","")
r("  const m=location.hash.match(/^#\\/(learn|practice)","""  const v=location.hash.match(/^#\\/(plan|labs|lab|costs)(?:\\/([\\w-]+))?/); $('#app').classList.remove('side-open');
  if(!location.hash||location.hash==='#') return openPlan();
  if(v) return v[1]==='plan'?openPlan():v[1]==='costs'?openCosts():v[1]==='labs'?openLabs():openLab(v[2]);
  docMode(false);
  const m=location.hash.match(/^#\\/(learn|practice)""")
r("t.onclick=()=>location.hash= t.dataset.tab==='practice'?'#/practice':(","t.onclick=()=>location.hash= t.dataset.tab!=='learn'?'#/'+t.dataset.tab:(")
t+="<!-- LABS: window.MODULES -->\n<script>\n"+R('labs1.js')+R('labs2.js')+R('labs3.js')+"</script>\n<!-- COURSE DATA: lessons and practice, see references/lesson-schema.md of the skill -->\n<script>\n"+R('lessons.js')+R('lessons2.js')+"</script>\n</body>\n</html>\n"
open('index.html','w').write(t); print(len(t))
