/** Verify the included clip in an actual browser, over a temporary static-only server. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const args = process.argv.slice(2)
const mediaIndex = args.indexOf('--media')
assert(mediaIndex < 0 || args[mediaIndex + 1], '--media requires a directory')
const media = path.resolve(root, mediaIndex < 0 ? 'docs/media' : args[mediaIndex + 1])
assert(
  ['docs/media', 'artifacts'].some((dir) => {
    const relative = path.relative(path.join(root, dir), media)
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
  }),
  'Media must stay under docs/media or artifacts',
)
const checks = path.join(root, 'artifacts/media-check')
const types = {
  '.html': 'text/html',
  '.png': 'image/png',
  '.webm': 'video/webm',
  '.json': 'application/json',
  '.md': 'text/plain',
}
const server = createServer(async (request, response) => {
  try {
    const file = path.resolve(
      media,
      '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname),
    )
    assert(!path.relative(media, file).startsWith('..'), 'Path must stay in media directory')
    const content = await readFile(file).catch((error) => {
      if (path.relative(media, file) === 'watch.html' && error.code === 'ENOENT')
        return readFile(path.join(root, 'docs/media/watch.html'))
      throw error
    })
    const range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const start = range ? Number(range[1]) : 0
    const end =
      range && range[2] ? Math.min(Number(range[2]), content.length - 1) : content.length - 1
    if (start > end || start >= content.length) {
      response.writeHead(416, { 'Content-Range': `bytes */${content.length}` })
      response.end()
      return
    }
    const headers = {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
    }
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${content.length}`
    response.writeHead(range ? 206 : 200, headers)
    response.end(content.subarray(start, end + 1))
  } catch {
    response.writeHead(404)
    response.end('Not found')
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
if (process.argv.includes('--serve')) {
  console.log(`LaunchPad recording: http://127.0.0.1:${server.address().port}/watch.html`)
  console.log('Static portfolio media only. Press Ctrl+C to stop.')
  await new Promise((resolve) => {
    process.once('SIGINT', resolve)
    process.once('SIGTERM', resolve)
  })
  server.close()
  server.closeAllConnections()
  process.exit(0)
}
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  // Use the same player for an unpublished candidate without copying it over the original.
  await page.goto(`http://127.0.0.1:${server.address().port}/watch.html`)
  const metadata = await page.locator('video').evaluate(
    (video) =>
      new Promise((resolve, reject) => {
        const read = () =>
          resolve({
            duration_seconds: video.duration,
            width: video.videoWidth,
            height: video.videoHeight,
          })
        if (video.readyState >= 1) read()
        else {
          video.addEventListener('loadedmetadata', read, { once: true })
          video.addEventListener('error', () => reject(new Error('Video decode failed')), {
            once: true,
          })
        }
      }),
  )
  assert(metadata.duration_seconds >= 90 && metadata.duration_seconds <= 120)
  assert.equal(metadata.width, 1440)
  assert.equal(metadata.height, 1000)
  await mkdir(checks, { recursive: true })
  const evidence = JSON.parse(await readFile(path.join(media, 'evidence.json'), 'utf8'))
  assert.equal(evidence.passed, true, 'Recording must come from a successful scenario run')
  if (evidence.video_sha256)
    assert.equal(
      createHash('sha256')
        .update(await readFile(path.join(media, 'demo.webm')))
        .digest('hex'),
      evidence.video_sha256,
      'Video must match its recording evidence',
    )
  const decodedFrames = []
  if (evidence.actions?.length) {
    // Approximate leading browser-load offset; inspect several adjacent decoded frames.
    const lead = metadata.duration_seconds - evidence.duration_seconds
    for (const index of [1, 2, evidence.actions.length - 5]) {
      const action = evidence.actions[index]
      for (const fraction of [0.15, 0.25, 0.45, 0.75]) {
        const seconds = Math.max(0, lead + action.start_seconds + fraction)
        const data = await page.locator('video').evaluate(async (video, target) => {
          await new Promise((resolve) => {
            video.addEventListener('seeked', resolve, { once: true })
            video.currentTime = target
          })
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          canvas.getContext('2d').drawImage(video, 0, 0)
          return canvas.toDataURL('image/png').split(',')[1]
        }, seconds)
        const name = `action-${index}-${fraction}.png`
        await writeFile(path.join(checks, name), Buffer.from(data, 'base64'))
        decodedFrames.push({ file: name, seconds })
      }
    }
  }
  for (const seconds of [1, 50, 86, metadata.duration_seconds - 1]) {
    await page.locator('video').evaluate(
      (video, target) =>
        new Promise((resolve, reject) => {
          video.addEventListener(
            'seeked',
            () => (video.error ? reject(new Error('Seek decode failed')) : resolve()),
            { once: true },
          )
          video.currentTime = target
        }),
      seconds,
    )
    assert(
      Math.abs((await page.locator('video').evaluate((video) => video.currentTime)) - seconds) <
        0.1,
      `Seek must reach ${seconds}s`,
    )
  }
  const before = await page.locator('video').evaluate((video) => video.currentTime)
  await page.locator('video').evaluate(async (video) => {
    video.muted = true
    await video.play()
  })
  await expect
    .poll(() => page.locator('video').evaluate((video) => video.currentTime), { timeout: 5000 })
    .toBeGreaterThan(before + 0.1)
  await page.locator('video').evaluate((video) => video.pause())
  await page.screenshot({
    path: path.join(root, 'artifacts/media-check/player.png'),
    fullPage: true,
  })
  await writeFile(
    path.join(root, 'artifacts/media-check/evidence.json'),
    JSON.stringify(
      {
        passed: true,
        ...metadata,
        seek_and_playback_verified: true,
        decoded_frames: decodedFrames,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(
    JSON.stringify({ passed: true, ...metadata, seek_and_playback_verified: true }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
