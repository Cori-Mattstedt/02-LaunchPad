> **Public redacted copy.** This historical engineering record preserves its technical findings and measured results. Private development revision identifiers, personal contact metadata, and machine-specific paths have been redacted. Its status statements describe the original review date, not the current public release. The unredacted original is retained privately.

# Portfolio release record

Date: **2026-12-01**. Scope: presentation, reproducible demonstration, and publication preparation for the existing integration simulator. No AI functionality, redesign, or business-API feature was introduced.

## Reviewed evidence and baseline

Both independent audits, the remediation log, README, architecture, working tree, branches, and remote configuration were reviewed first. No applicable `AGENTS.md` was found. The original audit and the post-fix audit remain byte-for-byte unchanged:

| Audit                  | SHA-256                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| Original pre-fix audit | `77d413b4553d083ca7ceb52d30e1548334bcf675295fad20500a96f67ba52068` |
| Post-fix audit         | `d146efcd4c9d2b50a3a82ee0e7cde2ae3cd1a3a731d3b4cc53b024e2a8933120` |

A verified Git bundle and copy of the previously untracked post-fix audit were saved under ignored `artifacts/baselines/pre-portfolio-release/`. The release branch starts at repaired revision `[private revision redacted]`; all original history is retained. The owner-provided GitHub noreply email is configured locally in this repository only.

The original audit's working copy uses CRLF, while its already-committed Git blob uses LF. Its canonical LF SHA-256 is `ed1eaa9330cfa5b9c4927c1b3803eee1cac0b3ede87e07807cc7cf947f130173`. The checker now tolerates only Git's line-ending conversion so a Linux checkout does not falsely report a content change. Neither audit file is rewritten; both working-copy hashes above remain unchanged.

## Publication findings

| Finding                             | Resolution / approval boundary                                                                                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default branch shows pre-fix code   | Read-only remote verification confirmed `HEAD → main`, `main = [private revision redacted]`, repaired branch `= [private revision redacted]`. Prepared `[private release branch]` from the repaired branch; a normal authorized PR can update `main`. No merge or push performed.                             |
| Internal project-management wording | Neutral README, UI restart message, verification guide, and demonstration docs. Repair chronology remains in the audit log.                                                                                                                                    |
| Contradictory screenshots           | New screenshots are generated from an isolated browser run; the hero requires 4/4, both connections verified, all three displayed customers synced, and zero pending events. No application data or DOM statuses are fabricated.                               |
| Personal author metadata            | Future commits use the supplied repository-local noreply identity. Four earlier commits retain their original author metadata. History is not rewritten. Owner must accept that exposure or separately authorize coordinated cleanup before public visibility. |
| Public visibility readiness         | Source hygiene, MIT license, documentation, media, and local verification reviewed. Visibility is not changed; remote Actions and current authenticated visibility remain owner checks.                                                                        |

## Validation

| Check                       | Observed result                                                        |
| --------------------------- | ---------------------------------------------------------------------- |
| Backend suite               | **43 passed in 68.51 seconds**, Python 3.14.5 on Windows               |
| Frontend unit suite         | **11 passed in 3 files**; final clean-install run 4.61 seconds         |
| Production build            | TypeScript and Vite build passed; final clean-install run 3.32 seconds |
| Existing Python environment | `pip check`: no broken requirements                                    |
| Browser scenario            | **Nine verified checkpoints**; final fast run passed in 33.08 seconds  |

The independent post-fix audit additionally ran the backend suite on Python 3.11. Linux installation and GitHub Actions results are not inferred from Windows checks.

The browser sequence asserts real connection responses, immutable replay with an unchanged customer count, four automatic 503 attempts, successful recovery, and scoped reset. It re-verifies both connections after reset before capturing the final hero. No API routing mocks, injected success responses, seeded destination records, or altered status text are used. The only evaluated page scripts scroll the viewport for screenshots.

## Recording provenance and size

The recording contains actual continuous browser interactions, with deliberate reading pauses and real retry delays. A VP9 re-encode reduces file size without cuts, speed changes, application-state edits, or overlays. The raw recording stays under ignored artifacts. The selected WebM is required to remain below 8 MiB; unsuccessful runs do not replace portfolio media.

The demonstration starts a unique database under `artifacts/demo/` and reserves a new socket before launching the API. It never attaches to a pre-existing app or edits saved user data. The helper refuses existing databases and paths outside its demo root. It cleans up its own browser and child process, not user servers. Raw logs and databases remain local.

### Included media

The final run ID is `2026-12-01T13-17-51-811Z-da46752e`. All nine behavior checkpoints passed. It recorded 108.01 seconds of paced actions; the playable file, including browser loading, is **114.96 seconds** at **1440×1000 / 25 fps**. Chromium verified metadata, seeking at multiple points, and actual playback. The WebM is **2,691,261 bytes** (about 2.7 MB); the 14 MB raw recording stays ignored. No audio track is included. A timed 115-second narration script is provided for an optional human voiceover.

Selected files in `docs/media/`: `overview.png`, `connections.png`, `mapping.png`, `duplicate.png`, `failure.png`, `recovery.png`, `reset.png`, `demo.webm`, `evidence.json`, `watch.html`, and `NARRATION.md`. Screenshots were inspected visually. The hero genuinely shows 4/4, both connections verified, three synced customers, and no pending rows. It includes the application's actual completion notification; it has not been retouched.

The recording's outage event was `d6ef7d96-6b71-4f85-9ea6-41a08875e42c`; its persisted attempt codes were **503, 503, 503, 503, 200**. Replaying the first contact left the destination count at **1 → 1**. Reset replaced two owned contacts and synchronized three replacements. The final worker was healthy. The run captured no page exceptions or browser console errors.

The media was recorded from the release worktree based on `[private revision redacted]`. Its application-source fingerprint is `a1505bb6419b349590bbbb92442d6d3090cc2f08413aca637a778f4f0bd1a4af`. The captured source commit is therefore a parent revision, not a claim that the later release commit already existed when recording began.

### Documentation, hygiene, and proof checks

The README's standalone API/webhook proof was rerun successfully against another fresh isolated server. It authenticated CRM, created and synchronized contact `9615b4f3-fa3c-4ee0-87de-8030fdb6670e`, and rejected the unsigned request with 401. This run did not reuse or change the media database or user workspace.

The local documentation checker verified **51 local references**, including media-player assets. The hygiene checker found no matching secret/private-file patterns, verified the MIT license was present, and matched both audit hashes. It reports four historical non-noreply commits without printing their email addresses. This bounded check is not a full security audit; authenticated GitHub visibility and remote CI are not asserted. Python syntax and changed-file formatting checks also passed.

A final `npm ci` installed the 131-package locked dependency set and reported zero vulnerabilities in its installation-time audit. Historical remediation counts and screenshots are explicitly labeled as historical; the current README uses only newly verified portfolio media. The automation does not copy logs, raw recordings, databases, or debug artifacts into Git. `docs/VERIFY.md` replaces the owner-directed checklist without a machine-specific absolute path.

## Remaining release gates

1. Owner authorization to push `[private release branch]` and review a normal PR into `main`.
2. Confirm the actual Actions result on the intended default branch.
3. Owner decision about historical email metadata before public visibility.
4. Explicit authorization to change repository visibility.

The prepared code and recorded demo are suitable for review; the GitHub default-branch and visibility actions are deliberately not performed. A public interactive deployment remains out of scope. Share the source and recording rather than tunneling the local service.
