import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { expect, it } from 'vitest';
import { PipelineStack } from '../lib/pipeline-stack.ts';

const make = (github: string) => Template.fromStack(new PipelineStack(new cdk.App(), 'P', { env: { account: '111122223333', region: 'us-east-1' }, github }));

it('trusts one repository and one environment per role, without wildcards', () => {
  const roles = Object.values(make('me@12/rimbatrips@34').findResources('AWS::IAM::Role'));
  const conditions = roles.map((r) => r.Properties.AssumeRolePolicyDocument.Statement[0].Condition);
  expect(conditions.map((c) => c.StringEquals['token.actions.githubusercontent.com:sub']).sort()).toEqual(['repo:me@12/rimbatrips@34:environment:dev', 'repo:me@12/rimbatrips@34:environment:production']);
  expect(conditions.every((c) => c.StringEquals['token.actions.githubusercontent.com:aud'] === 'sts.amazonaws.com' && !c.StringLike)).toBe(true);
});
it.each(['*', 'me/*', 'me', 'me/x:ref', ''])('refuses the repository "%s"', (g) => { expect(() => make(g)).toThrow(/owner@123/); });
