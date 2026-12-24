# 1. DynamoDB for bookings
**Status:** accepted

**Situation.** Quiet weeks, sudden Friday evenings, almost no budget. Six known questions (listed in `services/src/lib/db.ts`). A seat must never be sold twice.

**Decision.** One DynamoDB table with one index. Seats, booking and double-click protection change in one transaction.

**Costs us.** New questions ("revenue per guide and month") need a new index or an export. The keys are hard to read for newcomers. A very popular departure is one hot item, so some customers are asked to try again.

**Instead of.** PostgreSQL on RDS: friendlier and better for reports, but about $14 a month even when nobody visits. Choose it when reports matter more than the bill.
