# RimbaTrips

A booking site for a made-up tour company, built the way the AWS Fullstack course teaches. Angular in front, TypeScript functions behind, everything described in code.

```
Browser ─> CloudFront ─> S3 (Angular files)
   │
   ├─ login ─> Cognito
   └─ API Gateway ─┬─> Catalog function  ─┐
     (checks token)└─> Bookings function ─┴─> DynamoDB ─change stream─> Relay ─> SQS ─> Worker ─> SNS (guides)
                                                                                  └─ after 5 failures ─> dead jobs ─> alarm
Optional and PAID:  Load balancer ─> .NET quotes service on ECS Fargate
```

## Run it on your machine: free, no AWS account

Needs Node 22.22.3 or newer and Python 3.

```bash
pip install 'moto[server]'
npm install
npm run build:web
npm run local          # http://localhost:3000, any name logs in
```

`npm run check` type check and 55 tests. `npm run test:e2e` browser tests (first `npx playwright install chromium`). `npm run test:dotnet` the .NET service (needs the .NET 10 SDK).

## Put it on AWS

Follow [docs/first-deploy.md](docs/first-deploy.md). `Rimba-dev` and `Rimba-prod` use always-free services plus a few cents for S3 and API calls. `Rimba-classic` costs about $0.07 an hour and is off by default.

## Where to look

| | |
|---|---|
| `services/` | The four functions and their tests |
| `infra/` | AWS described in TypeScript, with tests for cost and security |
| `web/` | The Angular site |
| `legacy/quotes/` | The .NET service |
| `tools/` | Local server, seed data, smoke test, leftover check |
| `docs/adr/` | Why it is built like this |
| `docs/runbooks/` | What to do when an alarm fires |
| `docs/game-days.md` | Break it on purpose |
| `course/` | Source of the course site |
| `HANDOFF.md` | Continue the work |
