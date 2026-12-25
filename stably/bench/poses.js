// Checks that replayed animations look right: captures the window while they run, then again with all of them paused at
// that very time, and compares where the marks are. POSES_OPTIONS: { offload, extra, only, samples, output, screenshots }
const { app, BrowserWindow, nativeImage, screen } = require('electron')
const { execFileSync, spawn } = require('node:child_process')
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { createInterface } = require('node:readline')

const options = { offload: true, samples: 6, ...JSON.parse(process.env.POSES_OPTIONS ?? '{}') }
if (options.offload) {
  app.commandLine.appendSwitch('enable-features', 'CompositorAnimationOffload')
}
const userData = mkdtempSync(path.join(tmpdir(), 'offload-poses-'))
app.setPath('userData', userData)
app.dock?.hide()

/** On macOS only a real screenshot shows what Core Animation makes of it. */
async function startScreenshots(window) {
  const helper = path.join(userData, 'capture')
  execFileSync('/usr/bin/swiftc', ['-parse-as-library', '-O', path.join(__dirname, 'capture.swift'), '-o', helper])
  const { stdin, stdout } = spawn(helper, [window.getMediaSourceId().split(':')[1]], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = createInterface({ input: stdout })[Symbol.asyncIterator]()
  await lines.next()
  return async () => {
    const file = path.join(userData, 'window.bgra')
    stdin.write(`${file}\n`)
    const [width, height, time] = (await lines.next()).value.split(' ').map(Number)
    return { bitmap: readFileSync(file), width, height, time }
  }
}

/** Where the red in a cell is, and how much of it. */
function measure({ bitmap, width }, cell, scale) {
  let mass = 0
  let sumX = 0
  let sumY = 0
  const size = cell.size * scale
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = ((cell.y * scale + y) * width + cell.x * scale + x) * 4
      const red = Math.max(0, bitmap[i + 2] - Math.max(bitmap[i], bitmap[i + 1]) - 24)
      mass += red
      sumX += red * x
      sumY += red * y
    }
  }
  const area = mass / 231 / scale / scale
  return { area, x: sumX / mass / scale, y: sumY / mass / scale }
}

async function run() {
  const { workArea, scaleFactor } = screen.getPrimaryDisplay()
  const window = new BrowserWindow({
    ...{ x: workArea.x, y: workArea.y, width: 800, height: 480, useContentSize: true },
    ...{ show: false, frame: false, focusable: false, alwaysOnTop: true, hasShadow: false, roundedCorners: false },
    backgroundColor: '#ffffff'
  })
  window.setIgnoreMouseEvents(true)
  const page = (code) => window.webContents.executeJavaScript(code)
  await window.loadFile(path.join(__dirname, 'poses.html'), {
    query: { extra: String(options.extra ?? 0), ...(options.only ? { only: options.only } : {}) }
  })
  window.showInactive()
  await new Promise((resolve) => setTimeout(resolve, 1500))

  let slowest = 0
  const screenshot = options.screenshots ? await startScreenshots(window) : undefined
  const timeOrigin = await page('performance.timeOrigin')
  /** The window's pixels, and when they were shown in terms of the page's `performance.now()`. */
  const capture = async () => {
    if (screenshot) {
      const { time, ...image } = await screenshot()
      return { ...image, time: time - timeOrigin }
    }
    for (let attempt = 1; ; attempt += 1) {
      const before = await page('performance.now()')
      const image = await window.webContents.capturePage()
      const after = await page('performance.now()')
      // After a slow one, nobody knows what time it shows.
      if (after - before < 50 || attempt === 5) {
        slowest = Math.max(slowest, after - before)
        return { bitmap: image.toBitmap(), ...image.getSize(), time: (before + after) / 2 }
      }
    }
  }
  const cells = await page('poses.cells()')
  const errors = new Map(cells.map(({ name }) => [name, { offset: [], area: [] }]))
  const seen = new Map(cells.map(({ name }) => [name, new Set()]))

  for (let sample = 0; sample < options.samples; sample += 1) {
    await new Promise((resolve) => setTimeout(resolve, 350))
    const running = await capture()
    await page(`poses.freeze(${running.time})`)
    // Screenshots don't wait for what was just submitted.
    await new Promise((resolve) => setTimeout(resolve, screenshot ? 300 : 0))
    const expected = await capture()
    await page('poses.unfreeze()')

    const scale = running.width / 800
    for (const cell of cells) {
      const a = measure(running, cell, scale)
      const b = measure(expected, cell, scale)
      const { offset, area } = errors.get(cell.name)
      offset.push(a.area > 2 && b.area > 2 ? Math.hypot(a.x - b.x, a.y - b.y) : 0)
      area.push(Math.abs(a.area - b.area) / Math.max(b.area, 40))
      seen.get(cell.name).add([a.x, a.y, a.area / 20].map((value) => Math.round(value)).join())
    }
    if (options.save) {
      for (const [name, { bitmap, width, height }] of Object.entries({ running, expected })) {
        writeFileSync(`${options.save}-${sample}-${name}.png`, nativeImage.createFromBitmap(bitmap, { width, height }).toPNG())
      }
    }
  }

  // Marks move by 25 px/s, captures are a few ms off and viz updates at 30 Hz. If the computer is busy a capture may also
  // be late, but not twice, whereas something that is drawn at the wrong place is most of the time.
  const secondWorst = (values) => values.toSorted((a, b) => b - a)[1]
  const results = cells.map(({ name, loops }) => {
    const [offset, area] = [secondWorst(errors.get(name).offset), secondWorst(errors.get(name).area)]
    const moved = seen.get(name).size > 1
    return { name, loops, moved, offset: Math.round(offset * 10) / 10, area: Math.round(area * 100) / 100, ok: moved && offset <= 2 && area <= 0.2 }
  })
  return { electron: process.versions.electron, scaleFactor, captureMs: Math.round(slowest), failed: results.filter(({ ok }) => !ok).map(({ name }) => name), results }
}

app.whenReady()
  .then(run)
  .then(
    (result) => ({ ...result, options }),
    (error) => ({ error: String(error?.stack ?? error) })
  )
  .then((result) => {
    if (options.output) {
      writeFileSync(options.output, JSON.stringify(result, null, 2))
    }
    console.table(result.results)
    console.log(result.error ?? `failed: ${result.failed.join(', ') || 'none'} (capture took up to ${result.captureMs} ms)`)
    app.on('quit', () => {
      try {
        rmSync(userData, { recursive: true, force: true })
      } catch {
        // Windows still has some of these files open. Throwing would open a dialog that nobody closes.
      }
    })
    app.exit(result.error || result.failed.length > 0 ? 1 : 0)
  })
app.on('window-all-closed', () => {})
