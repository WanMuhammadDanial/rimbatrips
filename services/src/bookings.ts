/** Needs a login on every route. The customer always comes from the verified token, never from the request. */
import { randomUUID } from 'node:crypto';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { db, key, listing, table, type Booking, type StoredBooking } from './lib/db.ts';
import { HttpError, json, readJson, router, userId, type UserEvent } from './lib/http.ts';
import { bookingId, idempotencyKey, isoDate, seats, today, tourId } from './lib/validate.ts';

const publicView = ({ id, tourId, tourName, date, seats, total, status, createdAt }: StoredBooking): Booking =>
  ({ id, tourId, tourName, date, seats, total, status, createdAt });

const failedAt = (error: unknown, index: number) =>
  error instanceof TransactionCanceledException && error.CancellationReasons?.[index]?.Code === 'ConditionalCheckFailed';
const conflict = (error: unknown) =>
  error instanceof TransactionCanceledException && !!error.CancellationReasons?.some((r) => r.Code === 'TransactionConflict');

const DAY = 86_400;

export const handler = router<UserEvent>({
  'GET /my/bookings': async (event) => {
    const { Items = [] } = await db.send(new QueryCommand({
      TableName: table(), Limit: 100, ScanIndexForward: false,
      KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)',
      ExpressionAttributeValues: { ':p': `USER#${userId(event)}`, ':s': 'BOOKING#' },
    }));
    return json(200, (Items as StoredBooking[]).map(publicView));
  },

  'POST /bookings': async (event) => {
    const sub = userId(event);
    const idem = key.idem(sub, idempotencyKey(event.headers['idempotency-key']));
    const body = readJson(event);
    const wanted = { tourId: tourId(body.tourId), date: isoDate(body.date), seats: seats(body.seats) };
    if (wanted.date < today()) throw new HttpError(400, 'invalid', 'That date has passed.');

    const replay = async () => {
      const seen = await db.send(new GetCommand({ TableName: table(), Key: idem, ConsistentRead: true }));
      if (!seen.Item) return undefined;
      if (seen.Item.request !== JSON.stringify(wanted)) throw new HttpError(422, 'key_reused', 'This Idempotency-Key was used for a different booking.');
      const old = await db.send(new GetCommand({ TableName: table(), Key: key.booking(sub, seen.Item.bookingId as string), ConsistentRead: true }));
      return json(200, publicView(old.Item as StoredBooking));
    };
    const earlier = await replay();
    if (earlier) return earlier;

    const { Item: tour } = await db.send(new GetCommand({ TableName: table(), Key: key.tour(wanted.tourId) }));
    if (!tour) throw new HttpError(404, 'not_found', 'We do not have that tour.');

    const id = `${wanted.date}_${randomUUID()}`;
    const booking: StoredBooking = {
      ...key.booking(sub, id), type: 'BOOKING', id, ...wanted, tourName: tour.name as string, total: (tour.price as number) * wanted.seats,
      status: 'CONFIRMED', createdAt: new Date().toISOString(),
      listPk: listing.departure(wanted.tourId, wanted.date), listSk: id,
    };

    // All three happen, or none. No gap in which a second customer can slip in (course: week 5).
    const write = () => db.send(new TransactWriteCommand({ TransactItems: [
      { Update: { TableName: table(), Key: key.date(wanted.tourId, wanted.date),
          UpdateExpression: 'SET #left = #left - :n', ConditionExpression: 'attribute_exists(pk) AND #left >= :n',
          ExpressionAttributeNames: { '#left': 'left' }, ExpressionAttributeValues: { ':n': wanted.seats } } },
      { Put: { TableName: table(), Item: booking } },
      { Put: { TableName: table(), ConditionExpression: 'attribute_not_exists(pk)',
          Item: { ...idem, type: 'IDEMPOTENCY', bookingId: id, request: JSON.stringify(wanted), expiresAt: Math.floor(Date.now() / 1000) + DAY } } },
    ] }));

    for (let attempt = 1; ; attempt++) {
      try { await write(); break; } catch (error) {
        if (failedAt(error, 2)) { const twin = await replay(); if (twin) return twin; }   // the same press, arriving twice at once
        if (failedAt(error, 0)) throw new HttpError(409, 'sold_out', 'Not enough seats are left on that date.');
        if (!conflict(error)) throw error;
        // Many people on one departure: the database refused to mix two transactions. Wait a random moment and try again.
        if (attempt >= 5) throw new HttpError(503, 'busy', 'Many people are booking this trip. Please try again.');
        await new Promise((r) => setTimeout(r, Math.random() * 50 * 2 ** attempt));
      }
    }
    // No email here. The table's change stream picks the new booking up (relay.ts), so checkout never waits for a partner.
    return json(201, publicView(booking));
  },

  'DELETE /my/bookings/{id}': async (event) => {
    const sub = userId(event);
    const id = bookingId(event.pathParameters?.id);
    const { Item } = await db.send(new GetCommand({ TableName: table(), Key: key.booking(sub, id), ConsistentRead: true }));
    // Somebody else's booking is simply not found: we do not even confirm that it exists.
    if (!Item) throw new HttpError(404, 'not_found', 'You have no such booking.');
    const booking = Item as StoredBooking;
    if (booking.status === 'CANCELLED') return json(200, publicView(booking));
    if (booking.date <= today()) throw new HttpError(409, 'too_late', 'Bookings can be cancelled until the day before.');
    try {
      await db.send(new TransactWriteCommand({ TransactItems: [
        { Update: { TableName: table(), Key: key.booking(sub, id), UpdateExpression: 'SET #s = :c', ConditionExpression: '#s = :ok',
            ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':c': 'CANCELLED', ':ok': 'CONFIRMED' } } },
        { Update: { TableName: table(), Key: key.date(booking.tourId, booking.date), UpdateExpression: 'SET #left = #left + :n',
            ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeNames: { '#left': 'left' }, ExpressionAttributeValues: { ':n': booking.seats } } },
      ] }));
    } catch (error) {
      if (conflict(error)) throw new HttpError(503, 'busy', 'Please try again.');
      if (!failedAt(error, 0)) throw error;   // already cancelled by a second click: same answer, seats go back only once
    }
    return json(200, { ...publicView(booking), status: 'CANCELLED' });
  },
});
