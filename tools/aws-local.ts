/**
 * A pretend AWS for tests and local work. Uses AWS_ENDPOINT_URL if you set it (for example DynamoDB Local in Docker),
 * otherwise starts moto (pip install 'moto[server]'). Never talks to the real AWS.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { seedItems } from './seed-data.ts';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const PORT = 5056;
let moto: ChildProcess | undefined;

export function useLocalAws(endpoint = process.env.AWS_ENDPOINT_URL ?? `http://127.0.0.1:${PORT}`) {
  if (!/^https?:\/\/(127\.0\.0\.1|localhost|dynamodb)[:/]/.test(endpoint)) throw new Error('Refusing to use a non-local AWS endpoint: ' + endpoint);
  Object.assign(process.env, { AWS_ENDPOINT_URL: endpoint, AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'local', AWS_SECRET_ACCESS_KEY: 'local' });
  delete process.env.AWS_PROFILE; delete process.env.AWS_SESSION_TOKEN;
  return endpoint;
}

export async function startLocalAws() {
  const given = process.env.AWS_ENDPOINT_URL, endpoint = useLocalAws();
  if (!given) {
    moto = spawn(process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3'), [fileURLToPath(new URL('moto_local.py', import.meta.url)), '-p', String(PORT)], { stdio: ['ignore', 'ignore', 'pipe'] });
    moto.on('error', () => console.error('Python 3 was not found. Install it, or set PYTHON to its path, or set AWS_ENDPOINT_URL.'));
    moto.stderr!.on('data', (d: Buffer) => { if (/missing|Traceback|in use/.test(String(d))) console.error(String(d)); });
  }
  for (let i = 0; i < 80; i++) {
    try { await fetch(endpoint); return endpoint; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  throw new Error('The local AWS did not answer at ' + endpoint);
}
export const stopLocalAws = () => { moto?.kill(); };

/** The same shape as infra/lib/table.ts. A test compares the two. */
export const tableShape = {
  KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
  AttributeDefinitions: ['pk', 'sk', 'listPk', 'listSk'].map((AttributeName) => ({ AttributeName, AttributeType: 'S' })),
  GlobalSecondaryIndexes: [{ IndexName: 'listing', KeySchema: [{ AttributeName: 'listPk', KeyType: 'HASH' }, { AttributeName: 'listSk', KeyType: 'RANGE' }], Projection: { ProjectionType: 'ALL' } }],
} as const;

export async function freshTable(name: string) {
  const raw = new DynamoDBClient({});
  await raw.send(new DeleteTableCommand({ TableName: name })).catch(() => undefined);
  await raw.send(new CreateTableCommand({ TableName: name, BillingMode: 'PAY_PER_REQUEST', ...structuredClone(tableShape) } as never));
  const doc = DynamoDBDocumentClient.from(raw);
  for (const Item of seedItems()) await doc.send(new PutCommand({ TableName: name, Item }));
  return doc;
}

// vitest globalSetup
export async function setup() { await startLocalAws(); }
export function teardown() { stopLocalAws(); }
