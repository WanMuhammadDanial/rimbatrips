# Alarm: BookingErrors or CatalogErrors

**Means:** customers get an error page now.

1. **Did we just deploy?** Look at the last run of the deploy workflow. If yes: revert the merge and let the pipeline deploy. Do this before you understand the bug.
2. **No deploy?** In CloudWatch, Logs Insights, choose the function's log group and run:
   ```
   filter level = "error" | stats count() as n by error.name, error.message, route | sort n desc
   ```
   - `AccessDenied`: a permission changed. Compare with `npx cdk diff`.
   - `ProvisionedThroughputExceeded`: the table is too small for today. Raise the units in `infra/lib/rimba-stack.ts`. Above 25 in total it stops being free.
   - `ResourceNotFound`: something was deleted by hand. `npx cdk diff`, then deploy.
3. **Check:** `npx tsx tools/smoke.ts Rimba-prod`, then wait for the OK email.
4. **Afterwards:** write what happened, how we noticed, and which test would have caught it.
