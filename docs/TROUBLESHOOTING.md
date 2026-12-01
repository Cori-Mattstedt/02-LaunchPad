# Troubleshooting

Start with the event inspector: capture the event ID, status code, response, payload, and attempt timestamps. Distinguish configuration errors from transport errors before replaying.

| Symptom                                            | Cause / evidence                                                         | Recovery                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Dashboard says backend offline                     | FastAPI is stopped or `/api/state` cannot be reached                     | Start the API on 8000; inspect its terminal; click Reconnect                                   |
| Port already in use                                | Another server owns 8000 or 5173                                         | Stop your old LaunchPad terminal; avoid killing unrelated services                             |
| Events never deliver                               | Internal base URL points to wrong host/port                              | Check `INTERNAL_BASE_URL`; run one Uvicorn worker and inspect `/api/health`                    |
| Connection test 401                                | Wizard's saved key differs from server key, or credential failure active | Restore services; save matching keys; test again                                               |
| Webhook 401                                        | Signature mismatch, missing headers, or stale timestamp                  | Sign exact raw bytes and timestamp; check secret and local clock; re-sign replay               |
| Support API 401 in event history                   | Signed webhook passed, downstream authentication failed                  | Restore services or correct Support key; replay original event                                 |
| Event 422                                          | Schema or field mapping validation failed                                | Inspect JSON payload; clear invalid-payload scenario; run sync to generate a valid replacement |
| Event 503 / retrying                               | Support outage or connection failure                                     | Restore service; let scheduled retry run; after exhaustion use replay                          |
| Event failed after four tries                      | Automatic retry budget exhausted                                         | Correct underlying issue; manually replay; inspect the new attempt                             |
| Idempotency 409                                    | Same destination key used with different content                         | Keep original event/payload for replay; create a new event ID for changed content              |
| Customer count stays constant on replay            | Expected deduplication                                                   | Verify inbox and stable external ID; a duplicate is successful delivery                        |
| Old update has no effect                           | Higher source version or mapping revision already applied                | Inspect `source_version` / `mapping_revision`; this prevents rollback                          |
| Changed mapping not visible yet                    | Save and synchronization are separate operations                         | Save mapping, Run sync, inspect new event and resulting customer                               |
| Setup completion 409                               | Tests older than five minutes, no verified webhook, or failure active    | Restore, retest connections, create test contact, and finish setup                             |
| Failed count remains after recovery                | Original invalid event is intentionally retained                         | Inspect replacement event's success; historical failures remain evidence                       |
| Existing database ignores new environment API keys | Saved client configuration persists                                      | Re-enter corresponding client keys in wizard; server validates environment keys                |

## Debugging workflow

1. Check [worker and storage health](http://127.0.0.1:8000/api/health). HTTP 503 means degraded health; inspect `worker.status`, heartbeat age, and last error. A healthy worker alone does not prove CRM/Support connectivity.
2. In the wizard, test both connections. Inspect individual HTTP results.
3. Create one synthetic contact and note the returned event ID.
4. Open Event activity. Inspect schema, mapped source values, and downstream error detail.
5. Fix the cause. Replay transport/auth failures; create a corrected event for bad payloads.
6. Confirm Support has one record per CRM source ID. Replay again to verify no duplicate.

The dashboard's success percentage uses final status per event, not successful-attempt percentage. A recovered event counts as delivered. Attempt history preserves earlier failures. Counts are all-time while the event list is limited to the latest 100. Failure mode persists until explicitly restored.

## Installation

If PowerShell blocks npm's script shim, use `npm.cmd`. Virtualenv activation is optional: use the exact Python executable shown in README. If dependencies fail to install, check registry access and Python version, then retry the locked installation. The application does not need network access after installation except optional fonts. If fonts cannot load, the system-font fallback remains usable.

## Reset demonstration data

Use **Reset Demo** in the top bar. Review the scoped counts, type `RESET DEMO`, and confirm. It replaces explicitly owned sample records and their delivery history, then queues three fresh contacts. Other records and saved credentials remain. Cancel if the counts are not what you expect. This reset intentionally preserves older unmarked records; matching `.example` addresses do not make data disposable.

If confirmation expires or a record changed after preview, close and reopen the dialog. If active work cannot drain, reset refuses rather than erasing underneath it. If storage is busy, it rolls back and reopens the write gate. Do not blindly resubmit an uncertain reset response: inspect the workspace, then request a new preview.

## Worker recovery

Unexpected errors are logged by exception type and the next cycle continues. An interrupted `delivering` event is recovered once its 30-second lease expires; destination idempotency makes a repeated delivery safe. A persistent bad `INTERNAL_BASE_URL` produces structured 503 responses and retry/failure logs. Correct the environment URL and restart the backend to apply it, then replay failed events. A cancelled/stopped worker reports degraded health and needs an application restart; cancellation is honored during shutdown.

If a local browser request receives 403, use the documented loopback UI URL. Hostnames other than `localhost` and loopback are intentionally rejected. Do not disable these checks to make a public tunnel work.
