> **Public redacted copy.** This historical engineering record preserves its technical findings and measured results. Private development revision identifiers, personal contact metadata, and machine-specific paths have been redacted. Its status statements describe the original review date, not the current public release. The unredacted original is retained privately.

# Visible-pointer recording verification

Date: **2026-12-01**. This recording-only follow-up addresses the invisible cursor in the original portfolio video. The LaunchPad application, APIs, scenarios, screenshots, narration, and earlier engineering records are preserved.

## Implementation

The installed, locked Playwright version is **1.65.1**. Its public `recordVideo.showActions` option supports `cursor: 'pointer'` and captures the decorations in the video. The runner uses native pointer animation between targets, an 850 ms fading blue action ring and control outline, hidden technical action titles, a 250 ms settling pause after clicks, and readable typing for reset confirmation. No HTML/CSS fallback or application UI change was necessary. The ring marks the impending native action; the subsequent application response is still verified through actual HTTP and persisted state.

All 32 recorded pointer actions use the same activation helper. Existing absolute reading pauses retain a 108-second story without speeding up requests, retries, or video. VP9 encoding is continuous: no cuts, speed changes, composited pointer, or altered application state. The evidence includes action timing, target bounds, decoration settings, and the final video checksum.

## Accepted recording

| Item                                | Observed value                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| Run                                 | `2026-12-01T13-44-33-155Z-a500a8a1`                                                     |
| Parent source commit                | `[private revision redacted]`                                              |
| Application fingerprint             | `a1505bb6419b349590bbbb92442d6d3090cc2f08413aca637a778f4f0bd1a4af` (unchanged)          |
| Paced actions                       | 108.01 seconds                                                                          |
| Actual exported WebM                | **111.08 seconds**, **1440 × 1000**, **3,009,619 bytes**                                |
| WebM SHA-256                        | `396cec86b0391de1dc3d9d54f819923340cbef2d87bef6b0816fa28a746e4bf0`                      |
| Full recording checkpoints          | **9 passed**                                                                            |
| Fast CI walkthrough                 | **9 passed**, 33.14 seconds                                                             |
| Production build                    | TypeScript and Vite passed, Vite 3.23 seconds                                           |
| Browser exceptions / console errors | **0 / 0**                                                                               |
| Playback verification               | Checksum, 90–120 second duration, dimensions, four seeks, and advancing playback passed |

The nine checkpoints retain both authenticated connections, validated mapping, real signed synchronization, replay without another customer, four automatic 503 attempts, recovery on attempt five with 200, confirmed scoped reset, and the freshly verified final overview. No checkpoints were relaxed.

Local documentation verification passed **53 references**. The bounded repository hygiene check passed and confirmed both audits unchanged. JavaScript syntax, formatting, and Git whitespace checks passed. Git comparisons confirmed no application source, existing portfolio screenshot, narration, architecture, or original release-record changes. Backend and frontend unit suites were not rerun for this recording-only follow-up; the production build and both complete browser paths were executed.

## Inspection of the exported footage

`node scripts/check_media.mjs --media artifacts/cursor-candidate` passed before replacement. After replacing only the selected WebM and run evidence, `node scripts/check_media.mjs` passed against `docs/media/` as well.

The checker decodes **12 actual compressed-video frames** around three actions into ignored `artifacts/media-check/`, rather than taking live application screenshots. Visual inspection confirmed:

- At approximately 15.53 seconds, the cursor, blue ring, and outlined Continue button are visible together.
- At approximately 16.39, 16.49, and 16.69 seconds, the pointer progresses from the previous Continue location, through an intermediate position, to Test both connections. The ring and target outline visibly fade by approximately 16.99 seconds.
- A later action around 100.86 seconds retains the pointer and highlight after reset, while the application continues its real synchronization and re-verification.

The [exported-frame proof](../media/cursor-proof.png) is an unretouched frame decoded at approximately 15.53 seconds. The checker also verifies seeking at 1, 50, 86, and near the end of the clip, then confirms actual advancing playback. Frame times use an approximate browser-loading offset; they are inspection cues, not new application timing claims.

## Preservation and local viewing

The original approximately 115-second video and its evidence remain under ignored `artifacts/backups/pre-cursor-demo/`. Original video SHA-256: `7083975cfd9bcb8f1a33059fdb3a7ee34bff80602dd43c3ee84c0116ac7d224c`. The original is also recoverable from release commit `[private revision redacted]`; Git history is unchanged.

The seven existing portfolio screenshots and `docs/media/NARRATION.md` remain byte-for-byte unchanged. Their original capture run is `2026-12-01T13-17-51-811Z-da46752e`, documented in the earlier release record. The replacement run generated candidate screenshots under `artifacts/cursor-candidate/`; it did not replace those portfolio images. The narration's approximate 115-second cues remain usable with the 111-second clip. Earlier engineering documentation remains a historical record of the original recording.

Run `npm.cmd run demo:watch` and open the printed loopback URL to view the new recording with playback controls. All raw runs, isolated databases, backups, and extra inspection frames remain local and ignored. This follow-up does not push, merge, deploy, or change repository visibility.
