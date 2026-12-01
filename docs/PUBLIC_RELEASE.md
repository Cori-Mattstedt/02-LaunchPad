# Public distribution record

This is a fresh publication snapshot of the verified LaunchPad simulator. Private development history is not imported or linked. The initial publication commit is new and uses the approved GitHub noreply identity; it is not the commit from which the historical demonstration was originally captured.

## Preserved behavior and artifacts

Application source, automated tests, dependencies, MIT license, screenshots, original WebM, narrated MP4, captioned MP4, SRT, and WebVTT are preserved. No application features are added and the demonstration is not rerecorded. Changes are restricted to privacy redaction, truthful publication documentation, audit-copy integrity checks, and adapting the existing manually confirmed Pages workflow to the new `main` branch.

## Redacted provenance

Public audit/engineering copies carry explicit notices. Personal contact metadata, machine-specific paths, private revision identifiers, and private PR/CI references are removed. Historical technical findings and measured outcomes remain. The original browser evidence explicitly labels its redacted source-revision field; video hashes and recorded results are intact. [Public audit-copy hashes](audits/PUBLIC_REDACTIONS.md) are checked independently of private originals.

## Publication status

Clean-snapshot verification completed locally on **2026-12-01**:

| Check | Measured result |
| --- | --- |
| Fresh Python dependency installation | Locked requirements installed in a new virtual environment |
| Backend integration/regression tests | **43 passed in 66.56 seconds** |
| Fresh npm installation | **131 packages**, zero installation-audit findings |
| Frontend tests | **11 passed**, 3 files, 3.47 seconds |
| Production build | TypeScript and Vite passed; Vite 2.28 seconds |
| Existing integration walkthrough | **9 checkpoints passed**, 33.41 seconds; no recording regenerated |
| Static deployment artifact | **22 files**, approximately 18.5 MB; all showcase links/assets, desktop/mobile layouts, seeking, 25 caption cues and byte ranges passed |
| Original WebM | 111.08 seconds, 1440 × 1000; playback and seeking passed |
| Both narrated MP4s | Playback, five seeks each, actual decoded audio and 25 WebVTT cues verified |
| Media privacy | Metadata reviewed for 20 video/image assets; no identified private email or machine-path metadata found |
| Public source/history privacy | All snapshot and local Git-object bytes reviewed; no identified private email, private commit objects, old PR links, or unnecessary machine paths found |
| Preserved application/test/media files | **43 files** exactly match the approved source Git blobs, including the original films, captions, screenshots, license, application and tests |

The fresh repository begins with new publication history and contains no imported private commit graph or object database. Identical approved source files naturally retain identical content hashes. Privacy scans cover all Git objects, including unreachable ones; text-pattern checks are supplemented by metadata and representative visual review. This is a bounded review, not a guarantee against every possible form of hidden data.

## Public deployment and anonymous verification

Published and verified on **2026-12-01**:

- [Public repository](https://github.com/Cori-Mattstedt/02-LaunchPad), with `main` as its only branch, no imported tags or pull requests, and only fresh publication commits using the approved noreply identity.
- [GitHub Actions CI passed](https://github.com/Cori-Mattstedt/02-LaunchPad/actions/runs/46715469020) for the reviewed publication state. [Pages deployment passed](https://github.com/Cori-Mattstedt/02-LaunchPad/actions/runs/46716215170) using the manually confirmed workflow. Later documentation-only publication updates retain the same verified application and media.
- [Live showcase](https://cori-mattstedt.github.io/02-LaunchPad/) and its MP4s, captions, screenshots, source, architecture, API, verification, troubleshooting, audit, and license links returned successful responses without authentication. The README rendered with the correct Watch Demo link. Temporary GitHub throttling/service responses cleared on spaced retries.
- The live narrated player loaded at **1440 × 1000**, **111.08 seconds**. Play, pause, four seeks, actual decoded unmuted audio, **25** enabled WebVTT cues, and the recovery-scene caption passed. Byte-range requests returned **206**. The captioned alternative played at **1440 × 1128**.
- Both downloaded MP4s and both subtitle files matched their approved SHA-256 hashes. All showcase images loaded at **1440 × 1100** desktop and **390 × 844** mobile viewports, with no horizontal overflow or browser page errors. Saved live-page screenshots were visually inspected.
- Static-site requests for a backend source path, runtime database, API health endpoint, and environment file returned **404**. No application server or database is deployed.
- A fresh anonymous Git clone passed the complete object/privacy gate. Independent anonymous API checks found only approved author/committer metadata and could not resolve any of the four identified private historical revisions. The original development repository, its branches, and open unmerged review remain private and preserved separately; none are imported or linked here.

The publication-pending notices were removed after these live checks. CI runs on normal pushes; Pages updates still require the explicit manual workflow confirmation described in [PAGES_PUBLICATION.md](PAGES_PUBLICATION.md).
