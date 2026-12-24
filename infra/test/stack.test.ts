import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { tableShape } from '../../tools/aws-local.ts';
import { settings } from '../lib/config.ts';
import { RimbaStack } from '../lib/rimba-stack.ts';

const env = { account: '111122223333', region: 'us-east-1' };
const make = (stage: 'dev' | 'prod') => Template.fromStack(new RimbaStack(new cdk.App(), 'T-' + stage, { env, settings: settings[stage], opsEmail: 'ops@example.com' }));
const t = { dev: make('dev'), prod: make('prod') };
type Res = { Type: string; Properties?: Record<string, any>; DeletionPolicy?: string };
const all = (x: Template) => Object.entries(x.toJSON().Resources as Record<string, Res>);
const arr = <T>(v: T | T[]) => (Array.isArray(v) ? v : [v]);

describe.each(['dev', 'prod'] as const)('%s', (stage) => {
  const x = t[stage];

  it('contains nothing that is billed by the hour', () => {
    const costly = /NatGateway|LoadBalancer|::RDS::|::EC2::Instance|::ECS::Service|ElastiCache|OpenSearch|::EKS::|TransitGateway|VPCEndpoint|SecretsManager|::KMS::Key|WAFv2|ProvisionedConcurrency|HostedZone/;
    expect(all(x).filter(([, r]) => costly.test(r.Type)).map(([id]) => id)).toEqual([]);
  });

  it('gives no custom role a wildcard action or, outside AWS-made helpers, a wildcard resource', () => {
    for (const [id, r] of all(x).filter(([, r]) => r.Type === 'AWS::IAM::Policy')) {
      const helper = /CDKBucketDeployment|CustomS3AutoDelete/.test(id);
      for (const st of r.Properties!.PolicyDocument.Statement) {
        const actions = arr<string>(st.Action);
        if (!helper) expect(actions.filter((a) => a.includes('*')), id).toEqual([]);
        if (!helper && !actions.includes('dynamodb:ListStreams')) expect(arr(st.Resource), id).not.toContain('*');
      }
    }
  });

  it('never lets the public catalogue write', () => {
    const policy = all(x).find(([id]) => id.startsWith('CatalogServiceRoleDefaultPolicy'))![1];
    expect(policy.Properties!.PolicyDocument.Statement.flatMap((s: any) => arr(s.Action)).sort()).toEqual(['dynamodb:GetItem', 'dynamodb:Query']);
  });

  it('asks for a login on every route except the catalogue', () => {
    const routes = all(x).filter(([, r]) => r.Type === 'AWS::ApiGatewayV2::Route').map(([, r]) => [r.Properties!.RouteKey, r.Properties!.AuthorizationType ?? 'NONE']);
    expect(Object.fromEntries(routes)).toEqual({ 'GET /tours': 'NONE', 'GET /tours/{id}/dates': 'NONE', 'GET /my/bookings': 'JWT', 'POST /bookings': 'JWT', 'DELETE /my/bookings/{id}': 'JWT' });
  });

  it('keeps buckets private and expires every log', () => {
    x.allResourcesProperties('AWS::S3::Bucket', { PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true } });
    x.allResourcesProperties('AWS::Logs::LogGroup', { RetentionInDays: Match.anyValue() });
  });

  it('has the same table shape as the local tests use', () => {
    x.hasResourceProperties('AWS::DynamoDB::Table', { KeySchema: [...tableShape.KeySchema],
      GlobalSecondaryIndexes: [Match.objectLike({ IndexName: 'listing', KeySchema: [...tableShape.GlobalSecondaryIndexes[0].KeySchema] })] });
  });

  it('hides a job for at least 6 times the worker timeout', () => {
    const worker = all(x).find(([id, r]) => r.Type === 'AWS::Lambda::Function' && id.startsWith('Worker'))![1].Properties!.Timeout;
    const jobs = all(x).find(([id, r]) => r.Type === 'AWS::SQS::Queue' && id.startsWith('Jobs'))![1].Properties!.VisibilityTimeout;
    expect(jobs).toBeGreaterThanOrEqual(worker * 6);
  });
});

it('stays inside the always-free limits with dev and prod together', () => {
  let read = 0, write = 0, alarms = 0;
  for (const x of Object.values(t)) for (const [, r] of all(x)) {
    if (r.Type === 'AWS::CloudWatch::Alarm') alarms++;
    if (r.Type !== 'AWS::DynamoDB::Table') continue;
    for (const c of [r.Properties!, ...r.Properties!.GlobalSecondaryIndexes]) { read += c.ProvisionedThroughput.ReadCapacityUnits; write += c.ProvisionedThroughput.WriteCapacityUnits; }
  }
  expect(read).toBeLessThanOrEqual(25); expect(write).toBeLessThanOrEqual(25); expect(alarms).toBeLessThanOrEqual(10);
});

it('protects production data and nothing in dev', () => {
  t.prod.hasResource('AWS::DynamoDB::Table', { DeletionPolicy: 'Retain', Properties: { DeletionProtectionEnabled: true } });
  t.dev.hasResource('AWS::DynamoDB::Table', { DeletionPolicy: 'Delete' });
  const text = JSON.stringify(t.prod.toJSON());
  expect(text).not.toContain('localhost');
});
