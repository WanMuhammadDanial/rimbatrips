/* LABS: one hands-on lab per module.
   cost.kind: free = always free or no charge | credit = billed by AWS, paid by free-plan credits | paid = real money, optional
   step: {t, cmd?, why, see?, paid?:{tool, cost, what, skip}} */
const R = String.raw;
window.MODULES = [
{ id:'account', phase:0, week:'1', hours:4, title:'Account and guardrails', short:'Open an account that cannot surprise you with a bill.',
  tools:[['Free plan','free'],['AWS Budgets','free'],['CloudShell','free'],['AWS CLI','free']],
  cost:{kind:'free', text:'$0. Creating a budget can also earn you $20 of extra credit.'},
  scenario:'RimbaTrips, a small tour company, hires you. Before you build anything the owner asks one question: **"What stops this from costing me RM 5,000 by accident?"** Your first job is an answer, not an app.',
  steps:[
   { t:'Sign up and stay on the Free plan', why:'On the Free plan AWS cannot charge you. When the credits or the 6 months run out, the account closes instead of sending a bill. If you are offered two sign-up paths, **advanced** gives you more control over Regions and identity, which suits this course. Continue only if the plan screen says **Free**; otherwise use the new path.', see:'The console home page shows $100 of credits. If you have ever had an AWS account you may not be eligible: see the Costs page for what changes.' },
   { t:'Protect the owner login with MFA', why:'The first login, called **root**, can delete everything and change billing. A stolen password alone should never be enough. In the console: your name, Security credentials, Assign MFA device. The new sign-up path has no root user, so turn on two-step sign-in for the identity you used instead. Never create access keys for root.', see:'Sign out and in again. You are asked for a code.' },
   { t:'Open a terminal that is already logged in', cmd:R`# In the AWS console, click the CloudShell icon (>_) in the top bar.
# Or on your own machine, with AWS CLI 2.32 or newer:
aws login

aws sts get-caller-identity`, why:'CloudShell is a free Linux terminal inside the console with the CLI installed. `aws login` gives your own machine **temporary** credentials, so no permanent key sits in a file waiting to be leaked.', see:'A small JSON reply with your 12-digit account number.' },
   { t:'Save the settings every lab uses', cmd:R`cat > ~/rimba.env <<'EOT'
export AWS_REGION=us-east-1      # use the Region your account was given, if it was given one
export AWS_DEFAULT_REGION=$AWS_REGION
export AWS_PAGER=""
export ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
EOT
source ~/rimba.env
echo "$ACCOUNT in $AWS_REGION"`, why:'Most "it disappeared!" moments are resources in another Region. One file keeps every lab in the same place. For real Malaysian customers you would compare Singapore and Malaysia; prices here are for us-east-1.', see:'Your account number and Region on one line. Run `source ~/rimba.env` at the start of every lab.' },
   { t:'Create a budget that sees through credits', cmd:R`aws budgets create-budget --account-id $ACCOUNT \
  --budget '{"BudgetName":"rimba-5usd","BudgetLimit":{"Amount":"5","Unit":"USD"},
    "TimeUnit":"MONTHLY","BudgetType":"COST","CostTypes":{"IncludeCredit":false}}' \
  --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL",
    "ComparisonOperator":"GREATER_THAN","Threshold":50},
    "Subscribers":[{"SubscriptionType":"EMAIL","Address":"you@example.com"}]}]'`, why:'By default a budget subtracts credits, so it shows $0 while your credits melt away. `IncludeCredit:false` shows what you really use. To collect the $20 credit, create a budget through the **Explore AWS** box on the console home page. If this command is refused, create the budget in the console.', see:'No output means success. The budget appears under Billing, Budgets.' },
   { t:'Learn the two-minute leftover check', cmd:R`aws resourcegroupstaggingapi get-resources \
  --tag-filters Key=project,Values=rimbatrips \
  --query 'ResourceTagMappingList[].ResourceARN' --output table`, why:'Every billable thing in this course is tagged `project=rimbatrips`, so one command lists what you forgot to delete. Companies use the same idea to split the bill between teams. Recently deleted things can linger in the list for a while.', see:'An empty list today. Run it at the end of every lab.' },
  ],
  cleanup:{ text:'Nothing to clean up. Keep the budget for the whole course.' },
  work:['Companies set budgets **per team and per environment**, and require tags such as `team`, `env` and `cost-center`.','Nobody uses root for daily work. Staff sign in through **IAM Identity Center** with their company login.'],
  ready:['Explain the difference between always-free, credits and paid','Say where you would look first when a bill looks wrong','Find every tagged resource with one command'] },

{ id:'iam', phase:0, week:'2', hours:5, title:'Identity and permissions', short:'Decide who may do what, and nothing more.',
  tools:[['IAM','free'],['STS','free']], cost:{kind:'free', text:'$0. IAM has no charge.'},
  scenario:'A contractor put an admin key in RimbaTrips\' public GitHub repo. Within minutes strangers were starting servers. You are asked to make sure the booking code **can only touch the bookings table**, and never holds a permanent key.',
  steps:[
   { t:'Write down who may use the role', cmd:R`source ~/rimba.env
cat > trust.json <<'EOT'
{ "Version":"2012-10-17",
  "Statement":[{ "Effect":"Allow",
    "Principal":{"Service":"lambda.amazonaws.com"},
    "Action":"sts:AssumeRole" }] }
EOT
aws iam create-role --role-name rimba-api-role \
  --assume-role-policy-document file://trust.json \
  --tags Key=project,Value=rimbatrips`, why:'A **role** is a hat, not a person. The trust policy says who may put it on: here, only the Lambda service. AWS then hands out short-lived credentials automatically, so there is no key to leak.', see:'JSON describing the role, including its ARN (its full AWS name).' },
   { t:'Write down what the hat allows', cmd:R`cat > api-policy.json <<EOT
{ "Version":"2012-10-17",
  "Statement":[{ "Effect":"Allow",
    "Action":["dynamodb:GetItem","dynamodb:PutItem","dynamodb:Query"],
    "Resource":["arn:aws:dynamodb:$AWS_REGION:$ACCOUNT:table/rimba-bookings",
                "arn:aws:dynamodb:$AWS_REGION:$ACCOUNT:table/rimba-bookings/index/*"] }] }
EOT
aws iam put-role-policy --role-name rimba-api-role \
  --policy-name bookings-only --policy-document file://api-policy.json`, why:'This is **least privilege**: three actions on one table. The code cannot delete the table or read another one, so a bug or a break-in stays small. The table does not exist yet; policies may name things in advance.', see:'No output means success.' },
   { t:'Allow it to write logs', cmd:R`aws iam attach-role-policy --role-name rimba-api-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole`, why:'Without this the function runs but leaves no logs, and you debug blind. AWS maintains this small policy, so you attach it instead of writing it.', see:'No output means success.' },
   { t:'Test the policy without running any code', cmd:R`aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::$ACCOUNT:role/rimba-api-role \
  --action-names dynamodb:Query dynamodb:DeleteTable \
  --resource-arns arn:aws:dynamodb:$AWS_REGION:$ACCOUNT:table/rimba-bookings \
  --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output table`, why:'Policies are easy to get slightly wrong. The simulator answers "would this be allowed?" before production does.', see:'`Query` is **allowed**. `DeleteTable` is **implicitDeny**: nobody forbade it, but nobody allowed it either.' },
   { t:'Break it on purpose', cmd:R`# Edit api-policy.json: change "rimba-bookings" to "rimba-booking" and run step 2 and 4 again.
# Then put it back and repeat step 2.`, why:'A one-letter ARN mistake is the most common cause of `AccessDenied`. See it once now and you will recognise it at work in seconds.', see:'`Query` turns into **implicitDeny**. After the repair it is allowed again.' },
  ],
  cleanup:{ text:'Keep the role: the next labs use it, and it costs nothing.' },
  work:['Expect to read an `AccessDenied` message and name the missing action and resource. That is daily work.','Large companies add **permission boundaries** and organisation-wide **service control policies**: ceilings that even an admin cannot exceed.'],
  ready:['Explain a role versus a user versus a policy','Read a policy aloud in plain words','Explain "explicit deny beats allow, and no allow means no"'] },

{ id:'web', phase:0, week:'3', hours:5, title:'Host an Angular site', short:'Private bucket behind, fast network in front.',
  tools:[['S3','credit'],['CloudFront','free'],['ACM certificates','free'],['Route 53','paid']],
  cost:{kind:'credit', text:'Under $0.05 of credit. S3 charges about $0.023 per GB a month; your site is a few MB. CloudFront is free up to 1 TB and 10 million requests a month.'},
  scenario:'The tour catalogue lives on one VPS in Singapore. Visitors in London wait, and during a school-holiday promotion it falls over. You move the **Angular front end** off the server completely.',
  steps:[
   { t:'Build a front end to host', cmd:R`npx @angular/cli@latest new rimba-web --defaults --skip-git
cd rimba-web && npx ng build && ls dist/rimba-web/browser`, why:'A built Angular app is only files: HTML, JS and CSS. Files do not need a server that runs day and night. Run this on your own machine; CloudShell has little disk space.', see:'`index.html` and a few `.js` files with hashes in their names.' },
   { t:'Create a private bucket and upload', cmd:R`source ~/rimba.env
export WEB=rimba-web-$ACCOUNT
aws s3 mb s3://$WEB
aws s3api put-bucket-tagging --bucket $WEB \
  --tagging 'TagSet=[{Key=project,Value=rimbatrips}]'
aws s3 sync dist/rimba-web/browser s3://$WEB --delete`, why:'S3 stores files and can lose a whole data centre without losing them. New buckets block public access. **Leave that on**: many famous data leaks were simply public buckets. The account number makes the name unique worldwide.', see:'A list of uploaded files. Opening a file\'s S3 address in a browser gives `AccessDenied`, which is what you want.' },
   { t:'Give CloudFront its own signature', cmd:R`export OAC=$(aws cloudfront create-origin-access-control \
  --origin-access-control-config Name=rimba-oac,SigningProtocol=sigv4,SigningBehavior=always,OriginAccessControlOriginType=s3 \
  --query OriginAccessControl.Id --output text); echo $OAC`, why:'**CloudFront** keeps copies of your files close to visitors. Origin access control lets it sign its requests, so S3 can tell "this is my CloudFront" from "this is a stranger".', see:'An ID starting with E.' },
   { t:'Create the distribution', cmd:R`cat > dist.json <<EOT
{ "CallerReference":"rimba-1", "Comment":"RimbaTrips web", "Enabled":true,
  "DefaultRootObject":"index.html",
  "Origins":{"Quantity":1,"Items":[{"Id":"s3","DomainName":"$WEB.s3.$AWS_REGION.amazonaws.com",
    "OriginAccessControlId":"$OAC","S3OriginConfig":{"OriginAccessIdentity":""}}]},
  "DefaultCacheBehavior":{"TargetOriginId":"s3","ViewerProtocolPolicy":"redirect-to-https","Compress":true,
    "CachePolicyId":"658327ea-f89d-4fab-a63d-7e88639e58f6"},
  "CustomErrorResponses":{"Quantity":1,"Items":[{"ErrorCode":403,"ResponsePagePath":"/index.html",
    "ResponseCode":"200","ErrorCachingMinTTL":0}]} }
EOT
export DIST=$(aws cloudfront create-distribution --distribution-config file://dist.json \
  --query Distribution.Id --output text)
export SITE=$(aws cloudfront get-distribution --id $DIST --query Distribution.DomainName --output text)
echo "https://$SITE"`, why:'The long `CachePolicyId` is AWS\'s ready-made "cache static files" policy. The error rule matters for Angular: `/tours/12` is a route, not a file, so S3 says 403 and we answer with `index.html` and let the router take over.', see:'An address like `https://d123abc.cloudfront.net`. It needs a few minutes to go live.' },
   { t:'Let only this distribution read the bucket', cmd:R`cat > bucket-policy.json <<EOT
{ "Version":"2012-10-17","Statement":[{ "Effect":"Allow",
  "Principal":{"Service":"cloudfront.amazonaws.com"},
  "Action":"s3:GetObject", "Resource":"arn:aws:s3:::$WEB/*",
  "Condition":{"StringEquals":{"AWS:SourceArn":"arn:aws:cloudfront::$ACCOUNT:distribution/$DIST"}} }] }
EOT
aws s3api put-bucket-policy --bucket $WEB --policy file://bucket-policy.json`, why:'Without the condition, **anybody\'s** CloudFront could read your bucket. The condition names yours.', see:'The site loads. Refresh on a made-up path like `/tours/12` and Angular still opens.' },
   { t:'Ship a change', cmd:R`aws s3 sync dist/rimba-web/browser s3://$WEB --delete
aws cloudfront create-invalidation --distribution-id $DIST --paths /index.html`, why:'Edit some text and rebuild first. Copies around the world are still the old ones. Only `index.html` needs clearing, because Angular puts a new hash in every other file name. The first 1,000 paths a month are free.', see:'The new text appears within a minute or so.' },
   { t:'Use your own domain', paid:{tool:'Route 53 and a domain name', cost:'About $0.50 a month for the DNS zone, plus about $15 a year for a .com', what:'Turns `d123abc.cloudfront.net` into `rimbatrips.com`. The HTTPS certificate itself (ACM) is free.', skip:'Use the free cloudfront.net address for the whole course. Or point a domain you already own at it, through your current DNS provider, for $0.'}, why:'You will do this for every real client, so know the pieces: a certificate in **us-east-1** (CloudFront only looks there), an alternate domain name on the distribution, and a DNS record pointing at it.' },
  ],
  cleanup:{ text:'You can leave this running: it costs a few cents at most. To remove it, disable the distribution in the console, delete it, then:', cmd:R`aws s3 rb s3://$WEB --force` },
  work:['Real teams never upload by hand. In module 11 a pipeline does these steps on every merge.','A common ticket: "I deployed but users see the old version." You now know the answer.'],
  ready:['Explain why the bucket stays private','Fix a single-page app that returns 403 on refresh','Explain when you need an invalidation'] },

{ id:'api', phase:1, week:'4', hours:6, title:'An API without servers', short:'Code that runs only when somebody asks.',
  tools:[['Lambda','free'],['API Gateway','credit'],['CloudWatch Logs','free']],
  cost:{kind:'credit', text:'About $0.00. Lambda is free up to 1 million requests a month. API Gateway HTTP APIs cost about $1 per million calls, so 500 test calls cost a twentieth of a cent.'},
  scenario:'The catalogue needs live seat numbers. Traffic is **near zero at 3 am and wild on Friday night**. Paying for a server that waits all week makes no sense.',
  steps:[
   { t:'Write the function', cmd:R`source ~/rimba.env && mkdir -p ~/rimba-api && cd ~/rimba-api
cat > index.mjs <<'EOT'
const tours = [
  { id: "kinabalu", name: "Mount Kinabalu climb", seats: 8 },
  { id: "sipadan",  name: "Sipadan dive day",     seats: 3 },
];
export const handler = async (event) => {
  console.log(JSON.stringify({ route: event.routeKey, id: event.requestContext?.requestId }));
  return { statusCode: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(tours) };
};
EOT
zip -q api.zip index.mjs`, why:'A Lambda function is one exported handler: an event comes in, a response goes out. It is TypeScript-style JavaScript, so your front-end skills carry over. The log line is **JSON on purpose**: you will search it in module 12.', see:'A file called `api.zip`.' },
   { t:'Create the function', cmd:R`export FN=$(aws lambda create-function --function-name rimba-api \
  --runtime nodejs24.x --architectures arm64 --handler index.handler \
  --role arn:aws:iam::$ACCOUNT:role/rimba-api-role \
  --zip-file fileb://api.zip --timeout 10 --memory-size 256 \
  --tags project=rimbatrips --query FunctionArn --output text)
aws lambda wait function-active-v2 --function-name rimba-api; echo $FN`, why:'It puts on the hat from module 2. `arm64` is cheaper per second. The 10-second timeout stops a stuck call from running, and costing, for 15 minutes.', see:'The function\'s ARN.' },
   { t:'Call it directly', cmd:R`aws lambda invoke --function-name rimba-api out.json && cat out.json`, why:'Test the inside before adding the outside. If this works and the web address does not, the problem is in the gateway, not in your code.', see:'`"StatusCode": 200`, then the two tours. The first call is slower: that is a **cold start**.' },
   { t:'Put a web address in front', cmd:R`export API=$(aws apigatewayv2 create-api --name rimba-api --protocol-type HTTP --target $FN \
  --cors-configuration AllowOrigins='*',AllowMethods='GET,POST',AllowHeaders='content-type,authorization' \
  --tags project=rimbatrips --query ApiId --output text)
aws lambda add-permission --function-name rimba-api --statement-id apigw \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:$AWS_REGION:$ACCOUNT:$API/*"
export URL=https://$API.execute-api.$AWS_REGION.amazonaws.com
curl -s $URL`, why:'**API Gateway** gives you HTTPS, routes and rate limits. The permission is the other half of the handshake: the function agrees to be called by *this* API. Replace `*` in CORS with your CloudFront address before you call it finished.', see:'The tours, over the public internet.' },
   { t:'Add a speed limit', cmd:R`aws apigatewayv2 update-stage --api-id $API --stage-name '$default' \
  --default-route-settings ThrottlingBurstLimit=20,ThrottlingRateLimit=10`, why:'"Scales automatically" also means "bills automatically". A bug in a loop, or an attacker, is stopped at 10 requests a second.', see:'The new limits in the reply. Too many calls at once now get `429`.' },
   { t:'Find your request in the logs', cmd:R`aws logs put-retention-policy --log-group-name /aws/lambda/rimba-api --retention-in-days 7
aws logs tail /aws/lambda/rimba-api --since 10m`, why:'There is no server to SSH into, so logs are your eyes. The default is to keep logs **forever**, which you slowly pay for. Seven days is plenty here.', see:'Your JSON line, plus a `REPORT` line with duration and memory used.' },
   { t:'Show the tours in Angular', cmd:R`// tours.service.ts
private http = inject(HttpClient);
tours = toSignal(this.http.get<Tour[]>(API_URL), { initialValue: [] });`, why:'Now it is a full-stack app: CloudFront, Angular, API Gateway, Lambda. Build and deploy it with the steps from module 3.', see:'Live tours on your CloudFront address. A CORS error means the allowed origin does not match.' },
  ],
  cleanup:{ text:'Leave it. With no traffic it costs nothing, and the next labs build on it.' },
  work:['.NET teams do the same with the `dotnet10` runtime. The event, role and gateway do not change.','Typical review questions: What is the timeout? Who can call it? What happens when it runs twice?'],
  ready:['Draw the path of a request from browser to code and back','Explain a cold start and when it matters','Say why the function needs a permission *and* a role'] },

{ id:'data', phase:1, week:'5', hours:6, title:'Store bookings', short:'Design the table from the questions you ask it.',
  tools:[['DynamoDB','free']], cost:{kind:'free', text:'$0. Always free up to 25 GB with provisioned capacity of 25 reads and 25 writes a second. On-demand mode is not covered, so the lab uses provisioned.'},
  scenario:'Two families pay for the **last seat** on the same dive trip within the same second. The old site sold it twice. The new table must make that impossible, and show "my bookings" in milliseconds.',
  steps:[
   { t:'List the questions first', why:'In a relational database you store facts and query them any way you like later. In **DynamoDB** you choose keys to fit known questions. Ours: *show one customer\'s bookings*, and *show all bookings for one tour date*.', see:'Two questions become two keys: the table (by customer) and one index (by tour date).' },
   { t:'Create the table', cmd:R`source ~/rimba.env
aws dynamodb create-table --table-name rimba-bookings \
  --attribute-definitions AttributeName=pk,AttributeType=S AttributeName=sk,AttributeType=S \
    AttributeName=tourDate,AttributeType=S \
  --key-schema AttributeName=pk,KeyType=HASH AttributeName=sk,KeyType=RANGE \
  --global-secondary-indexes 'IndexName=byTourDate,KeySchema=[{AttributeName=tourDate,KeyType=HASH},{AttributeName=sk,KeyType=RANGE}],Projection={ProjectionType=ALL},ProvisionedThroughput={ReadCapacityUnits=5,WriteCapacityUnits=5}' \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5 \
  --tags Key=project,Value=rimbatrips --query TableDescription.TableStatus
aws dynamodb wait table-exists --table-name rimba-bookings`, why:'`pk` decides which partition holds the item; `sk` sorts items inside it. The index is a second copy arranged by tour date. 5 + 5 for each stays inside the free 25.', see:'`"CREATING"`, and then the prompt returns when it is ready.' },
   { t:'Save two bookings', cmd:R`put() { aws dynamodb put-item --table-name rimba-bookings --item "{
  \"pk\":{\"S\":\"USER#$1\"},\"sk\":{\"S\":\"BOOKING#$2#$3\"},
  \"tourDate\":{\"S\":\"$3#$2\"},\"seats\":{\"N\":\"$4\"}}"; }
put aisha 2027-03-14 sipadan 2
put aisha 2027-05-02 kinabalu 1
put ben   2027-03-14 sipadan 1`, why:'Prefixes such as `USER#` let one table hold several kinds of things without mixing them up. You will meet this pattern in almost every DynamoDB codebase.', see:'No output means success.' },
   { t:'Ask both questions', cmd:R`aws dynamodb query --table-name rimba-bookings \
  --key-condition-expression 'pk = :u' --expression-attribute-values '{":u":{"S":"USER#aisha"}}' \
  --query 'Items[].sk.S'
aws dynamodb query --table-name rimba-bookings --index-name byTourDate \
  --key-condition-expression 'tourDate = :d' \
  --expression-attribute-values '{":d":{"S":"sipadan#2027-03-14"}}' --query 'Items[].pk.S'`, why:'A **Query** goes straight to the right place. A **Scan** reads the whole table and gets slower and dearer every month. In a review, a Scan inside an API is a red flag.', see:'Aisha\'s two bookings in date order. Then `USER#aisha` and `USER#ben` for the dive.' },
   { t:'Make double selling impossible', cmd:R`aws dynamodb put-item --table-name rimba-bookings \
  --item '{"pk":{"S":"TOUR#sipadan#2027-03-14"},"sk":{"S":"SEATS"},"left":{"N":"1"}}'
take() { aws dynamodb update-item --table-name rimba-bookings \
  --key '{"pk":{"S":"TOUR#sipadan#2027-03-14"},"sk":{"S":"SEATS"}}' \
  --update-expression 'SET #l = #l - :one' --condition-expression '#l >= :one' \
  --expression-attribute-names '{"#l":"left"}' --expression-attribute-values '{":one":{"N":"1"}}' \
  --return-values UPDATED_NEW; }
take
take`, why:'The check and the change happen as **one step inside the database**. "Read, then decide, then write" in your code leaves a gap where a second customer slips in. (If you want the API to do this, add `dynamodb:UpdateItem` to the role from module 2.)', see:'The first `take` returns `left: 0`. The second fails with `ConditionalCheckFailedException`. That error is the feature.' },
   { t:'Connect the API', cmd:R`cd ~/rimba-api && cat > index.mjs <<'EOT'
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));   // outside the handler: reused between calls

const reply = (statusCode, body) =>
  ({ statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const handler = async (event) => {
  const user = event.queryStringParameters?.user;   // module 6 replaces this with a verified login
  console.log(JSON.stringify({ route: event.routeKey, hasUser: !!user }));
  if (!user) return reply(400, { error: "user is required" });
  const out = await db.send(new QueryCommand({
    TableName: "rimba-bookings", Limit: 50,
    KeyConditionExpression: "pk = :u", ExpressionAttributeValues: { ":u": "USER#" + user } }));
  return reply(200, out.Items);
};
EOT
zip -q api.zip index.mjs
aws lambda update-function-code --function-name rimba-api --zip-file fileb://api.zip --query LastUpdateStatus
aws lambda wait function-updated-v2 --function-name rimba-api
curl -s "$URL/?user=aisha"`, why:'The AWS SDK is already in the Node runtime. Creating the client outside the handler reuses the connection, which saves time on every warm call.', see:'Aisha\'s bookings. Now try `?user=ben`. **You just read somebody else\'s data.** Module 6 fixes that hole.' },
   { t:'Compare with a relational database', paid:{tool:'Amazon RDS (PostgreSQL or SQL Server)', cost:'About $12 a month for the smallest PostgreSQL, plus about $2 for 20 GB of storage', what:'A managed SQL database: joins, reports and any query you like. You try it for a few hours in module 9, paid with credits.', skip:'Practise SQL in a free PostgreSQL container on your own machine. The SQL is the same.'}, why:'Most enterprise systems use both. SQL is the safer default when questions keep changing; DynamoDB wins when questions are known and traffic is spiky.' },
  ],
  cleanup:{ text:'Leave it. It fits inside the always-free limits.' },
  work:['Before touching a DynamoDB table at work, ask for its **access patterns** document. If none exists, writing one is a good first contribution.','Turn on point-in-time recovery for production tables (paid by size) and practise a restore.'],
  ready:['Turn a list of questions into keys','Explain Query versus Scan','Prevent overselling without a lock'] },
];
