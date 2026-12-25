// Runs one scenario and reports the CPU time it took as JSON. Started by run.mjs.
const { app, BrowserWindow, contentTracing, screen } = require('electron')
const { execFileSync } = require('node:child_process')
const { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { countTraceEvents } = require('./trace-events')

const options = JSON.parse(process.env.BENCH_OPTIONS)
const sleep = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

const features = [...(options.features ?? [])]
if (options.offload) {
  features.push('CompositorAnimationOffload')
}
if (features.length > 0) {
  app.commandLine.appendSwitch('enable-features', features.join(','))
}
const userData = mkdtempSync(path.join(tmpdir(), 'offload-bench-'))
app.setPath('userData', userData)
app.dock?.hide()

/** CPU seconds used so far by whatever puts windows on the screen. */
function systemCompositorSeconds() {
  try {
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
    if (options.compositorPid) {
      const fields = readFileSync(`/proc/${options.compositorPid}/stat`, 'utf8').split(') ')[1].split(' ')
      return (Number(fields[11]) + Number(fields[12])) / 100
    }
  } catch {}
  return null
}

function snapshot() {
  const seconds = { browser: 0, renderer: 0, gpu: 0, other: 0 }
  let wakeups = 0
  for (const { type, cpu } of app.getAppMetrics()) {
    const role = { Browser: 'browser', Tab: 'renderer', GPU: 'gpu' }[type] ?? 'other'
    seconds[role] += cpu.cumulativeCPUUsage ?? 0
    wakeups += cpu.idleWakeupsPerSecond
  }
  return { at: performance.now(), seconds, compositor: systemCompositorSeconds(), wakeups }
}

/** Frames per second that each stage produced. Traced separately, as tracing itself costs CPU time. */
async function countFrames(seconds) {
  await contentTracing.startRecording({ included_categories: ['cc', 'viz', 'benchmark', 'cc,benchmark'], excluded_categories: ['*'] })
  await sleep(seconds)
  const file = await contentTracing.stopRecording(path.join(userData, 'trace.json'))
  if (options.traceOutput) {
    copyFileSync(file, options.traceOutput)
  }
  const counts = countTraceEvents(file)
  const count = (name, type) => {
    const pids = app.getAppMetrics().filter((metric) => metric.type === type).map((metric) => metric.pid)
    const total = pids.reduce((sum, pid) => sum + (counts.get(pid)?.get(name) ?? 0), 0)
    return Math.round((total / seconds) * 10) / 10
  }
  return {
    rendererMainFrames: count('LayerTreeHost::DoUpdateLayers', 'Tab'),
    rendererFrames: count('LayerTreeHostImpl::CalculateRenderPasses', 'Tab'),
    displayFrames: count('Display::DrawAndSwap', 'GPU')
  }
}

async function run() {
  const { workArea } = screen.getPrimaryDisplay()
  const window = new BrowserWindow({
    ...{ width: Math.min(1000, workArea.width), height: Math.min(700, workArea.height) },
    ...{ x: workArea.x, y: workArea.y },
    show: false,
    frame: false,
    focusable: false,
    alwaysOnTop: true,
    backgroundColor: '#101216'
  })
  window.setIgnoreMouseEvents(true)
  if (options.scenario.endsWith('.html')) {
    await window.loadFile(options.scenario)
  } else {
    await window.loadFile(path.join(__dirname, 'scenarios.html'), {
      query: { scenario: options.scenario, ...(options.offload ? { offload: '1' } : {}) }
    })
  }
  window.showInactive()
  await sleep(options.warmup)

  snapshot()
  const start = snapshot()
  await sleep(options.duration)
  const end = snapshot()
  const elapsed = (end.at - start.at) / 1000
  const percent = (before, after) => Math.round(((after - before) / elapsed) * 10000) / 100

  const cpu = {}
  for (const role of Object.keys(start.seconds)) {
    cpu[role] = percent(start.seconds[role], end.seconds[role])
  }
  if (start.compositor !== null && end.compositor !== null) {
    cpu.compositor = percent(start.compositor, end.compositor)
  }
  const frames = options.trace ? await countFrames(options.trace) : undefined
  return {
    electron: process.versions.electron,
    supported: process.versions.compositorAnimationOffload === '1',
    gpu: app.getGPUFeatureStatus().gpu_compositing,
    refreshRate: screen.getPrimaryDisplay().displayFrequency,
    visible: window.isVisible(),
    cpu,
    wakeups: Math.round(end.wakeups),
    frames
  }
}

app.whenReady()
  .then(run)
  .then(
    (result) => writeFileSync(options.output, JSON.stringify(result)),
    (error) =>
      writeFileSync(options.output, JSON.stringify({ error: String(error?.stack ?? error) }))
  )
  .finally(() => {
    app.on('quit', () => {
      try {
        rmSync(userData, { recursive: true, force: true })
      } catch {
        // Windows still has some of these files open. Throwing would open a dialog that nobody closes.
      }
    })
    app.quit()
  })
app.on('window-all-closed', () => {})
