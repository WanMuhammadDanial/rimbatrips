import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cf from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cw from 'aws-cdk-lib/aws-cloudwatch';
import { SnsAction } from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as ddb from 'aws-cdk-lib/aws-dynamodb';
import { Architecture, FilterCriteria, FilterRule, Runtime, StartingPosition } from 'aws-cdk-lib/aws-lambda';
import { DynamoEventSource, SqsDlq, SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup } from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { BucketDeployment, CacheControl, Source } from 'aws-cdk-lib/aws-s3-deployment';
import * as sns from 'aws-cdk-lib/aws-sns';
import { EmailSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Settings } from './config.ts';

const path = (p: string) => fileURLToPath(new URL('../../' + p, import.meta.url));

export interface RimbaProps extends cdk.StackProps { settings: Settings; opsEmail?: string }

export class RimbaStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: RimbaProps) {
    super(scope, id, props);
    const s = props.settings;
    const removalPolicy = s.keepData ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY;
    cdk.Tags.of(this).add('project', 'rimbatrips');
    cdk.Tags.of(this).add('env', s.stage);

    // ---- Data (week 5). 5+5 units each for table and index: dev and prod together use 20 of the 25 always-free units.
    const units = { readCapacity: 5, writeCapacity: 5 };
    const S = ddb.AttributeType.STRING;
    const table = new ddb.Table(this, 'Table', {
      partitionKey: { name: 'pk', type: S }, sortKey: { name: 'sk', type: S }, ...units,
      stream: ddb.StreamViewType.NEW_IMAGE, timeToLiveAttribute: 'expiresAt', removalPolicy, deletionProtection: s.keepData,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: s.pointInTimeRecovery },
    });
    table.addGlobalSecondaryIndex({ indexName: 'listing', partitionKey: { name: 'listPk', type: S }, sortKey: { name: 'listSk', type: S }, ...units });

    // ---- Functions (week 4). One role each, with only what that code does.
    const fn = (name: string, timeout: number, environment: Record<string, string> = {}) => new NodejsFunction(this, name, {
      entry: path(`services/src/${name.toLowerCase()}.ts`), depsLockFilePath: path('package-lock.json'), projectRoot: path('.'),
      runtime: Runtime.NODEJS_24_X, architecture: Architecture.ARM_64, memorySize: 256, timeout: cdk.Duration.seconds(timeout),
      environment: { STAGE: s.stage, TABLE: table.tableName, NODE_OPTIONS: '--enable-source-maps', ...environment },
      bundling: { format: OutputFormat.ESM, target: 'node24', sourceMap: true, minify: false, mainFields: ['module', 'main'] },
      logGroup: new LogGroup(this, name + 'Logs', { retention: s.logDays, removalPolicy: cdk.RemovalPolicy.DESTROY }),
    });
    const allow = (f: NodejsFunction, ...actions: string[]) => table.grant(f, ...actions.map((a) => 'dynamodb:' + a));
    const catalog = fn('Catalog', 10), bookings = fn('Bookings', 10);
    allow(catalog, 'GetItem', 'Query');
    allow(bookings, 'GetItem', 'Query', 'PutItem', 'UpdateItem');   // transactions use these same permissions

    // ---- After the booking (week 7): change stream -> relay -> queue -> worker -> guides
    const queueBase = { enforceSSL: true, encryption: sqs.QueueEncryption.SQS_MANAGED };
    const deadJobs = new sqs.Queue(this, 'DeadJobs', { ...queueBase, retentionPeriod: cdk.Duration.days(14) });
    const jobs = new sqs.Queue(this, 'Jobs', { ...queueBase, visibilityTimeout: cdk.Duration.seconds(120), deadLetterQueue: { queue: deadJobs, maxReceiveCount: 5 } });
    const guides = new sns.Topic(this, 'Guides', { enforceSSL: true });
    const relay = fn('Relay', 10, { QUEUE_URL: jobs.queueUrl }), worker = fn('Worker', 20, { TOPIC_ARN: guides.topicArn });
    jobs.grantSendMessages(relay);
    guides.grantPublish(worker);
    allow(worker, 'GetItem', 'UpdateItem');
    relay.addEventSource(new DynamoEventSource(table, {
      startingPosition: StartingPosition.TRIM_HORIZON, batchSize: 25, retryAttempts: 10, reportBatchItemFailures: true, bisectBatchOnError: true,
      onFailure: new SqsDlq(deadJobs),
      filters: [FilterCriteria.filter({ eventName: FilterRule.isEqual('INSERT'), dynamodb: { NewImage: { type: { S: FilterRule.isEqual('BOOKING') } } } })],
    }));
    worker.addEventSource(new SqsEventSource(jobs, { batchSize: 5, reportBatchItemFailures: true, maxConcurrency: 2 }));

    // ---- Website (week 3): private bucket, CloudFront in front
    const bucket = new s3.Bucket(this, 'Web', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true, encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY, autoDeleteObjects: true,   // only built files: Git can always recreate them
    });
    const region = this.region;
    const headers = new cf.ResponseHeadersPolicy(this, 'Headers', { securityHeadersBehavior: {
      contentSecurityPolicy: { override: true, contentSecurityPolicy: [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'",
        `connect-src 'self' https://*.execute-api.${region}.amazonaws.com https://cognito-idp.${region}.amazonaws.com https://*.auth.${region}.amazoncognito.com`,
      ].join('; ') },
      strictTransportSecurity: { override: true, accessControlMaxAge: cdk.Duration.days(365) },
      contentTypeOptions: { override: true }, referrerPolicy: { override: true, referrerPolicy: cf.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN },
    } });
    const cdn = new cf.Distribution(this, 'Cdn', {
      defaultRootObject: 'index.html', priceClass: cf.PriceClass.PRICE_CLASS_ALL,
      defaultBehavior: { origin: S3BucketOrigin.withOriginAccessControl(bucket), viewerProtocolPolicy: cf.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cf.CachePolicy.CACHING_OPTIMIZED, responseHeadersPolicy: headers },
      // /tours/sipadan is an Angular route, not a file. S3 answers 403; give the browser index.html instead.
      errorResponses: [{ httpStatus: 403, responseHttpStatus: 200, responsePagePath: '/index.html', ttl: cdk.Duration.seconds(0) }],
    });
    const site = `https://${cdn.distributionDomainName}`;
    const origins = s.localLogin ? [site, 'http://localhost:4200'] : [site];

    // ---- Login (week 6)
    const users = new cognito.UserPool(this, 'Users', {
      selfSignUpEnabled: true, signInAliases: { email: true }, autoVerify: { email: true }, signInCaseSensitive: false,
      passwordPolicy: { minLength: 12, requireDigits: false, requireLowercase: false, requireUppercase: false, requireSymbols: false },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY, featurePlan: cognito.FeaturePlan.ESSENTIALS,   // PLUS has no free allowance
      removalPolicy, deletionProtection: s.keepData,
    });
    const domain = users.addDomain('Domain', { cognitoDomain: { domainPrefix: `rimbatrips-${s.stage}-${this.account}` } });
    const client = users.addClient('Browser', {
      generateSecret: false, preventUserExistenceErrors: true, authFlows: {},   // the password only ever goes to the Cognito page
      accessTokenValidity: cdk.Duration.hours(1), idTokenValidity: cdk.Duration.hours(1), refreshTokenValidity: cdk.Duration.days(7),
      oAuth: { flows: { authorizationCodeGrant: true }, scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL],
        callbackUrls: origins.map((o) => o + '/login/done'), logoutUrls: origins.map((o) => o + '/') },
    });

    // ---- API (weeks 4 and 6)
    const api = new apigw.HttpApi(this, 'Http', { createDefaultStage: false, corsPreflight: {
      allowOrigins: origins, allowHeaders: ['authorization', 'content-type', 'idempotency-key'],
      allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST, apigw.CorsHttpMethod.DELETE], maxAge: cdk.Duration.hours(1) } });
    api.addStage('Live', { autoDeploy: true, throttle: { rateLimit: s.requestsPerSecond, burstLimit: s.requestsPerSecond * 2 } });
    const customer = new HttpJwtAuthorizer('Customer', `https://cognito-idp.${region}.amazonaws.com/${users.userPoolId}`, { jwtAudience: [client.userPoolClientId] });
    const open = new HttpLambdaIntegration('Catalog', catalog), mine = new HttpLambdaIntegration('Bookings', bookings);
    const { GET, POST, DELETE } = apigw.HttpMethod;
    api.addRoutes({ path: '/tours', methods: [GET], integration: open });
    api.addRoutes({ path: '/tours/{id}/dates', methods: [GET], integration: open });
    api.addRoutes({ path: '/my/bookings', methods: [GET], integration: mine, authorizer: customer });
    api.addRoutes({ path: '/bookings', methods: [POST], integration: mine, authorizer: customer });
    api.addRoutes({ path: '/my/bookings/{id}', methods: [DELETE], integration: mine, authorizer: customer });

    // ---- Upload the site. config.json is written here, so one build serves dev and prod.
    const built = path('web/dist/web/browser');
    const placeholder = Source.data('index.html', '<h1>RimbaTrips</h1><p>Run "npm run build" in web/ and deploy again.</p>');
    new BucketDeployment(this, 'Upload', {
      destinationBucket: bucket, distribution: cdn, distributionPaths: ['/index.html', '/config.json'], memoryLimit: 256,
      cacheControl: [CacheControl.maxAge(cdk.Duration.minutes(5))],
      logGroup: new LogGroup(this, 'UploadLogs', { retention: s.logDays, removalPolicy: cdk.RemovalPolicy.DESTROY }),
      prune: false,   // a tab opened before the deploy may still ask for yesterday's files
      sources: [existsSync(built + '/index.html') ? Source.asset(built, { exclude: ['config.json'] }) : placeholder,
        Source.jsonData('config.json', { stage: s.stage, api: api.apiEndpoint, login: {
          authority: `https://cognito-idp.${region}.amazonaws.com/${users.userPoolId}`, clientId: client.userPoolClientId, domain: domain.baseUrl() } })],
    });

    // ---- Watching (week 14). 4 alarms per stage: dev and prod together stay inside the 10 free ones.
    const ops = new sns.Topic(this, 'Ops', { enforceSSL: true });
    if (props.opsEmail) ops.addSubscription(new EmailSubscription(props.opsEmail));
    const minute = { period: cdk.Duration.minutes(1), statistic: 'Sum' };
    const alarm = (name: string, metric: cw.IMetric, threshold: number, alarmDescription: string, evaluationPeriods = 1) => {
      const a = new cw.Alarm(this, name, { metric, threshold, evaluationPeriods, alarmDescription,
        comparisonOperator: cw.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD, treatMissingData: cw.TreatMissingData.NOT_BREACHING });
      a.addAlarmAction(new SnsAction(ops)); a.addOkAction(new SnsAction(ops)); return a;
    };
    const book = 'docs/runbooks/';
    const alarms = [
      alarm('BookingErrors', bookings.metricErrors(minute), 1, `Customers cannot book. Runbook: ${book}booking-errors.md`),
      alarm('CatalogErrors', catalog.metricErrors(minute), 3, `The tour list fails. Runbook: ${book}booking-errors.md`),
      alarm('Throttled', new cw.MathExpression({ expression: 'a + b', usingMetrics: { a: bookings.metricThrottles(minute), b: catalog.metricThrottles(minute) }, period: minute.period }), 5, `Requests are refused. Runbook: ${book}throttled.md`),
      alarm('StuckJobs', deadJobs.metricApproximateNumberOfMessagesVisible({ period: cdk.Duration.minutes(5), statistic: 'Maximum' }), 1, `A guide was not told about a booking. Runbook: ${book}stuck-jobs.md`),
    ];
    new cw.Dashboard(this, 'Dashboard', { dashboardName: `rimbatrips-${s.stage}`, widgets: [
      [new cw.AlarmStatusWidget({ title: 'Is anything wrong?', alarms, width: 24, height: 3 })],
      [new cw.GraphWidget({ title: 'Calls', width: 8, left: [catalog.metricInvocations(), bookings.metricInvocations()] }),
       new cw.GraphWidget({ title: 'Errors', width: 8, left: [catalog.metricErrors(), bookings.metricErrors(), relay.metricErrors(), worker.metricErrors()] }),
       new cw.GraphWidget({ title: 'Slowest 5% (ms)', width: 8, left: [catalog.metricDuration({ statistic: 'p95' }), bookings.metricDuration({ statistic: 'p95' })] })],
      [new cw.GraphWidget({ title: 'Jobs waiting / dead', width: 12, left: [jobs.metricApproximateNumberOfMessagesVisible(), deadJobs.metricApproximateNumberOfMessagesVisible()] }),
       new cw.GraphWidget({ title: 'Table units used', width: 12, left: [table.metricConsumedReadCapacityUnits(), table.metricConsumedWriteCapacityUnits()] })],
    ] });

    for (const [name, value] of Object.entries({ SiteUrl: site, ApiUrl: api.apiEndpoint, TableName: table.tableName, GuidesTopic: guides.topicArn,
      DeadJobsUrl: deadJobs.queueUrl, JobsUrl: jobs.queueUrl, BookingsFunction: bookings.functionName, UserPoolId: users.userPoolId, ClientId: client.userPoolClientId }))
      new cdk.CfnOutput(this, name, { value });
  }
}
