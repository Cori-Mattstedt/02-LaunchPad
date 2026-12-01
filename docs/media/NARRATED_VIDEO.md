# Narrated portfolio video

Created locally on **2026-12-01** from the existing verified cursor-enhanced `demo.webm`. The application was not run again or rerecorded. Application source, the original narration draft, engineering audits, and existing screenshots are unchanged.

## Watch

- Open [demo-narrated.mp4](demo-narrated.mp4) in a browser or video player for narration with the original 1440 × 1000 picture. An optional English subtitle track is included; player support varies.
- Open [demo-narrated-captioned.mp4](demo-narrated-captioned.mp4) for guaranteed visible captions. A separate 128-pixel lower band keeps the captions away from every application control. The original picture remains 1440 × 1000 inside a 1440 × 1128 export.
- External captions: [SubRip](demo-captions.srt) and [WebVTT](demo-captions.vtt). In a compatible player, use its Load subtitles command to select the SRT file if needed.

No local application server, installation, or account is needed to watch either MP4. The silent [original WebM](demo.webm) is preserved unchanged.

## Voice and editorial timing

The voiceover is synthesized **locally** with [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx), Kokoro-82M v1.0, American English voice `af_heart`, at synthesis speed 1.08. No narration or audio was uploaded to a TTS service. The voice is synthetic; this production choice adds no AI functionality to the LaunchPad application.

Only spoken text was extracted from [NARRATION.md](NARRATION.md). Markdown, timestamps, scene titles, and production notes are not spoken. The source draft remains intact. A concise **188-word** spoken cut fits the actual 111-second footage naturally:

- The retry sentence ends after “increasing delays.”
- The existing sentence about earlier failures plays over the visible failed-event history, before recovery.
- The generic final summary plays during fresh connection verification and the final overview. The draft's preceding sentence about the final screen is omitted so it does not announce the final state early.

The recovery clause is deliberately separated: restoration is described first, then “replay succeeds with 200” aligns with the actual successful replay. Reading pauses and real retry intervals are retained. API, CRM, HTTP, and AI are spelled as initials; SaaS is pronounced “sass,” 503 “five oh three,” and 200 “two hundred.” A phoneme pronunciation is provided for idempotency. Canonical technical spelling is retained in captions, including where automatic recognition returned a phonetic homophone.

All **2,777 original frames** remain in sequence at **25 fps**. There are no cuts, freezes, time changes, invented outcomes, music, or added application animations. Existing native cursor decorations remain in the footage. The captioned option adds only the lower caption band.

## Export and verification

| Check | Observed result |
| --- | --- |
| Duration | Both MP4s: **111.08 seconds** |
| Video | H.264 High, level 4.1, yuv420p, CRF 17, original 25 fps |
| Audio | AAC, mono, 48 kHz, 160 kb/s; MP4 fast-start enabled |
| Sizes | Standard: **6,618,028 bytes**; captioned: **6,815,764 bytes** |
| Loudness / true peak | **−16.16 LUFS / −1.38 dBTP** after AAC encoding |
| Digital clipping | **0 clipped samples** |
| Audio synchronization | Same-timestamp AAC/master correlations above **0.99995** at four points from intro through outro |
| Captions | **25 cues**; SRT and VTT match the spoken cut, with no overlapping cues and at most two lines each |
| Browser verification | Both MP4s load and play with decoded, unmuted audio; five seeks per file pass; all 25 VTT cues load |
| Recovery caption | Correct active cue confirmed at 88 seconds with the successful replay visible |
| Full-file decoding | Both exports decode without errors |
| Picture comparison | App-area SSIM against original: **0.999262** standard, **0.999246** captioned |
| Visual inspection | Exported frames at 16.8, 28, 47, 78, 88, 93, and 109 seconds inspected for scene/caption correspondence and unobstructed UI |

Local Whisper small.en recognition assisted word timing and transcript verification; caption text comes from the canonical spoken cut rather than uncorrected recognition output. Planned scene pauses range up to 5.31 seconds during pointer actions and real retry waits. The audio track is padded to the exact video duration and is identical in both MP4s. Automated signal checks and frame inspection do not replace personal listening preferences; the finished files are ready for the owner's final voice review.

No personal author metadata was added to the MP4s. The footage contains the same synthetic `.example` contacts and public demo-only API-key fixtures as the verified source; no live credentials or real customer records were introduced. The original credential-setup frames are preserved.

Machine-readable results and file hashes are in [narrated-evidence.json](narrated-evidence.json). Production scripts, model weights, raw WAVs, recognition output, and inspection frames stay under ignored `artifacts/narration/`. No files were committed, pushed, uploaded, or published.
