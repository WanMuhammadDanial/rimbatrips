/** Is the site really working after a deploy?  npx tsx tools/smoke.ts Rimba-dev   or   ... <siteUrl> <apiUrl> */
import { outputs } from './seed.ts';

type Check = [string, () => Promise<boolean>];
const [first = 'Rimba-dev', second] = process.argv.slice(2);
const { site, api } = second ? { site: first, api: second } : (() => { const o = outputs(first); return { site: o.SiteUrl!, api: o.ApiUrl! }; })();
const get = (url: string, init?: RequestInit) => fetch(url, { signal: AbortSignal.timeout(10_000), ...init });

const checks: Check[] = [
  ['the site opens', async () => (await (await get(site)).text()).includes('<app-root')],
  ['a deep link opens the app', async () => { const r = await get(site + '/tours/sipadan'); return r.status === 200 && (await r.text()).includes('<app-root'); }],
  ['scripts are limited to our own', async () => ((await get(site)).headers.get('content-security-policy') ?? '').includes("script-src 'self'")],
  ['the site points to this API', async () => { const c = await (await get(site + '/config.json')).json() as { api: string }; return new URL(c.api, site).href === new URL(api, site).href; }],
  ['the tour list answers', async () => { const r = await get(api + '/tours'); return r.status === 200 && Array.isArray(await r.json()); }],
  ['bookings need a login', async () => (await get(api + '/my/bookings')).status === 401],
  ['a made-up token is refused', async () => (await get(api + '/bookings', { method: 'POST', headers: { authorization: 'Bearer a.b.c' }, body: '{}' })).status === 401],
];

let failed = 0;
for (const [name, run] of checks) {
  let ok = false, why = '';
  for (let i = 0; i < 4 && !ok; i++) {   // CloudFront may need a moment after a deploy
    try { ok = await run(); why = ''; } catch (e) { why = ' (' + (e as Error).message + ')'; }
    if (!ok && i < 3) await new Promise((r) => setTimeout(r, Number(process.env.SMOKE_WAIT_MS ?? 5000)));
  }
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${why}`);
  if (!ok) failed++;
}
process.exit(failed ? 1 : 0);
