# Handoff 6: course site

**State:** finished. All six milestones are done.

**Changed on the site**
- Lab 11 fixed: GitHub's new repository identity (July 2026) and current action versions.
- Every lab ends with "Compare with the finished project". The Plan page explains how to run the project for $0.

**What nobody has done yet**
1. A deploy to a real AWS account. Follow `docs/first-deploy.md`. The parts most likely to surprise: Cognito login page and logout, the change stream filter, the self-delete timer of the classic stack.
2. A run of the GitHub workflows.
3. A build of the Docker image.

**Good next steps, in this order**
1. First deploy of `Rimba-dev`; write every correction in a new handoff.
2. Game days 1, 3 and 6 with a stopwatch.
3. A PostgreSQL database for `legacy/quotes`, with migrations and tests.
4. A page for guides (who is on this departure), with a Cognito group. The index `listing` already answers that question.

**Found by the final clean-folder test**
- "Never sells more seats" failed once. Reproduced under heavy CPU load: 2 of 40 runs sold 4 of 3 seats while the counter still ended at 0. Every sale subtracts a seat, so the pretend AWS (moto) must have undone one. Its transactions copy the table and put the copy back on failure, without a lock. `tools/moto_local.py` adds the lock: 0 failures in 80 runs under the same load. Removing the seat condition from our code still makes the test fail, as it should.
- So start the pretend AWS through `tools/moto_local.py` (the scripts do), never with plain `moto_server`.
