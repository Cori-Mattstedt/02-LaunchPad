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

New remote CI and signed-out GitHub Pages access are still pending. No currently unverified public URL is claimed to be live.
