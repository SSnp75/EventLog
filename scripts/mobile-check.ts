// Headless browser check of the main routes at phone, tablet and desktop widths.
// Needs APP_BASE_URL (port 3000), DATABASE_URL, and a built app (npm run build).
// Usage: npm run check:browser -- --report <absolute path> [--report-only] [--channel chrome|msedge]
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core'
import { getSql } from '@/db/client'
import { hashPassword } from '@/lib/auth/passwords'
import { insertUser } from '@/lib/auth/users-store'

const PORT = 3000
const TOUCH_MAX_WIDTH = 768
const MIN_TARGET_PX = 44
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']

const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
]

type Role = 'anonymous' | 'user' | 'admin'

// {slug} is replaced with the event created during the run.
const ROUTES: { path: string; role: Role }[] = [
  { path: '/', role: 'anonymous' },
  { path: '/events/{slug}', role: 'user' },
  { path: '/for-you', role: 'user' },
  { path: '/events/new', role: 'user' },
  { path: '/login', role: 'anonymous' },
  { path: '/signup', role: 'anonymous' },
  { path: '/privacy', role: 'anonymous' },
  { path: '/cookies', role: 'anonymous' },
  { path: '/offline', role: 'anonymous' },
  { path: '/settings/interests', role: 'user' },
  { path: '/settings/location', role: 'user' },
  { path: '/admin/events', role: 'admin' },
]

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>
type Target = { selector: string; width: number; height: number }
type AxeViolation = { id: string; impact: string }

type Row = {
  route: string
  width: number
  height: number
  touch: boolean
  status: number | null
  scrollWidth: number
  consoleErrors: string[]
  viewportMeta: string | null
  coarse: boolean
  targetTotal: number
  smallTargets: Target[]
  axeTotal: number
  axeSerious: AxeViolation[]
  gates: string[]
  details: string[]
}

function parseArgs(argv: string[]): { report: string; reportOnly: boolean; channel: 'chrome' | 'msedge' } {
  let report: string | undefined
  let reportOnly = false
  let channel: 'chrome' | 'msedge' = 'chrome'
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--report') {
      report = argv[index + 1]
      index += 1
    } else if (arg === '--report-only') {
      reportOnly = true
    } else if (arg === '--channel') {
      const value = argv[index + 1]
      if (value !== 'chrome' && value !== 'msedge') {
        throw new Error('--channel must be chrome or msedge.')
      }
      channel = value
      index += 1
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  if (!report || !path.isAbsolute(report)) {
    throw new Error('Pass --report with an absolute path.')
  }
  return { report, reportOnly, channel }
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} must be set in the process environment.`)
  }
  return value
}

// Keeps connection strings out of error text. Nothing else in the output is secret.
function redact(text: string): string {
  const databaseUrl = process.env.DATABASE_URL
  const scrubbed = databaseUrl ? text.split(databaseUrl).join('[redacted]') : text
  return scrubbed.replace(/postgres(?:ql)?:\/\/\S+/g, '[redacted]')
}

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

type ServerProcess = { child: ChildProcess; output: { text: string } }

// npm run start serves the built app. The admin email goes in ADMIN_EMAILS for this process only.
function startServer(adminEmail: string): ServerProcess {
  const child = spawn('npm run start', {
    shell: true,
    cwd: process.cwd(),
    env: { ...process.env, ADMIN_EMAILS: adminEmail },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  })
  const output = { text: '' }
  const keep = (chunk: Buffer) => {
    output.text = (output.text + chunk.toString()).slice(-4000)
  }
  child.stdout?.on('data', keep)
  child.stderr?.on('data', keep)
  return { child, output }
}

async function waitForServer(baseUrl: string, server: ServerProcess): Promise<void> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(`npm run start exited with code ${server.child.exitCode}. Last output:\n${redact(server.output.text)}`)
    }
    try {
      await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(3000) })
      return
    } catch {
      await sleep(500)
    }
  }
  throw new Error(`The app did not answer at ${baseUrl} within 60 seconds.`)
}

function stopServer(server: ServerProcess | undefined): void {
  const pid = server?.child.pid
  if (pid === undefined || server?.child.exitCode !== null) {
    return
  }
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    process.kill(-pid, 'SIGTERM')
  }
}

function tomorrowAt7pm(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T19:00`
}

async function waitForRedirectHome(page: Page, formPath: string): Promise<void> {
  try {
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 })
  } catch {
    const alerts = await page.locator('[role="alert"]').allTextContents()
    throw new Error(`The form at ${formPath} did not redirect home. Alert: ${alerts.join(' ') || 'none'}`)
  }
}

async function signUp(browser: Browser, baseUrl: string, email: string, password: string): Promise<StorageState> {
  const context = await browser.newContext()
  context.setDefaultTimeout(30_000)
  try {
    const page = await context.newPage()
    await page.goto(`${baseUrl}/signup`)
    await page.getByLabel('Display name').fill('Mobile check user')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await waitForRedirectHome(page, '/signup')
    return await context.storageState()
  } finally {
    await context.close()
  }
}

async function logIn(browser: Browser, baseUrl: string, email: string, password: string): Promise<StorageState> {
  const context = await browser.newContext()
  context.setDefaultTimeout(30_000)
  try {
    const page = await context.newPage()
    await page.goto(`${baseUrl}/login`)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: 'Log in' }).click()
    await waitForRedirectHome(page, '/login')
    return await context.storageState()
  } finally {
    await context.close()
  }
}

// Creates one event as the signed-in user and returns its slug from the redirect URL.
async function createEvent(browser: Browser, baseUrl: string, state: StorageState, runId: string): Promise<string> {
  const context = await browser.newContext({ storageState: state })
  context.setDefaultTimeout(30_000)
  try {
    const page = await context.newPage()
    await page.goto(`${baseUrl}/events/new`)
    await page.getByLabel('Title').fill(`Mobile check event ${runId}`)
    const category = page.locator('select[name="category"]')
    const categoryValue = await category
      .locator('option')
      .evaluateAll((options) =>
        (options as HTMLOptionElement[]).map((option) => option.value).find((value) => value !== ''),
      )
    if (!categoryValue) {
      throw new Error('The category list has no choices.')
    }
    await category.selectOption(categoryValue)
    await page.locator('input[name="startsAt"]').fill(tomorrowAt7pm())
    await page.getByRole('button', { name: 'Publish event' }).click()
    try {
      await page.waitForURL((url) => /^\/events\/[^/]+$/.test(url.pathname) && url.pathname !== '/events/new', {
        timeout: 30_000,
      })
    } catch {
      const alerts = await page.locator('[role="alert"]').allTextContents()
      throw new Error(`The event form did not redirect to the event page. Alert: ${alerts.join(' ') || 'none'}`)
    }
    return new URL(page.url()).pathname.split('/')[2]
  } finally {
    await context.close()
  }
}

// Collects every visible element that a finger or pointer would use, and the ones under 44x44 CSS px.
// A label that wraps a checkbox or radio is measured as one target, using the label box.
function measurePage(): {
  scrollWidth: number
  viewportMeta: string | null
  coarse: boolean
  targetTotal: number
  small: Target[]
} {
  const selector = [
    'a[href]',
    'button',
    'select',
    'textarea',
    'input:not([type=hidden]):not([type=checkbox]):not([type=radio])',
    'summary',
    'label:has(input[type=checkbox])',
    'label:has(input[type=radio])',
  ].join(',')
  let targetTotal = 0
  const small: { selector: string; width: number; height: number }[] = []
  for (const element of Array.from(document.querySelectorAll(selector))) {
    const rect = element.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) {
      continue
    }
    if (getComputedStyle(element).visibility === 'hidden') {
      continue
    }
    targetTotal += 1
    if (rect.width < 44 || rect.height < 44) {
      const id = element.id ? `#${element.id}` : ''
      const name = element.getAttribute('name')
      const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)
      small.push({
        selector: `${element.tagName.toLowerCase()}${id}${name ? `[name=${name}]` : ''}${text ? ` "${text}"` : ''}`,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      })
    }
  }
  const meta = document.querySelector('meta[name="viewport"]')
  return {
    scrollWidth: document.documentElement.scrollWidth,
    viewportMeta: meta ? meta.getAttribute('content') : null,
    coarse: window.matchMedia('(pointer: coarse)').matches,
    targetTotal,
    small,
  }
}

type AxeGlobal = {
  run: (
    context: Document,
    options: object,
  ) => Promise<{ violations: { id: string; impact?: string | null }[] }>
}

async function checkRow(
  browser: Browser,
  baseUrl: string,
  axeSource: string,
  route: string,
  role: Role,
  states: Record<Role, StorageState | undefined>,
  viewport: { width: number; height: number },
): Promise<Row> {
  const touch = viewport.width <= TOUCH_MAX_WIDTH
  const context = await browser.newContext({
    viewport,
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: touch ? 2 : 1,
    storageState: states[role],
  })
  context.setDefaultTimeout(30_000)
  try {
    const page = await context.newPage()
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text())
      }
    })
    page.on('pageerror', (error) => {
      consoleErrors.push(`pageerror: ${error.message}`)
    })
    const response = await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle', timeout: 60_000 })
    const measured = await page.evaluate(measurePage)
    // Evaluated as a string so the page's Content-Security-Policy does not block axe.
    await page.evaluate(`${axeSource}\n;0`)
    const axeViolations = await page.evaluate(async (tags: string[]) => {
      const axe = (window as unknown as { axe: AxeGlobal }).axe
      const result = await axe.run(document, { runOnly: { type: 'tag', values: tags } })
      return result.violations.map((violation) => ({ id: violation.id, impact: violation.impact ?? '' }))
    }, AXE_TAGS)
    const axeSerious = axeViolations.filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')
    const status = response?.status() ?? null

    const gates: string[] = []
    const details: string[] = []
    if (measured.scrollWidth > viewport.width) {
      gates.push('overflow')
      details.push(`overflow: document scrollWidth ${measured.scrollWidth} is wider than the viewport ${viewport.width}`)
    }
    if (consoleErrors.length > 0) {
      gates.push('console')
      const text = consoleErrors.map((entry) => entry.replace(/\s+/g, ' ').slice(0, 300)).join(' | ')
      details.push(`console: ${consoleErrors.length} error(s): ${text}`)
    }
    const metaOk = measured.viewportMeta !== null && /width\s*=\s*device-width/i.test(measured.viewportMeta)
    if (!metaOk) {
      gates.push('viewport-meta')
      details.push(`viewport-meta: ${measured.viewportMeta ?? 'missing'}`)
    }
    if (axeSerious.length > 0) {
      gates.push('axe')
      const ids = axeSerious.slice(0, 3).map((violation) => `${violation.id} (${violation.impact})`)
      details.push(`axe: ${axeSerious.length} critical or serious: ${ids.join(', ')}`)
    }
    if (touch) {
      if (!measured.coarse) {
        gates.push('touch')
        details.push('touch: pointer is not coarse on a touch viewport')
      }
      if (measured.small.length > 0) {
        gates.push('touch')
        const first = measured.small
          .slice(0, 3)
          .map((target) => `${target.selector} ${target.width}x${target.height}`)
          .join('; ')
        details.push(`touch: ${measured.small.length} target(s) under ${MIN_TARGET_PX}x${MIN_TARGET_PX}: ${first}`)
      }
    }
    if (status !== null && status >= 400) {
      gates.push('http')
      details.push(`http: status ${status}`)
    }

    return {
      route,
      width: viewport.width,
      height: viewport.height,
      touch,
      status,
      scrollWidth: measured.scrollWidth,
      consoleErrors,
      viewportMeta: measured.viewportMeta,
      coarse: measured.coarse,
      targetTotal: measured.targetTotal,
      smallTargets: measured.small,
      axeTotal: axeViolations.length,
      axeSerious,
      gates: [...new Set(gates)],
      details,
    }
  } finally {
    await context.close()
  }
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s+/g, ' ')
}

function renderReport(args: {
  rows: Row[]
  generatedAt: string
  commit: string
  baseUrl: string
  browserVersion: string
  channel: string
  axeVersion: string
  adminEmail: string
  pwaResults: PwaResult[]
}): string {
  const failing = args.rows.filter((row) => row.gates.length > 0).length
  const pwaFailing = args.pwaResults.filter((result) => !result.ok).length
  const lines: string[] = [
    '# Mobile check report',
    '',
    `- Generated (UTC): ${args.generatedAt}`,
    `- Git commit: ${args.commit}`,
    `- Base URL: ${args.baseUrl}`,
    `- Browser: ${args.channel} channel, Chromium ${args.browserVersion}`,
    `- axe-core: ${args.axeVersion} (tags ${AXE_TAGS.join(', ')})`,
    `- Admin account: ${args.adminEmail}`,
    `- Rows: ${args.rows.length}, failing: ${failing}. PWA checks: ${args.pwaResults.length}, failing: ${pwaFailing}.`,
    '- Gates: overflow (document scrollWidth above the viewport width), console (any error or page error), viewport-meta (width=device-width missing), axe (critical or serious), touch (target under 44x44 or fine pointer, touch viewports 768 wide and under), http (status 400 or more).',
    '- Label targets: a label wrapping a checkbox or radio is measured by the label box.',
    '- Not tested: real devices (iPhone, iPad, Android phones and tablets), Firefox, Safari.',
    '',
    '| Route | Viewport | Overflow (scrollWidth/width) | Console errors | Viewport meta | Axe critical/serious (total) | Small targets | Result |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const row of args.rows) {
    const meta = row.viewportMeta === null ? 'missing' : /width\s*=\s*device-width/i.test(row.viewportMeta) ? 'ok' : 'no device-width'
    const small = row.touch
      ? `${row.smallTargets.length}/${row.targetTotal}${row.coarse ? '' : ' (fine pointer)'}`
      : 'n/a'
    const result = row.gates.length === 0 ? 'PASS' : `FAIL (${row.gates.join(', ')})`
    lines.push(
      `| ${cell(row.route)} | ${row.width}x${row.height} | ${row.scrollWidth}/${row.width} | ${row.consoleErrors.length} | ${cell(meta)} | ${row.axeSerious.length} (${row.axeTotal}) | ${small} | ${result} |`,
    )
  }
  const failingRows = args.rows.filter((row) => row.details.length > 0)
  if (failingRows.length > 0) {
    lines.push('', '## Failing details', '')
    for (const row of failingRows) {
      for (const detail of row.details) {
        lines.push(`- ${row.route} ${row.width}x${row.height} ${detail}`)
      }
    }
  }
  lines.push('', '## PWA checks', '', '| Check | Result | Detail |', '| --- | --- | --- |')
  for (const result of args.pwaResults) {
    lines.push(`| ${cell(result.name)} | ${result.ok ? 'PASS' : 'FAIL'} | ${cell(result.detail)} |`)
  }
  return `${lines.join('\n')}\n`
}

type PwaResult = { name: string; ok: boolean; detail: string }

async function runPwaCheck(name: string, check: () => Promise<string>): Promise<PwaResult> {
  try {
    return { name, ok: true, detail: await check() }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { name, ok: false, detail: redact(message).replace(/\s+/g, ' ').slice(0, 300) }
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    sleep(ms).then(() => {
      throw new Error(message)
    }),
  ])
}

// Installability and offline checks against the production build. Each result is reported separately.
async function checkPwa(browser: Browser, baseUrl: string): Promise<PwaResult[]> {
  const results: PwaResult[] = []

  results.push(
    await runPwaCheck('manifest', async () => {
      const response = await fetch(`${baseUrl}/manifest.webmanifest`, { signal: AbortSignal.timeout(10_000) })
      if (response.status !== 200) {
        throw new Error(`status ${response.status}`)
      }
      const data = (await response.json()) as {
        name?: string
        start_url?: string
        scope?: string
        display?: string
        icons?: { sizes?: string; purpose?: string }[]
      }
      const icons = data.icons ?? []
      const hasIcon = (sizes: string, purpose: string) =>
        icons.some((icon) => icon.sizes === sizes && icon.purpose === purpose)
      const problems: string[] = []
      if (data.name !== 'EventLog') problems.push('name is not EventLog')
      if (data.start_url !== '/') problems.push('start_url is not /')
      if (data.scope !== '/') problems.push('scope is not /')
      if (data.display !== 'standalone') problems.push('display is not standalone')
      if (!hasIcon('512x512', 'maskable')) problems.push('no 512x512 maskable icon')
      if (!hasIcon('192x192', 'any')) problems.push('no 192x192 any icon')
      if (!hasIcon('512x512', 'any')) problems.push('no 512x512 any icon')
      if (problems.length > 0) {
        throw new Error(problems.join('; '))
      }
      return 'name, start_url, scope, display, and icons (192, 512, maskable 512) match'
    }),
  )

  results.push(
    await runPwaCheck('head-tags', async () => {
      const context = await browser.newContext()
      try {
        const page = await context.newPage()
        await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 60_000 })
        const required: [string, string][] = [
          ['manifest link', 'link[rel="manifest"]'],
          ['apple-mobile-web-app-capable yes', 'meta[name="apple-mobile-web-app-capable"][content="yes"]'],
          ['apple-touch-icon link', 'link[rel="apple-touch-icon"]'],
          ['theme-color meta', 'meta[name="theme-color"]'],
        ]
        const missing: string[] = []
        for (const [label, selector] of required) {
          if ((await page.locator(selector).count()) === 0) missing.push(label)
        }
        if (missing.length > 0) {
          throw new Error(`missing: ${missing.join(', ')}`)
        }
        return 'manifest link, apple-mobile-web-app-capable, apple-touch-icon, and theme-color are present'
      } finally {
        await context.close()
      }
    }),
  )

  results.push(
    await runPwaCheck('sw-script', async () => {
      const response = await fetch(`${baseUrl}/sw.js`, { signal: AbortSignal.timeout(10_000) })
      if (response.status !== 200) {
        throw new Error(`status ${response.status}`)
      }
      const type = response.headers.get('content-type') ?? ''
      if (!type.includes('javascript')) {
        throw new Error(`content-type is ${type || 'missing'}`)
      }
      return `200 ${type}`
    }),
  )

  // One context is shared by the registration and offline checks, so the offline check uses the registered worker.
  const swContext = await browser.newContext()
  swContext.setDefaultTimeout(30_000)
  try {
    results.push(
      await runPwaCheck('registration', async () => {
        const page = await swContext.newPage()
        await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 60_000 })
        await withTimeout(
          page.evaluate(() => navigator.serviceWorker.ready.then(() => true)),
          30_000,
          'The service worker did not become ready within 30 seconds.',
        )
        await page.reload({ waitUntil: 'load', timeout: 60_000 })
        const controlled = await page.evaluate(() => navigator.serviceWorker.controller !== null)
        await page.close()
        if (!controlled) {
          throw new Error('The page is not controlled by a service worker after reload.')
        }
        return 'service worker is ready and controls the page after reload'
      }),
    )

    results.push(
      await runPwaCheck('offline', async () => {
        const page = await swContext.newPage()
        try {
          await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 60_000 })
          await swContext.setOffline(true)
          const home = await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 60_000 })
          if (home?.status() !== 200) {
            throw new Error(`offline home status ${home?.status() ?? 'none'}`)
          }
          await page.getByRole('heading', { name: 'Upcoming events near' }).waitFor({ state: 'visible' })
          await page.goto(`${baseUrl}/signup`, { waitUntil: 'load', timeout: 60_000 })
          await page.getByRole('heading', { name: 'You are offline' }).waitFor({ state: 'visible' })
          const retry = page.getByRole('link', { name: 'Try again' })
          await retry.waitFor({ state: 'visible' })
          const href = await retry.getAttribute('href')
          if (href !== '/') {
            throw new Error(`Try again href is ${href ?? 'missing'}`)
          }
          return 'cached home page opens offline; /signup shows the offline page with a Try again link to /'
        } finally {
          await swContext.setOffline(false)
          await page.close()
        }
      }),
    )
  } finally {
    await swContext.close()
  }

  results.push(
    await runPwaCheck('install-button', async () => {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      })
      context.setDefaultTimeout(30_000)
      try {
        const page = await context.newPage()
        await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60_000 })
        await page.evaluate(() => {
          const w = window as unknown as { __promptCalled?: boolean }
          const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
            prompt: () => Promise<void>
            userChoice: Promise<{ outcome: string; platform: string }>
          }
          event.prompt = () => {
            w.__promptCalled = true
            return Promise.resolve()
          }
          event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' })
          window.dispatchEvent(event)
        })
        const button = page.getByRole('button', { name: 'Install app' })
        await button.waitFor({ state: 'visible' })
        await button.click()
        const called = await page.evaluate(() => (window as unknown as { __promptCalled?: boolean }).__promptCalled === true)
        await button.waitFor({ state: 'hidden' })
        if (!called) {
          throw new Error('Clicking Install app did not call the captured prompt.')
        }
        return 'Install app button shows when the prompt is held, calls prompt(), and hides'
      } finally {
        await context.close()
      }
    }),
  )

  results.push(
    await runPwaCheck('ios-hint', async () => {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      })
      context.setDefaultTimeout(30_000)
      try {
        const page = await context.newPage()
        await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60_000 })
        const hint = page.getByText('Tap Share, then Add to Home Screen.')
        await hint.waitFor({ state: 'visible' })
        await page.getByRole('button', { name: 'Dismiss install hint' }).click()
        await page.reload({ waitUntil: 'networkidle', timeout: 60_000 })
        await hint.waitFor({ state: 'hidden' })
        return 'iOS Safari hint shows, can be dismissed, and stays hidden after reload'
      } finally {
        await context.close()
      }
    }),
  )

  return results
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2))
  const baseUrl = requireEnv('APP_BASE_URL').replace(/\/+$/, '')
  requireEnv('DATABASE_URL')
  if (new URL(baseUrl).port !== String(PORT)) {
    throw new Error(`APP_BASE_URL must use port ${PORT}, where npm run start listens.`)
  }
  if (await portInUse(PORT)) {
    throw new Error(`Port ${PORT} is already in use. Stop the server on that port and run again.`)
  }

  const runId = Date.now().toString(36)
  const adminEmail = `mobile-check-admin-${runId}@example.test`
  const userEmail = `mobile-check-user-${runId}@example.test`
  // Held in memory only. Never printed or written.
  const adminPassword = randomBytes(24).toString('base64url')
  const userPassword = randomBytes(24).toString('base64url')

  const axeEntry = createRequire(import.meta.url).resolve('axe-core')
  const axeDir = path.dirname(axeEntry)
  const axeSource = readFileSync(path.join(axeDir, 'axe.min.js'), 'utf8')
  const axeVersion = (JSON.parse(readFileSync(path.join(axeDir, 'package.json'), 'utf8')) as { version: string }).version

  let server: ServerProcess | undefined
  let browser: Browser | undefined
  try {
    await insertUser({
      email: adminEmail,
      passwordHash: await hashPassword(adminPassword),
      displayName: 'Mobile check admin',
    })
    server = startServer(adminEmail)
    await waitForServer(baseUrl, server)

    browser = await chromium.launch({ channel: options.channel, headless: true })
    const userState = await signUp(browser, baseUrl, userEmail, userPassword)
    const adminState = await logIn(browser, baseUrl, adminEmail, adminPassword)
    const slug = await createEvent(browser, baseUrl, userState, runId)
    const states: Record<Role, StorageState | undefined> = {
      anonymous: undefined,
      user: userState,
      admin: adminState,
    }

    const rows: Row[] = []
    for (const route of ROUTES) {
      const routePath = route.path.replace('{slug}', slug)
      for (const viewport of VIEWPORTS) {
        const row = await checkRow(browser, baseUrl, axeSource, routePath, route.role, states, viewport)
        rows.push(row)
        console.log(`${routePath} ${viewport.width}x${viewport.height}: ${row.gates.length === 0 ? 'PASS' : `FAIL (${row.gates.join(', ')})`}`)
      }
    }

    const pwaResults = await checkPwa(browser, baseUrl)
    for (const result of pwaResults) {
      console.log(`PWA ${result.name}: ${result.ok ? 'PASS' : `FAIL (${result.detail})`}`)
    }

    const report = renderReport({
      rows,
      generatedAt: new Date().toISOString(),
      commit: spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: process.cwd(), encoding: 'utf8' }).stdout.trim(),
      baseUrl,
      browserVersion: browser.version(),
      channel: options.channel,
      axeVersion,
      adminEmail,
      pwaResults,
    })
    mkdirSync(path.dirname(options.report), { recursive: true })
    writeFileSync(options.report, report, 'utf8')
    const failing = rows.filter((row) => row.gates.length > 0).length
    const pwaFailing = pwaResults.filter((result) => !result.ok).length
    console.log(`Wrote ${rows.length} rows and ${pwaResults.length} PWA checks to ${options.report}. Failing rows: ${failing}. Failing PWA checks: ${pwaFailing}.`)
    return failing + pwaFailing > 0 && !options.reportOnly ? 1 : 0
  } finally {
    await browser?.close()
    stopServer(server)
    await getSql().end()
  }
}

main().then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(redact(message))
    process.exitCode = 1
  },
)
