# Handoff 1: backend

**State:** finished. 29 tests pass (`npm run check`).

**Built** in `services/src`:
- `catalog.ts` public tour list and dates. `bookings.ts` book, list, cancel (login needed).
- `relay.ts` turns saved bookings into queue jobs through the DynamoDB change stream. `worker.ts` tells the guides.

**Better than the lab version, on purpose**
- Booking is one transaction: seats, booking and double-click protection succeed or fail together.
- Relay from the change stream instead of "save, then send", so a crash cannot lose a ticket.
- Worker job states (SENDING, DONE) close the crash gap that lab 7 mentions.

**Know before you change things**
- Tests need Python with `pip install 'moto[server]'` (started through `tools/moto_local.py`), or `AWS_ENDPOINT_URL` pointing to DynamoDB Local. They refuse any non-local address.
- The customer id only ever comes from the token (`userId()`). Never accept it from the request.
- Table shape is written twice: `tools/aws-local.ts` and, from milestone 2, `infra/lib`. A test must compare them.

**Next:** milestone 2, `infra/`. Environment variables the code expects: `TABLE`, `STAGE`, `QUEUE_URL` (relay), `TOPIC_ARN` (worker).
