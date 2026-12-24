#!/usr/bin/env node
// Checks a course made from assets/template.html: first the data, then every step and exercise in a real browser.
// node check.mjs course.html [--shots dir] [--only lesson-or-exercise-id,...] [--lint]
// Needs Playwright (npm i playwright). PLAYWRIGHT=/path/to/playwright/index.mjs and CHROME=/path/to/chrome are optional.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2), val = f => { const i = argv.indexOf(f); return i < 0 ? null : argv.splice(i, 2)[1]; };
const shots = val('--shots'), only = val('--only')?.split(','), lintOnly = argv.includes('--lint'), file = argv.find(a => !a.startsWith('--'));
if (!file) { console.log('usage: node check.mjs course.html [--shots dir] [--only id,id] [--lint]'); process.exit(2); }
if (shots) mkdirSync(shots, { recursive: true });
const load = async () => { try { return await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : 'playwright'); } catch { return import(pathToFileURL(createRequire(resolve('x.js')).resolve('playwright')).href); } };
const pw = await load().catch(() => { console.log('Playwright is missing: npm i playwright && npx playwright install chromium'); process.exit(2); });
const chromium = pw.chromium ?? pw.default.chromium, browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const home = pathToFileURL(resolve(file)).href;
let bad = 0, soft = 0; const fail = m => { bad++; console.log('FAIL', m); }, warn = m => { soft++; console.log('warn', m); };

const open = async (hash, o = {}) => {
  const c = await browser.newContext({ viewport: { width: 1440, height: 860 }, ...o }), p = await c.newPage();
  await c.route(/^https?:/, r => r.abort()); // fonts: the page must work without them
  p.on('pageerror', e => fail(`page error: ${e.message}`)); p.on('console', m => m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text()) && fail(`console: ${m.text()}`));
  await p.goto(home + hash); if (!await p.evaluate(() => !!window.vx)) { console.log('This file has an older engine without window.vx. Copy the engine from the current template.'); process.exit(2); }
  return p;
};
const quiet = async p => { await p.waitForTimeout(30); await p.waitForFunction(() => { const s = window.vx.stage; return !s.camTw && ![...s.ents.values(), ...s.links.values()].some(x => x.tw); }, null, { timeout: 20000, polling: 50 }); await p.waitForTimeout(380); };
/** What is on the stage, without what moves by itself. */
const snap = p => p.evaluate(() => {
  const s = window.vx.stage, n = x => typeof x === 'number' ? Math.round(x * 10) / 10 : x, o = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, n(v)]).sort(([a], [b]) => a < b ? -1 : 1));
  return JSON.stringify({ e: [...s.ents.values()].map(e => [e.id, o(e.cur), e.g.dataset.state, e.g.classList.contains('is-dim'), e.tags.textContent, e.name.textContent, e.over.textContent]).sort(), l: [...s.links.values()].map(l => [l.id, n(l.opacity), l.draw ?? 1, l.lab.textContent, l.g.getAttribute('class')]).sort(), cam: Object.values(s.cam).map(Math.round), f: s.flows.length, chips: document.querySelector('#chips').innerText }).replace(/"draw":1/g, '');
});
const same = async (p, want, what) => { const got = await snap(p); if (got === want) return; const a = JSON.parse(want), b = JSON.parse(got), k = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])), x = k[0], ids = Array.isArray(a[x]) && Array.isArray(a[x][0]) ? a[x].filter(r => !b[x].some(q => JSON.stringify(q) === JSON.stringify(r))).map(r => r[0]).concat(b[x].filter(r => !a[x].some(q => q[0] === r[0])).map(r => `extra ${r[0]}`)) : ''; fail(`${what}: ${({ e: 'entities', l: 'links', cam: 'camera', f: 'flows', chips: 'metrics' })[x]} ${ids}`); };
const layout = p => p.evaluate(() => {
  const out = [], r = e => e.getBoundingClientRect(), st = r(document.querySelector('#stage')), t = e => e.textContent.trim();
  const texts = [...document.querySelectorAll('#lEnts .name > .pill, #lEnts .tags > .pill, #lLabs .pill')].filter(e => t(e) && e.parentElement.style.display !== 'none');
  for (const e of texts) { const b = r(e); if (b.left < st.left - 2 || b.right > st.right + 2 || b.top < st.top - 2 || b.bottom > st.bottom + 2) out.push(`outside the stage: ${t(e)}`); }
  texts.forEach((a, i) => texts.slice(i + 1).forEach(b => { const A = r(a), B = r(b), w = Math.min(A.right, B.right) - Math.max(A.left, B.left), h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top); if (w > 5 && h > 4) out.push(`overlap: ${t(a)} / ${t(b)}`); }));
  for (const e of document.querySelectorAll('#lEnts .ent')) for (const l of e.querySelectorAll('.lbl')) if (r(e.querySelector('.over')).width && r(l).width > r(e.querySelector('.geo')).width * .94) out.push(`label wider than its box: ${t(l)}`);
  for (const c of document.querySelectorAll('.chip')) { const b = r(c); for (const e of texts) { const a = r(e); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`under a metric: ${t(e)}`); } }
  for (const e of document.querySelectorAll('.step-card__body, pre.code')) if (e.scrollWidth > e.clientWidth + 3) out.push(`text cut off at the side: ${t(e).slice(0, 40)}`);
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the page scrolls sideways');
  return out;
});

const p0 = await open('');
const { errors, warnings, lessons, practice } = await p0.evaluate(() => ({ ...window.vx.lint(), lessons: window.COURSE.lessons.map(l => ({ id: l.id, n: l.steps.length })), practice: (window.COURSE.practice ?? []).map(e => ({ id: e.id, n: e.options.length })) }));
errors.forEach(fail); warnings.forEach(warn); await p0.context().close();

const jobs = [], want = id => !only || only.includes(id), to = (p, h) => p.evaluate(h => { location.hash = h; }, h);
if (!lintOnly) {
  for (const { id, n } of lessons.filter(l => want(l.id))) jobs.push(async () => {
    const p = await open(`#/learn/${id}/1`), f = [], url = i => `#/learn/${id}/${i + 1}`; await quiet(p); await p.waitForTimeout(600);
    const key = k => p.keyboard.press(k), rest = async () => { await quiet(p); await p.waitForTimeout(950); };
    for (let i = 0; i < n; i++) { if (i) await key('ArrowRight'); await rest(); f.push(await snap(p)); if (shots) await p.screenshot({ path: `${shots}/${id}-${i + 1}.png` }); for (const m of await layout(p)) fail(`${id} step ${i + 1}: ${m}`); }
    for (let i = n - 2; i >= 0; i--) { await key('ArrowLeft'); await rest(); await same(p, f[i], `${id}: back to step ${i + 1} differs`); }
    for (let i = 1; i < n; i++) for (const ms of [120, 450]) { // there and back again while things still move
      await to(p, url(i - 1)); await rest(); await key('ArrowRight'); await p.waitForTimeout(ms); await key('ArrowLeft'); await p.waitForTimeout(ms); await key('ArrowRight'); await rest(); await same(p, f[i], `${id}: hesitating before step ${i + 1} spoils it`); }
    await to(p, url(0)); await rest(); for (let i = 1; i < n; i++) { await key('ArrowRight'); await p.waitForTimeout(40); } await rest(); await same(p, f[n - 1], `${id}: pressing Next quickly ends up different`);
    await key('r'); await p.waitForTimeout(150); await key('r'); await rest(); await same(p, f[n - 1], `${id}: Replay ends up different`);
    await p.context().close(); const m = Math.min(3, n - 1), q = await open(url(m)); await quiet(q); await q.waitForTimeout(950); await same(q, f[m], `${id}: opening a link to step ${m + 1} differs`); await q.context().close(); console.log('checked', id);
  });
  for (const { id, n } of practice.filter(e => want(e.id))) jobs.push(async () => {
    const p = await open(`#/practice/${id}`); await quiet(p); await p.waitForTimeout(950); const start = await snap(p);
    for (let i = 0; i < n; i++) { await p.click(`.opt[data-i="${i}"]`); await quiet(p); await p.waitForTimeout(950); if (shots) await p.screenshot({ path: `${shots}/${id}-${i + 1}.png` }); for (const m of await layout(p)) fail(`${id} option ${i + 1}: ${m}`); if (!await p.$('.feedback')) fail(`${id} option ${i + 1}: no feedback`); }
    for (let i = 0; i < n; i++) { await p.click('#undoBtn'); await p.waitForTimeout(80); } await quiet(p); await p.waitForTimeout(950); await same(p, start, `${id}: Undo does not bring back the start`); await p.context().close(); console.log('checked', id);
  });
  if (!only) for (const [name, o] of [['dark', { colorScheme: 'dark' }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true }], ['calm', { reducedMotion: 'reduce' }]]) jobs.push(async () => {
    const p = await open('', o);
    for (const l of lessons) for (const s of new Set([1, Math.ceil(l.n / 2), l.n])) { await to(p, `#/learn/${l.id}/${s}`); await quiet(p); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) fail(`${name} ${l.id} step ${s}: the page scrolls sideways`);
      if (name === 'phone') { await p.evaluate(() => document.querySelector('#panel').scrollIntoView({ block: 'end' })); await p.waitForTimeout(500); const [a, b] = await p.evaluate(() => ['#stageWrap', '#nextBtn'].map(q => document.querySelector(q).getBoundingClientRect().toJSON())); if (a.bottom < 100 || a.top < -5) fail(`phone ${l.id} step ${s}: the picture scrolls away while reading`); } if (shots) await p.screenshot({ path: `${shots}/${name}-${l.id}-${s}.png` }); }
    if (name === 'calm') { const at = () => p.evaluate(() => [...document.querySelectorAll('.pkt')].map(e => e.getAttribute('transform')).join()); const a = await at(); await p.waitForTimeout(500); if (await at() !== a) fail('calm: packets still move although the reader asked for less motion'); }
    await p.context().close(); console.log('checked', name);
  });
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await j().catch(e => fail(e.message.split('\n')[0])); }));
}
await browser.close();
console.log(bad ? `${bad} problem(s), ${soft} warning(s)` : `all good${soft ? `, ${soft} warning(s) to look at` : ''}`); process.exit(bad ? 1 : 0);
