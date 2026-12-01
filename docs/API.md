# API reference

The running server publishes complete request schemas and responses at [Swagger UI](http://127.0.0.1:8000/docs) and [OpenAPI JSON](http://127.0.0.1:8000/openapi.json).

## SaaS endpoints

| Method | Path                         | Authentication / behavior                                           |
| ------ | ---------------------------- | ------------------------------------------------------------------- |
| GET    | `/api/crm/v1/connection`     | CRM Bearer key; returns workspace identity                          |
| GET    | `/api/crm/v1/contacts`       | CRM Bearer key; list synthetic contacts                             |
| POST   | `/api/crm/v1/contacts`       | CRM Bearer key; 201 contact + queued event                          |
| PUT    | `/api/crm/v1/contacts/{id}`  | CRM Bearer key; replace fields, increment version, enqueue event    |
| GET    | `/api/support/v1/connection` | Support Bearer key; subject to failure mode                         |
| GET    | `/api/support/v1/customers`  | Support Bearer key; customer records                                |
| PUT    | `/api/support/v1/customers`  | Support Bearer key + required `Idempotency-Key`; versioned upsert   |
| POST   | `/webhooks/crm`              | Timestamp + HMAC signature; validate, deduplicate, map, HTTP upsert |

Contact body: `first_name`, `last_name`, `email`, `company`, `plan` (`starter`, `growth`, or `enterprise`). Unknown contact fields and malformed email strings are rejected with 422. The email check is a demonstration format check, not mailbox verification.

Support body: `external_id`, `name`, `email`, `organization`, `tier`, `source_version`, optional `mapping_revision` (default 1). Source ID is a stable CRM identity. Required source and mapping versions are positive integers.

### CRM connection

```sh
curl http://127.0.0.1:8000/api/crm/v1/connection \
  -H 'Authorization: Bearer crm_demo_launchpad'
```

### Create a contact

```sh
curl -X POST http://127.0.0.1:8000/api/crm/v1/contacts \
  -H 'Authorization: Bearer crm_demo_launchpad' \
  -H 'Content-Type: application/json' \
  -d '{"first_name":"Maya","last_name":"Chen","email":"maya@customer.example","company":"Example Customer","plan":"growth"}'
```

On Windows use `curl.exe` with PowerShell-compatible quoting, use `Invoke-RestMethod`, or paste the body into Swagger UI. This returns 201 with `contact` and `event_id`; it does not claim synchronous delivery. Follow the event via `GET /api/events/{event_id}`.

### Inspect Support

```sh
curl http://127.0.0.1:8000/api/support/v1/customers \
  -H 'Authorization: Bearer support_demo_launchpad'
```

### Signing example (Python)

```python
import hashlib, hmac, json, time, uuid
import httpx

event = {
    "id": str(uuid.uuid4()), "type": "contact.upserted",
    "data": {
        "id": str(uuid.uuid4()), "version": 1,
        "first_name": "Maya", "last_name": "Chen",
        "email": "maya@customer.example", "company": "Example Customer", "plan": "growth"
    },
    "mapping": {"name": "full_name", "email": "email", "organization": "company", "tier": "plan"},
    "mapping_revision": 1
}
body = json.dumps(event).encode()
timestamp = str(int(time.time()))
digest = hmac.new(b"whsec_local_launchpad_only", timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()
response = httpx.post("http://127.0.0.1:8000/webhooks/crm", content=body, headers={
    "Content-Type": "application/json",
    "X-Webhook-Timestamp": timestamp,
    "X-Webhook-Signature": "sha256=" + digest,
}, trust_env=False)
print(response.status_code, response.json())
```

Use the exact bytes that were signed. Do not sign one serialization and send another. A duplicate valid event returns 200 with `status: duplicate`; an unsigned, tampered, or stale event returns 401. Schema errors return 422. Downstream Support errors propagate their status for sender retry classification.

## Local control plane

These endpoints are intentionally unauthenticated for the single-user loopback sandbox.

| Method | Path                      | Purpose                                                                                    |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------ |
| GET    | `/api/health`             | Worker liveness, heartbeat, storage readiness; degraded returns 503                        |
| GET    | `/api/state`              | Persisted dashboard state; latest 100 events and all-time counts                           |
| PUT    | `/api/configuration`      | Save `{crm_token, support_token}`; invalidate test/setup state                             |
| POST   | `/api/connections/test`   | Real HTTP authentication tests with codes and latency                                      |
| PUT    | `/api/mapping`            | Save `{name,email,organization,tier}` CRM source field names                               |
| POST   | `/api/setup/complete`     | Require recent passing tests, no active failure, and a verified webhook                    |
| POST   | `/api/demo/contact`       | Create synthetic contact through the real CRM HTTP API                                     |
| POST   | `/api/sync`               | Read CRM over HTTP and queue one signed event per contact                                  |
| GET    | `/api/events/{id}`        | Original payload, delivery state, and all attempts                                         |
| POST   | `/api/events/{id}/replay` | Deliver same ID/payload immediately with fresh signature                                   |
| PUT    | `/api/lab/failure`        | Scenario: `none`, `expired_credentials`, `invalid_payload`, or `unavailable_service`       |
| POST   | `/api/demo/reset/prepare` | Preview owned-record counts; issue a 60-second one-use confirmation token                  |
| POST   | `/api/demo/reset`         | Submit `{token, confirmation: "RESET DEMO"}`; drain operations and replace owned demo data |

Mapping source options: `name` can use `full_name`, `first_name`, `last_name`, or `company`; `organization` can use `company` or `full_name`; `email` must use `email`; `tier` must use `plan`. Revisions allow explicit re-sync to update existing mappings safely.

Connection-test HTTP 200 means the test operation ran; inspect each result's `ok` and `code`. Replay HTTP 200 means the attempt ran; inspect its `status` and `status_code`. API schemas and missing-resource errors use standard FastAPI 422 and 404 responses.

Unreachable or invalid internal API URLs produce a structured 503. Invalid upstream success payloads produce 502. Browser cross-site mutations return 403, untrusted Host headers return 400, and stale demo-generation requests return 409. Reset preview expiry, stale previews, or drain timeouts return 409 without performing a reset; temporary storage contention returns 503 with transaction rollback. New mutations during reset receive 503 and should be retried only after it completes.

Reset preserves saved credentials, manual/legacy unmarked records, and unrelated database tables. It restores the default mapping, clears the failure mode and setup progress, and queues three new app-owned contacts. A direct CRM API edit or an applied direct Support update detaches a record from demo ownership. Retired demo source IDs cannot be recreated by delayed webhook or Support writes. The internal ownership token is process-local and is not a user credential.
