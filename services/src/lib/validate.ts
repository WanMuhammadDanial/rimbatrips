import { HttpError } from './http.ts';

export const MAX_SEATS = 6;
const bad = (message: string) => new HttpError(400, 'invalid', message);

export function tourId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{1,39}$/.test(value)) throw bad('tourId is not valid.');
  return value;
}

/** A real calendar date: 2027-02-30 is refused. */
export function isoDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad('date must look like 2027-03-14.');
  const parsed = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw bad('date does not exist.');
  return value;
}

export function seats(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_SEATS)
    throw bad(`seats must be a whole number from 1 to ${MAX_SEATS}.`);
  return value;
}

/** Chosen by the browser, once per press of Book. The same key twice means "the same booking", not "another one". */
export function idempotencyKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(value)) throw bad('Send an Idempotency-Key header (16 to 64 letters, digits or dashes).');
  return value;
}

export function bookingId(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}_[0-9a-f-]{36}$/.test(value)) throw bad('booking id is not valid.');
  return value;
}

/** Today in Malaysia, where every tour starts. */
export const today = (now = new Date()) => new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
