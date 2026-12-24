/**
 * Reads the table's change stream and puts one job per new booking on the queue.
 * Why not send the job from the API? Because "save, then send" can crash in between and lose the ticket.
 * The stream only contains what was really saved, so saved always means sent (the "transactional outbox" idea).
 */
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import type { DynamoDBBatchResponse, DynamoDBStreamEvent } from 'aws-lambda';
import type { StoredBooking } from './lib/db.ts';
import { log } from './lib/log.ts';

const sqs = new SQSClient({});

export const handler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
  for (const record of event.Records) {
    try {
      if (record.eventName !== 'INSERT' || !record.dynamodb?.NewImage) continue;
      const item = unmarshall(record.dynamodb.NewImage as Record<string, AttributeValue>) as StoredBooking;
      if (item.type !== 'BOOKING') continue;
      const { id, tourId, tourName, date, seats } = item;   // no customer details in the message
      await sqs.send(new SendMessageCommand({ QueueUrl: process.env.QUEUE_URL, MessageBody: JSON.stringify({ bookingId: id, tourId, tourName, date, seats }) }));
      log.info('job queued', { bookingId: id });
    } catch (error) {
      log.error('relay failed', error, { sequence: record.dynamodb?.SequenceNumber });
      // Stream records are in order: report the first failure, and Lambda retries from there.
      return { batchItemFailures: [{ itemIdentifier: record.dynamodb?.SequenceNumber ?? '' }] };
    }
  }
  return { batchItemFailures: [] };
};
