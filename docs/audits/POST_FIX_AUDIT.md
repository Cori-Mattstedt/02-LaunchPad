> **Public redacted copy.** This historical engineering record preserves its technical findings and measured results. Private development revision identifiers, personal contact metadata, and machine-specific paths have been redacted. Its status statements describe the original review date, not the current public release. The unredacted original is retained privately.

# LaunchPad — Post-Fix Audit Report

**Date:** 2026-12-01 · **Auditor:** independent second audit (Claude Code)
**Revision audited:** `[private revision redacted]` on `[private repair branch]` (baseline: `[private revision redacted]`)
**Inputs:** `docs/audits/2026-11-30_LaunchPad_Claude_PreFix_Audit.md` (SHA-256 verified unchanged), `docs/audits/REMEDIATION_LOG.md`, and current docs, source and tests.

**Method.** All source and docs were read. Tests were run against temporary databases. End-to-end checks ran on isolated servers using spare ports (8011/8012) and a scratch database. No source code, Git state, `data/`, `data-backup-*` or `dist/` was modified. The build was checked by writing to a scratch output directory. That build was byte-identical to the local `dist/`.

---

## 1. Original findings and resolution status

| # | Original finding | Status | Evidence |
|---|---|---|---|
| C1 | Worker dies silently on unexpected exception; event stuck `delivering`; health lies | **RESOLVED** | Exceptions are caught per event and per cycle (`backend/app.py:232-259`). A 30 s lease recovers stuck events (`:202-205`). Heartbeat and liveness health (`backend/runtime.py`) return HTTP 503 when degraded. **E2E:** with `INTERNAL_BASE_URL='http://bad host'` the event went to `retrying` (503) and the worker stayed alive. |
| C2 | `/api/sync`, `/api/demo/contact` return 500 when CRM unreachable | **RESOLVED** | A shared `call()` boundary returns a structured 503 (`app.py:176-183`). **E2E:** sync with a bad URL returned a readable 503. |
| C3 | Webhook edge cases return 500 (non-ASCII signature, missing `plan`) | **RESOLVED** | Header shape regex plus byte comparison (`:404-407`). A typed `WebhookEvent` model fills in the default `plan`. **E2E:** non-ASCII signature → 401; `1_700_000_000` timestamp → 401. Covered by tests. |
| C4 | Frontend JSON-parse errors; nested escaped error JSON | **RESOLVED** | `src/api.ts` reads text first and unwraps `detail`. Backend `response_detail()` flattens nested errors. **E2E:** stored error reads `Support API: Support is unavailable (controlled failure)`. |
| C5 | Hardcoded `127.0.0.1:8000/docs` link | **RESOLVED** | Links are relative (`/docs`), with Vite proxies. **E2E:** `/docs` returns 200. |
| — | Stale "repo not published / CI not run" claim | **RESOLVED** | `VERIFICATION.md` now states correctly that remote CI is unverified. |
| — | Python 3.11/3.12 compatibility unverified | **PARTIALLY RESOLVED** | This audit ran the suite on Python **3.11.0 in a clean scratch venv**: 43/43 passed. Linux and GitHub Actions remain unverified. |
| — | Timing-sensitive worker test | **RESOLVED** | Deadline widened to 20 s. Passed on both runs. |
| D | Unauthenticated control plane; CSRF; DNS rebinding | **RESOLVED (local scope)** | `TrustedHostMiddleware` and the Origin / `Sec-Fetch-Site` guard (`:288-308`). **E2E:** `Host: evil.example` → 400; cross-site Origin → 403; `Sec-Fetch-Site: cross-site` → 403. No user authentication by design, which is disclosed. |
| D | Public default demo secrets | **ACCEPTED (by design)** | Local-only fixtures, disclosed in the README. |
| D | No request size or rate limits | **UNRESOLVED (acceptable locally)** | Only matters for public hosting. |
| D | No frontend tests | **PARTIALLY RESOLVED** | 11 Vitest unit tests (API errors, Reset Demo, worker notice). No browser E2E and no ESLint/ruff. |
| D | Personal email in commit metadata | **UNRESOLVED** | Now **4** commits (the repair commit also used it). `REMEDIATION_LOG.md` still says 3. |
| D | No LICENSE | **RESOLVED** | MIT, "LaunchPad contributors". |
| D | `LaunchPad®` trademark claim | **RESOLVED** | Removed from the source. |
| D | "[unrelated project name redacted]" mention in README | **RESOLVED** | Removed. |
| B | "Map customer fields" checklist always ticked | **UNRESOLVED (disclosed)** | `src/main.tsx` still uses `!!mapping`. |
| B | Wizard key fields reset to defaults on reload | **UNRESOLVED (disclosed)** | Cosmetic. |
| B | Setup completion accepts a historical delivery | **UNRESOLVED (disclosed)** | Low impact. |
| B | No contact-edit UI; decorative controls | **UNRESOLVED** | Acceptable for scope. |
| B | No AI functionality | **UNRESOLVED (honestly disclosed)** | README and `PUBLICATION_REVIEW.md` both say no model calls are made. Nothing in the code is presented as AI. "19-AI-89" is only a fictional brand name. |
| F | Split the 1,500-line `main.tsx`; add lint | **UNRESOLVED** | `main.tsx` is 1,524 lines. Two components were extracted. |
| F | Recruiter-viewable video/GIF | **UNRESOLVED** | Screenshots only. |

**Summary:** every functional and security defect from the original audit is fixed, and the fixes are real code with tests that pass. What remains is UX polish, code-structure work and publication decisions.

---

## 2. Test results and verification evidence (run during this audit)

| Check | Result |
|---|---|
| `pytest -q` (Python 3.14.5, project venv, temp DBs) | **43 passed** in 66.4 s |
| `pytest -q` (Python 3.11.0, fresh scratch venv from `requirements.lock`) | **43 passed** in 36.2 s |
| `vitest run` | **11 passed** (3 files) |
| `tsc --noEmit` | Pass |
| `vite build` (scratch outDir) | Pass. Output is **byte-identical** to local `dist/`, so `dist/` is current. |
| `scripts/check_repository.py` | No secret or private-file findings; license present; original audit hash matches. 4 non-noreply commits. |
| Full-history scan (`git log --all -p`) for tokens and keys | Only hits were the scanner's own regex patterns (false positives). No `.db`, `.env` or key file was ever committed. |
| Personal-data grep of tracked files | No email addresses or user-profile paths. One local path appears: `[local project directory]` in `docs/PHASE1_VERIFY.md`. |

**End-to-end script on an isolated server: 31/32 checks passed.**
- **Passed:**
  - Health, dashboard and docs.
  - `prove_slice.py` PASS.
  - Host and Origin guards.
  - Webhook header hardening.
  - Wizard flow: config, both connection tests 200, worker delivery, idempotent replay (customer count 2→2), setup complete.
  - Outage: **4 automatic 503 attempts at 2.5 / 4.5 / 8.7 s gaps → `failed`**, then manual replay → 200.
  - 401 goes straight to `failed` and recovers on replay.
  - 422 invalid payload recovers via sync (5 replacement events delivered).
  - **Reset Demo:** wrong phrase rejected (422); 4 owned contacts replaced, 1 API-created contact preserved; token is single-use (409); the 3 seeded contacts were delivered.
  - Stress: 60 concurrent mutations from 12 threads produced **0 server errors**. The worker stayed healthy with 0 errors.
- **The single failed check is a measurement, not a defect.** The stress run queued about 300 events (20 syncs). They did not drain within my 45 s window. The worker delivers about 2 events/s, one per cycle with a 0.5 s sleep. This is pre-existing design and irrelevant at demo scale.

**Not verified:**
- GitHub Actions results.
- Linux install.
- Browser-level visual QA (I reviewed the committed screenshots only).

---

## 3. Remaining critical defects

**None found** in functionality or security for the documented scope (single-user, loopback, synthetic data).

---

## 4. New regressions and issues introduced by the repair

1. **The repairs are not on `main`.** Both `origin/main` and GitHub's `HEAD` are still `[private revision redacted]` (pre-fix code, with `®`, [unrelated project name redacted] and the stale claims). The fixes exist only on `origin/[private repair branch]`. Anyone viewing the repository sees the unrepaired version. *(Release blocker.)*
2. **Internal process language leaks into public-facing surfaces.**
   - README line 9 alt text reads "after Phase 1 repairs".
   - README lines 133–135 say "before continuing to AI enhancement".
   - The UI string in `WorkerHealthNotice.tsx:18` says "load the Phase 1 health and reset features".
   - `docs/PHASE1_VERIFY.md` is an owner-directed checklist containing a local absolute path.

   To an employer this reads as unfinished internal work. *(Credibility.)*
3. **The README hero screenshot (`phase1-overview.jpg`) shows contradictory state.**
   - The checklist reads 3/4 with "Test API connections" unchecked but "Complete implementation" checked.
   - Both systems say "Ready to connect" while the badge says "Operational".
   - One row shows "Pending".

   Cause: a failure-lab toggle clears `connection_test` but leaves `setup_complete` set. Reset also bumps the mapping revision, so preserved records show as pending until a sync. *(Credibility; the pre-existing logic is surfaced by the new screenshot.)*
4. **The SQLite busy timeout was cut from 10 s to 0.25 s** (`app.py:119`). Under contention this means faster 503s instead of waits. The stress test produced no 5xx, so this is a residual risk only, not a reproduced defect.
5. **Scope growth.** Reset Demo added about 500 lines across backend, frontend and tests. It works and is well tested, but it is new attack and maintenance surface that the original audit did not request. No action needed.
6. **Minor doc staleness.** `REMEDIATION_LOG.md` gives the non-noreply commit count as 3; it is 4.

---

## 5. Portfolio-readiness assessment

- **Engineering quality: strong.** Outbox, signed webhooks, an idempotent destination, ordering protection, a lease-based worker with honest health reporting, and scoped reset with a drain gate. Every claimed behaviour was reproduced on a live server. Test coverage of failure paths is unusually thorough for a portfolio project.
- **Honesty: strong.** The docs describe the limits accurately, and nothing is presented as AI.
- **Role fit:** an excellent fit for integration, solutions, implementation and backend engineering roles. For applied-AI roles it is a supporting piece of evidence rather than a centrepiece, and the README already says so.
- **Presentation: needs a short cleanup pass.** Default branch, internal wording and the hero screenshot (section 4, items 1–3).
- **Repository visibility.** An anonymous `git ls-remote` was refused, which indicates the GitHub repo is currently **private**. Nothing sensitive was found in the tracked content or the history apart from the commit-author email.

---

## 6. Minimum required fixes before showcasing to employers

No new features are needed. All five items are small.

1. **Merge `[private repair branch]` into `main` via a PR**, and confirm the GitHub Actions run is green on `main`.
2. **Remove internal-process wording from the public surface:**
   - the README "Phase 1" alt text, and the "before continuing to AI enhancement" line;
   - the `WorkerHealthNotice` restart message (reword to "Restart the backend to load health reporting");
   - `docs/PHASE1_VERIFY.md`: remove it, or rename it to a neutral verification guide without the absolute path.

   Keeping `docs/audits/` is fine and adds credibility, if the README labels it "Independent audit and remediation".
3. **Retake the README hero screenshot** from a fresh database after a full wizard run (4/4, both connections verified, no pending rows). Optionally make `set_failure` also clear `setup_complete`; that is a one-line change.
4. **Decide on commit-author email before making the repo public.** Set the GitHub noreply address for future commits. If you want the address out of history, rewrite now while the repo is private; it is the cheapest moment to do it.
5. **Then switch the repository to public.**

Recommended but optional: a 2-minute screen recording linked from the README, since recruiters rarely clone and run projects.

---

## 7. Final verdict

| Target | Verdict |
|---|---|
| Local demonstration | **READY.** Verified end to end on an isolated server. |
| Public repository | **NOT YET.** Blocked only by the items in section 6 (merge to `main`, wording cleanup, screenshot, email decision). Estimated at hours, not a new development cycle. |
| Public interactive (hosted) demo | **NOT READY, by design.** There is no user authentication, the Host allowlist rejects non-loopback hostnames, the reset gate is shared and process-local, and there are no request limits. Hosting would require per-visitor isolation; do not tunnel the local server. |

### **FINAL VERDICT: LOCAL DEMO READY**

After the five minimum fixes in section 6, the project qualifies as **PUBLIC REPOSITORY READY**. A public interactive demo is out of scope and is not recommended.
