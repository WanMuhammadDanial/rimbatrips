# Game days

Break `Rimba-dev` on purpose. First write down what you expect, then measure. Allow 30 minutes each.

| # | Break it | You should learn | Repair |
|---|---|---|---|
| 1 | Add `throw new Error("game day")` to the bookings route and deploy | Minutes until the alarm email. Was the runbook enough? | Revert and deploy |
| 2 | In the console, remove `dynamodb:Query` from the bookings role | How `AccessDenied` looks in the logs | `npx cdk diff` does **not** show it: CDK compares code with the last deploy. Use drift detection in CloudFormation, then deploy a small change or restore the policy by hand |
| 3 | Send rubbish to the queue: `aws sqs send-message --queue-url <JobsUrl> --message-body rubbish` | Time until StuckJobs. Good jobs keep flowing | Delete the message |
| 4 | Two browsers, two accounts, last seat, press Book together | One gets a clear "not enough seats" | Nothing to repair |
| 5 | Change `id` in a cancel request to a friend's booking | 404, not 403: we do not confirm that it exists | Nothing to repair |
| 6 | `npx cdk destroy Rimba-dev`, then deploy and seed. Time it | Your honest recovery time | It is the repair |
| 7 | Write a wrong price into a tour in the console | Which data has no protection at all? | Seed again. Discuss: who may edit prices? |

**Write down:** expected, happened, time to notice, time to repair, one improvement in code.
