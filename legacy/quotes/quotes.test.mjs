// Builds the service, starts it and talks to it over HTTP:  npm run test:dotnet   (needs the .NET 10 SDK)
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { after, before, test } from 'node:test';

const cwd = import.meta.dirname, url = 'http://127.0.0.1:8099';
let app, out = '';
const post = (body) => fetch(url + '/quotes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });

before(async () => {
  execFileSync('dotnet', ['publish', '-c', 'Release', '-o', 'bin/out', '-v', 'q', '--nologo'], { cwd, stdio: 'inherit' });
  app = spawn('dotnet', ['bin/out/quotes.dll'], { cwd, env: { ...process.env, ASPNETCORE_URLS: url, APP_VERSION: 't1' } });
  app.stdout.on('data', (d) => { out += d; });
  for (let i = 0; i < 60; i++) { try { await fetch(url + '/health'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  throw new Error('did not start');
}, { timeout: 120_000 });
after(() => app?.kill('SIGKILL'));

test('is healthy and says which version it is', async () => assert.deepEqual(await (await fetch(url + '/health')).json(), { status: 'ok', version: 't1' }));
test('applies the group discount at 10 and 20 people', async () => {
  for (const [people, total] of [[1, 180], [9, 1620], [10, 1620], [19, 3078], [20, 3060]]) assert.equal((await (await post({ tourId: 'kundasang', people })).json()).total, total);
});
test('refuses bad input without a stack trace', async () => {
  for (const [body, status] of [[{ tourId: 'atlantis', people: 2 }, 404], [{ tourId: 'sipadan', people: 0 }, 400], [{ tourId: 'sipadan', people: 201 }, 400], ['{oops', 400]]) {
    const r = await post(body); assert.equal(r.status, status); assert.doesNotMatch(await r.text(), /   at |\.cs:line/);
  }
});
test('logs JSON and stops politely when ECS says stop', async () => {
  assert.ok(out.trim().split('\n').every((l) => JSON.parse(l)));
  const ended = new Promise((r) => app.once('exit', (code) => r(code))); app.kill('SIGTERM'); assert.equal(await ended, 0);
});
