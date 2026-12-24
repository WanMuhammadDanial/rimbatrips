# 2. Functions for the booking site, containers for the bought system
**Status:** accepted

**Situation.** The new site is short, spiky work. The bought .NET service already exists and runs all day.

**Decision.** Lambda for the site. ECS Fargate for the .NET service, in its own stack that is off by default.

**Costs us.** Two ways to run code means two sets of skills. The first Lambda call after a pause is slower.

**Instead of.** Kubernetes: about $73 a month before the first container, and no requirement asks for it.
