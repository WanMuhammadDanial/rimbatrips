import * as cdk from 'aws-cdk-lib';
import { settings } from '../lib/config.ts';
import { ClassicStack } from '../lib/classic-stack.ts';
import { PipelineStack } from '../lib/pipeline-stack.ts';
import { RimbaStack } from '../lib/rimba-stack.ts';

const app = new cdk.App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION };
for (const s of Object.values(settings))
  new RimbaStack(app, `Rimba-${s.stage}`, { env, settings: s, opsEmail: process.env.OPS_EMAIL, description: `RimbaTrips ${s.stage}` });

// Paid while it exists, so it is not even listed unless you ask: -c classic=yes (and -c hours=4)
if (app.node.tryGetContext('classic') === 'yes')
  new ClassicStack(app, 'Rimba-classic', { env, hours: Number(app.node.tryGetContext('hours') ?? 4), description: 'RimbaTrips classic (PAID while it exists)' });

const github = app.node.tryGetContext('github') as string | undefined;
if (github) new PipelineStack(app, 'Rimba-pipeline', { env, github, description: 'RimbaTrips: lets GitHub deploy' });
