import { describe, expect, it, vi } from 'vitest';
import { HttpError, json, readJson, router, userId, type UserEvent } from '../src/lib/http.ts';
import { bookingId, idempotencyKey, isoDate, seats, today, tourId } from '../src/lib/validate.ts';

describe('input checks', () => {
  it.each([['2027-03-14', true], ['2028-02-29', true], ['2027-02-29', false], ['2027-02-30', false], ['14/03/2027', false], [20270314, false], [undefined, false]])('date %s -> %s', (v, ok) => {
    if (ok) expect(isoDate(v)).toBe(v); else expect(() => isoDate(v)).toThrow(HttpError);
  });
  it.each([0, -1, 7, 1.5, '2', NaN, null])('refuses %s seats', (v) => { expect(() => seats(v)).toThrow(/whole number/); });
  it('refuses ids that could reach another key', () => {
    for (const v of ['A#B', '../x', '', 'x'.repeat(50), 'USER#ben']) expect(() => tourId(v)).toThrow();
    for (const v of ['2027-03-14', 'USER#ben', '2027-03-14_zzz']) expect(() => bookingId(v)).toThrow();
    expect(() => idempotencyKey('short')).toThrow();
  });
  it('uses the Malaysian day, not the UTC day', () => {
    expect(today(new Date('2027-01-01T17:00:00Z'))).toBe('2027-01-02');
  });
});

describe('http', () => {
  const event = (routeKey: string) => ({ routeKey, requestContext: { requestId: 'r1' } });
  it('needs a verified customer', () => { expect(() => userId({ requestContext: {} } as UserEvent)).toThrow(/Log in/); });
  it('reads base64 bodies and refuses broken or huge ones', () => {
    expect(readJson({ body: Buffer.from('{"a":1}').toString('base64'), isBase64Encoded: true })).toEqual({ a: 1 });
    for (const body of ['', '[1]', 'nope', '"x"']) expect(() => readJson({ body })).toThrow(/JSON object/);
    expect(() => readJson({ body: 'x'.repeat(10_001) })).toThrow(/too large/);
  });
  it('hides unexpected errors from the reply but not from Lambda', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const h = router<ReturnType<typeof event>>({ 'GET /ok': async () => json(200, 1), 'GET /boom': async () => { throw new Error('secret detail'); } });
    expect((await h(event('GET /ok'))).statusCode).toBe(200);
    expect((await h(event('GET /none'))).statusCode).toBe(404);
    await expect(h(event('GET /boom'))).rejects.toThrow('secret detail');
    expect(spy).toHaveBeenCalledOnce();
  });
});
