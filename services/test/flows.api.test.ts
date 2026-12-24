import { randomUUID } from 'node:crypto';
import { GetCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { marshall } from '@aws-sdk/util-dynamodb';
import { CreateQueueCommand, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import type { DynamoDBStreamEvent, SQSEvent } from 'aws-lambda';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshTable, useLocalAws } from '../../tools/aws-local.ts';
import { dayFromNow } from '../../tools/seed-data.ts';
import type { PublicEvent, UserEvent } from '../src/lib/http.ts';

useLocalAws();
process.env.TABLE = 'rimba-test';
const { handler: catalog } = await import('../src/catalog.ts');
const { handler: bookings } = await import('../src/bookings.ts');
const { handler: relay } = await import('../src/relay.ts');
const worker = await import('../src/worker.ts');
const { key } = await import('../src/lib/db.ts');

let doc: DynamoDBDocumentClient;
const D = dayFromNow(7);
const ev = (routeKey: string, o: { sub?: string; body?: unknown; id?: string; idem?: string } = {}) => ({
  routeKey, headers: { 'idempotency-key': o.idem ?? randomUUID() }, pathParameters: { id: o.id }, body: o.body === undefined ? undefined : JSON.stringify(o.body),
  requestContext: { requestId: 'test', ...(o.sub ? { authorizer: { jwt: { claims: { sub: o.sub } } } } : {}) } }) as unknown as UserEvent & PublicEvent;
const call = async (h: (e: UserEvent & PublicEvent) => Promise<{ statusCode?: number; body?: string }>, ...a: Parameters<typeof ev>) => {
  const r = await h(ev(...a)); return { status: r.statusCode, body: JSON.parse(r.body ?? 'null') }; };
const book = (sub: string, body: object = {}, idem?: string) => call(bookings, 'POST /bookings', { sub, idem, body: { tourId: 'sipadan', date: D, seats: 1, ...body } });
const left = async (tour = 'sipadan') => (await doc.send(new GetCommand({ TableName: 'rimba-test', Key: key.date(tour, D) }))).Item?.left;

beforeAll(() => { vi.spyOn(console, 'info').mockImplementation(() => undefined); vi.spyOn(console, 'error').mockImplementation(() => undefined); });
beforeEach(async () => { doc = await freshTable('rimba-test'); });

describe('catalogue', () => {
  it('lists tours and open dates without a login', async () => {
    const t = await call(catalog, 'GET /tours');
    expect(t.body).toHaveLength(4);
    expect(Object.keys(t.body[0]).sort()).toEqual(['id', 'name', 'price', 'summary']);
    expect((await call(catalog, 'GET /tours/{id}/dates', { id: 'sipadan' })).body[0]).toEqual({ date: D, left: 3 });
    expect((await call(catalog, 'GET /tours/{id}/dates', { id: 'atlantis' })).status).toBe(404);
  });
});

describe('booking', () => {
  it('takes seats, sets the price itself and shows up in my bookings', async () => {
    const r = await book('aisha', { seats: 2, total: 1, status: 'FREE' });
    expect(r).toMatchObject({ status: 201, body: { seats: 2, total: 1700, status: 'CONFIRMED', tourName: 'Sipadan dive day' } });
    expect(await left()).toBe(1);
    expect((await call(bookings, 'GET /my/bookings', { sub: 'aisha' })).body).toEqual([r.body]);
  });
  it('never sells more seats than there are, with 12 people at once', async () => {
    const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => book('user' + i)));
    const ok = rs.filter((r) => r.status === 201).length;
    expect(ok).toBe(3);
    expect(rs.filter((r) => ![201, 409, 503].includes(r.status!))).toEqual([]);
    expect(await left()).toBe(0);
  });
  it('treats a double click as one booking', async () => {
    const k = randomUUID(), [a, b] = await Promise.all([book('aisha', {}, k), book('aisha', {}, k)]), c = await book('aisha', {}, k);
    expect(new Set([a.body.id, b.body.id, c.body.id]).size).toBe(1);
    expect(await left()).toBe(2);
    expect((await book('aisha', { seats: 2 }, k)).status).toBe(422);
  });
  it('says no clearly', async () => {
    expect((await book('aisha', { seats: 4 })).body.error.code).toBe('sold_out');
    expect((await book('aisha', { date: '2020-01-01' })).status).toBe(400);
    expect((await book('aisha', { tourId: 'atlantis' })).status).toBe(404);
    expect((await call(bookings, 'POST /bookings', { body: {} })).status).toBe(401);
  });
});

describe('privacy and cancelling', () => {
  it("cannot see or cancel somebody else's booking", async () => {
    const { body } = await book('aisha');
    expect((await call(bookings, 'GET /my/bookings', { sub: 'ben' })).body).toEqual([]);
    expect((await call(bookings, 'DELETE /my/bookings/{id}', { sub: 'ben', id: body.id })).status).toBe(404);
    expect(await left()).toBe(2);
  });
  it('gives seats back exactly once', async () => {
    const { body } = await book('aisha', { seats: 2 });
    const rs = await Promise.all([1, 2, 3].map(() => call(bookings, 'DELETE /my/bookings/{id}', { sub: 'aisha', id: body.id })));
    expect(rs.every((r) => r.status === 200 || r.status === 503)).toBe(true);
    expect(await left()).toBe(3);
  });
});

describe('after the booking', () => {
  const stream = (item: object, eventName = 'INSERT') => ({ eventName, dynamodb: { SequenceNumber: '7', NewImage: marshall(item) } });
  const jobs = (...bodies: string[]) => ({ Records: bodies.map((body, i) => ({ body, messageId: 'm' + i })) }) as unknown as SQSEvent;
  const job = (id: string) => JSON.stringify({ bookingId: id, tourName: 'T', date: D, seats: 1 });

  it('relays new bookings only, without the customer id', async () => {
    const sqs = new SQSClient({}), q = await sqs.send(new CreateQueueCommand({ QueueName: 'q-' + Date.now() }));
    process.env.QUEUE_URL = q.QueueUrl;
    const b = { pk: 'USER#aisha', sk: 'x', type: 'BOOKING', id: 'b1', tourId: 't', tourName: 'T', date: D, seats: 1 };
    const r = await relay({ Records: [stream(b), stream(b, 'MODIFY'), stream({ ...b, type: 'IDEMPOTENCY' })] } as unknown as DynamoDBStreamEvent);
    expect(r.batchItemFailures).toEqual([]);
    const got = await sqs.send(new ReceiveMessageCommand({ QueueUrl: q.QueueUrl, MaxNumberOfMessages: 10 }));
    expect(got.Messages).toHaveLength(1);
    expect(got.Messages![0]!.Body).not.toContain('aisha');
    process.env.QUEUE_URL = 'http://127.0.0.1:1/none';
    expect((await relay({ Records: [stream(b)] } as unknown as DynamoDBStreamEvent)).batchItemFailures).toEqual([{ itemIdentifier: '7' }]);
  });
  it('tells the guides once, retries after a failure, and isolates a broken job', async () => {
    const sent: string[] = []; let down = true;
    worker.deps.publish = async (m) => { if (down && m.includes('b2')) throw new Error('email provider down'); sent.push(m); };
    const r = await worker.handler(jobs(job('b1'), job('b1'), 'not json', job('b2')));
    expect(r.batchItemFailures.map((f) => f.itemIdentifier)).toEqual(['m2', 'm3']);
    down = false;
    expect((await worker.handler(jobs(job('b2'), job('b1')))).batchItemFailures).toEqual([]);
    expect(sent).toHaveLength(2);
  });
  it('recovers from a crash in the middle of a job', async () => {
    const sent: string[] = []; worker.deps.publish = async (m) => { sent.push(m); };
    const hold = (heldUntil: number) => doc.send(new UpdateCommand({ TableName: 'rimba-test', Key: key.job('b9'), UpdateExpression: 'SET #s = :s, heldUntil = :h',
      ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':s': 'SENDING', ':h': heldUntil } }));
    await hold(Date.now() / 1000 + 50);
    expect((await worker.handler(jobs(job('b9')))).batchItemFailures).toHaveLength(1);   // still held: come back later
    await hold(1);
    expect((await worker.handler(jobs(job('b9')))).batchItemFailures).toEqual([]);
    expect(sent).toHaveLength(1);
  });
});
