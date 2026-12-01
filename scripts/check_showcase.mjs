/** Exercise the deployable static artifact anonymously under the real project subpath. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, expect } from '@playwright/test'

const root = process.cwd()
const index = process.argv.indexOf('--site')
assert(index >= 0 && process.argv[index + 1], '--site requires a staged artifact directory')
const site = path.resolve(root, process.argv[index + 1])
const siteRelative = path.relative(path.join(root, 'artifacts'), site)
assert(
  siteRelative && !siteRelative.startsWith('..') && !path.isAbsolute(siteRelative),
  'Use a staged artifact under artifacts/',
)
const prefix = '/02-LaunchPad/'
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json',
  '.md': 'text/plain; charset=utf-8',
}
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    assert(pathname.startsWith(prefix))
    const file = path.resolve(site, pathname.slice(prefix.length) || 'index.html')
    const relativeFile = path.relative(site, file)
    assert(!relativeFile.startsWith('..') && !path.isAbsolute(relativeFile))
    const content = await readFile(file)
    const range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const start = range ? Number(range[1]) : 0
    const end =
      range && range[2] ? Math.min(Number(range[2]), content.length - 1) : content.length - 1
    assert(start <= end && start < content.length)
    const headers = {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
    }
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${content.length}`
    response.writeHead(range ? 206 : 200, headers)
    response.end(request.method === 'HEAD' ? undefined : content.subarray(start, end + 1))
  } catch {
    response.writeHead(404)
    response.end('Not found')
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = `http://127.0.0.1:${server.address().port}${prefix}`
const browser = await chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
})
const output = path.join(root, 'artifacts/showcase-check')
await mkdir(output, { recursive: true })
const report = {
  anonymous_local_artifact: true,
  subpath: prefix,
  page_errors: [],
  layouts: [],
  checked_links: [],
  live_github_pages_verified: false,
}
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.on('pageerror', (error) => report.page_errors.push(error.message))
  const badResponses = []
  page.on('response', (response) => {
    if (response.status() >= 400) badResponses.push(response.url())
  })
  await page.goto(base)
  await expect(page.getByRole('heading', { name: 'LaunchPad.', exact: true })).toBeVisible()
  const resources = await page
    .locator('[href], [src], [poster]')
    .evaluateAll((elements) =>
      elements.flatMap((element) =>
        ['href', 'src', 'poster']
          .map((attribute) => element.getAttribute(attribute))
          .filter(Boolean),
      ),
    )
  for (const target of new Set(resources)) {
    const url = new URL(target, base)
    if (url.origin === new URL(base).origin) {
      if (url.hash && url.pathname === prefix)
        assert(
          (await page.locator(`[id="${url.hash.slice(1)}"]`).count()) > 0,
          `Missing anchor ${target}`,
        )
      const response = await context.request.head(url.href)
      assert.equal(response.status(), 200, `Anonymous asset: ${target}`)
      if (url.pathname.endsWith('.vtt'))
        assert.match(response.headers()['content-type'], /text\/vtt/)
      report.checked_links.push(target)
    } else {
      assert.equal(
        url.hostname,
        'github.com',
        'External assets, trackers, and fonts are not required',
      )
      assert(url.pathname.startsWith('/Cori-Mattstedt/02-LaunchPad'))
      const match = url.pathname.match(
        /^\/Cori-Mattstedt\/02-LaunchPad\/(?:blob|tree)\/main\/(.+)$/,
      )
      if (match)
        assert(
          existsSync(path.join(root, decodeURIComponent(match[1]))),
          `Missing source document ${target}`,
        )
      report.checked_links.push(target)
    }
  }
  const partial = await context.request.get(new URL('media/demo-narrated.mp4', base).href, {
    headers: { Range: 'bytes=0-127' },
  })
  assert.equal(partial.status(), 206)
  assert.equal((await partial.body()).length, 128)
  await page.locator('video').evaluate((video) => {
    video.muted = true
  })
  await page.getByRole('button', { name: 'Play LaunchPad demonstration' }).click()
  await expect(page.getByRole('button', { name: 'Play LaunchPad demonstration' })).not.toBeVisible()
  const metadata = await page.locator('video').evaluate(async (video) => {
    video.muted = true
    await video.play()
    video.pause()
    document.querySelector('track').track.mode = 'hidden'
    return { duration: video.duration, width: video.videoWidth, height: video.videoHeight }
  })
  assert(Math.abs(metadata.duration - 111.08) < 0.05)
  assert.deepEqual([metadata.width, metadata.height], [1440, 1000])
  await page.waitForFunction(() => document.querySelector('track').track.cues?.length === 25)
  for (const seconds of [1, 47, 88, 109]) {
    await page.locator('video').evaluate(
      (video, seconds) =>
        new Promise((resolve) => {
          video.addEventListener('seeked', resolve, { once: true })
          video.currentTime = seconds
        }),
      seconds,
    )
    assert(
      Math.abs((await page.locator('video').evaluate((video) => video.currentTime)) - seconds) <
        0.1,
    )
    if (seconds === 88)
      assert.match(
        await page.locator('track').evaluate((track) =>
          Array.from(track.track.activeCues || [])
            .map((cue) => cue.text)
            .join(' '),
        ),
        /replay succeeds with 200/,
      )
  }
  await page.locator('video').evaluate(async (video) => {
    video.currentTime = 47
    video.muted = true
    await video.play()
  })
  await expect
    .poll(() => page.locator('video').evaluate((video) => video.currentTime))
    .toBeGreaterThan(47.2)
  await page.locator('video').evaluate((video) => video.pause())
  // Inspect a fresh visitor separately from the media playback/seek checks.
  const layoutPage = await context.newPage()
  layoutPage.on('pageerror', (error) => report.page_errors.push(error.message))
  const initialVideoRequests = []
  layoutPage.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('.mp4')) initialVideoRequests.push(request.url())
  })
  await layoutPage.goto(base)
  await expect(layoutPage.locator('video')).toHaveAttribute('preload', 'none')
  await layoutPage.locator('video').evaluate(
    (video) =>
      new Promise((resolve, reject) => {
        const poster = new Image()
        poster.onload = resolve
        poster.onerror = () => reject(new Error('Poster decode failed'))
        poster.src = video.poster
      }),
  )
  for (const viewport of [
    { width: 1440, height: 1100 },
    { width: 390, height: 844 },
  ]) {
    await layoutPage.setViewportSize(viewport)
    for (const image of await layoutPage.locator('img').all()) {
      await image.scrollIntoViewIfNeeded()
      await expect
        .poll(() => image.evaluate((image) => image.complete && image.naturalWidth > 0))
        .toBe(true)
    }
    await layoutPage.evaluate(() => scrollTo(0, 0))
    assert(
      await layoutPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Horizontal overflow',
    )
    const name = viewport.width > 600 ? 'desktop' : 'mobile'
    await layoutPage.screenshot({ path: path.join(output, `${name}-viewport.png`) })
    await layoutPage.screenshot({ path: path.join(output, `${name}.png`), fullPage: true })
    report.layouts.push({ ...viewport, horizontal_overflow: false, screenshots_loaded: true })
  }
  assert.deepEqual(report.page_errors, [])
  assert.deepEqual(badResponses, [])
  assert.deepEqual(initialVideoRequests, [], 'Initial layout must not download the MP4 before Play')
  report.video = {
    ...metadata,
    seeks_passed: 4,
    captions: 25,
    recovery_caption_correct: true,
    playback_advances: true,
    byte_range_support: true,
    loads_on_play_only: true,
  }
  await writeFile(path.join(output, 'evidence.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(
    `PASS static showcase: ${report.checked_links.length} links/assets, two responsive layouts, video playback, 4 seeks, 25 captions, byte ranges`,
  )
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
