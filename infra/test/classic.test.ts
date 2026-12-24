import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { expect, it } from 'vitest';
import { ClassicStack } from '../lib/classic-stack.ts';

const make = (hours = 4) => Template.fromStack(new ClassicStack(new cdk.App(), 'Rimba-classic', { env: { account: '111122223333', region: 'us-east-1' }, hours }));
const t = make();

it('avoids the NAT Gateway and big sizes', () => {
  t.resourceCountIs('AWS::EC2::NatGateway', 0);
  t.hasResourceProperties('AWS::ECS::TaskDefinition', { Cpu: '256', Memory: '512' });
  t.hasResourceProperties('AWS::ECS::Service', { DesiredCount: 2 });
});
it('lets only the load balancer reach the containers', () => {
  const open = Object.entries(t.findResources('AWS::EC2::SecurityGroup')).filter(([, r]) => JSON.stringify(r.Properties.SecurityGroupIngress ?? '').includes('0.0.0.0/0'));
  expect(open.map(([id]) => id.replace(/[0-9A-F]{8}$/, ''))).toEqual(['Door']);
  t.hasResourceProperties('AWS::EC2::SecurityGroupIngress', { FromPort: 8080, SourceSecurityGroupId: Match.anyValue() });
});
it('goes back by itself when a release is broken', () => {
  t.hasResourceProperties('AWS::ECS::Service', { DeploymentConfiguration: { DeploymentCircuitBreaker: { Enable: true, Rollback: true }, MinimumHealthyPercent: 100 } });
});
it('has a safety net that can delete this stack and nothing else', () => {
  t.hasResourceProperties('AWS::Scheduler::Schedule', { ScheduleExpression: Match.stringLikeRegexp('^at\\(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\)$'), Target: { Arn: 'arn:aws:scheduler:::aws-sdk:cloudformation:deleteStack' } });
  t.hasResourceProperties('AWS::IAM::Policy', { PolicyDocument: { Statement: [{ Action: 'cloudformation:DeleteStack', Effect: 'Allow', Resource: { Ref: 'AWS::StackId' } }] } });
  expect(() => make(100)).toThrow(/1 to 24/);
});
