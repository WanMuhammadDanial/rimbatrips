import * as cdk from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import * as iam from 'aws-cdk-lib/aws-iam';

const HOST = 'token.actions.githubusercontent.com';

/**
 * Lets GitHub deploy without a stored key. Deploy once, from your own machine:
 *   npx cdk deploy Rimba-pipeline -c github=$(bash tools/github-id.sh your-name/rimbatrips)
 * Repositories made after 15 July 2026 identify themselves with numbers: owner@123/repo@456. Older ones as owner/repo.
 * The numbers stop somebody from taking over a deleted repository name and getting your role.
 */
export class PipelineStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: cdk.StackProps & { github: string }) {
    super(scope, id, props);
    if (!/^[\w.-]+(@\d+)?\/[\w.-]+(@\d+)?$/.test(props.github)) throw new Error('Give the repository as owner@123/repo@456, see tools/github-id.sh');
    cdk.Tags.of(this).add('project', 'rimbatrips');

    const provider = new iam.OidcProviderNative(this, 'GitHub', { url: 'https://' + HOST, clientIds: ['sts.amazonaws.com'] });
    for (const environment of ['dev', 'production'] as const) {
      const role = new iam.Role(this, 'Deploy-' + environment, {
        roleName: `rimba-deploy-${environment}`, maxSessionDuration: cdk.Duration.hours(1),
        // Exactly one repository and one GitHub environment. The "production" environment waits for a person.
        assumedBy: new iam.WebIdentityPrincipal(provider.oidcProviderArn, { StringEquals: { [HOST + ':aud']: 'sts.amazonaws.com', [HOST + ':sub']: `repo:${props.github}:environment:${environment}` } }),
      });
      // It may only borrow the roles that "cdk bootstrap" made, and read the stack's outputs for the smoke test.
      role.addToPolicy(new iam.PolicyStatement({ actions: ['sts:AssumeRole'], resources: ['deploy', 'file-publishing', 'lookup'].map((r) => `arn:aws:iam::${this.account}:role/cdk-hnb659fds-${r}-role-${this.account}-${this.region}`) }));
      role.addToPolicy(new iam.PolicyStatement({ actions: ['cloudformation:DescribeStacks'], resources: [`arn:aws:cloudformation:${this.region}:${this.account}:stack/Rimba-${environment === 'dev' ? 'dev' : 'prod'}/*`] }));
      new cdk.CfnOutput(this, 'Role-' + environment, { value: role.roleArn });
    }
  }
}
