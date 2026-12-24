# Alarm: Throttled

**Means:** AWS refused to start more copies of a function. New accounts may only run 10 at once.

1. Is it real? Open the dashboard. One visitor with thousands of calls is an attack or a bug, not success.
2. Attack or bug: lower `requestsPerSecond` in `infra/lib/config.ts` and deploy.
3. Real visitors: ask for a higher Lambda "concurrent executions" quota in Service Quotas. It is free, but not instant.

The site retries on its own and tells customers to try again, so a short spike needs no action.
