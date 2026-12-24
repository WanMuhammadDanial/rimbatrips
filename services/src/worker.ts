/**
 * Tells the guides about a booking. A queue may deliver the same job twice, so each job has a state:
 *   (nothing) -> SENDING, held for 60 seconds -> DONE
 * Crash before sending: the hold runs out and the retry sends. Crash after sending, before DONE: the guide may get one
 * message twice. For a notification, twice is better than never (docs/adr/0003).
 */
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { db, key, table } from './lib/db.ts';
import { log } from './lib/log.ts';

const sns = new SNSClient({});
const HOLD_SECONDS = 60, KEEP_SECONDS = 30 * 86_400;

export const deps = { publish: (message: string, subject: string) =>
  sns.send(new PublishCommand({ TopicArn: process.env.TOPIC_ARN, Subject: subject, Message: message })) as Promise<unknown> };

/** True when this copy may send. False when the job is finished. Throws when another copy is busy with it. */
async function claim(id: string, now: number): Promise<boolean> {
  try {
    await db.send(new UpdateCommand({
      TableName: table(), Key: key.job(id),
      UpdateExpression: 'SET #s = :sending, heldUntil = :until, expiresAt = :ttl, #t = :type',
      ConditionExpression: 'attribute_not_exists(pk) OR (#s = :sending AND heldUntil < :now)',
      ExpressionAttributeNames: { '#s': 'status', '#t': 'type' },
      ExpressionAttributeValues: { ':sending': 'SENDING', ':until': now + HOLD_SECONDS, ':now': now, ':ttl': now + KEEP_SECONDS, ':type': 'JOB' },
    }));
    return true;
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
    const { Item } = await db.send(new GetCommand({ TableName: table(), Key: key.job(id), ConsistentRead: true }));
    if (Item?.status === 'DONE') return false;
    throw new Error('another copy is working on this job');
  }
}

const finish = (id: string) => db.send(new UpdateCommand({
  TableName: table(), Key: key.job(id), UpdateExpression: 'SET #s = :done', ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':done': 'DONE' } }));
const release = (id: string) => db.send(new UpdateCommand({
  TableName: table(), Key: key.job(id), UpdateExpression: 'SET heldUntil = :zero', ExpressionAttributeValues: { ':zero': 0 } }));

export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];
  for (const record of event.Records) {
    try {
      const job = JSON.parse(record.body) as { bookingId?: string; tourName?: string; date?: string; seats?: number };
      if (!job.bookingId) throw new Error('job has no bookingId');
      if (!(await claim(job.bookingId, Math.floor(Date.now() / 1000)))) { log.info('repeat skipped', { bookingId: job.bookingId }); continue; }
      try {
        await deps.publish(`New booking ${job.bookingId}\n${job.tourName} on ${job.date}, ${job.seats} seat(s).`, 'RimbaTrips: new booking');
      } catch (error) { await release(job.bookingId); throw error; }
      await finish(job.bookingId);
      log.info('guides told', { bookingId: job.bookingId });
    } catch (error) {
      log.error('job failed', error, { messageId: record.messageId, tries: record.attributes?.ApproximateReceiveCount });
      batchItemFailures.push({ itemIdentifier: record.messageId });   // only this one is retried
    }
  }
  return { batchItemFailures };
};
