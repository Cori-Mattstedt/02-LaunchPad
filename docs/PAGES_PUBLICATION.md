# GitHub Pages showcase

The public project lives at [GitHub](https://github.com/Cori-Mattstedt/02-LaunchPad). The intended showcase address is [cori-mattstedt.github.io/02-LaunchPad](https://cori-mattstedt.github.io/02-LaunchPad/). Publication and live verification are recorded in [the public release record](PUBLIC_RELEASE.md).

The showcase embeds the narrated H.264/AAC MP4, optional English WebVTT captions, a captioned MP4 alternative, genuine screenshots, and links to source and engineering documentation. Its small progressive Play enhancement loads video on demand; native controls remain available without JavaScript. The genuine poster is extracted from the original recording at 108 seconds.

## Static release package

`scripts/build_showcase.py` creates a new output directory under `artifacts/` and copies only 22 reviewed static files. It checks the video/caption hashes, refuses LFS pointers and oversized files, and preserves existing output directories. Application builds, runtime databases, local APIs, model weights, private originals, and arbitrary repository files are excluded. Captions have Git newline conversion disabled to preserve their verified bytes.

```powershell
python scripts/build_showcase.py --output artifacts/pages-preview
python -m http.server 8001 --bind 127.0.0.1 --directory artifacts/pages-preview
```

Open http://127.0.0.1:8001/ and press Play. Choose a new output directory if the preview already exists. Stop the static server with Ctrl+C. `node scripts/check_showcase.mjs --site artifacts/pages-preview` checks relative paths, responsive layouts, video playback/seeking, captions, and byte ranges under the actual project subpath.

## Publish from this clean repository

1. Verify the `main` CI workflow and the reviewed publication state.
2. Set **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. Allow `main` in the `github-pages` environment's deployment-branch policy.
4. Run **Publish portfolio showcase (manual approval)** on **`main`**, with `confirm_publication` checked. The workflow has no push/PR publication trigger.
5. Inspect the deployment result. Signed out, verify the page, MP4, poster, and VTT respond successfully, video/audio play and seek, captions work, and source/document links are public. Recheck desktop and mobile presentation.
6. Remove any temporary publication-pending note only after those live checks pass.

This uses GitHub's supported [custom Pages workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). The workflow requires manual confirmation, `main`, a public repository, and the Pages deployment environment. It never deploys the backend. No custom domain, DNS changes, account sign-in, or external video host is required.

## Direct media URLs

- [Narrated MP4](https://cori-mattstedt.github.io/02-LaunchPad/media/demo-narrated.mp4)
- [Captioned MP4](https://cori-mattstedt.github.io/02-LaunchPad/media/demo-narrated-captioned.mp4)
- [WebVTT](https://cori-mattstedt.github.io/02-LaunchPad/media/demo-captions.vtt)
- [SubRip](https://cori-mattstedt.github.io/02-LaunchPad/media/demo-captions.srt)
