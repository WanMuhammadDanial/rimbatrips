# 3. A saved booking always reaches the guide, possibly twice
**Status:** accepted

**Situation.** "Save, then send a message" can crash in between. Then the customer has paid and the guide knows nothing.

**Decision.** The table's change stream feeds a queue. The worker marks each job SENDING, then DONE.

**Costs us.** One more function. If the worker crashes after sending and before marking DONE, the guide gets one message twice. We accept that: twice is annoying, never is a customer alone on a jetty.

**Not good enough for money.** A refund must also carry an idempotency key that the bank checks.
