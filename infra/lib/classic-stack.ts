import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elb from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { CfnSchedule } from 'aws-cdk-lib/aws-scheduler';

/**
 * PAID WHILE IT EXISTS: about $0.07 an hour, about $50 a month if forgotten
 * (load balancer, two containers and four public addresses). Covers weeks 8, 9 and 11.
 * Off unless you ask for it:   npx cdk deploy Rimba-classic -c classic=yes
 * It asks AWS to delete itself after a few hours. That is a safety net, not a promise: run tools/leftovers.sh too.
 */
export class ClassicStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: cdk.StackProps & { hours: number }) {
    super(scope, id, props);
    if (!(props.hours >= 1 && props.hours <= 24)) throw new Error('hours must be from 1 to 24');
    cdk.Tags.of(this).add('project', 'rimbatrips');
    cdk.Tags.of(this).add('env', 'classic');

    // Private rooms without a way out ("isolated"): free. At work the containers live in private subnets behind a NAT Gateway.
    const vpc = new ec2.Vpc(this, 'Vpc', { ipAddresses: ec2.IpAddresses.cidr('10.20.0.0/16'), maxAzs: 2, natGateways: 0, restrictDefaultSecurityGroup: true,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24, mapPublicIpOnLaunch: false }, { name: 'data', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 }] });

    const door = new ec2.SecurityGroup(this, 'Door', { vpc, description: 'Load balancer: open to visitors', allowAllOutbound: false });
    const app = new ec2.SecurityGroup(this, 'App', { vpc, description: 'Containers: only from the load balancer' });
    door.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'visitors');
    door.addEgressRule(app, ec2.Port.tcp(8080), 'to the containers');
    app.addIngressRule(door, ec2.Port.tcp(8080), 'from the load balancer');

    const task = new ecs.FargateTaskDefinition(this, 'Task', { cpu: 256, memoryLimitMiB: 512, runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.X86_64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX } });
    const image = ecs.ContainerImage.fromAsset(fileURLToPath(new URL('../../legacy/quotes', import.meta.url)), { platform: Platform.LINUX_AMD64 });
    task.addContainer('quotes', { image, portMappings: [{ containerPort: 8080 }], stopTimeout: cdk.Duration.seconds(30),
      environment: { APP_VERSION: this.node.tryGetContext('version') ?? '1' },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'quotes', logGroup: new LogGroup(this, 'Logs', { retention: RetentionDays.ONE_WEEK, removalPolicy: cdk.RemovalPolicy.DESTROY }) }) });

    const service = new ecs.FargateService(this, 'Service', { cluster: new ecs.Cluster(this, 'Cluster', { vpc }), taskDefinition: task, desiredCount: 2,
      minHealthyPercent: 100, maxHealthyPercent: 200, circuitBreaker: { enable: true, rollback: true }, healthCheckGracePeriod: cdk.Duration.seconds(30),
      securityGroups: [app], vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC }, assignPublicIp: true });   // public address only to fetch the image without a NAT Gateway

    const lb = new elb.ApplicationLoadBalancer(this, 'Lb', { vpc, internetFacing: true, securityGroup: door, dropInvalidHeaderFields: true });
    lb.addListener('Http', { port: 80, open: false }).addTargets('Quotes', { port: 8080, protocol: elb.ApplicationProtocol.HTTP, targets: [service], deregistrationDelay: cdk.Duration.seconds(20),
      healthCheck: { path: '/health', interval: cdk.Duration.seconds(10), timeout: cdk.Duration.seconds(5), healthyThresholdCount: 2, unhealthyThresholdCount: 3 } });

    // The safety net: one scheduled call, "delete this stack".
    const janitor = new iam.Role(this, 'Janitor', { assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com', { conditions: { StringEquals: { 'aws:SourceAccount': this.account } } }) });
    janitor.addToPolicy(new iam.PolicyStatement({ actions: ['cloudformation:DeleteStack'], resources: [this.stackId] }));
    const at = new Date(Date.now() + props.hours * 3_600_000).toISOString().slice(0, 19);
    const schedule = new CfnSchedule(this, 'DeleteMyself', { scheduleExpression: `at(${at})`, scheduleExpressionTimezone: 'UTC', flexibleTimeWindow: { mode: 'OFF' },
      target: { arn: 'arn:aws:scheduler:::aws-sdk:cloudformation:deleteStack', roleArn: janitor.roleArn, input: JSON.stringify({ StackName: this.stackName }), retryPolicy: { maximumRetryAttempts: 5 } } });
    schedule.node.addDependency(janitor);

    new cdk.CfnOutput(this, 'QuotesUrl', { value: `http://${lb.loadBalancerDnsName}` });
    new cdk.CfnOutput(this, 'DeletesItselfAtUtc', { value: at });
  }
}
