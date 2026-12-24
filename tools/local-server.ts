/**
 * The whole product on your machine, no AWS account:  npm run local   ->  http://localhost:3000
 * Runs the real function code. It only imitates API Gateway, the login check and the change stream.
 */
import { createReadStream, existsSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SQSEvent } from 'aws-lambda';
import { freshTable, startLocalAws, stopLocalAws } from './aws-local.ts';
import type { PublicEvent, Reply, UserEvent } from '../services/src/lib/http.ts';

const PORT = Number(process.env.PORT ?? 3000);
const site = fileURLToPath(new URL('../web/dist/web/browser', import.meta.url));

await startLocalAws();
Object.assign(process.env, { TABLE: 'rimba-local', STAGE: 'local' });
await freshTable('rimba-local');
const { handler: catalog } = await import('../services/src/catalog.ts');
const { handler: bookings } = await import('../services/src/bookings.ts');
const worker = await import('../services/src/worker.ts');
worker.deps.publish = async (message) => console.log('\n--- message to the guides ---\n' + message + '\n');

type Handler = (e: UserEvent & PublicEvent) => Promise<Reply>;
const routes: [string, RegExp, string, Handler, boolean][] = [
  ['GET', /^\/tours$/, 'GET /tours', catalog, false],
  ['GET', /^\/tours\/([^/]+)\/dates$/, 'GET /tours/{id}/dates', catalog, false],
  ['GET', /^\/my\/bookings$/, 'GET /my/bookings', bookings, true],
  ['POST', /^\/bookings$/, 'POST /bookings', bookings, true],
  ['DELETE', /^\/my\/bookings\/([^/]+)$/, 'DELETE /my/bookings/{id}', bookings, true],
];
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.json': 'application/json', '.svg': 'image/svg+xml' };
// The same rule as in infra/lib/rimba-stack.ts, so a blocked script shows up here and not in production.
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; connect-src 'self'";

const read = async (req: IncomingMessage) => { const parts: Buffer[] = []; for await (const p of req) parts.push(p as Buffer); return Buffer.concat(parts).toString('utf8'); };

async function api(req: IncomingMessage, path: string): Promise<Reply> {
  for (const [method, pattern, routeKey, handler, needsLogin] of routes) {
    const m = req.method === method && pattern.exec(path);
    if (!m) continue;
    const sub = /^local ([a-z]{2,20})$/.exec(req.headers.authorization ?? '')?.[1];
    if (needsLogin && !sub) return { statusCode: 401, headers: { 'content-type': 'application/json' }, body: '{"message":"Unauthorized"}' };
    const event = { routeKey, headers: req.headers, body: await read(req), pathParameters: { id: m[1] && decodeURIComponent(m[1]) },
      requestContext: { requestId: 'local', authorizer: { jwt: { claims: { sub } } } } } as unknown as UserEvent & PublicEvent;
    const reply = await handler(event);
    if (routeKey === 'POST /bookings' && reply.statusCode === 201) {   // stands in for stream -> relay -> queue
      const { id, tourName, date, seats } = JSON.parse(reply.body!);
      setTimeout(() => void worker.handler({ Records: [{ messageId: 'local', body: JSON.stringify({ bookingId: id, tourName, date, seats }) }] } as unknown as SQSEvent), 500);
    }
    return reply;
  }
  return { statusCode: 404, headers: { 'content-type': 'application/json' }, body: '{"message":"Not Found"}' };
}

const server = createServer((req, res) => void (async () => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  try {
    if (path === '/config.json') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ stage: 'local', api: '/api', login: { local: true } })); return; }
    if (path.startsWith('/api/')) { const r = await api(req, path.slice(4)); res.writeHead(r.statusCode ?? 200, r.headers as Record<string, string>).end(r.body); return; }
    const wanted = normalize(join(site, decodeURIComponent(path)));
    const file = wanted.startsWith(site) && extname(wanted) && existsSync(wanted) ? wanted : join(site, 'index.html');
    if (!existsSync(file)) { res.writeHead(503).end('Build the site first: npm run build:web'); return; }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-security-policy': csp });
    createReadStream(file).pipe(res);
  } catch (error) { console.error(error); if (!res.headersSent) res.writeHead(500); res.end(); }
})());
server.listen(PORT, '127.0.0.1', () => console.log(`RimbaTrips is running: http://localhost:${PORT}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stopLocalAws(); process.exit(0); });
