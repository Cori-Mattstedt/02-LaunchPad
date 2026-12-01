# Verification guide

No SQLite file renaming or deletion is needed. Stop only your own existing LaunchPad API/UI terminals with Ctrl+C before restarting the updated code.

## 1. Run the checks

From PowerShell:

```powershell
npm.cmd ci
.\.venv\Scripts\python.exe -m pytest -q
npm.cmd test
npm.cmd run build
```

Run these commands from the repository root. Expected: **43 backend tests**, **11 frontend unit tests**, and a successful build. The recorded local run used Python 3.14.5 and Node 22.22.2. Install Playwright's Chromium once with `npx playwright install chromium`, then run `npm run demo:check` to verify the full isolated browser scenario.

## 2. Start the updated app

```powershell
$env:INTERNAL_BASE_URL='http://127.0.0.1:8000'
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Open [LaunchPad](http://127.0.0.1:8000/). The production build is served directly by FastAPI; a second Vite server is optional. Check [health](http://127.0.0.1:8000/api/health): expect `status: "ok"` and `worker.status: "healthy"`. The response now includes actual heartbeat and task liveness.

For a separate disposable verification workspace, set `$env:DATABASE_PATH='artifacts/manual-check.db'` **before** starting the API. Otherwise keep your existing database setting. This creates or reuses that isolated verification database; it does not overwrite your previous workspace or backup directories.

## 3. Check the original integration

In another terminal:

```powershell
.\.venv\Scripts\python.exe scripts/prove_slice.py
```

Expect a final `PASS` for the authenticated CRM connection, signed webhook delivery into Support, and unsigned webhook rejection. This proof creates an ordinary API record, which Reset Demo deliberately preserves. Custom server keys can be supplied through the same `CRM_API_KEY` and `SUPPORT_API_KEY` environment variables used by the server.

In the UI, use Setup wizard: save the keys, test both connections, review mapping, create a test contact, then complete implementation. The event should become delivered. Replay it and confirm the customer count stays the same.

## 4. Check Reset Demo

Create a **Sample contact**, then open **Reset Demo**. Review the counts and choose **Cancel**. Records must remain unchanged.

Open it again, type `RESET DEMO`, and choose **Confirm Reset Demo**. Expect three fresh app-owned contacts and their webhook events. Manual/API-created and older unmarked records remain; saved credentials also remain. The preview says how many other contacts will be preserved. Mapping, active failure scenario, and setup progress return to their initial state. A preview older than 60 seconds must be reopened.

This intentionally does not wipe all records. If you run against an older workspace, existing unmarked synthetic records remain. Use the isolated database option above when you want a clean first-run demonstration. Applying the restored mapping to preserved contacts requires an explicit **Run sync**.

## 5. Check failure recovery

In Failure lab, activate **Service unavailable**, create a sample contact, and open its event. Allow about 20 seconds: expect four 503 attempts and a failed status. Restore services and replay: expect delivered, HTTP 200, and readable prior errors.

For **Invalid payload**, create a contact and expect 422. Restore services and **Run sync**. Expect a delivered replacement event while the invalid original stays visible.

For **Expired credentials**, create a contact and expect 401/failed. Restore services and replay to recover it. These scenarios exercise actual local API responses.

## 6. Review the evidence

Read [the verification record](VERIFICATION.md) for test results and [the remediation history](audits/REMEDIATION_LOG.md) for defect-to-test evidence. [The publication review](PUBLICATION_REVIEW.md) records branch, author-metadata, and remote CI checks. LaunchPad is intended for a public source repository and recorded demonstration; a public interactive deployment is out of scope. There is no AI functionality.
