import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

// Created once per copy of the function and reused by every warm call.
export const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
export const table = () => {
  const name = process.env.TABLE;
  if (!name) throw new Error('TABLE is not set');
  return name;
};

/**
 * One table, several kinds of item. The access patterns come first, the keys follow (course: week 5).
 *
 *  Question                          Key
 *  List all tours                    index "listing": listPk = TOURS
 *  Open dates of one tour            pk = TOUR#id, sk between DATE#today and DATE#9999
 *  My bookings, by date              pk = USER#sub, sk begins with BOOKING#
 *  Everyone on one departure         index "listing": listPk = DEPARTURE#tour#date
 *  Was this press of Book seen?      pk = IDEM#sub#key
 *  Was this ticket sent?             pk = JOB#id
 */
export const key = {
  tour: (id: string) => ({ pk: `TOUR#${id}`, sk: 'META' }),
  date: (id: string, date: string) => ({ pk: `TOUR#${id}`, sk: `DATE#${date}` }),
  booking: (sub: string, id: string) => ({ pk: `USER#${sub}`, sk: `BOOKING#${id}` }),
  idem: (sub: string, k: string) => ({ pk: `IDEM#${sub}#${k}`, sk: 'REQUEST' }),
  job: (id: string) => ({ pk: `JOB#${id}`, sk: 'TICKET' }),
};
export const listing = { tours: 'TOURS', departure: (tour: string, date: string) => `DEPARTURE#${tour}#${date}` };

export type Booking = { id: string; tourId: string; tourName: string; date: string; seats: number; total: number; status: 'CONFIRMED' | 'CANCELLED'; createdAt: string };
export type StoredBooking = Booking & { pk: string; sk: string; type: 'BOOKING'; listPk: string; listSk: string };
