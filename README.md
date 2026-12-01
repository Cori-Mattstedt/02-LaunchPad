# LaunchPad

**A working SaaS integration simulator: connect systems, map customer data, trace webhooks, and recover failed deliveries.**

LaunchPad models the engineering behind a sales-to-service customer handoff. A contact created in **19-AI-89 CRM** becomes a customer in **19-AI-89 Support**, with field transformation, signed event delivery, retries, and duplicate protection.

Both SaaS products are fictional and implemented locally. The REST calls, validation, HMAC signatures, SQLite transactions, failure responses, and recovery are real. **The application has no AI model calls or AI-assisted features.** “19-AI-89” is the fictional company name.

## Watch Demo

[**Watch the narrated demonstration →**](https://cori-mattstedt.github.io/02-LaunchPad/)

A **111-second** continuous demonstration of setup, signed synchronization, duplicate replay, service failure, recovery, and confirmed reset. It includes a visible animated pointer, narration, and optional English captions.

**Publication pending:** the Pages address above is proposed and is not live yet. The [narrated MP4](docs/media/demo-narrated.mp4) and [version with visible captions](docs/media/demo-narrated-captioned.mp4) are available in this checkout. They will be available from GitHub after the reviewed files are pushed and the repository is made public. See the [publication plan](docs/PAGES_PUBLICATION.md).

[SRT captions](docs/media/demo-captions.srt) · [WebVTT captions](docs/media/demo-captions.vtt) · [Video verification](docs/media/narrated-evidence.json) · [API reference](docs/API.md) · [Architecture](docs/ARCHITECTURE.md)

![Verified integration: both connections checked, setup complete, and all customers synchronized](docs/media/overview.png)

[Demo walkthrough](docs/DEMO.md) · [Original silent recording](docs/media/demo.webm) · [Narration and caption production](docs/media/NARRATED_VIDEO.md)

## The problem

An implementation is more than a successful API call. Systems disagree on field names; credentials expire; services fail; and event delivery can repeat or arrive out of order. LaunchPad makes those conditions inspectable in a small, repeatable local environment.

It is intended as a portfolio demonstration of **integration, solutions, implementation, and backend engineering**—not a connection to commercial CRM or support platforms.

## Capabilities

| Capability           | Working implementation                                                                 |
| -------------------- | -------------------------------------------------------------------------------------- |
| Configuration        | Setup wizard with authenticated HTTP connection tests and response latency             |
| Field mapping        | Validated CRM-to-Support transforms, preview, and per-event mapping revisions          |
| Synchronization      | Transactional CRM contact/outbox writes and actual HTTP customer upserts               |
| Webhook security     | HMAC-SHA256 over timestamp and raw bytes; five-minute freshness check                  |
| Duplicate protection | Receiver inbox and atomic destination idempotency keys                                 |
| Ordering             | Source version plus mapping revision prevent stale events reverting customers          |
| Delivery reliability | Exponential backoff, failed-event queue, safe replay, lease recovery, worker heartbeat |
| Troubleshooting      | Immutable payloads, HTTP results, timestamps, durations, and readable errors           |
| Failure scenarios    | Controlled credential expiry (401), invalid payload (422), and Support outage (503)    |
| Repeatable demos     | Confirmed, scoped Reset Demo and an automated browser walkthrough                      |

## See it work

The approximately two-minute [narrated recording](docs/media/demo-narrated.mp4) preserves the continuous capture of real browser interactions against a new isolated database. It shows setup, signed synchronization, replay without another customer, four automatic service-failure attempts, recovery, and confirmed reset. The final overview follows fresh connection tests and completed synchronization.

The recording includes a visible animated pointer, subtle action rings, and control highlights captured by Playwright. The narrated MP4 uses a locally synthesized Kokoro voice; the application itself has no AI integration. The [captioned MP4](docs/media/demo-narrated-captioned.mp4) places subtitles below the application, keeping every control visible. The [original silent WebM](docs/media/demo.webm), its [local player](docs/media/watch.html), the [narration draft](docs/media/NARRATION.md), and all verification evidence are preserved.

![A recovered event retains the actual failed attempts and successful delivery](docs/media/recovery.png)

## Run locally

Prerequisites: **Python 3.11+**, **Node.js 22.12+**, npm. The [CI workflow](https://github.com/Cori-Mattstedt/02-LaunchPad/actions/workflows/ci.yml) runs the backend, frontend, production build, browser walkthrough, and static-showcase checks on Ubuntu with Python 3.12 and Node 22. See [verification details](docs/VERIFICATION.md) for measured results.

From a checkout of this repository:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock
npm.cmd ci
npm.cmd run build
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Open [LaunchPad](http://127.0.0.1:8000/) and follow **Setup wizard**. Both demo API keys are prefilled. FastAPI serves the compiled dashboard; a second server is unnecessary. For frontend development, run `npm.cmd run dev` in another terminal and use port 5173.

On macOS/Linux, use `python3`, `.venv/bin/python`, and `npm` instead of the Windows executable forms. Keep the same loopback host and ports.

Interactive API documentation: [Swagger UI](http://127.0.0.1:8000/docs), [ReDoc](http://127.0.0.1:8000/redoc), and [OpenAPI JSON](http://127.0.0.1:8000/openapi.json).

### Automated demonstration

```powershell
npx.cmd playwright install chromium
npm.cmd run demo
```

The command builds the dashboard, starts its own server on a reserved loopback port, creates a new database under ignored `artifacts/demo/`, verifies the browser flow, and records screenshots plus a WebM under `docs/media/`. It stops its server afterward. Your running application, saved databases, and backup folders are not reused or reset. See [demo reproduction and evidence](docs/DEMO.md).

### API proof and checks

With the API running, this script creates a contact, verifies its signed delivery into Support, and checks unsigned-webhook rejection:

```powershell
.\.venv\Scripts\python.exe scripts/prove_slice.py
```

Automated checks:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
npm.cmd test
npm.cmd run build
npm.cmd run demo:check
```

The browser check requires Playwright's Chromium installation and a current build. Recorded results: **43 backend tests**, **11 frontend unit tests**, and **one complete browser scenario with nine verified checkpoints**. [Verification details](docs/VERIFICATION.md) distinguish local results, independent audit evidence, and the observed remote CI result.

Backend integration tests use real local TCP and isolated databases. Fault regressions deliberately inject exceptions, storage contention, and concurrency barriers. Frontend unit tests stub responses; the browser demo does not mock application APIs or inject successful states.

## Architecture and stack

**React 19 · TypeScript · Vite · FastAPI · Pydantic · HTTPX · SQLite · pytest · Vitest · Playwright**

```mermaid
flowchart LR
    UI[React dashboard] --> Control[Integration controls]
    subgraph FastAPI[One local FastAPI process]
        Control -->|authenticated HTTP| CRM[19-AI-89 CRM API]
        CRM --> Outbox[(Contacts + outbox)]
        Outbox --> Worker[Delivery worker]
        Worker -->|signed HTTP webhook| Receiver[Verify, validate, map, deduplicate]
        Receiver -->|HTTP + idempotency key| Support[19-AI-89 Support API]
        Support --> Customers[(Customers + idempotency)]
        Worker --> Attempts[(Attempt history)]
    end
```

The product namespaces share one process and one SQLite file for a simple installation. Their integration requests still traverse loopback HTTP. The [architecture document](docs/ARCHITECTURE.md) explains transaction boundaries, retry semantics, ordering, and reset coordination.

## Engineering decisions

- **A lost response must not duplicate a customer.** Support commits its idempotency key with the upsert; the receiver inbox adds another duplicate check.
- **A worker failure must be observable and recoverable.** Supervision, delivery leases, and liveness/heartbeat checks replace silent task failure.
- **Retries must be reproducible.** Each outbox event snapshots the source record and mapping; replay retains that payload and event ID.
- **Reset must not become a database wipe.** Explicit demo ownership, a typed confirmation, a drain gate, transactional replacement, and retired source IDs protect other records and in-flight deliveries.

## Scope and limitations

The SaaS brands, workspaces, records, API credentials, and failure switches are synthetic. Default credentials and the signing secret are deliberately public local fixtures. The app has **no AI integration** and no dependency on another project.

This is a **single-user, single-process, loopback-only lab**. The control plane has no user authentication, visitor isolation, production secret storage, or request-rate limits. Host/Origin guards do not make it suitable for public hosting. Do not expose the app through a public tunnel. A public source repository, screenshots, and the recorded demo are the intended portfolio format.

Synchronization is one-way contact-to-customer upsert; OAuth, deletion propagation, bulk import pagination, and bidirectional reconciliation are out of scope. The worker processes serially and is designed for demonstration-scale traffic. The wizard uses prefilled demo credentials after reload, the default mapping is already configured, and setup acceptance can use an earlier delivered event. Reset preserves manual/API-created and legacy unmarked records; it replaces only explicitly owned demo data. Optional Google Fonts requests fall back to system fonts offline.

## Documentation

- [Verification guide](docs/VERIFY.md), [configuration](docs/CONFIGURATION.md), and [troubleshooting](docs/TROUBLESHOOTING.md)
- [Demo walkthrough](docs/DEMO.md) and [recording provenance](docs/media/evidence.json)
- Independent audits: [initial review](docs/audits/2026-11-30_LaunchPad_Claude_PreFix_Audit.md), [post-fix review](docs/audits/POST_FIX_AUDIT.md), and [remediation history](docs/audits/REMEDIATION_LOG.md)
- [Release and publication review](docs/PUBLICATION_REVIEW.md)
- [GitHub Pages publication plan](docs/PAGES_PUBLICATION.md) and [static showcase](docs/index.html)

Licensed under the [MIT License](LICENSE).
