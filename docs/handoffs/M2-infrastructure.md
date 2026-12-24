# Handoff 2: infrastructure

**State:** finished. 45 tests pass. `npm run synth` builds both templates; cfn-lint reports only harmless "redundant dependency" notes. **Not deployed to a real account.**

**Built** in `infra/`:
- `lib/config.ts` every difference between dev and prod. `lib/rimba-stack.ts` one stack with everything from weeks 1-7 and 12-14.
- `test/stack.test.ts` fails the build if somebody adds a resource billed by the hour, a wildcard permission, an open route or a log without expiry, or goes over the always-free database and alarm limits.
- `tools/seed.ts` fills a deployed dev table.

**Know before you change things**
- The site reads `/config.json`, written by the stack: `{ stage, api, login: { authority, clientId, domain } }`. One build serves both stages.
- Login returns to `/login/done`; logout returns to `/`. Dev also allows `http://localhost:4200`.
- The upload looks for `web/dist/web/browser`. Without it, a placeholder page is uploaded.
- A new AWS account may only allow 10 functions at once, so nothing reserves concurrency.

**Next:** milestone 3, the Angular site in `web/`, a local server in `tools/local-server.ts`, and a browser test.
