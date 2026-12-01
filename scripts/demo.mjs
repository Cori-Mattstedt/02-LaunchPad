/** Real browser demonstration: fresh DB, real HTTP, assertions, screenshots, optional video. */
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const args = process.argv.slice(2)
const quick = args.includes('--quick')
const videoEnabled = !args.includes('--no-video')
// Native recorder decorations are burned into the WebM, not application UI.
const showActions = {
  cursor: 'pointer',
  duration: 850,
  style: {
    point:
      'width: 28px; height: 28px; border: 2px solid #2584b8; border-radius: 50%; background: rgba(37,132,184,.10); box-shadow: 0 0 0 3px rgba(255,255,255,.75)',
    highlight:
      'outline: 2px solid #2584b8; outline-offset: 3px; border-radius: 6px; background: rgba(37,132,184,.07)',
    title: 'display: none',
  },
}
const outputIndex = args.indexOf('--output')
if (outputIndex >= 0 && !args[outputIndex + 1]) throw new Error('--output requires a directory')
const output = path.resolve(root, outputIndex >= 0 ? args[outputIndex + 1] : 'docs/media')
const allowedOutput = ['docs/media', 'artifacts'].some((dir) => {
  const relative = path.relative(path.resolve(root, dir), output)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
})
assert(allowedOutput, 'Output must stay under docs/media or artifacts')
assert(
  existsSync(path.join(root, 'dist/index.html')),
  'Run npm run build before the browser demonstration',
)

const runId = `${new Date().toISOString().replaceAll(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`
const runDir = path.join(root, 'artifacts/demo', runId)
await mkdir(path.join(runDir, 'screenshots'), { recursive: true })
const python =
  process.env.LAUNCHPAD_PYTHON ||
  (existsSync(
    path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'),
  )
    ? path.join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
    : 'python')
const child = spawn(
  python,
  [
    '-u',
    path.join(root, 'scripts/demo_server.py'),
    '--database',
    path.join(runDir, 'launchpad.db'),
  ],
  {
    cwd: root,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
)
let serverLog = ''
child.stderr.on('data', (bytes) => {
  serverLog += bytes.toString()
})
child.stdout.on('data', (bytes) => {
  serverLog += bytes.toString()
})
const exited = once(child, 'exit').catch(() => undefined)
let spawnError
child.once('error', (error) => {
  spawnError = error
})
const evidence = {
  run_id: runId,
  recorded_at: new Date().toISOString(),
  mode: quick ? 'verification' : 'paced demonstration',
  browser: 'Playwright Chromium',
  video_recorded: videoEnabled,
  steps: [],
  screenshots: [],
  actions: [],
  recording_decorations: videoEnabled
    ? { implementation: 'Playwright native recordVideo.showActions', ...showActions }
    : null,
  simulation:
    'Fictional local SaaS APIs and controlled failure toggles; actual HTTP, signed webhooks, storage, and browser interactions. No AI model calls.',
}
let browser, context, page, video, baseURL, storyStart
const consoleErrors = []
const pageErrors = []

async function until(read, predicate, label, timeout = 30000) {
  let value
  await expect
    .poll(
      async () => {
        value = await read()
        return predicate(value)
      },
      { message: label, timeout, intervals: [100, 250, 500] },
    )
    .toBe(true)
  return value
}
async function get(route) {
  const response = await context.request.get(`${baseURL}${route}`)
  assert.equal(response.status(), 200, `GET ${route}: ${response.status()}`)
  return response.json()
}
async function activate(locator) {
  const start = Number(((performance.now() - storyStart) / 1000).toFixed(3))
  const target = await locator.boundingBox()
  await locator.click()
  evidence.actions.push({
    start_seconds: start,
    end_seconds: Number(((performance.now() - storyStart) / 1000).toFixed(3)),
    target,
  })
  // Let the resulting screen settle before the next pointer action.
  if (!quick) await delay(250)
}
async function click(name, route, method = 'POST', scope = page) {
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === route && response.request().method() === method,
  )
  await activate(scope.getByRole('button', { name, exact: true }))
  const response = await pending
  assert(response.ok(), `${route}: ${response.status()} ${await response.text()}`)
  const result = await response.json()
  await expect(page.getByRole('button', { name: 'Reset Demo', exact: true })).toBeEnabled()
  return result
}
async function nav(name) {
  await activate(
    page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('button', { name, exact: true }),
  )
}
async function pace(seconds) {
  if (!quick) await delay(Math.max(0, seconds * 1000 - (performance.now() - storyStart)))
}
function note(name, details) {
  evidence.steps.push({
    name,
    elapsed_seconds: Number(((performance.now() - storyStart) / 1000).toFixed(2)),
    ...details,
  })
  console.log(`PASS ${name}`)
}
async function shot(name, fullPage = false) {
  await page.screenshot({
    path: path.join(runDir, 'screenshots', `${name}.png`),
    fullPage,
    animations: 'disabled',
  })
  evidence.screenshots.push(`${name}.png`)
}
async function event(id) {
  return get(`/api/events/${id}`)
}
async function delivered(id) {
  return until(
    () => event(id),
    (e) => e.status === 'delivered',
    'Signed event must reach Support',
  )
}
async function inspect(id) {
  await activate(
    page.getByRole('button', { name: new RegExp(`contact\\.upserted evt_${id.slice(0, 8)}`) }),
  )
  const dialog = page.getByRole('dialog', { name: 'Event details' })
  await expect(dialog.getByRole('heading', { name: 'contact.upserted', exact: true })).toBeVisible()
  return dialog
}
async function closeInspector() {
  await activate(page.getByRole('button', { name: 'Close event details', exact: true }))
}
async function sourceFingerprint() {
  const files = ['backend/app.py', 'backend/runtime.py', 'package-lock.json', 'vite.config.ts']
  async function collect(dir) {
    for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
      const name = `${dir}/${entry.name}`
      if (entry.isDirectory()) await collect(name)
      else if (!name.includes('.test.')) files.push(name)
    }
  }
  await collect('src')
  const hash = createHash('sha256')
  for (const name of files.sort()) {
    hash.update(name)
    hash.update(await readFile(path.join(root, name)))
  }
  return hash.digest('hex')
}

async function compactRecording(recording, destination) {
  // Find the recorder installed with Playwright, using its public browser path.
  let directory = path.dirname(chromium.executablePath())
  let encoder
  for (let depth = 0; depth < 8 && !encoder; depth++) {
    const entries = await readdir(directory, { withFileTypes: true })
    const folders = entries
      .filter((entry) => entry.isDirectory() && /^ffmpeg-\d+$/.test(entry.name))
      .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))
    for (const folder of folders) {
      const files = await readdir(path.join(directory, folder.name), { withFileTypes: true })
      const binary = files.find((entry) => entry.isFile() && /^ffmpeg(?:-|$)/.test(entry.name))
      if (binary) {
        encoder = path.join(directory, folder.name, binary.name)
        break
      }
    }
    const parent = path.dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  assert(encoder, 'Playwright FFmpeg was not found; run npx playwright install chromium')
  const process = spawn(
    encoder,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      recording,
      '-an',
      '-c:v',
      'libvpx-vp9',
      '-b:v',
      '0',
      '-crf',
      '32',
      '-row-mt',
      '1',
      '-cpu-used',
      '4',
      '-map_metadata',
      '-1',
      destination,
    ],
    { windowsHide: true, timeout: 180000, stdio: ['ignore', 'ignore', 'pipe'] },
  )
  let errors = ''
  process.stderr.on('data', (bytes) => {
    errors += bytes.toString()
  })
  const [code] = await once(process, 'exit')
  assert.equal(code, 0, `Video encoding failed: ${errors}`)
}

try {
  await until(
    async () => {
      if (spawnError) throw spawnError
      if (child.exitCode !== null) throw new Error(`Isolated server exited: ${serverLog}`)
      return serverLog.match(/LAUNCHPAD_DEMO_URL=(http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    },
    Boolean,
    'Isolated server must reserve its own port',
    20000,
  )
  baseURL = serverLog.match(/LAUNCHPAD_DEMO_URL=(http:\/\/127\.0\.0\.1:\d+)/)[1]
  browser = await chromium.launch({ headless: !args.includes('--headed') })
  context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    ...(videoEnabled
      ? {
          recordVideo: {
            dir: path.join(runDir, 'video'),
            size: { width: 1440, height: 1000 },
            showActions,
          },
        }
      : {}),
  })
  await until(
    async () => {
      try {
        const response = await context.request.get(`${baseURL}/api/health`)
        return response.ok()
      } catch {
        return false
      }
    },
    Boolean,
    'Worker must become healthy',
  )
  page = await context.newPage()
  page.setDefaultTimeout(20000)
  video = page.video()
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  await page.goto(baseURL)
  await expect(
    page.getByRole('heading', { name: 'Integration overview', exact: true }),
  ).toBeVisible()
  storyStart = performance.now()
  evidence.source_commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim()
  evidence.source_fingerprint_sha256 = await sourceFingerprint()
  assert.equal((await get('/api/state')).contacts.length, 0)
  note('isolated fresh workspace', { contacts: 0 })
  await pace(5)

  await nav('Setup wizard')
  await expect(page.getByLabel('19-AI-89 CRM API key')).toHaveValue('crm_demo_launchpad')
  await expect(page.getByLabel('19-AI-89 Support API key')).toHaveValue('support_demo_launchpad')
  await pace(12)
  await click('Continue', '/api/configuration', 'PUT')
  const tests = await click('Test both connections', '/api/connections/test')
  assert(tests.crm.ok && tests.support.ok)
  await expect(page.getByText(/^connected$/i)).toHaveCount(2)
  await shot('connections')
  note('authenticated connections', {
    crm_status: tests.crm.code,
    support_status: tests.support.code,
  })
  await pace(22)
  await activate(page.getByRole('button', { name: 'Continue', exact: true }))
  await activate(page.getByRole('button', { name: 'Customize field mapping', exact: true }))
  await expect(page.getByLabel('CRM source for name')).toHaveValue('full_name')
  await shot('mapping')
  await click('Save mapping', '/api/mapping', 'PUT')
  note('validated mapping reviewed', { mapping: (await get('/api/state')).mapping })
  await pace(30)

  await nav('Setup wizard')
  await activate(page.getByRole('button', { name: 'Continue', exact: true }))
  const first = await click('Create test contact', '/api/demo/contact')
  await delivered(first.event_id)
  await expect(
    page.getByRole('heading', { name: 'Signed delivery verified.', exact: true }),
  ).toBeVisible()
  await click('Complete implementation', '/api/setup/complete')
  await expect(
    page.getByRole('heading', { name: 'Integration overview', exact: true }),
  ).toBeVisible()
  let state = await get('/api/state')
  assert.equal(state.customers.length, 1)
  assert.equal(state.customers[0].external_id, first.contact.id)
  note('signed webhook synchronized a fictional contact', {
    event_id: first.event_id,
    source_id: first.contact.id,
    customers: 1,
  })
  await pace(40)

  const before = await event(first.event_id)
  await inspect(first.event_id)
  await click('Replay event', `/api/events/${first.event_id}/replay`)
  const duplicate = await until(
    () => event(first.event_id),
    (e) => e.attempts === 2 && e.status === 'delivered',
    'Replay must finish',
  )
  state = await get('/api/state')
  assert.equal(state.customers.length, 1)
  assert.deepEqual(duplicate.payload, before.payload)
  const inspector = page.getByRole('dialog', { name: 'Event details' })
  await expect(inspector.locator('.attempt').filter({ hasText: /Attempt\s+2/ })).toBeVisible()
  await inspector.evaluate((element) => element.scrollTo(0, 0))
  await shot('duplicate')
  note('duplicate protection', {
    attempts: 2,
    customers_before: 1,
    customers_after: 1,
    immutable_payload: true,
  })
  await pace(52)
  await closeInspector()

  await nav('Failure lab')
  const scenario = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Service unavailable', exact: true }) })
  await click('Activate scenario', '/api/lab/failure', 'PUT', scenario)
  const outage = await click('Create sample contact', '/api/demo/contact')
  await inspect(outage.event_id)
  const failed = await until(
    () => event(outage.event_id),
    (e) => e.status === 'failed' && e.attempts === 4,
    'Four automatic 503 attempts must exhaust delivery',
    35000,
  )
  assert.deepEqual(
    failed.attempt_log.map((a) => a.status_code),
    [503, 503, 503, 503],
  )
  await expect(
    page
      .getByRole('dialog')
      .locator('.attempt')
      .filter({ hasText: /Attempt\s+4/ }),
  ).toBeVisible()
  await page.getByRole('dialog').evaluate((element) => element.scrollTo(0, 0))
  await shot('failure')
  note('controlled service outage and automatic retries', {
    event_id: outage.event_id,
    attempt_codes: failed.attempt_log.map((a) => a.status_code),
    attempt_times: failed.attempt_log.map((a) => a.time),
  })
  await pace(77)
  await closeInspector()
  await nav('Failure lab')
  await click('Restore services', '/api/lab/failure', 'PUT')
  await nav('Event activity')
  await inspect(outage.event_id)
  await click('Replay event', `/api/events/${outage.event_id}/replay`)
  const recovered = await delivered(outage.event_id)
  assert.equal(recovered.attempts, 5)
  assert.equal(recovered.attempt_log.at(-1).status_code, 200)
  await expect(
    page
      .getByRole('dialog')
      .locator('.attempt')
      .filter({ hasText: /Attempt\s+5/ }),
  ).toBeVisible()
  await page.getByRole('dialog').evaluate((element) => element.scrollTo(0, 0))
  await shot('recovery')
  note('successful recovery', {
    event_id: outage.event_id,
    attempt_codes: recovered.attempt_log.map((a) => a.status_code),
  })
  await pace(84)
  await closeInspector()

  await activate(page.getByRole('button', { name: 'Reset Demo', exact: true }))
  const reset = page.getByRole('dialog', { name: 'Reset synthetic demo data' })
  await expect(reset.getByLabel('Type RESET DEMO to confirm')).toBeVisible()
  await expect(
    reset.getByRole('button', { name: 'Confirm Reset Demo', exact: true }),
  ).toBeDisabled()
  await shot('reset')
  await pace(90)
  await activate(reset.getByLabel('Type RESET DEMO to confirm'))
  await reset
    .getByLabel('Type RESET DEMO to confirm')
    .pressSequentially('RESET DEMO', { delay: quick ? 0 : 70 })
  await click('Confirm Reset Demo', '/api/demo/reset')
  await expect(reset).not.toBeVisible()
  state = await until(
    () => get('/api/state'),
    (s) => s.contacts.length === 3 && s.customers.length === 3 && s.counts.delivered === 3,
    'Reset replacements must actually synchronize',
  )
  assert.equal(state.demo.managed_contacts, 3)
  assert(!state.contacts.some((c) => c.id === first.contact.id || c.id === outage.contact.id))
  note('confirmed scoped reset', {
    owned_contacts_replaced: 2,
    new_contacts: 3,
    synced_customers: 3,
  })

  // Re-verify the real connection and implementation after reset; do not manufacture a green hero.
  await nav('Setup wizard')
  await activate(page.getByRole('button', { name: /Test connections Real HTTP health checks/ }))
  const finalTests = await click('Test both connections', '/api/connections/test')
  assert(finalTests.crm.ok && finalTests.support.ok)
  await activate(page.getByRole('button', { name: /Verify & launch Your first signed delivery/ }))
  await click('Complete implementation', '/api/setup/complete')
  await until(
    () => get('/api/state'),
    (s) =>
      s.setup_complete &&
      s.connection_test.crm.ok &&
      s.connection_test.support.ok &&
      s.events.every((e) => e.status === 'delivered'),
    'Final hero must match verified state',
  )
  await expect(page.getByText('Connection verified', { exact: true })).toHaveCount(2)
  await expect(page.getByText(/^4\s*\/\s*4$/)).toBeVisible()
  await expect(page.getByText(/^synced$/i)).toHaveCount(3)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot('overview', true)
  assert.equal((await get('/api/health')).worker.status, 'healthy')
  assert.equal(pageErrors.length, 0, `Browser exceptions: ${pageErrors.join('; ')}`)
  note('verified portfolio overview', {
    checklist: '4/4',
    connection_checks: 'both passed',
    pending_events: 0,
    synced_customers: 3,
    worker: 'healthy',
  })
  await pace(108)
  evidence.passed = true
  evidence.duration_seconds = Number(((performance.now() - storyStart) / 1000).toFixed(2))
  evidence.browser_exceptions = pageErrors
  evidence.browser_console_errors = consoleErrors
  await context.close()
  context = undefined
  if (videoEnabled) {
    const recording = await video.path()
    evidence.raw_video_bytes = (await stat(recording)).size
    await compactRecording(recording, path.join(runDir, 'demo.webm'))
    const size = (await stat(path.join(runDir, 'demo.webm'))).size
    assert(
      size < 8 * 1024 * 1024,
      'Recording exceeds the 8 MiB repository media budget; kept in artifacts only',
    )
    evidence.video_bytes = size
    evidence.video_encoding =
      'VP9 CRF 32 re-encode of the continuous recording, including native Playwright cursor/action decorations; no cuts, speed changes, post-production overlays, or application-state edits'
    evidence.video_sha256 = createHash('sha256')
      .update(await readFile(path.join(runDir, 'demo.webm')))
      .digest('hex')
  }
  await mkdir(output, { recursive: true })
  for (const name of evidence.screenshots)
    await copyFile(path.join(runDir, 'screenshots', name), path.join(output, name))
  if (videoEnabled) await copyFile(path.join(runDir, 'demo.webm'), path.join(output, 'demo.webm'))
  await writeFile(path.join(output, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
  console.log(
    `PASS complete demonstration (${evidence.duration_seconds}s). Media: ${path.relative(root, output)}`,
  )
} catch (error) {
  evidence.passed = false
  evidence.error = error.message
  if (page)
    await page
      .screenshot({ path: path.join(runDir, 'failure-debug.png'), fullPage: true })
      .catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await context?.close().catch(() => {})
  await browser?.close().catch(() => {})
  child.kill()
  await Promise.race([exited, delay(5000)])
  if (child.exitCode === null) child.kill('SIGKILL')
  await writeFile(path.join(runDir, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
  await writeFile(path.join(runDir, 'server.log'), serverLog)
}
