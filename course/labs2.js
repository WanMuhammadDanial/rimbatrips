window.MODULES.push(
{ id:'login', phase:1, week:'6', hours:6, title:'Login and access', short:'Prove who is calling before you answer.',
  tools:[['Cognito','free'],['API Gateway authorizer','free']], cost:{kind:'free', text:'$0. Cognito is free up to 10,000 monthly users on the Essentials tier. The Plus tier has no free allowance, so avoid it.'},
  scenario:'In the last lab, changing `?user=aisha` to `?user=ben` showed a stranger\'s bookings. A security tester would call that a **critical** finding. You fix it by trusting a signed token, never the address bar.',
  steps:[
   { t:'Create a user directory', cmd:R`source ~/rimba.env
export POOL=$(aws cognito-idp create-user-pool --pool-name rimba-users \
  --username-attributes email --auto-verified-attributes email \
  --user-pool-tags project=rimbatrips --query UserPool.Id --output text)
export CLIENT=$(aws cognito-idp create-user-pool-client --user-pool-id $POOL --client-name web \
  --no-generate-secret --explicit-auth-flows ALLOW_USER_PASSWORD_AUTH ALLOW_REFRESH_TOKEN_AUTH \
  --query UserPoolClient.ClientId --output text); echo $POOL $CLIENT`, why:'**Cognito** stores users, hashes passwords and sends reset emails, so you do not have to. No client secret, because anything shipped to a browser is public. The password flow is only for testing here; real web apps use the hosted login page with **PKCE**.', see:'A pool ID and a client ID.' },
   { t:'Create a test customer', cmd:R`aws cognito-idp admin-create-user --user-pool-id $POOL --username aisha@example.com \
  --user-attributes Name=email,Value=aisha@example.com Name=email_verified,Value=true \
  --message-action SUPPRESS --query User.UserStatus
read -rsp 'Choose a test password (8+ characters, upper, lower, number, symbol): ' PW; echo
aws cognito-idp admin-set-user-password --user-pool-id $POOL \
  --username aisha@example.com --password "$PW" --permanent`, why:'`read -s` keeps the password out of your shell history. A small habit that auditors love.', see:'`"FORCE_CHANGE_PASSWORD"` and then no error.' },
   { t:'Log in and look at the token', cmd:R`export TOKEN=$(aws cognito-idp initiate-auth --client-id $CLIENT --auth-flow USER_PASSWORD_AUTH \
  --auth-parameters USERNAME=aisha@example.com,PASSWORD="$PW" \
  --query AuthenticationResult.AccessToken --output text)
echo $TOKEN | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null; echo`, why:'A **JWT** is readable by anyone but cannot be changed, because it is signed. `sub` is the customer\'s permanent ID; `exp` is when it stops working. So never put secrets in one.', see:'JSON with `sub`, `client_id` and `exp`.' },
   { t:'Make the gateway check tokens', cmd:R`export AUTH=$(aws apigatewayv2 create-authorizer --api-id $API --name cognito \
  --authorizer-type JWT --identity-source '$request.header.Authorization' \
  --jwt-configuration Audience=$CLIENT,Issuer=https://cognito-idp.$AWS_REGION.amazonaws.com/$POOL \
  --query AuthorizerId --output text)
export INTEG=$(aws apigatewayv2 get-integrations --api-id $API --query 'Items[0].IntegrationId' --output text)
aws apigatewayv2 create-route --api-id $API --route-key 'GET /my/bookings' \
  --target integrations/$INTEG --authorization-type JWT --authorizer-id $AUTH --query RouteKey`, why:'The gateway checks the signature, the expiry and the audience **before** your code runs. Bad requests never reach Lambda, so they are cheap to refuse.', see:'`"GET /my/bookings"`.' },
   { t:'Use the token, not the address bar', cmd:R`cd ~/rimba-api
sed -i.bak 's|event.queryStringParameters?.user;.*|event.requestContext?.authorizer?.jwt?.claims?.sub;|' index.mjs
grep claims index.mjs && zip -q api.zip index.mjs
aws lambda update-function-code --function-name rimba-api --zip-file fileb://api.zip --query LastUpdateStatus
aws lambda wait function-updated-v2 --function-name rimba-api
curl -s -o /dev/null -w '%{http_code}\n' $URL/my/bookings
curl -s -H "Authorization: $TOKEN" $URL/my/bookings`, why:'Two different questions: **authentication** (who are you?) is the gateway\'s job. **Authorisation** (is this yours?) is *your* code\'s job, on every query. Skipping the second one is among the most common API flaws.', see:'`401` without a token. With one, `[]`: Aisha\'s old items are stored under her name, not under her `sub`. Save one under `USER#` plus her `sub` and it appears.' },
   { t:'Close the old door', cmd:R`export OLD=$(aws apigatewayv2 get-routes --api-id $API \
  --query "Items[?RouteKey=='\$default'].RouteId" --output text)
aws apigatewayv2 delete-route --api-id $API --route-id $OLD
curl -s -o /dev/null -w '%{http_code}\n' $URL/`, why:'The catch-all route from module 4 still accepted everybody. A new lock means nothing while the old door stands open.', see:'`404`. Give public pages, such as the tour list, their own route.' },
  ],
  cleanup:{ text:'Leave it. It is free at this size.' },
  work:['Companies usually connect Cognito, or skip it, for **Microsoft Entra ID** or Okta. Federated company logins have only 50 free users a month, then about $0.015 each.','Staff access to AWS itself is a different thing: that is IAM Identity Center.'],
  ready:['Explain authentication versus authorisation with an example','Say what is and is not safe to put in a JWT','Spot an endpoint that trusts an ID from the URL'] },

{ id:'events', phase:1, week:'7', hours:6, title:'Queues and events', short:'Answer now, do the slow work later.',
  tools:[['SQS','free'],['SNS','free'],['EventBridge','credit'],['Step Functions','free']], cost:{kind:'free', text:'$0. SQS and SNS are each free up to 1 million requests a month, Step Functions up to 4,000 steps. Custom EventBridge events cost about $1 per million.'},
  scenario:'After payment the site makes a PDF ticket, emails the guide and tells accounting. When the **email provider had a bad hour, checkout failed too**. Customers paid and got an error page.',
  steps:[
   { t:'Create a queue with a safety net', cmd:R`source ~/rimba.env
export DLQ_URL=$(aws sqs create-queue --queue-name rimba-tickets-dlq --tags project=rimbatrips --query QueueUrl --output text)
export DLQ_ARN=$(aws sqs get-queue-attributes --queue-url $DLQ_URL --attribute-names QueueArn --query Attributes.QueueArn --output text)
cat > q.json <<EOT
{ "VisibilityTimeout":"60",
  "RedrivePolicy":"{\"deadLetterTargetArn\":\"$DLQ_ARN\",\"maxReceiveCount\":\"3\"}" }
EOT
export Q_URL=$(aws sqs create-queue --queue-name rimba-tickets --attributes file://q.json --tags project=rimbatrips --query QueueUrl --output text)
export Q_ARN=$(aws sqs get-queue-attributes --queue-url $Q_URL --attribute-names QueueArn --query Attributes.QueueArn --output text)`, why:'A **dead-letter queue** catches messages that fail 3 times. Without it one broken message is retried for days. The visibility timeout hides a message while a worker has it; AWS advises at least 6 times the worker\'s timeout.', see:'No errors. `echo $Q_URL` shows an address.' },
   { t:'Create a topic for people', cmd:R`export TOPIC=$(aws sns create-topic --name rimba-guides --tags Key=project,Value=rimbatrips --query TopicArn --output text)
aws sns subscribe --topic-arn $TOPIC --protocol email --notification-endpoint you@example.com`, why:'A **queue** gives each job to one worker. A **topic** tells everyone who subscribed. Mixing these two up is a classic design mistake.', see:'`pending confirmation`. Click the link in the email.' },
   { t:'Write a worker that is safe to repeat', cmd:R`mkdir -p ~/rimba-worker && cd ~/rimba-worker && cat > index.mjs <<'EOT'
import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { DynamoDBClient, PutItemCommand, DeleteItemCommand } from "@aws-sdk/client-dynamodb";
const sns = new SNSClient({}), db = new DynamoDBClient({});

export const handler = async (event) => {
  const failed = [];
  for (const m of event.Records) {
    try {
      const job = JSON.parse(m.body);
      await db.send(new PutItemCommand({ TableName: "rimba-bookings",       // remember this job…
        Item: { pk: { S: "JOB#" + job.bookingId }, sk: { S: "TICKET" } },
        ConditionExpression: "attribute_not_exists(pk)" }));                // …and stop if it was seen before
      try {
        await sns.send(new PublishCommand({ TopicArn: process.env.TOPIC, Message: "Ticket for " + job.bookingId }));
      } catch (e) {                                                         // not sent: forget it, so the retry works
        await db.send(new DeleteItemCommand({ TableName: "rimba-bookings", Key: { pk: { S: "JOB#" + job.bookingId }, sk: { S: "TICKET" } } }));
        throw e;
      }
      console.log(JSON.stringify({ ok: job.bookingId }));
    } catch (e) {
      if (e.name === "ConditionalCheckFailedException") continue;           // a repeat: nothing to do
      console.error(JSON.stringify({ error: e.message, messageId: m.messageId }));
      failed.push({ itemIdentifier: m.messageId });
    }
  }
  return { batchItemFailures: failed };
};
EOT
zip -q worker.zip index.mjs`, why:'Standard queues deliver **at least once**, so the same job can arrive twice. Remembering finished jobs makes repeats harmless: this is **idempotency**. Returning only the failed items avoids redoing the good ones. (One gap is left: a crash between the two calls loses that ticket. Payment systems store a "started" and a "finished" state to close it.)', see:'A `worker.zip` file.' },
   { t:'Give the worker its own role and start it', cmd:R`aws iam create-role --role-name rimba-worker-role --assume-role-policy-document file://$HOME/trust.json --tags Key=project,Value=rimbatrips --query Role.Arn
aws iam attach-role-policy --role-name rimba-worker-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaSQSQueueExecutionRole
cat > worker-policy.json <<EOT
{ "Version":"2012-10-17","Statement":[
  {"Effect":"Allow","Action":"sns:Publish","Resource":"$TOPIC"},
  {"Effect":"Allow","Action":["dynamodb:PutItem","dynamodb:DeleteItem"],"Resource":"arn:aws:dynamodb:$AWS_REGION:$ACCOUNT:table/rimba-bookings"}] }
EOT
aws iam put-role-policy --role-name rimba-worker-role --policy-name worker --policy-document file://worker-policy.json
sleep 10   # new roles need a moment to spread through AWS
aws lambda create-function --function-name rimba-worker --runtime nodejs24.x --architectures arm64 \
  --handler index.handler --role arn:aws:iam::$ACCOUNT:role/rimba-worker-role --zip-file fileb://worker.zip \
  --timeout 10 --environment "Variables={TOPIC=$TOPIC}" --tags project=rimbatrips --query State
aws lambda create-event-source-mapping --function-name rimba-worker --event-source-arn $Q_ARN \
  --batch-size 5 --function-response-types ReportBatchItemFailures --query State`, why:'One role per program. If the worker is broken into, it still cannot read bookings. This assumes `trust.json` from module 2 is in your home folder.', see:'`"Pending"` and `"Creating"`.' },
   { t:'Send a good job, a repeat and a broken one', cmd:R`aws sqs send-message --queue-url $Q_URL --message-body '{"bookingId":"B-1001"}'
aws sqs send-message --queue-url $Q_URL --message-body '{"bookingId":"B-1001"}'
aws sqs send-message --queue-url $Q_URL --message-body 'this is not json'
sleep 240
aws sqs get-queue-attributes --queue-url $DLQ_URL --attribute-names ApproximateNumberOfMessages`, why:'Anyone can test the happy path. The other two are what happens in real life.', see:'**One** email, not two. After about 3 tries at one-minute gaps, the broken message sits in the dead-letter queue: count `1`.' },
  ],
  cleanup:{ text:'Stop the worker from checking the queue while you are not using it. The rest can stay.', cmd:R`aws lambda list-event-source-mappings --function-name rimba-worker \
  --query 'EventSourceMappings[0].UUID' --output text | xargs -I{} aws lambda update-event-source-mapping --uuid {} --no-enabled` },
  work:['Enterprise services usually talk through **EventBridge**: "BookingPaid" is announced once and each team listens for it. Kafka (Amazon MSK) appears at high volume; it is a paid, always-on cluster, so read about it instead.','Every queue needs an owner for its dead-letter queue, and an alarm when something lands there.'],
  ready:['Choose between a queue, a topic and an event bus','Explain at-least-once and idempotency','Say what happens to a message that always fails'] },

{ id:'network', phase:2, week:'8', hours:6, title:'Private networks', short:'Decide what the internet can reach.',
  tools:[['VPC','free'],['Security groups','free'],['S3 gateway endpoint','free'],['NAT Gateway','paid']],
  cost:{kind:'credit', text:'$0 for the network itself. The optional NAT Gateway step uses about $0.10 of credit for two hours, but about **$33 a month** if you forget it.'},
  scenario:'An auditor scans RimbaTrips and finds the customer **database answering on the public internet**. It has a password, but so did many leaked databases. You design a network where that is impossible.',
  steps:[
   { t:'Draw the borders', cmd:R`source ~/rimba.env
export TAGS='{Key=project,Value=rimbatrips}'
export VPC=$(aws ec2 create-vpc --cidr-block 10.20.0.0/16 \
  --tag-specifications "ResourceType=vpc,Tags=[$TAGS,{Key=Name,Value=rimba}]" --query Vpc.VpcId --output text)
aws ec2 modify-vpc-attribute --vpc-id $VPC --enable-dns-hostnames; echo $VPC`, why:'A **VPC** is your own private network inside AWS. `10.20.0.0/16` gives 65,536 private addresses. Choose a range your office and other VPCs do not use: overlapping ranges cannot be connected later.', see:'An ID like `vpc-0abc…`.' },
   { t:'Make four rooms in two buildings', cmd:R`export AZ1=$(aws ec2 describe-availability-zones --query 'AvailabilityZones[0].ZoneName' --output text)
export AZ2=$(aws ec2 describe-availability-zones --query 'AvailabilityZones[1].ZoneName' --output text)
sub() { aws ec2 create-subnet --vpc-id $VPC --cidr-block $1 --availability-zone $2 \
  --tag-specifications "ResourceType=subnet,Tags=[$TAGS,{Key=Name,Value=$3}]" --query Subnet.SubnetId --output text; }
export PUB1=$(sub 10.20.0.0/24 $AZ1 public-1)   PUB2=$(sub 10.20.1.0/24 $AZ2 public-2)
export PRV1=$(sub 10.20.10.0/24 $AZ1 private-1) PRV2=$(sub 10.20.11.0/24 $AZ2 private-2)`, why:'An **Availability Zone** is one or more separate data centres. Using two means a power cut in one does not stop you. AWS also insists on two for load balancers and databases.', see:'Four IDs: `echo $PUB1 $PUB2 $PRV1 $PRV2`.' },
   { t:'Give only two rooms a front door', cmd:R`export IGW=$(aws ec2 create-internet-gateway --tag-specifications "ResourceType=internet-gateway,Tags=[$TAGS]" \
  --query InternetGateway.InternetGatewayId --output text)
aws ec2 attach-internet-gateway --vpc-id $VPC --internet-gateway-id $IGW
export RT=$(aws ec2 create-route-table --vpc-id $VPC --tag-specifications "ResourceType=route-table,Tags=[$TAGS]" \
  --query RouteTable.RouteTableId --output text)
aws ec2 create-route --route-table-id $RT --destination-cidr-block 0.0.0.0/0 --gateway-id $IGW
aws ec2 associate-route-table --route-table-id $RT --subnet-id $PUB1
aws ec2 associate-route-table --route-table-id $RT --subnet-id $PUB2`, why:'Nothing called "public" exists in AWS. A subnet is public **only because its route table leads to an internet gateway**. The private ones have no such route, so nobody can find a way in.', see:'`"Return": true` and two association IDs.' },
   { t:'Chain the guards', cmd:R`sg() { aws ec2 create-security-group --vpc-id $VPC --group-name $1 --description "$1" \
  --tag-specifications "ResourceType=security-group,Tags=[$TAGS]" --query GroupId --output text; }
export SG_LB=$(sg rimba-lb) SG_APP=$(sg rimba-app) SG_DB=$(sg rimba-db)
aws ec2 authorize-security-group-ingress --group-id $SG_LB  --protocol tcp --port 80   --cidr 0.0.0.0/0 --query Return
aws ec2 authorize-security-group-ingress --group-id $SG_APP --protocol tcp --port 8080 --source-group $SG_LB --query Return
aws ec2 authorize-security-group-ingress --group-id $SG_DB  --protocol tcp --port 5432 --source-group $SG_APP --query Return`, why:'A **security group** is a guard on each resource. Notice the last two rules name *another group*, not an address: "only the app may talk to the database", however many app servers come and go.', see:'`true` three times.' },
   { t:'Add a free side door to S3', cmd:R`export PRT=$(aws ec2 describe-route-tables --filters Name=vpc-id,Values=$VPC Name=association.main,Values=true \
  --query 'RouteTables[0].RouteTableId' --output text)
aws ec2 create-vpc-endpoint --vpc-id $VPC --service-name com.amazonaws.$AWS_REGION.s3 \
  --route-table-ids $PRT --query VpcEndpoint.State`, why:'Private servers often need S3. A **gateway endpoint** gives them a private path for $0. Without it the same traffic goes through a NAT Gateway at about $0.045 per GB. Adding this has saved companies thousands.', see:'`"available"`.' },
   { t:'Let private servers call out', paid:{tool:'NAT Gateway', cost:'About $0.045 an hour plus a public address: $0.10 for two hours, about $33 a month plus $3.65 for the address, plus $0.045 per GB', what:'Lets private machines start connections to the internet (updates, payment APIs) while nobody can start one to them. Enterprises run one per zone.', skip:'Read this step and look at the diagram. The later labs are designed not to need it.'},
     cmd:R`export EIP=$(aws ec2 allocate-address --domain vpc --query AllocationId --output text)
export NAT=$(aws ec2 create-nat-gateway --subnet-id $PUB1 --allocation-id $EIP \
  --tag-specifications "ResourceType=natgateway,Tags=[$TAGS]" --query NatGateway.NatGatewayId --output text)
aws ec2 wait nat-gateway-available --nat-gateway-ids $NAT
aws ec2 create-route --route-table-id $PRT --destination-cidr-block 0.0.0.0/0 --nat-gateway-id $NAT

# DELETE IT THE SAME DAY
aws ec2 delete-route --route-table-id $PRT --destination-cidr-block 0.0.0.0/0
aws ec2 delete-nat-gateway --nat-gateway-id $NAT
aws ec2 wait nat-gateway-deleted --nat-gateway-ids $NAT
aws ec2 release-address --allocation-id $EIP`, why:'It sits in a **public** subnet and serves the private ones. This is the most common surprise on small AWS bills, so do it with a timer running.', see:'The gateway reaches `available`, and later `deleted`.' },
  ],
  cleanup:{ text:'Keep the VPC, subnets and security groups: they are free and the next two labs need them. Check that no NAT Gateway remains:', cmd:R`aws ec2 describe-nat-gateways --filter Name=state,Values=available --query 'NatGateways[].NatGatewayId'
printf 'export VPC=%s PUB1=%s PUB2=%s PRV1=%s PRV2=%s SG_LB=%s SG_APP=%s SG_DB=%s\n' \
  $VPC $PUB1 $PUB2 $PRV1 $PRV2 $SG_LB $SG_APP $SG_DB >> ~/rimba.env` },
  work:['Many companies join dozens of VPCs with a **Transit Gateway** (paid: roughly $36 a month per connection) and reach the office by VPN.','"It times out" usually means network: route table, security group. "Access denied" usually means IAM. Knowing which saves hours.'],
  ready:['Explain what makes a subnet public','Trace why app A cannot reach database B','Say when a NAT Gateway is worth its price'] },

{ id:'servers', phase:2, week:'9-10', hours:9, title:'Servers, load balancer, SQL', short:'The classic three-tier setup most companies run.',
  tools:[['EC2','credit'],['RDS PostgreSQL','credit'],['Load balancer','credit'],['Systems Manager','free'],['Secrets Manager','paid']],
  cost:{kind:'credit', text:'About $0.30 of credit for a 4-hour lab. Left running it is about **$60 a month**, so delete it the same day.'},
  scenario:'RimbaTrips buys a competitor whose booking system is a normal web server with PostgreSQL. **You cannot rewrite it this year.** It has to move to AWS as it is, survive a dead server, and never expose its database.',
  steps:[
   { t:'Start a database in the private rooms', paid:{tool:'RDS PostgreSQL, with its password in Secrets Manager', cost:'About $0.02 an hour, or about $14 a month. The stored secret is $0.40 a month, charged by the hour', what:'A managed SQL database. AWS does patches, backups and failover; you do tables and queries.', skip:'Read the step, then use a PostgreSQL container on your own machine.'},
     cmd:R`source ~/rimba.env
aws rds create-db-subnet-group --db-subnet-group-name rimba --db-subnet-group-description rimba --subnet-ids $PRV1 $PRV2 --query DBSubnetGroup.DBSubnetGroupName
aws rds create-db-instance --db-instance-identifier rimba-db --engine postgres \
  --db-instance-class db.t4g.micro --allocated-storage 20 --storage-type gp3 --db-name rimba \
  --master-username rimba --manage-master-user-password \
  --db-subnet-group-name rimba --vpc-security-group-ids $SG_DB \
  --no-publicly-accessible --storage-encrypted --backup-retention-period 1 \
  --tags Key=project,Value=rimbatrips --query DBInstance.DBInstanceStatus`, why:'`--manage-master-user-password` means **no human ever sees the password**: AWS creates and rotates it. Not public, encrypted, private subnets, guarded by one security group. That is four of the auditor\'s questions answered in one command.', see:'`"creating"`. It takes 5 to 10 minutes, so go on.' },
   { t:'Give the server a role instead of an SSH key', cmd:R`cat > ec2-trust.json <<'EOT'
{ "Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}] }
EOT
aws iam create-role --role-name rimba-ec2 --assume-role-policy-document file://ec2-trust.json --tags Key=project,Value=rimbatrips --query Role.Arn
aws iam attach-role-policy --role-name rimba-ec2 --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam create-instance-profile --instance-profile-name rimba-ec2 --query InstanceProfile.Arn
aws iam add-role-to-instance-profile --instance-profile-name rimba-ec2 --role-name rimba-ec2; sleep 10`, why:'With **Session Manager** you open a shell through AWS, with your IAM login, and every session is logged. Port 22 stays closed, and there are no key files to lose when somebody leaves.', see:'Two ARNs.' },
   { t:'Start two web servers', cmd:R`cat > boot.sh <<'EOT'
#!/bin/bash
mkdir -p /srv/www && cd /srv/www
echo "ok" > health
echo "<h1>RimbaTrips from $(hostname)</h1>" > index.html
nohup python3 -m http.server 8080 >/var/log/web.log 2>&1 &
EOT
run() { aws ec2 run-instances --image-id resolve:ssm:/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64 \
  --instance-type t4g.micro --subnet-id $1 --security-group-ids $SG_APP --associate-public-ip-address \
  --iam-instance-profile Name=rimba-ec2 --user-data file://boot.sh --metadata-options HttpTokens=required \
  --tag-specifications "ResourceType=instance,Tags=[{Key=project,Value=rimbatrips},{Key=Name,Value=rimba-web}]" \
  --query 'Instances[0].InstanceId' --output text; }
export I1=$(run $PUB1) I2=$(run $PUB2); echo $I1 $I2
aws ec2 wait instance-running --instance-ids $I1 $I2`, why:'Two servers in two zones, so one can die. They sit in public subnets **only to avoid paying for a NAT Gateway**; the security group still lets in nobody but the load balancer. At work they would be in the private subnets. `HttpTokens=required` blocks a well-known trick for stealing the server\'s credentials.', see:'Two instance IDs. If the Free plan refuses `t4g.micro`, use `t3.micro` and end the image name with `x86_64`. Each costs about $0.0084 an hour plus $0.005 for its public address.' },
   { t:'Put one address in front', paid:{tool:'Application Load Balancer', cost:'About $0.03 an hour with its two public addresses, or about $24 a month plus traffic', what:'Shares visitors between healthy servers and stops sending to a dead one. It is also where HTTPS ends.', skip:'Read this and the next step. The diagram lesson shows the same failure.'},
     cmd:R`export TG=$(aws elbv2 create-target-group --name rimba-web --protocol HTTP --port 8080 --vpc-id $VPC \
  --health-check-path /health --health-check-interval-seconds 10 --healthy-threshold-count 2 \
  --tags Key=project,Value=rimbatrips --query 'TargetGroups[0].TargetGroupArn' --output text)
aws elbv2 register-targets --target-group-arn $TG --targets Id=$I1 Id=$I2
export LB=$(aws elbv2 create-load-balancer --name rimba-lb --subnets $PUB1 $PUB2 --security-groups $SG_LB \
  --tags Key=project,Value=rimbatrips --query 'LoadBalancers[0].LoadBalancerArn' --output text)
aws elbv2 create-listener --load-balancer-arn $LB --protocol HTTP --port 80 \
  --default-actions Type=forward,TargetGroupArn=$TG --query 'Listeners[0].Port'
aws elbv2 wait load-balancer-available --load-balancer-arns $LB
export LBDNS=$(aws elbv2 describe-load-balancers --load-balancer-arns $LB --query 'LoadBalancers[0].DNSName' --output text)
for i in 1 2 3 4; do curl -s http://$LBDNS; done`, why:'The **health check** is the important part. Every 10 seconds the load balancer asks each server "are you ok?" and routes around the ones that do not answer.', see:'Two different host names taking turns.' },
   { t:'Kill a server while customers visit', cmd:R`aws ec2 stop-instances --instance-ids $I1 --query 'StoppingInstances[0].CurrentState.Name'
for i in $(seq 1 30); do curl -s -m 2 -o /dev/null -w '%{http_code} ' http://$LBDNS; sleep 1; done; echo
aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State'`, why:'High availability is a claim until you test it. Teams that do this on purpose call it a **game day**.', see:'Mostly `200`, perhaps a few errors at first, then only `200`. An **Auto Scaling group** (free itself) would also start a replacement; add one as an exercise.' },
   { t:'Reach the database from inside', cmd:R`aws rds wait db-instance-available --db-instance-identifier rimba-db
aws rds describe-db-instances --db-instance-identifier rimba-db --query 'DBInstances[0].[Endpoint.Address,PubliclyAccessible]'
# Console: EC2, select the second server, Connect, Session Manager, then:
sudo dnf install -y postgresql16
psql -h <endpoint> -U rimba -d rimba     # password: Secrets Manager, "Retrieve secret value"`, why:'From your laptop the same `psql` hangs. From the app server it works. That difference is module 8 doing its job.', see:'The prompt `rimba=>`. Try `CREATE TABLE tours(id text primary key, seats int);`.' },
  ],
  cleanup:{ text:'**Do this today.** These are the most expensive things in the course.', cmd:R`aws elbv2 delete-load-balancer --load-balancer-arn $LB
aws elbv2 wait load-balancers-deleted --load-balancer-arns $LB
aws elbv2 delete-target-group --target-group-arn $TG
aws ec2 terminate-instances --instance-ids $I1 $I2 --query 'TerminatingInstances[].CurrentState.Name'
aws rds delete-db-instance --db-instance-identifier rimba-db --skip-final-snapshot --delete-automated-backups --query DBInstance.DBInstanceStatus
aws rds wait db-instance-deleted --db-instance-identifier rimba-db
aws rds delete-db-subnet-group --db-subnet-group-name rimba` },
  work:['For production: **Multi-AZ** RDS (about double the price), final snapshots kept, deletion protection on, servers in an Auto Scaling group.','A cache such as **ElastiCache** (paid, from about $12 a month) is often added next. Add it when you have measured a slow, repeated query, not before.'],
  ready:['Draw a three-tier setup from memory','Explain what a health check does and what makes a bad one','Connect to a private server without SSH'] },

{ id:'containers', phase:2, week:'11', hours:7, title:'Containers', short:'Same box on your laptop and in production.',
  tools:[['Docker','free'],['ECR','credit'],['ECS on Fargate','credit'],['EKS','paid']],
  cost:{kind:'credit', text:'About $0.05 of credit for a 3-hour lab: roughly $0.012 an hour for the smallest Fargate task plus $0.005 for its address. Left running: about **$13 a month** each.'},
  scenario:'The .NET booking API "works on my machine" but fails on the server, which has **an older runtime**. Three teams now need to ship on their own schedule without breaking each other.',
  steps:[
   { t:'Write a small .NET API and its box', cmd:R`mkdir -p ~/rimba-dotnet && cd ~/rimba-dotnet
cat > Program.cs <<'EOT'
var app = WebApplication.CreateBuilder(args).Build();
app.MapGet("/health", () => "ok");
app.MapGet("/tours", () => new[] { new { id = "kinabalu", seats = 8 } });
app.Run();
EOT
cat > api.csproj <<'EOT'
<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings></PropertyGroup>
</Project>
EOT
cat > Dockerfile <<'EOT'
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish -c Release -o /out /p:UseAppHost=false
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet","api.dll"]
EOT
docker build --platform linux/amd64 -t rimba-api . && docker run --rm -d -p 8080:8080 --name t rimba-api
sleep 3; curl localhost:8080/tours; docker stop t`, why:'Two stages: a big image builds, a small one ships. The runtime travels **inside the box**, so "wrong version on the server" cannot happen. `USER` means it does not run as root.', see:'`[{"id":"kinabalu","seats":8}]` from your own machine, at no cost.' },
   { t:'Push it to a private registry', cmd:R`source ~/rimba.env
export REPO=$(aws ecr create-repository --repository-name rimba-api --image-scanning-configuration scanOnPush=true \
  --image-tag-mutability IMMUTABLE --tags Key=project,Value=rimbatrips --query repository.repositoryUri --output text)
aws ecr get-login-password | docker login --username AWS --password-stdin $REPO
docker tag rimba-api $REPO:v1 && docker push $REPO:v1`, why:'**Immutable** tags mean `v1` is always the same bits, so a rollback is really a rollback. Storage is about $0.10 per GB a month: about a cent for this image.', see:'Layers uploading, then a digest.' },
   { t:'Describe how to run it', cmd:R`cat > ecs-trust.json <<'EOT'
{ "Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ecs-tasks.amazonaws.com"},"Action":"sts:AssumeRole"}] }
EOT
aws iam create-role --role-name rimba-ecs-exec --assume-role-policy-document file://ecs-trust.json --tags Key=project,Value=rimbatrips --query Role.Arn
aws iam attach-role-policy --role-name rimba-ecs-exec --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
aws logs create-log-group --log-group-name /ecs/rimba-api
aws logs put-retention-policy --log-group-name /ecs/rimba-api --retention-in-days 7
cat > task.json <<EOT
{ "family":"rimba-api","requiresCompatibilities":["FARGATE"],"networkMode":"awsvpc","cpu":"256","memory":"512",
  "executionRoleArn":"arn:aws:iam::$ACCOUNT:role/rimba-ecs-exec",
  "containerDefinitions":[{ "name":"api","image":"$REPO:v1","essential":true,
    "portMappings":[{"containerPort":8080}],
    "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"/ecs/rimba-api",
      "awslogs-region":"$AWS_REGION","awslogs-stream-prefix":"api"}} }] }
EOT
aws ecs register-task-definition --cli-input-json file://task.json --query taskDefinition.revision`, why:'Two roles are easy to confuse. The **execution role** lets AWS pull the image and write logs. The **task role** (none needed here) is what *your code* may do.', see:'`1`, the revision number. Every change makes a new revision.' },
   { t:'Run it as a service', paid:{tool:'ECS on Fargate', cost:'About $0.017 an hour with its public address, or about $13 a month per copy', what:'Runs your containers with no servers to patch. ECS itself is free; you pay for the CPU and memory.', skip:'Run the container on your own machine with Docker and read steps 4 and 5.'},
     cmd:R`aws ecs create-cluster --cluster-name rimba --tags key=project,value=rimbatrips --query cluster.status
aws ec2 authorize-security-group-ingress --group-id $SG_APP --protocol tcp --port 8080 --cidr $(curl -s https://checkip.amazonaws.com)/32 --query Return
aws ecs create-service --cluster rimba --service-name api --task-definition rimba-api --desired-count 1 --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$PUB1,$PUB2],securityGroups=[$SG_APP],assignPublicIp=ENABLED}" \
  --deployment-configuration 'deploymentCircuitBreaker={enable=true,rollback=true}' \
  --tags key=project,value=rimbatrips --query service.status
aws ecs wait services-stable --cluster rimba --services api
export TASK=$(aws ecs list-tasks --cluster rimba --service-name api --query 'taskArns[0]' --output text)
export ENI=$(aws ecs describe-tasks --cluster rimba --tasks $TASK --query "tasks[0].attachments[0].details[?name=='networkInterfaceId'].value" --output text)
export IP=$(aws ec2 describe-network-interfaces --network-interface-ids $ENI --query 'NetworkInterfaces[0].Association.PublicIp' --output text)
curl http://$IP:8080/tours`, why:'You say "I want 1 copy" and ECS keeps it true. The extra firewall rule opens port 8080 **only to your own address**, because this lab skips the load balancer. In a company this sits behind one, in private subnets.', see:'The tour from the cloud. Stop the task in the console and a new one appears by itself.' },
   { t:'Ship a broken version', cmd:R`sed -i.bak 's|rimba-api:v1|rimba-api:does-not-exist|' task.json
aws ecs register-task-definition --cli-input-json file://task.json --query taskDefinition.revision
aws ecs update-service --cluster rimba --service api --task-definition rimba-api --query service.taskDefinition
sleep 300; aws ecs describe-services --cluster rimba --services api --query 'services[0].deployments[].[rolloutState,taskDefinition]'
curl -m 5 http://$IP:8080/tours`, why:'The **circuit breaker** notices that new copies never become healthy and goes back to the last good revision. The old copy keeps serving the whole time. This is the difference between a bad deploy and an outage.', see:'The site keeps answering. The deployment becomes `FAILED` after several attempts (check again if it still says `IN_PROGRESS`), and the service returns to revision 1.' },
   { t:'Know where Kubernetes fits', paid:{tool:'Amazon EKS', cost:'About $73 a month for the control plane alone, before any servers', what:'Managed Kubernetes. Common in large companies with many teams, or that run on several clouds.', skip:'Learn Kubernetes for free on your own machine with **kind** or **minikube**. The YAML is the same; only the cluster is different.'}, why:'If the job advert says Kubernetes, learn it locally. For one small team, ECS does the same job with far less to look after.' },
  ],
  cleanup:{ text:'Delete the service today. The registry costs about a cent a month.', cmd:R`aws ecs update-service --cluster rimba --service api --desired-count 0 --query service.status
aws ecs delete-service --cluster rimba --service api --force --query service.status
aws ecs wait services-inactive --cluster rimba --services api
aws ecs delete-cluster --cluster rimba --query cluster.status
aws ecr delete-repository --repository-name rimba-api --force --query repository.repositoryName` },
  work:['You will often be handed a failing service. Look in this order: service **events**, stopped task **reason**, then logs.','Lambda or containers? Short, spiky work suits Lambda. Steady traffic, long connections or an existing app suit containers.'],
  ready:['Explain image, task, service and cluster','Tell the execution role from the task role','Choose between Lambda, ECS and EKS and defend it'] });
