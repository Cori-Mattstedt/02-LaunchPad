# Reproducible product demonstration

The portfolio demonstration is a real, assertion-backed browser run. It starts an isolated FastAPI server on a port reserved by the child process, uses a new SQLite database, and drives the existing UI with Playwright. It does not connect to your running app, reuse its database, mock APIs, modify browser storage, or inject successful statuses.

## View the included recording

- Open or download [`docs/media/demo.webm`](media/demo.webm).
- For playback controls and recording context, open [`docs/media/watch.html`](media/watch.html) locally in a browser.
- Alternatively, serve the media folder:

```powershell
npm.cmd run demo:watch
```

Open the loopback player URL printed by the command. This serves static media only, with byte-range support for seeking; it is not a hosted application. Stop the server with Ctrl+C.

The included WebM is a continuous **111-second** browser recording with no audio track. A [timed narration script](media/NARRATION.md) is provided separately and describes what the recording actually shows. The original approximately 115-second narration is preserved; its cues remain approximate because actual loading and retry timings vary.

## Reproduce the media

Install the project's locked Python and npm dependencies as described in the README. Install the browser recorder once, then run:

```powershell
npx.cmd playwright install chromium
npm.cmd run demo
```

The default run builds the current application, records approximately 108 seconds of paced walkthrough plus browser loading overhead, and publishes the selected screenshots, video, and evidence to `docs/media/` **only after all assertions pass**. Pacing adds reading pauses; the event retries and recovery execute normally. No results or timings are fabricated or sped up. A VP9 re-encode retains the continuous recording while reducing its size.

### Visible pointer and action guidance

Playwright **1.65.1** supports native `recordVideo.showActions`. The recorder enables `cursor: 'pointer'`, which animates between action targets, and 850 ms action decorations: a blue ring and a subtle outline around the relevant control. A short pause after each click gives the resulting screen time to settle; the reset confirmation is typed at a readable pace. Technical locator titles are hidden. These are recording-only Playwright decorations captured in the actual WebM, including after VP9 compression. No LaunchPad component or application stylesheet is changed, and no post-production cursor is added. See the [Playwright reference](https://playwright.dev/docs/api/class-screencast#screencast-show-actions).

For a replacement recording, preserve the current video and evidence under ignored `artifacts/backups/` first. Record a candidate without overwriting portfolio assets:

```powershell
node scripts/demo.mjs --output artifacts/cursor-candidate
node scripts/check_media.mjs --media artifacts/cursor-candidate
```

The media checker verifies the candidate's checksum against its evidence, duration, dimensions, seeking, and playback using the same player as the published clip. It also decodes adjacent action frames to `artifacts/media-check/action-*.png` for visual inspection of pointer movement, rings, and target highlights. Those images are frames from the compressed exported video, not live automation screenshots. Inspect the frames and play the candidate before replacing `docs/media/demo.webm` and its `evidence.json`. The original portfolio screenshots and narration can be retained unchanged. The local [cursor verification record](engineering/CURSOR_RECORDING.md) documents the accepted replacement and backup.

For a fast verification without video or presentation pauses:

```powershell
npm.cmd run build
npm.cmd run demo:check
```

The fast run executes the same behaviors and assertions, still waits for real retries, and writes its selected screenshots/evidence under ignored `artifacts/demo-check/`. CI runs this version. A failure returns a non-zero exit status and keeps diagnostics under ignored `artifacts/demo/<run-id>/`; it does not replace portfolio media with an unsuccessful run. `npm run demo:media-check` separately verifies the included recording's duration, decoding, seeking, and playback in Chromium.

## Verified sequence

1. Open an empty isolated workspace and verify healthy worker readiness.
2. Save the fictional CRM/Support keys and execute both HTTP connection tests.
3. Review the actual field mapping and save the validated contract.
4. Create a synthetic contact through the wizard. Wait for the signed event to produce the matching Support customer, then complete setup.
5. Replay the same event and compare its immutable payload and destination customer count. The attempt count increases, but no second customer appears.
6. Activate the Support outage scenario, create another contact, and wait for **four actual automatic 503 attempts** to reach the failed queue.
7. Restore Support and replay the failed event. Assert that the fifth attempt is 200, retaining the earlier failures.
8. Review Reset Demo, verify that confirmation is initially disabled, type the required phrase, confirm, and wait for three replacement customers to synchronize.
9. Re-run both connection tests and complete setup again. Capture the hero only with **4/4**, two verified connections, three synced customers, and no pending events.

The read-only API checks correlate the browser actions with stored records. All demonstration mutations occur through the UI. The app's two fictional SaaS namespaces still communicate over real loopback HTTP.

## Isolation and file ownership

Every run gets a unique directory under `artifacts/demo/`. The Python helper refuses an existing database and refuses a database path outside that demo directory. It binds a new socket before announcing its URL, so it never falls back to an existing server. It overrides inherited SaaS credentials with the public demo fixtures **in its own subprocess only**. The parent environment and existing databases/backups are unchanged.

The runner closes its browser and terminates only the child server it started. It keeps raw runs for debugging rather than recursively deleting files. Selected output names in `docs/media/` are regenerated intentionally. The final WebM has an 8 MiB budget; large raw files remain in ignored artifacts. Set `LAUNCHPAD_PYTHON` to your virtualenv Python executable if automatic `.venv` discovery is unsuitable.

`evidence.json` records the actual event IDs, HTTP outcomes, counts, capture time, timing checkpoints, source commit at capture, and a SHA-256 fingerprint of application source/dependency files. Media can be captured from an uncommitted release worktree; the fingerprint identifies the application bytes more precisely than a parent commit alone. These are synthetic identifiers, not real customer data.

## Manual walkthrough

The [verification guide](VERIFY.md) covers the same behaviors manually and adds credential-expiry and invalid-payload recovery. The browser recording focuses on the shortest coherent implementation story rather than trying to show every test case.
