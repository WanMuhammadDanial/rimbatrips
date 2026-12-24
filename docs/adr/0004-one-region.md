# 4. One Region, rebuilt from Git
**Status:** accepted

**Situation.** An hour offline costs a small tour company little. A second Region costs about double and twice the attention.

**Decision.** One Region. Production has point-in-time recovery and deletion protection. Everything else is rebuilt from Git.

**Promise.** Lose at most about 5 minutes of data. Be back within half a day after losing a table, about an hour after losing an environment. **Measure this in game day 6 before you tell a client.**

**Look again when** a contract demands less than one hour, or an hour offline costs more than a month of the second Region.
