# Alarm: StuckJobs

**Means:** a guide was not told about a booking after several tries. The booking itself is safe.

1. **Read the job without removing it.** SQS console, the queue with `DeadJobs` in its name, Send and receive messages, Poll.
2. **Find the reason** in the worker's logs: `filter level = "error" | fields @timestamp, error.message, messageId`.
3. **Fix the cause first**, or the job comes straight back.
4. **Send jobs again:** the same queue, Start DLQ redrive. A guide is not told twice about a finished job.
5. **A message with `DDBStreamBatchInfo`** comes from the relay, not the worker. It holds only a position in the change stream, which AWS keeps for 24 hours. Use it to find the bookings from that time and tell the guides by hand.
6. **Cannot be repaired?** Tell the guide yourself, then delete the message.
