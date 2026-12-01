# Architecture and reliability

## Boundaries

React/Vite/TypeScript is the operator interface. FastAPI hosts three logical boundaries: CRM (`/api/crm/v1`), Support (`/api/support/v1`), and LaunchPad's configuration, synchronization, and observability endpoints. Sharing a process reduces setup complexity; the integration client uses HTTPX over real HTTP, not internal function calls, to authenticate and exchange business data. The UI state endpoint reads local persisted records for observability; it does not manufacture SaaS responses.

SQLite WAL mode persists contacts, customers, settings, outbox events, inbox receipts, destination idempotency keys, and attempt history. Transactions use short-lived connections. Destination writes use `BEGIN IMMEDIATE` to serialize concurrent deduplication and upsert operations. Run a single Uvicorn process/worker.

## Sequence

```mermaid
sequenceDiagram
    participant Op as Operator
    participant CRM as CRM API
    participant DB as SQLite
    participant Worker as Outbox worker
    participant Receiver as Webhook receiver
    participant Support as Support API
    Op->>CRM: POST contact + Bearer key
    CRM->>DB: Atomic contact + immutable event insert
    CRM-->>Op: 201 + contact ID + event ID
    Worker->>DB: Claim due event
    Worker->>Receiver: POST raw bytes + timestamp + HMAC
    Receiver->>Receiver: Verify signature, freshness, schema
    Receiver->>DB: Check inbox event ID
    Receiver->>Support: PUT mapped customer + event ID as Idempotency-Key
    Support->>DB: Atomic idempotency check + versioned upsert
    Support-->>Receiver: 200 applied or no-op
    Receiver->>DB: Mark event received
    Receiver-->>Worker: 200 processed (or duplicate)
    Worker->>DB: Store attempt and delivery state
```

## Invariants

1. **No contact without an event:** create and update write their outbox event in the same transaction as the contact.
2. **At-least-once delivery:** timeouts or process interruptions may cause another delivery. Startup returns interrupted `delivering` events to `retrying`. A 30-second persisted delivery lease also permits recovery on a subsequent normal worker cycle, without restarting the app.
3. **Idempotent destination effects:** a Support idempotency key and request-body hash are committed with the upsert. Reusing the key with a changed body yields 409. This also covers a receiver crash after Support commits but before the inbox receipt is saved.
4. **Deduplication:** a processed event ID returns `duplicate`. Concurrent copies can reach Support before inbox insertion; the Support transaction still allows only one effect.
5. **No stale overwrites:** customers compare `(source_version, mapping_revision)` lexicographically. A higher source version wins. Within the same source version, a later mapping revision can remap existing data after a sync. Older events cannot revert either.
6. **Reproducible retries:** every queued event snapshots its source record, mapping, and mapping revision. Replay uses these original bytes with a fresh timestamp/signature.
7. **Visible failure:** each attempted delivery records its status code, duration, time, and bounded error. Original invalid payloads remain unchanged for diagnosis.

Mapping saves increment a revision. A sync fetches the current CRM records via authenticated HTTP and queues a new signed event per record. It is a bounded demonstration batch, not a paginated bulk importer. Source identity is the CRM UUID; two separately created contacts with the same email remain distinct. Email is not used as a customer identity key.

## Webhook protocol

`X-Webhook-Signature = sha256=<hex HMAC-SHA256(secret, timestamp + "." + raw_body)>`

The receiver verifies the signature using `hmac.compare_digest` and requires the timestamp to be within 300 seconds of the local clock. Verification happens before parsing. Payloads require a valid event UUID, `contact.upserted` type, validated contact fields, a contact UUID, positive integer source version, and a valid mapping. The freshness check limits stale replay; inbox/idempotency keys handle duplicate deliveries within that window. Secret rotation and multiple active signing keys are outside this lab's scope.

## Retry state machine

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> delivering
    retrying --> delivering: due time
    delivering --> delivered: HTTP 2xx
    delivering --> retrying: network / 429 / 5xx and attempts < 4
    delivering --> failed: non-retryable response or exhausted budget
    failed --> delivering: manual replay
    delivered --> delivering: duplicate demonstration
```

The worker checks every 500ms. Automatic delays after attempts 1, 2, and 3 are 2, 4, and 8 seconds. A failed attempt 4 ends automatic delivery. Manual replay bypasses scheduling and adds an attempt; it does not reset the automatic retry budget. For example, attempt 5 succeeding can recover a dead-letter event, while attempt 5 failing remains failed. Each HTTP client call has a five-second timeout. A worker dispatch cycle is bounded to 15 seconds; heartbeat age beyond 20 seconds is unhealthy. There is no jitter or Retry-After parsing in this deterministic local lab.

Unexpected exceptions are contained per event and per worker cycle, logged by type, and retained as inspectable errors. A failure while finalizing storage leaves the event recoverable by lease expiry. Task liveness, monotonic heartbeat age, last successful cycle, error count, and recovered-event count are reported by `/api/health`; degraded, disabled, stalled, or stopped workers return HTTP 503. A healthy worker does not imply both fictional services are healthy: connection tests and delivery results report that separately. Normal cancellation during application shutdown is honored.

## Confirmed, scoped demo reset

`demo_contacts` and `demo_events` record ownership only for app-generated demo data. Reset never infers ownership from names, email domains, or the database filename. Legacy/unmarked and manual API records are preserved. Direct API edits transfer a demo record out of reset ownership.

Reset uses a 60-second one-use preview token plus the exact confirmation phrase `RESET DEMO`. A process-local gate refuses new mutations, drains active HTTP handlers, and waits for the delivery lock. Nested loopback requests are refused while draining so they cannot deadlock an outer operation. Reset replaces owned records and their attempts/inbox/idempotency entries, restores selected demo settings, and seeds three contacts/outbox events in a single transaction. Credentials, unrelated settings/tables, backups, and unowned records are preserved.

The new generation rejects stale loopback requests. `retired_demo_contacts` retains old identifiers so delayed external deliveries cannot resurrect deleted customers. This table is intentionally not cleared by reset. Storage failures roll back; bounded drain failures refuse the reset. This coordination supports one process only, consistent with the delivery worker.

## Local HTTP boundaries

Transport errors and invalid internal URLs return structured 503 responses. CRM responses are schema-validated before sync queues any records; malformed success responses return 502. Webhook input is mapped from the validated model, including its default `plan`, rather than from unnormalized JSON. Non-ASCII/malformed signature headers return 401. Correctly signed invalid JSON or event schemas return 422.

Trusted loopback hosts and explicit local browser origins are checked. Scripts without browser Origin headers continue to work. These guards do not add tenant authentication or authorize internet exposure.

## Controlled failures

Only one scenario is active at a time and it persists in SQLite until restored. Expired credentials return an actual Support 401. Unavailability returns an actual Support 503. Invalid payload injection alters the email in a newly created CRM event before it is serialized and signed; the authoritative CRM contact remains valid. Restoring services cannot repair that immutable event. A subsequent sync creates a valid replacement event. Contact updates and sync intentionally use valid source data to support recovery.

## Practical limits

One SQLite file and one in-process dispatcher are suitable for a local portfolio lab. A production service would require tenant isolation, protected control endpoints, managed secrets, bounded pagination and retention, an externally scheduled worker, atomic multi-process event claims, TLS, request limits, metrics/alerts, and broader authorization. No production scalability or deployment claim is made here.
