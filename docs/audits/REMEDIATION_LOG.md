> **Public redacted copy.** This historical engineering record preserves its technical findings and measured results. Private development revision identifiers, personal contact metadata, and machine-specific paths have been redacted. Its status statements describe the original review date, not the current public release. The unredacted original is retained privately.

# Phase 1 remediation log

Scope: repair and verify the existing LaunchPad workflow. No AI feature, public deployment, GitHub push, history rewrite, or unrelated-project changes are included.

## Original evidence and baseline

The complete independent audit, README, and architecture documentation were read before edits. No `AGENTS.md` was found in this checkout or its checked ancestor directories.

The original audit is preserved unchanged:

`docs/audits/2026-11-30_LaunchPad_Claude_PreFix_Audit.md`

SHA-256: `77d413b4553d083ca7ceb52d30e1548334bcf675295fad20500a96f67ba52068`.

The initial tracked baseline is `[private revision redacted]`. A verified Git bundle, a byte-for-byte copy of the audit, and a manifest are stored locally under ignored `artifacts/baselines/phase1-pre-repair/`. A local `baseline/phase1-pre-repair` branch names that commit; work is on `[private repair branch]`. No active `data/launchpad.db` existed at baseline capture. The existing `data-backup-20261130-210402/` directory was left untouched.

During this work, Git gained the separate audit commit `[private revision redacted]` (“1st Audit”). It is preserved. This repair task has not run a push command or overwritten that independent work.

## Repairs

| Audit finding / requirement       | Repair                                                                                                                                               | Regression evidence                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Worker can die silently           | Per-event exception containment, supervised cycles, bounded dispatch time, sanitized error reporting                                                 | Unexpected transport fault test; storage fault after destination commit                                                                |
| Events stuck delivering           | Persisted 30-second leases; expired leases recovered on a normal worker cycle; startup recovery retained                                             | Recovery test runs without restarting the application                                                                                  |
| Misleading worker health          | Task liveness, monotonic heartbeat age, recent-cycle result, recovery count; degraded HTTP 503; visible UI warning                                   | Cancelled and disabled worker health tests                                                                                             |
| CRM/Support/receiver unreachable  | Shared transport boundary returns structured 503; malformed upstream data returns 502; invalid sync lists enqueue nothing                            | Real refused TCP connection, invalid URL, malformed JSON and list tests                                                                |
| Webhook header/payload edge cases | ASCII-shaped headers, constant-time byte comparison, typed validated event model, normalized default plan before mapping                             | Non-ASCII headers, oversized timestamp, signed malformed JSON/schema, omitted plan tests                                               |
| Escaped / plain-text errors       | Flatten downstream details; frontend handles JSON, text and HTML failures                                                                            | Backend human-readable error assertion and frontend request tests                                                                      |
| Hardcoded API documentation link  | Relative `/docs` links and Vite docs/schema proxies                                                                                                  | Build and browser docs-link check                                                                                                      |
| Misleading verification text      | Historical results labeled as historical; remote publication/CI uncertainty stated accurately                                                        | Review against local Git refs; publication check                                                                                       |
| Unsupported trademark claim       | Removed symbol from application source                                                                                                               | Source check and refreshed Phase 1 screenshot                                                                                          |
| Repository hygiene                | Owner-approved MIT license, broader ignore rules, bounded local scanner, privacy review                                                              | `scripts/check_repository.py`                                                                                                          |
| Safe Reset Demo                   | Scoped ownership, expiring one-use token, typed phrase, operation drain, transactional replace, stale-generation rejection and retired-ID tombstones | Confirmation/expiry tests, preservation tests, concurrent webhook drain, rollback under storage contention; frontend interaction tests |

## Reset contract

Only records created by **Sample contact**, **Create test contact**, or **Reset Demo** after this repair are owned by the demo feature. Ownership is recorded explicitly in `demo_contacts` and `demo_events`. Existing records and records created directly through the CRM API are unmarked and preserved, regardless of email domain or company name. A direct CRM edit, or a direct Support edit that actually changes the customer, detaches that record from demo ownership.

Reset displays counts before confirmation, requires typing `RESET DEMO`, and consumes an expiring server token. It blocks new mutations, drains in-progress handlers, waits for the dispatcher, and performs the scoped deletion plus three seeded contacts in one SQLite transaction. It restores mapping/failure/setup state but preserves saved API keys, unrelated settings, unowned records, and other database tables. Old identifiers are retired so delayed deliveries cannot resurrect deleted demo customers. New contacts queue real signed webhook delivery; the UI does not fabricate destination records.

If storage is busy, the transaction rolls back. If draining times out, reset refuses. The UI requires a fresh preview after an uncertain or failed reset response. The reset is intentionally not a general database wipe and does not remove legacy unmarked demonstration records.

## Verification

Initial Phase 1 run: **42 backend tests passed in 58.58 seconds**, **8 frontend tests passed**, and the TypeScript/Vite production build passed. Final results follow.

Existing integration tests continue to run over real local TCP. Some new regression tests deliberately inject transport faults, storage locks, and synchronization barriers to reach crash and concurrency conditions; the frontend tests stub HTTP responses to test operator interactions. They are not described as completely mock-free.

### Final checks and observed results

| Check                                   | Actual result                                                                                                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `python -m pytest -q`                   | **43 passed in 59.53 seconds**, no warnings                                                                                                                            |
| `npm test`                              | **11 passed in 3 files**; final run 4.39 seconds                                                                                                                       |
| `npm run build`                         | TypeScript passed; Vite production build passed in 2.80 seconds                                                                                                        |
| `npm ci`                                | Locked install passed; installation audit reported 0 vulnerabilities                                                                                                   |
| `python -m pip check`                   | No broken requirements found in the existing environment                                                                                                               |
| README proof on isolated port 8001      | PASS: authenticated CRM read/create, signed webhook into Support, unsigned webhook 401                                                                                 |
| `/api/health`, `/docs`, `/openapi.json` | HTTP 200; healthy worker; reset endpoint present in schema                                                                                                             |
| Local publication scanner               | No matching secret/private-file findings; license present; original audit unchanged; 3 historical non-noreply commit author entries flagged without printing addresses |
| Formatting and Python syntax checks     | Prettier source check and compileall passed                                                                                                                            |

Verification used Python **3.14.5**, Node **22.22.2**, and an isolated SQLite file under ignored `artifacts/phase1-verification/`, never the owner's backup. This is not a claim of a fresh Python installation, cross-platform compatibility, or remote CI success.

The repeatable proof created contact `3a73aaa0-46f1-444c-9e95-5a0238621d4c` and event `b78aea53-5824-4540-8f74-900df6db8726`. The browser reset preview showed **1 owned contact to replace**, **1 ordinary API contact to preserve**, and **3 replacement contacts**. Cancel preserved both records; confirmed reset removed the owned record, kept the ordinary record, and delivered the three replacements. The original wizard was also exercised after reset.

The browser outage event `bad73daa-bc21-4fae-8481-fa9b878285d1` recorded **four automatic 503 attempts**, then **200 on manual recovery** after restoring Support. Recorded attempt times were 21:27:19, 21:27:21, 21:27:26, and 21:27:34 in the local session (polling and network overhead add to 2/4/8-second delays). Final isolated state held six CRM contacts and six Support customers. The API-reference link resolved to the correct port 8001. No browser warnings/errors were captured in this walkthrough; mobile access to Reset Demo was also checked.

An extra frontend regression covers upgrading while an old backend is still running: missing health fields produce a restart notice and disable reset, rather than crashing or claiming healthy status.

At the Phase 1 handoff, changes were left uncommitted for review. The owner subsequently authorized a local commit of the repair set on `[private repair branch]`, using the repository's configured author identity. Existing commits and author metadata are preserved; no push or history rewrite is authorized. The isolated verification server was stopped during teardown.

### Screenshots and owner acceptance

![Scoped reset preview and disabled confirmation](../images/phase1-reset-preview.jpg)

![Recovered event retaining prior 503 attempts](../images/phase1-recovered-event.jpg)

[Dashboard](../images/phase1-overview.jpg) · [Original failed event](../images/phase1-failed-event.jpg) · [Mobile preview](../images/phase1-mobile.jpg)

The original owner checklist is now available as the neutral [verification guide](../VERIFY.md). This log preserves the original repair chronology; it is not the current release checklist.

## Deferred and known limits

- Phase 2 AI-assisted mapping is not implemented or presented as live AI. The owner will verify Phase 1 before it is proposed.
- The local service remains single-process, loopback-only, and unsuitable for public hosting. Multi-process claims and multi-tenant isolation are not implemented.
- The setup checklist still starts with default mapping configured; saved client keys are not displayed after reload; setup acceptance can use a historical delivered event. These audit observations are outside this Phase 1 defect list and remain disclosed for follow-up.
- Python 3.14 / Node 22 are available locally. Broader Python-version compatibility and GitHub CI outcomes must be reported separately rather than inferred from the Windows run.
- The MIT license is present. Historical personal author metadata remains a publication decision; no author identity or history was rewritten.

## Release-preparation note

The counts and screenshots above are historical evidence from the repair run. The three non-noreply commit entries reported by that run preceded the repair commit; the post-fix audit correctly counted four. New release commits use the owner's verified GitHub noreply address, configured only in this repository. Existing history remains unchanged. Current publication status, fresh browser media, and final verification belong to the [publication review](../PUBLICATION_REVIEW.md) and [release record](../engineering/RELEASE_RECORD.md).
