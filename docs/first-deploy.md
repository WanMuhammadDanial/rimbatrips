# First deploy

About one hour. Do course weeks 1 and 2 first: a Free plan account, MFA and a budget.

**This has not been run on a real AWS account yet.** You are the first. If a step fails, the error message is right and this page is wrong: note it in the newest handoff.

1. **Log in and check who you are.** *Why: deploying to the wrong account is the classic accident.*
   ```bash
   aws login
   aws sts get-caller-identity
   export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
   ```
2. **Prepare the account, once per Region.** *Why: CDK needs a small bucket and a few roles of its own.*
   ```bash
   npx cdk bootstrap
   ```
3. **Build, read the plan, deploy.** *Why: `diff` shows surprises before they happen.*
   ```bash
   npm install && npm run build:web && npm run check
   export OPS_EMAIL=you@example.com
   npx cdk diff Rimba-dev
   npx cdk deploy Rimba-dev
   ```
   Confirm the email from AWS Notifications, or alarms go nowhere.
4. **Add tours and test.**
   ```bash
   npx tsx tools/seed.ts Rimba-dev
   npx tsx tools/smoke.ts Rimba-dev
   ```
   Open `SiteUrl`, sign up with your email, book and cancel.
5. **Get the guide messages yourself.** *Why: it proves that stream, relay, queue and worker all work.*
   ```bash
   aws sns subscribe --topic-arn <GuidesTopic> --protocol email --notification-endpoint you@example.com
   ```
6. **Connect GitHub.** Push this project to a repository, then:
   ```bash
   npx cdk deploy Rimba-pipeline -c github=$(bash tools/github-id.sh your-name/rimbatrips)
   ```
   In the repository settings add the variables `AWS_ACCOUNT_ID` and `AWS_REGION`, the secret `OPS_EMAIL`, and the environments `dev` and `production`. Give `production` a required reviewer (free for public repositories; private ones may need a paid plan).
   "Not authorized to perform sts:AssumeRoleWithWebIdentity" means that the repository identity does not match: run `tools/github-id.sh` again and compare.
7. **PAID, about $0.07 an hour, covered by credits on the Free plan: the .NET service.** Needs Docker.
   ```bash
   npx cdk deploy Rimba-classic -c classic=yes -c hours=4
   curl -X POST <QuotesUrl>/quotes -H 'content-type: application/json' -d '{"tourId":"kundasang","people":12}'
   npx cdk destroy Rimba-classic -c classic=yes
   ```
   It also asks AWS to delete itself after 4 hours. Do not rely on that: it is untested on a real account.
8. **Check for leftovers.** `bash tools/leftovers.sh`

**Remove everything:** `npx cdk destroy Rimba-dev`. Production keeps its table and users on purpose: turn off deletion protection by hand first.
