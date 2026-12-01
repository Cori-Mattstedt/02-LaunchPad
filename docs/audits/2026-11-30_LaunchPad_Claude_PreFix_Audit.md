> **Public redacted copy.** This historical engineering record preserves its technical findings and measured results. Private development revision identifiers, personal contact metadata, and machine-specific paths have been redacted. Its status statements describe the original review date, not the current public release. The unredacted original is retained privately.

Still reviewing — backend read; now the frontend (`src/main.tsx`) and tests.

Checking the committed screenshots and a few remaining edge cases, then writing up.

# LaunchPad: independent audit

**What I did:** I read every tracked file (27 files, 2 commits). I also looked at the local build outputs, the `.venv`, the SQLite databases (opened read-only), and the committed screenshots. **What I didn't do:** start servers, run tests, install anything, or change any files or Git. Everything I say about runtime behaviour comes from the code and from what was already on disk. Where I'm relying on the repo's own claims, I say so.

## Summary

LaunchPad is a careful, honestly documented **SaaS integration engineering** project. It runs two fake products (a CRM and a Support system) and syncs contacts between them using signed webhooks, retries and duplicate protection. The engineering is well above typical portfolio work. However, **it contains no AI or LLM functionality of any kind**. For "applied AI" roles, that's the biggest gap, and it's about how the project is positioned, not a bug.

---

## A. Fully implemented (seen in code; the repo's tests target it)
- **Two separate fake products** (`backend/app.py`): CRM and Support APIs. Each checks its own API key, validates input with Pydantic, and returns real 401/422/404/409 errors.
- **Contact and event saved together** (`app.py:220-222`, `:230-239`): a contact and its outgoing event are written in one database transaction.
- **Background delivery worker** (`app.py:132-169`): sends events over real local HTTP with an HMAC-SHA256 signature over the timestamp plus raw body. Retries after 2, 4 and 8 seconds, gives up after 4 attempts, and logs every attempt.
- **Webhook receiver** (`app.py:270-306`): checks the signature in constant time and rejects anything older than 300 seconds. It does this before parsing, then validates the event and skips event IDs it has already processed.
- **Support upsert** (`app.py:248-268`): requires an `Idempotency-Key`, returns 409 if the same key arrives with a different body, and refuses older versions so stale events can't overwrite newer data.
- **Field mapping** with revision numbers, a "Run sync" button, manual replay, and an event inspector showing the saved payload and attempt history.
- **Failure lab**: three switchable failure modes (401, 422, 503) that produce real HTTP errors.
- **Setup wizard**: completion is checked on the server (connection tests from the last 5 minutes, no active failure mode, at least one delivered webhook).
- **13 integration tests** over real TCP with a separate database per test, no mocks. They cover concurrency, the crash window, ordering, re-mapping and restart recovery.
- **Docs:** README, API, architecture, troubleshooting, demo script and verification notes. They are accurate about the project's limits, which works in your favour.

## B. Partially implemented or simulated (mostly by design, and disclosed)
- **The "SaaS products" are fake APIs** inside one FastAPI process sharing one SQLite file. The README says so. The HTTP calls between them are real.
- **Failure modes are switches in the settings table**, not real outages. This is disclosed.
- **"Map customer fields" on the launch checklist is always ticked** once the page loads, because `!!mapping` is always true (`src/main.tsx:585`, `:601`). So the checklist can never show 0/4.
- **The wizard's key fields always reset to the demo keys** after a page reload (`main.tsx:133-136`). They don't show what is actually saved.
- **Setup completion accepts any webhook ever delivered**, not one delivered after the current configuration (`app.py:363`).
- **Contact updates exist only in the API.** The UI has no edit flow; you'd have to use Swagger.
- **Decorative controls that do nothing:** the workspace switcher icon, the profile help icon, the "v1.0" label.
- **No AI integration of any kind:** no model calls, prompts or evaluations.

## C. Broken or unverified
**Bugs found by reading the code (not reproduced):**
1. **The worker can die silently** (`app.py:166-169`). Any exception other than an `httpx.RequestError` ends the worker loop for good. Examples: a SQLite "database is locked" error, or `httpx.InvalidURL` from a bad `INTERNAL_BASE_URL`. The event it was handling is left stuck as `delivering` until the server restarts. Meanwhile `/api/health` still reports `ok`, because it only shows a configuration flag, not whether the worker is alive. **Medium severity.**
2. **`/api/sync` and `/api/demo/contact` return 500 errors** when the CRM can't be reached, because the `httpx.RequestError` isn't caught (`app.py:370`, `:391`).
3. **Webhook edge cases that return 500 instead of 401/422.** A non-ASCII signature header makes `compare_digest` raise `TypeError` (`:277`). A signed event with no `plan` passes validation (the model has a default) but then raises `KeyError` in `map_contact` (`:288` vs `:298`). Only someone who already has the signing secret can trigger these.
4. **Confusing frontend errors.** `api()` parses the response as JSON before checking its status (`main.tsx:99`), so a plain-text 500 shows a JSON parse error. Errors from Support are shown as escaped JSON nested inside JSON (visible in `docs/images/recovery.jpg`).
5. **The API Reference link is hardcoded** to `http://127.0.0.1:8000/docs` (`main.tsx:370`, `:1280`).

**Not verified by me:**
- **The 13 passing tests and the passing build** are claimed in `docs/VERIFICATION.md`. I didn't run them.
- **The app does appear to have run:** the dependencies in `.venv` match the lock file exactly, `node_modules` and `dist/` exist, and `data/launchpad.db` holds 50 delivered events with matching inbox and idempotency rows.
- **GitHub CI status and repo visibility are unknown.** `main` is already pushed (`origin/main` = HEAD), but `gh` isn't installed here. `docs/VERIFICATION.md:430` says the repo "has not been published" and CI hasn't run, which is now out of date.
- **Python 3.11 / 3.12 compatibility.** The lock file was generated on Python 3.14 on Windows, while CI uses 3.12 and the README promises 3.11+.
- **One test is timing-sensitive.** `test_worker_automatically_retries_and_recovers` uses an 8-second deadline and could be flaky on a slow CI runner.

## D. Security and reliability concerns
- **The control endpoints have no authentication and the server doesn't check the Host header.** This is acceptable on loopback, and the README says so. But any website you visit while the app is running could fire the body-less POST endpoints (`/api/sync`, `/api/demo/contact`, `/replay`, `/connections/test`). A DNS-rebinding attack could also read `/api/state`. The impact is low because the data is synthetic. **It does rule out public hosting as-is.**
- **The default secrets are public** (in the README and source). That's fine locally. Deployed publicly with the defaults, anyone could forge webhooks.
- **No limits on request size or rate, and API keys are stored as plain text in SQLite.** `/api/state` doesn't expose the keys, which is good.
- **Single process only:** the delivery lock lives inside the process, so more than one Uvicorn worker would break it. This is documented.
- **No tests or lint for the frontend**, and no Python linting or type checking (ruff/mypy).
- **The app loads Google Fonts from an external URL** (`styles.css:1`). This is disclosed, and it falls back to system fonts offline.
- **Publishing hygiene:**
  - Your personal Gmail address is the commit author email, and it's already pushed.
  - There is no LICENSE file.
  - `LaunchPad®` (`main.tsx:316`) claims a registered trademark you don't have, on a name already used by others.
  - README line 7 mentions "[unrelated project name redacted]", which will confuse outside readers.

## E. What you can demonstrate to an employer today (locally, once you've confirmed with G)
- **Connection tests:** both systems authenticate, with live status codes and latency.
- **Create a contact and watch it move:** event, signed webhook, Support record. Then replay it and show the customer count doesn't change.
- **Service-unavailable lab:** the 503 retries, then recovery. **Invalid-payload lab:** the 422, then the corrected event after a sync.
- **Swagger UI**, the architecture doc and the integration test suite.
- **Good talking points:** the outbox, idempotency, out-of-order protection, and the crash window.
- **This is a strong story for:** solutions engineer, integration engineer, implementation consultant, or SaaS backend roles.
- **It is a weak story for "AI engineer" roles**, because nothing in it uses AI.

## F. Prioritized repairs
**P0: before sending the link to anyone**
1. Run the verification in G yourself, and check CI status and repo visibility on GitHub.
2. Fix the out-of-date `VERIFICATION.md` text. Add a LICENSE. Remove the `®`. Remove or explain the [unrelated project name redacted] line.
3. Decide about the commit email. Options: switch to your GitHub noreply address for future commits, or rewrite history (that requires a force-push).
4. Make the worker resilient:
   - catch and log any exception per event;
   - recover events stuck in `delivering` without needing a restart;
   - add a worker heartbeat to `/api/health`.

**P1: portfolio impact**

5. **Add a real, bounded AI feature**, or reframe the README around integration engineering. Two AI features fit this app naturally:
   - LLM-suggested field mappings, checked against the existing `Mapping` schema;
   - AI triage of failed events: summarize the attempt log and suggest a recovery step.

   Either needs structured output, a working offline fallback, and a small evaluation test set.
6. **Give recruiters something they can see without cloning:** a 2–3 minute video or GIF in the README. A hosted demo would need item 7 and per-visitor resets first.
7. **Add Host/Origin checks** (e.g. `TrustedHostMiddleware`) to the control endpoints.
8. **Fix the UI issues:** the always-ticked checklist item, the wizard key fields, the nested error JSON, the JSON parse in `api()`, and the hardcoded docs URL.

**P2: code quality reviewers will notice**

9. Split the 1,515-line `main.tsx` into components. Add ESLint, ruff and mypy.
10. Add a Playwright smoke test for the wizard and the replay flow.
11. Add tests for: receiver unreachable (network error), HTTP 429, PUT on an unknown contact (404), and the webhook edge cases in C3.
12. Handle `RequestError` in `/api/sync` and `/api/demo/contact`.

## G. Commands to launch and test (run from `[local project directory]`)
The dependencies already appear to be installed, so you can skip the install steps from a fresh clone.

Automated checks:
```powershell
.\.venv\Scripts\python.exe -m pytest -q
```
```powershell
npm.cmd run build
```
Terminal 1 (API):
```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```
Terminal 2 (end-to-end proof script, with the API running):
```powershell
.\.venv\Scripts\python.exe scripts/prove_slice.py
```
Terminal 2 (dev UI, at http://127.0.0.1:5173):
```powershell
npm.cmd run dev
```
For a clean demo, stop the API and rename the existing database first:
```powershell
Rename-Item data data-backup-$(Get-Date -Format yyyyMMddHHmm)
```

**Manual checks (follows `docs/DEMO.md`):**
1. **Wizard:** save the keys, then test both connections. Expect HTTP 200 for both.
2. **Create a test contact:** the event should show as delivered and Overview should show the customer.
3. **Event inspector:** replay twice. The attempt count should go up while the customer count stays the same.
4. **Failure lab, Service unavailable:** create a contact. Expect 503s 2, 4 and 8 seconds apart, then `failed`. Restore services and replay; expect 200.
5. **Failure lab, Invalid payload:** create a contact and expect 422. Restore services, run sync, and expect a delivered replacement event.
6. **Expired credentials:** create a contact and expect 401, marked `failed` with no retries. Restore services and replay.
7. **Worker robustness (the C1 bug):** set `$env:INTERNAL_BASE_URL='http://bad host'` and start the API. Create a contact. The event should stay `delivering` while `/api/health` still reports ok.
8. **Swagger:** open http://127.0.0.1:8000/docs and confirm `/webhooks/crm` with no signature returns 401.

## H. Readiness assessment
**LOCAL DEMO READY** (provided the commands in G pass when you run them). The core integration works convincingly on your own machine.

**Not PUBLIC PORTFOLIO READY yet.** The blockers are:
- no AI component for the roles you're targeting;
- nothing a recruiter can see without cloning;
- out-of-date verification claims;
- no LICENSE and the stray `®`;
- the silent worker failure;
- CI status not confirmed.

I can turn this audit into a shareable page if that would help. I've made no changes.

Which tier should I start on: P0 only, P0 + P1, or something specific?