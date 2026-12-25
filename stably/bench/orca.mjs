#!/usr/bin/env node
// Measures Orca (https://github.com/stablyai/orca) itself, with made-up agents that never finish. Run it in a checkout of
// Orca after `pnpm build:electron-vite --mode e2e`:
//   node /path/to/orca.mjs --build stock= --build fork=/path/to/folder/with/electron [--rounds 3] [--duration 20]
//     [--worktrees 6] [--agents 2] [--scene sidebar] [--scene terminal] [--compositor-pid N] [--output results.json]
// A build without a path is the Electron that Orca depends on. One named `fork` is run with the feature off and on.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, release, tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const { values: args } = parseArgs({
  options: {
    build: { type: 'string', multiple: true },
    scene: { type: 'string', multiple: true, default: ['sidebar', 'terminal'] },
    rounds: { type: 'string', default: '3' },
    duration: { type: 'string', default: '20' },
    warmup: { type: 'string', default: '15' },
    worktrees: { type: 'string', default: '6' },
    agents: { type: 'string', default: '2' },
    'compositor-pid': { type: 'string' },
    screenshots: { type: 'string' },
    output: { type: 'string' }
  }
})
const require = createRequire(path.resolve('package.json'))
const { _electron: electron } = require('@stablyai/playwright-test')
const { countTraceEvents } = createRequire(import.meta.url)('./trace-events.js')
const fixture = path.resolve('config/scripts/performance/idle-cpu/idle-cpu-renderer-scale-fixture.mjs')
const { configureRendererScaleFixture } = await import(pathToFileURL(fixture))

const BRANCHES = ['fix-login-redirect', 'dark-mode-toggle', 'speed-up-search', 'csv-export', 'retry-uploads', 'cache-avatars', 'api-pagination']
const EXECUTABLES = { darwin: 'Electron.app/Contents/MacOS/Electron', win32: 'electron.exe' }
const temporary = realpathSync(tmpdir())
const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))
const round = (value) => Math.round(value * 100) / 100

function createRepository() {
  const root = mkdtempSync(path.join(temporary, 'orca-bench-'))
  const repository = path.join(root, 'storefront')
  mkdirSync(repository)
  const git = (...rest) => execFileSync('git', rest, { cwd: repository, stdio: 'pipe' })
  git('init', '-q')
  git('config', 'user.email', 'bench@test.local')
  git('config', 'user.name', 'Bench')
  writeFileSync(path.join(repository, 'README.md'), '# Storefront\n')
  git('add', '-A')
  git('commit', '-qm', 'Initial')
  for (let i = 0; i < Number(args.worktrees) - 1; i += 1) {
    const branch = BRANCHES[i] ?? `branch-${i}`
    git('worktree', 'add', '-q', path.join(root, branch), '-b', branch)
  }
  return { root, repository }
}

/** Adds the repository like Orca's own idle-cpu benchmark does. */
function addRepository(page, repository) {
  return page.evaluate(async (folder) => {
    const added = await window.api.repos.add({ path: folder })
    if ('error' in added) {
      return false
    }
    const store = window.__store
    await store.getState().fetchRepos({ runtimeEnvironmentId: null })
    const repo = store.getState().repos.find(({ id }) => id === added.repo.id)
    if (!repo) {
      return false
    }
    await store.getState().fetchWorktrees(repo.id, { requireAuthoritative: true })
    const detected = store.getState().detectedWorktreesByRepo[repo.id]?.worktrees ?? []
    const paths = detected.filter((worktree) => !worktree.selectedCheckout).map((worktree) => worktree.path)
    await store.getState().updateRepo(repo.id, {
      externalWorktreeVisibility: 'show',
      importedExternalWorktreePaths: paths,
      externalWorktreeInboxBaselinePaths: paths
    })
    await store.getState().fetchWorktrees(repo.id, { requireAuthoritative: true })
    return true
  }, repository)
}

/** Closes announcements, some of which have animations of their own. */
async function closeAnnouncements(page) {
  for (let quiet = 0; quiet < 6; ) {
    const closed = await page.evaluate(() => {
      const labelOf = (button) => (button.innerText || button.getAttribute('aria-label') || '').trim()
      const buttons = [...document.querySelectorAll('button')].filter(
        (button) =>
          button.checkVisibility() &&
          (/^(no thanks|got it|keep minimal|stay in terminal|skip|not now|dismiss|close)$/i.test(labelOf(button)) ||
            (/close|dismiss/i.test(button.getAttribute('aria-label') ?? '') &&
              button.closest('[role=dialog],[data-sonner-toast],[data-paints-over-native-views]')))
      )
      buttons.forEach((button) => button.click())
      return buttons.length
    })
    quiet = closed ? 0 : quiet + 1
    await sleep(0.7)
  }
}

/** CPU seconds used so far by whatever puts windows on the screen. */
function systemCompositorSeconds() {
  if (process.platform === 'linux' && args['compositor-pid']) {
    const fields = readFileSync(`/proc/${args['compositor-pid']}/stat`, 'utf8').split(') ')[1].split(' ')
    return (Number(fields[11]) + Number(fields[12])) / 100
  }
  if (process.platform === 'darwin') {
    const line = execFileSync('/bin/ps', ['-Aco', 'time=,command='], { encoding: 'utf8' })
      .split('\n')
      .find((entry) => entry.trim().endsWith(' WindowServer'))
    const [minutes, seconds] = line.trim().split(/\s+/)[0].split(':')
    return Number(minutes) * 60 + Number(seconds)
  }
  if (process.platform === 'win32') {
    const command = '(Get-Process dwm | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum'
    return Number(execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }))
  }
  return null
}

async function measureApp(app, page, userData) {
  const snapshot = async () => ({
    ...(await app.evaluate((electronModule) => ({
      at: performance.now(),
      processes: electronModule.app.getAppMetrics().map(({ type, pid, cpu }) => ({ type, pid, seconds: cpu.cumulativeCPUUsage ?? 0 }))
    }))),
    compositor: systemCompositorSeconds()
  })
  await snapshot()
  const start = await snapshot()
  await sleep(Number(args.duration))
  const end = await snapshot()
  const elapsed = (end.at - start.at) / 1000
  const cpu = { browser: 0, renderer: 0, gpu: 0, other: 0 }
  for (const { type, pid, seconds } of end.processes) {
    const before = start.processes.find((entry) => entry.pid === pid)?.seconds ?? 0
    cpu[{ Browser: 'browser', Tab: 'renderer', GPU: 'gpu' }[type] ?? 'other'] += ((seconds - before) / elapsed) * 100
  }
  if (start.compositor !== null) {
    cpu.compositor = ((end.compositor - start.compositor) / elapsed) * 100
  }

  const traced = 4
  const trace = await app.evaluate(
    async ({ contentTracing }, { file, seconds }) => {
      await contentTracing.startRecording({ included_categories: ['cc', 'viz', 'benchmark', 'cc,benchmark'], excluded_categories: ['*'] })
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
      return contentTracing.stopRecording(file)
    },
    { file: path.join(userData, 'trace'), seconds: traced }
  )
  const counts = countTraceEvents(trace)
  const framesOf = (type, event) =>
    end.processes.filter((entry) => entry.type === type).reduce((sum, { pid }) => sum + (counts.get(pid)?.get(event) ?? 0), 0) / traced
  return {
    cpu: Object.fromEntries(Object.entries(cpu).map(([role, value]) => [role, round(value)])),
    frames: {
      rendererFrames: framesOf('Tab', 'LayerTreeHostImpl::CalculateRenderPasses'),
      displayFrames: framesOf('GPU', 'Display::DrawAndSwap')
    }
  }
}

/** Orca's terminals outlive it. Their command line has the path of the profile. */
function stopProcessesOf(root) {
  try {
    if (process.platform === 'win32') {
      const mine = `$_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains('${root}')`
      const command = `Get-CimInstance Win32_Process | Where-Object { ${mine} } | ForEach-Object { taskkill /F /T /PID $_.ProcessId }`
      execFileSync('powershell', ['-NoProfile', '-Command', command], { stdio: 'pipe' })
    } else {
      execFileSync('pkill', ['-KILL', '-f', root])
    }
  } catch {
    // Nothing to stop
  }
}

/** Windows refuses for a moment after the last process has ended. */
async function removeFolder(folder) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      return rmSync(folder, { recursive: true, force: true })
    } catch {
      await sleep(0.5)
    }
  }
  console.error('Could not remove', folder)
}

async function run({ executableFolder, offload, scene, screenshot }) {
  const { root, repository } = createRepository()
  const userData = path.join(root, 'user-data')
  const home = path.join(userData, 'home')
  mkdirSync(home, { recursive: true })
  const profile = {
    settings: { telemetry: { optedIn: false, installId: '00000000-0000-4000-8000-000000000000', existedBeforeTelemetryRelease: false } },
    onboarding: { flowVersion: 2, closedAt: 1, outcome: 'completed', lastCompletedStep: 3 },
    ui: {
      contextualToursSeenIds: ['workspace-board', 'browser', 'tasks', 'automations', 'workspace-creation'],
      contextualToursAutoEligible: false,
      projectOrderManualDefaultNoticeDismissed: true
    }
  }
  writeFileSync(path.join(userData, 'orca-data.json'), JSON.stringify(profile))
  const env = {
    ...process.env,
    ...{ NODE_ENV: 'development', HOME: home, USERPROFILE: home },
    ...{ ORCA_E2E_USER_DATA_DIR: userData, ORCA_E2E_HOME_DIR: home, ORCA_E2E_HEADFUL: '1' },
    ...(offload === undefined ? {} : { ORCA_ANIMATION_OFFLOAD: offload ? '1' : '0' })
  }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'CODEX_HOME', 'ORCA_CODEX_HOME']) {
    delete env[name]
  }
  let app
  try {
    app = await electron.launch({
      ...(executableFolder ? { executablePath: path.join(executableFolder, EXECUTABLES[process.platform] ?? 'electron') } : {}),
      ...{ args: [path.resolve('out/main/index.js')], env, timeout: 120_000 }
    })
    const page = await app.firstWindow({ timeout: 120_000 })
    const patience = { polling: 200, timeout: 90_000 }
    await page.waitForFunction(() => window.__store?.getState().workspaceSessionReady === true, null, patience)
    // Orca may still be starting.
    let added = false
    for (let attempt = 0; attempt < 5 && !added; attempt += 1) {
      added = await addRepository(page, repository)
      await sleep(added ? 0 : 1.5)
    }
    const worktrees = Number(args.worktrees)
    await page.waitForFunction((count) => Object.values(window.__store.getState().worktreesByRepo).flat().length === count, worktrees, patience)
    await configureRendererScaleFixture(page, { worktrees, agentsPerWorktree: Number(args.agents), lineageDepth: 0 }, repository)
    await sleep(6)
    await closeAnnouncements(page)
    if (scene === 'terminal') {
      await page.getByText(BRANCHES[1], { exact: true }).first().click({ timeout: 8000 })
      await page.locator('.xterm').first().waitFor({ timeout: 30_000 })
    }
    await sleep(Number(args.warmup))
    await closeAnnouncements(page)
    await sleep(4)
    const result = await measureApp(app, page, userData)
    if (screenshot) {
      const png = await app.evaluate(async ({ BrowserWindow }) =>
        (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')
      )
      writeFileSync(screenshot, Buffer.from(png, 'base64'))
    }
    const state = await page.evaluate(() => ({
      offload: document.documentElement.hasAttribute('data-animation-offload'),
      visible: document.visibilityState === 'visible',
      animations: document.getAnimations().filter(({ playState }) => playState === 'running').length
    }))
    return { ...result, ...state }
  } catch (error) {
    return { error: String(error?.stack ?? error).slice(0, 600) }
  } finally {
    if (app) {
      const { pid } = app.process()
      await Promise.race([app.close().catch(() => {}), sleep(10)])
      try {
        process.kill(pid, 'SIGKILL')
      } catch {}
    }
    stopProcessesOf(root)
    await removeFolder(root)
  }
}

const variants = args.build.flatMap((entry) => {
  const [name, folder] = entry.split(/=(.*)/s)
  const executableFolder = folder || undefined
  return name === 'fork'
    ? [false, true].map((offload) => ({ name: `fork, ${offload ? 'on' : 'off'}`, executableFolder, offload }))
    : [{ name, executableFolder }]
})
const results = {}
for (let index = 0; index < Number(args.rounds); index += 1) {
  for (const scene of args.scene) {
    for (const variant of index % 2 ? variants.toReversed() : variants) {
      const screenshot = index === 0 && args.screenshots ? path.join(args.screenshots, `${scene}-${variant.name.replace(', ', '-')}.png`) : undefined
      let result = await run({ ...variant, scene, screenshot })
      if (result.error) {
        console.error('Trying again:', result.error)
        result = await run({ ...variant, scene, screenshot })
      }
      ;((results[scene] ??= {})[variant.name] ??= []).push(result)
      console.error(index + 1, scene, variant.name, JSON.stringify(result))
    }
  }
}

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const rows = Object.entries(results).flatMap(([scene, byVariant]) =>
  Object.entries(byVariant).map(([variant, runs]) => {
    const good = runs.filter((entry) => !entry.error)
    if (good.length === 0) {
      return { scene, variant, error: runs[0].error }
    }
    const row = { scene, variant, runs: good.length }
    for (const role of Object.keys(good[0].cpu)) {
      row[role] = median(good.map(({ cpu }) => cpu[role]))
    }
    row.drawing = round(median(good.map(({ cpu }) => cpu.renderer + cpu.gpu + (cpu.compositor ?? 0))))
    row.rendererFrames = median(good.map(({ frames }) => frames.rendererFrames))
    row.displayFrames = median(good.map(({ frames }) => frames.displayFrames))
    return row
  })
)
console.table(rows)
if (args.output) {
  const system = { platform: process.platform, release: release(), arch: process.arch, cpu: cpus()[0]?.model, cores: cpus().length }
  writeFileSync(args.output, JSON.stringify({ date: new Date().toISOString(), system, options: args, rows, results }, null, 2))
}
process.exit(0)
