/** Puts the made-up tours into a deployed dev table:  npx tsx tools/seed.ts Rimba-dev */
import { execFileSync } from 'node:child_process';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { seedItems } from './seed-data.ts';

export function outputs(stack: string): Record<string, string> {
  if (!/^Rimba-[a-z]+$/.test(stack)) throw new Error('Give a stack name such as Rimba-dev');
  const raw = execFileSync('aws', ['cloudformation', 'describe-stacks', '--stack-name', stack, '--query', 'Stacks[0].Outputs', '--output', 'json'], { encoding: 'utf8' });
  return Object.fromEntries((JSON.parse(raw) as { OutputKey: string; OutputValue: string }[]).map((o) => [o.OutputKey, o.OutputValue]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const stack = process.argv[2] ?? 'Rimba-dev';
  if (stack === 'Rimba-prod' && !process.argv.includes('--yes-production')) throw new Error('This overwrites seat numbers. Add --yes-production if you mean it.');
  const { TableName } = outputs(stack);
  const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const items = seedItems();
  for (const Item of items) await doc.send(new PutCommand({ TableName, Item }));
  console.log(`${items.length} items written to ${TableName}`);
}
