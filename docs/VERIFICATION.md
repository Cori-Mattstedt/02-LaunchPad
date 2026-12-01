# Verification evidence

LaunchPad exercises working local integration behavior, not just a dashboard. The reviewed private source release passed **43 backend tests**, **11 frontend unit tests**, a production build, and all **nine integration browser checkpoints**. The public redacted audit copies retain those historical findings. Fresh clean-release results and public-host checks are recorded separately in [PUBLIC_RELEASE.md](PUBLIC_RELEASE.md); older measurements are not presented as newly executed tests.

## Repeat the checks

```powershell
python -m pytest -q
npm.cmd test
npm.cmd run build
npm.cmd run demo:check
python scripts/check_docs.py
python scripts/check_repository.py
python scripts/review_publication.py
python scripts/build_showcase.py --output artifacts/pages-check
node scripts/check_showcase.mjs --site artifacts/pages-check
```

Install Playwright Chromium before the browser checks. Choose a new showcase output directory for each run. `demo:check` uses a fresh isolated database and does not overwrite the canonical recording. The backend tests use real TCP and separate databases; selected regressions inject faults and concurrency barriers. Frontend unit tests stub responses. The complete browser scenario uses actual local APIs without mocked successful states.

The browser checks cover authenticated connections, mapping, signed synchronization, immutable replay without another customer, four actual HTTP 503 attempts, recovery with 200 on attempt five, scoped reset, and a newly verified final overview. The static showcase checks its real project subpath, desktop/mobile layouts, player loading, seeking, 25 WebVTT cues, the recovery caption, and HTTP byte ranges.

## Media and records

The [original browser evidence](media/evidence.json) is a public redacted copy: only private capture-revision metadata is removed. Original synthetic IDs, response codes, counts, timestamps, application fingerprint, and the silent video hash are retained. The [narrated-video evidence](media/narrated-evidence.json) records encoding, audio, caption, and synchronization checks. Video, caption, and screenshot bytes are unchanged from the approved artifacts.

The [pre-fix audit](audits/2026-11-30_LaunchPad_Claude_PreFix_Audit.md), [post-fix audit](audits/POST_FIX_AUDIT.md), [repair log](audits/REMEDIATION_LOG.md), and historical engineering records are labeled public redacted copies. Their status statements describe the review date. [The redaction manifest](audits/PUBLIC_REDACTIONS.md) identifies the publication edits and public-copy integrity hashes. Historical repair screenshots are retained as engineering evidence, while the README and showcase use the current verified portfolio media.

## Limits

The application is a single-user, single-process local lab, with deliberately public fixture credentials. Pages hosts only static media and documentation links. It does not host the backend or provide a live customer environment. Pattern-based privacy checks are bounded and are supplemented by metadata and visual review. Public Git history and live anonymous access are checked separately from local functionality.
