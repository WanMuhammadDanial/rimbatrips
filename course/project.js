/* What the finished RimbaTrips project does differently from each lab, and where to look. Shown at the end of a lab. */
Object.entries({
 account:[['tools/leftovers.sh','Asks AWS for everything that is billed by the hour, not only for tagged things.'],['infra/test/stack.test.ts','A test fails if somebody adds a costly service. A budget tells you afterwards; this stops it before.']],
 iam:[['infra/lib/rimba-stack.ts','One role per function. The public tour list can read and nothing else.'],['infra/test/stack.test.ts','A test refuses any `*` in our own permissions.']],
 web:[['infra/lib/rimba-stack.ts','The same bucket and CloudFront, plus security headers.'],['web/src/app/config.ts','Settings are read at start, so one build serves dev and production.']],
 api:[['services/src/lib/http.ts','One small router: every reply is logged, and unexpected errors never show details to a visitor.'],['tools/local-server.ts','Runs the same functions on your laptop, with no AWS account.']],
 data:[['services/src/bookings.ts','Seats, booking and double-click protection in **one transaction**.'],['services/test/flows.api.test.ts','Twelve people want three seats at the same moment. Exactly three get one.']],
 login:[['web/src/app/auth.ts','The real Cognito login page with PKCE. The app never sees the password.'],['services/test/flows.api.test.ts','A test tries to read and cancel somebody else\'s booking.']],
 events:[['services/src/relay.ts','The table\'s change stream feeds the queue, so a crash cannot lose a ticket.'],['services/src/worker.ts','Jobs go from SENDING to DONE, which closes the gap that this lab leaves open.']],
 network:[['infra/lib/classic-stack.ts','The same network in about ten lines, without a NAT Gateway.']],
 servers:[['infra/lib/classic-stack.ts','Load balancer and health checks in code. It also asks AWS to delete itself after a few hours.']],
 containers:[['legacy/quotes','A .NET 10 service with health check, JSON logs and a polite shutdown.'],['infra/lib/classic-stack.ts','Two copies, and automatic return to the last good version.']],
 pipeline:[['.github/workflows','Check, deploy to dev, wait for a person, deploy to production, test the live site.'],['tools/github-id.sh','Prints how your repository identifies itself to AWS.']],
 operate:[['docs/runbooks','What to do for each alarm, step by step.'],['tools/smoke.ts','Seven questions to the live site after each deploy.']],
 enterprise:[['docs/adr','Four decision records to compare with yours. Write yours first.'],['docs/game-days.md','Seven ways to break it, and what each one teaches.'],['docs/first-deploy.md','The order for putting the finished project on AWS.']],
}).forEach(([id,files])=>{ window.MODULES.find(m=>m.id===id).code=files; });
