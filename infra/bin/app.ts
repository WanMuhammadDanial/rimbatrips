import * as cdk from 'aws-cdk-lib';
import { settings } from '../lib/config.ts';
import { RimbaStack } from '../lib/rimba-stack.ts';

const app = new cdk.App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION };
for (const s of Object.values(settings))
  new RimbaStack(app, `Rimba-${s.stage}`, { env, settings: s, opsEmail: process.env.OPS_EMAIL, description: `RimbaTrips ${s.stage}` });
