/** Public, read-only. Its role can read the table and nothing else. */
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { db, key, listing, table } from './lib/db.ts';
import { HttpError, json, router, type PublicEvent } from './lib/http.ts';
import { today, tourId } from './lib/validate.ts';

// Seat numbers may be 10 seconds old: the booking itself always checks the real number.
const cached = { 'cache-control': 'public, max-age=10' };

export const handler = router<PublicEvent>({
  'GET /tours': async () => {
    const { Items = [] } = await db.send(new QueryCommand({
      TableName: table(), IndexName: 'listing', Limit: 100,
      KeyConditionExpression: 'listPk = :p', ExpressionAttributeValues: { ':p': listing.tours },
    }));
    return json(200, Items.map(({ id, name, summary, price }) => ({ id, name, summary, price })), cached);
  },

  'GET /tours/{id}/dates': async (event) => {
    const id = tourId(event.pathParameters?.id);
    const [tour, dates] = await Promise.all([
      db.send(new GetCommand({ TableName: table(), Key: key.tour(id) })),
      db.send(new QueryCommand({
        TableName: table(), Limit: 60,
        KeyConditionExpression: 'pk = :p AND sk BETWEEN :from AND :to',
        ExpressionAttributeValues: { ':p': key.tour(id).pk, ':from': `DATE#${today()}`, ':to': 'DATE#9999' },
      })),
    ]);
    if (!tour.Item) throw new HttpError(404, 'not_found', 'We do not have that tour.');
    return json(200, (dates.Items ?? []).map((d) => ({ date: d.date, left: d.left })), cached);
  },
});
