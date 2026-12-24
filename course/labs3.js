window.MODULES.push(
{ id:'pipeline', phase:3, week:'12-13', hours:10, title:'Code that builds AWS', short:'Infrastructure in Git, deployed by a pipeline.',
  tools:[['CloudFormation','free'],['CDK','free'],['GitHub Actions','free']], cost:{kind:'free', text:'About $0. CDK and CloudFormation have no charge. GitHub Actions is free for public repositories and has a monthly free allowance for private ones.'},
  scenario:'You have typed about a hundred commands so far. The owner now wants an **exact copy for testing**, and a new colleague asks how production was built. The honest answer is "I would have to look at my terminal history". That is not good enough.',
  steps:[
   { t:'Start a CDK project', cmd:R`source ~/rimba.env
mkdir -p ~/rimba-infra && cd ~/rimba-infra
npx aws-cdk@latest init app --language typescript
mkdir -p api && cp ~/rimba-api/index.mjs api/`, why:'**CDK** lets you describe infrastructure in TypeScript, which you already know. It turns into a **CloudFormation** template, the format AWS itself runs. Terraform does the same job for many clouds and is just as common; the idea carries over.', see:'A project with `bin/` and `lib/` folders.' },
   { t:'Describe modules 4 and 5 in one file', cmd:R`cat > lib/rimba-infra-stack.ts <<'EOT'
import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { AttributeType, Table } from 'aws-cdk-lib/aws-dynamodb';
import { Architecture, Code, Function, Runtime } from 'aws-cdk-lib/aws-lambda';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';

interface Props extends cdk.StackProps { stage: 'dev' | 'prod' }

export class RimbaInfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: Props) {
    super(scope, id, props);
    const prod = props.stage === 'prod';

    const table = new Table(this, 'Bookings', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
      sortKey: { name: 'sk', type: AttributeType.STRING },
      readCapacity: 5, writeCapacity: 5,
      removalPolicy: prod ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
    });

    const fn = new Function(this, 'Api', {
      runtime: Runtime.NODEJS_24_X, architecture: Architecture.ARM_64,
      handler: 'index.handler', code: Code.fromAsset('api'),
      timeout: cdk.Duration.seconds(10), memorySize: 256,
      environment: { TABLE: table.tableName, STAGE: props.stage },
      logGroup: new LogGroup(this, 'ApiLogs', {
        retention: RetentionDays.ONE_WEEK, removalPolicy: cdk.RemovalPolicy.DESTROY }),
    });
    table.grantReadWriteData(fn);

    const api = new HttpApi(this, 'Http');
    api.addRoutes({ path: '/my/bookings', methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration('ApiInt', fn) });

    cdk.Tags.of(this).add('project', 'rimbatrips');
    cdk.Tags.of(this).add('env', props.stage);
    new cdk.CfnOutput(this, 'Url', { value: api.apiEndpoint });
  }
}
EOT
cat > bin/rimba-infra.ts <<'EOT'
import * as cdk from 'aws-cdk-lib';
import { RimbaInfraStack } from '../lib/rimba-infra-stack';
const app = new cdk.App();
for (const stage of ['dev', 'prod'] as const)
  new RimbaInfraStack(app, 'Rimba-' + stage, { stage,
    env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION } });
EOT
sed -i.bak 's/"rimba-bookings"/process.env.TABLE/' api/index.mjs
rm -f test/*.ts
npx cdk synth Rimba-dev | head -40`, why:'Look at `grantReadWriteData`: one line writes the policy you wrote by hand in module 2. The production table is **kept** if somebody deletes the stack; the test one is not. Add the login from module 6 yourself: it is this week\'s exercise.', see:'A CloudFormation template. Nothing has been created yet.' },
   { t:'Read the plan, then deploy', cmd:R`npx cdk bootstrap          # once per account and Region
npx cdk diff Rimba-dev
npx cdk deploy Rimba-dev`, why:'`diff` is the habit that saves careers. Look for the word **replace**: on a database it means "delete and create an empty one".', see:'The new URL. It answers `400 user is required` until you add the login.' },
   { t:'Let GitHub in without a key', cmd:R`# Create the repository on GitHub first. New repositories identify themselves with numbers.
export REPO=your-name/rimba-infra
export GH=$(curl -s https://api.github.com/repos/$REPO | node -e 'const r=JSON.parse(require("fs").readFileSync(0));console.log(r.owner.login+"@"+r.owner.id+"/"+r.name+"@"+r.id)')
echo $GH          # like your-name@1234/rimba-infra@5678. Private repository? Use: gh api repos/$REPO
aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com
cat > gh-trust.json <<EOT
{ "Version":"2012-10-17","Statement":[{ "Effect":"Allow",
  "Principal":{"Federated":"arn:aws:iam::$ACCOUNT:oidc-provider/token.actions.githubusercontent.com"},
  "Action":"sts:AssumeRoleWithWebIdentity",
  "Condition":{"StringEquals":{
    "token.actions.githubusercontent.com:aud":"sts.amazonaws.com",
    "token.actions.githubusercontent.com:sub":"repo:$GH:ref:refs/heads/main"}} }] }
EOT
aws iam create-role --role-name rimba-deploy --assume-role-policy-document file://gh-trust.json --query Role.Arn
cat > gh-policy.json <<EOT
{ "Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"sts:AssumeRole","Resource":"arn:aws:iam::$ACCOUNT:role/cdk-*"}] }
EOT
aws iam put-role-policy --role-name rimba-deploy --policy-name cdk --policy-document file://gh-policy.json`, why:'GitHub proves "I am the main branch of this repo" and receives credentials that expire within the hour. The `sub` line is the lock: forget it and **any repository on GitHub** could ask for your role. Repositories created after **15 July 2026** use the form with numbers; many older guides show names only, and AWS then answers "Not authorized to perform sts:AssumeRoleWithWebIdentity". For an older repository use `your-name/rimba-infra`.', see:'A provider ARN and a role ARN.' },
   { t:'Write the pipeline', cmd:R`mkdir -p .github/workflows && cat > .github/workflows/deploy.yml <<EOT
name: deploy
on: { push: { branches: [main] } }
permissions: { id-token: write, contents: read }
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version: 24, cache: npm }
      - run: npm ci
      - run: npx cdk synth --quiet
      - uses: aws-actions/configure-aws-credentials@v6
        with:
          role-to-assume: arn:aws:iam::$ACCOUNT:role/rimba-deploy
          aws-region: $AWS_REGION
      - run: npx cdk deploy Rimba-dev --require-approval never
EOT
git add -A && git commit -m "Deploy from main"`, why:'Create the repository on GitHub and push. From now on **merging is deploying**, and every change has an author, a review and a way back. Newer versions of these actions may exist: check their pages.', see:'A green run in the Actions tab.' },
   { t:'Add production with a human gate', why:'In GitHub, create an **environment** named `production` with a required reviewer. Copy the job, add `environment: production` and `needs: deploy`, and deploy `Rimba-prod`. The token\'s `sub` then ends in `:environment:production` instead of `:ref:refs/heads/main`, so give production **its own role** with that line in the trust policy. Required reviewers are free on public repositories; private ones may need a paid GitHub plan.', see:'The run waits for your click before production changes.' },
  ],
  cleanup:{ text:'Test stacks are cheap to rebuild, so destroy them. That is the point.', cmd:R`npx cdk destroy Rimba-dev` },
  work:['Most infrastructure pull requests are reviewed by reading the **diff**. Offer to review them: it is the quickest way to learn a company\'s system.','When reality and code differ ("drift"), somebody clicked in the console. Bring it back into code.'],
  ready:['Explain why clicking in the console does not scale','Spot a dangerous line in a diff','Explain how GitHub gets in without a key'] },

{ id:'operate', phase:3, week:'14', hours:7, title:'Watch it and protect it', short:'Know before the customer calls.',
  tools:[['CloudWatch','free'],['X-Ray','free'],['Parameter Store','free'],['CloudTrail','free'],['WAF','paid'],['GuardDuty','paid']],
  cost:{kind:'free', text:'$0 inside the free limits: 10 alarms, 10 custom metrics and 5 GB of logs a month. The security services at the end are paid and optional.'},
  scenario:'Friday, 9 pm. A deploy breaks bookings. Nobody notices until **Saturday morning, when a customer posts about it**. Eleven hours of lost sales. You make sure a machine notices within minutes.',
  steps:[
   { t:'Get an email when the API fails', cmd:R`source ~/rimba.env
export OPS=$(aws sns create-topic --name rimba-ops --tags Key=project,Value=rimbatrips --query TopicArn --output text)
aws sns subscribe --topic-arn $OPS --protocol email --notification-endpoint you@example.com
aws cloudwatch put-metric-alarm --alarm-name rimba-api-errors \
  --namespace AWS/Lambda --metric-name Errors --dimensions Name=FunctionName,Value=rimba-api \
  --statistic Sum --period 60 --evaluation-periods 1 --threshold 1 \
  --comparison-operator GreaterThanOrEqualToThreshold --treat-missing-data notBreaching \
  --alarm-actions $OPS --ok-actions $OPS`, why:'Alarm on what a **customer feels** (errors, slowness), not on what a machine feels (CPU at 80%). No traffic means no data, and that is not a failure, hence `notBreaching`.', see:'Confirm the email. The alarm shows OK in the console.' },
   { t:'Keep a way back, then break it', cmd:R`export GOOD=$(aws lambda publish-version --function-name rimba-api --query Version --output text)
cd ~ && mkdir -p broken && echo 'export const handler = async () => { throw new Error("boom"); };' > broken/index.mjs
(cd broken && zip -q ../broken.zip index.mjs)
aws lambda update-function-code --function-name rimba-api --zip-file fileb://broken.zip --query LastUpdateStatus
aws lambda wait function-updated-v2 --function-name rimba-api
for i in 1 2 3; do aws lambda invoke --function-name rimba-api out.json --query FunctionError; done`, why:'You practise the bad evening on a good afternoon. A published **version** is a frozen copy you can return to.', see:'`"Unhandled"` three times, and an email within a minute or two.' },
   { t:'Find the cause with a query', cmd:R`export QID=$(aws logs start-query --log-group-name /aws/lambda/rimba-api \
  --start-time $(( $(date +%s) - 3600 )) --end-time $(date +%s) \
  --query-string 'fields @timestamp, @message | filter @message like /ERROR|boom/ | sort @timestamp desc | limit 5' \
  --query queryId --output text)
sleep 5; aws logs get-query-results --query-id $QID --query 'results[*][1].value' --output text | head -20`, why:'**Logs Insights** searches millions of lines in seconds. It counts against the 5 GB, so always give it a short time window.', see:'`Error: boom`, with the line it came from.' },
   { t:'Go back first, investigate second', cmd:R`cd ~/rimba-api && aws lambda update-function-code --function-name rimba-api --zip-file fileb://api.zip --query LastUpdateStatus
# At work: point an alias at the good version, or run the pipeline on the previous commit.`, why:'Stop the bleeding, then look for the reason. Afterwards write a short **blameless** note: what happened, how we found out, what will stop it next time.', see:'An OK email.' },
   { t:'Store a secret properly, for free', cmd:R`read -rsp 'Paste a made-up API key: ' KEY; echo
aws ssm put-parameter --name /rimba/dev/payment-key --type SecureString --value "$KEY" \
  --tags Key=project,Value=rimbatrips --query Version
aws ssm get-parameter --name /rimba/dev/payment-key --query Parameter.Value --output text
aws ssm get-parameter --name /rimba/dev/payment-key --with-decryption --query Parameter.Value --output text`, why:'Never in code, never in Git. **Parameter Store** is free for standard parameters. **Secrets Manager** ($0.40 a month each) adds automatic rotation, which is why companies pay for it.', see:'First scrambled text, then the real value. Reading it needs permission, and is recorded.' },
   { t:'Ask "who did that?"', cmd:R`aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventSource,AttributeValue=lambda.amazonaws.com \
  --max-results 5 --query 'Events[].[EventTime,Username,EventName]' --output table`, why:'**CloudTrail** records management calls, with 90 days of history for free. It is the first place to look when something changed and nobody admits it.', see:'Your own updates, with times. They can take some minutes to appear.' },
   { t:'Know the paid guards', paid:{tool:'AWS WAF and GuardDuty', cost:'WAF: roughly $6 to $10 a month for a small site today, but its price model changes on 1 February 2027. GuardDuty: 30-day trial on a paid account, then usually a few dollars a month for a small one', what:'WAF blocks attacks such as SQL injection and bots before they reach you. GuardDuty watches the account for stolen credentials and strange behaviour.', skip:'Your throttling, private subnets, least privilege and MFA stop most of it for $0. On a **Paid**-plan account, CloudFront\'s $0 flat-rate plan includes WAF; Free-plan accounts cannot use it.'}, why:'Clients ask "do we need this?" For a brochure site, usually not. For payments or personal data, usually yes.' },
  ],
  cleanup:{ text:'Keep the alarm. Delete the test secret:', cmd:R`aws ssm delete-parameter --name /rimba/dev/payment-key` },
  work:['Teams measure themselves with **DORA** numbers: how often they deploy, how long it takes, how often it fails, and how fast they recover.','You may be put on call. A runbook, "if this alarm, do these three things", is worth more than another dashboard.'],
  ready:['Write an alarm that means a customer is hurt','Roll back before you investigate','Say where secrets go and where they never go'] },

{ id:'enterprise', phase:3, week:'15-16', hours:12, title:'Think like an enterprise', short:'Many accounts, disaster plans, and your final project.',
  tools:[['Well-Architected Tool','free'],['AWS Organizations','free'],['Certification exam','paid']],
  cost:{kind:'free', text:'$0 to $3 of credit, depending on how often you rebuild the servers part.'},
  scenario:'An airline wants to sell RimbaTrips packages. Its architects send **a 60-line questionnaire**: separate accounts, recovery times, who can read customer data, what it costs per booking. Your project is to answer it with something that runs.',
  steps:[
   { t:'Draw the accounts, but do not create them', why:'Enterprises give every environment its own AWS account, so a mistake in dev cannot touch prod. Draw: management, security and logs, shared, dev, prod. **Do not turn on AWS Organizations in this account:** AWS says that joining an organisation or setting up Control Tower ends your free-credit benefits. Learn it on paper until you are on a paid plan.', see:'One page with five boxes and one sentence each on why it is separate.' },
   { t:'Agree on the two disaster numbers', why:'**RPO**: how much data may we lose? **RTO**: how long may we be down? Backups give hours. A standby in a second zone gives a minute or two. A second Region gives minutes, for close to double the price. The business picks; you explain the bill.', see:'Two numbers for bookings and two for the catalogue. They should differ.' },
   { t:'Rebuild everything from an empty account', cmd:R`git clone https://github.com/$REPO rebuilt && cd rebuilt && npm ci
time npx cdk deploy Rimba-dev --require-approval never`, why:'If this works, you own the system. If it does not, you have found what lives only in the console. The measured time **is** your honest RTO for losing an environment.', see:'A working site and a number to put in your answer.' },
   { t:'Hold a game day', why:'Pick three and write down what you expected and what happened: remove a permission from the API role; send 50 broken messages to the queue; set the function\'s concurrency to 0; deploy broken code; delete the dev table and restore the data.', see:'At least one surprise. Fix it in code, not in the console.' },
   { t:'Review it as an architect would', why:'Open the free **Well-Architected Tool** in the console and answer the six areas: operations, security, reliability, performance, cost, sustainability. Then write three short **decision records**: why DynamoDB for bookings, why Lambda instead of containers, why one Region.', see:'A list of risks, sorted. A senior engineer knows the gaps in their own system.' },
   { t:'Put a price on one booking', why:'Take 100,000 bookings a month and work out Lambda, API calls, database, queue and logs with the free **AWS Pricing Calculator**. Compare with the server version from module 9. This one skill wins client work.', see:'A cost per booking, far below a cent for the serverless version.' },
   { t:'Decide about the certificate', paid:{tool:'AWS certification exam', cost:'About $150 for an associate exam (Developer or Solutions Architect), before tax', what:'A known signal for recruiters and some enterprise clients. It does not replace a project you can show.', skip:'Use the free courses and practice questions on **AWS Skill Builder**. Your repository and three decision records are stronger proof of skill.'}, why:'After this course you have done most of what Developer Associate asks about. Take it only if a job or client values it.' },
   { t:'Move off the Free plan on purpose', why:'Before month six, choose. **Upgrade** to keep the account: always-free limits stay, so a small serverless app can remain near $0, but charges above them are now real. Or **save your code and let it close**: AWS keeps the data for 90 days, then deletes it.', see:'A calendar reminder for five months after sign-up.' },
  ],
  cleanup:{ text:'Run the leftover check one last time:', cmd:R`aws resourcegroupstaggingapi get-resources --tag-filters Key=project,Values=rimbatrips --query 'ResourceTagMappingList[].ResourceARN' --output table` },
  work:['Your first weeks in an enterprise team are mostly reading: diagrams, pipelines, dashboards. You now know what each box is for.','The valuable question in a design meeting is rarely "which service?" It is "what happens when this part fails?"'],
  ready:['Defend every box in your diagram, including its price','Rebuild your system from Git','Answer RPO, RTO, least privilege and cost questions without notes'] });
