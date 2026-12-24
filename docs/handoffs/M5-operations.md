# Handoff 5: pipeline and operations

**State:** finished. 55 tests pass. The smoke test ran against the local site, the leftover check against a simulator. **The workflows have never run on GitHub.**

**Built:** `.github/workflows` (check, deploy to dev, wait for a person, deploy to production), `infra/lib/pipeline-stack.ts`, `tools/{smoke.ts,leftovers.sh,github-id.sh}`, runbooks, four decision records, game days, `docs/first-deploy.md`.

**Important discovery:** GitHub repositories created after 15 July 2026 identify themselves as `repo:owner@123/name@456:...`. Older guides, and the first version of course lab 11, use the names only and are refused. `tools/github-id.sh` prints the right form.

**Next:** milestone 6: fix lab 11 in `course/labs3.js`, link the labs to this code, build, check, update the site.
