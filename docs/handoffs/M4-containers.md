# Handoff 4: .NET service and classic stack

**State:** finished. The service compiles with .NET 10 and passes 4 HTTP tests; the stack passes 4 tests. **The Docker image was not built** (no Docker here); `check.yml` builds it.

**Built:** `legacy/quotes` (group prices) and `infra/lib/classic-stack.ts` (network, load balancer, two containers, rollback, a timer that deletes the stack).

**Costs money while it exists:** about $0.07 an hour, about $50 a month. Only appears with `-c classic=yes`.

**Left out on purpose:** a PostgreSQL database for this service. The driver package could not be downloaded here, and untested database code is worse than none. Lab 9 covers RDS by hand.
