// Remake the images of the README: npm run build && npm i --no-save playwright-core && npx playwright-core install chromium-headless-shell && node media/record.mjs
// Needs ffmpeg and gifsicle.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NativeLoader, ShimmerText, Skeleton } from '../dist/index.js'

const BACKGROUND = '#101216'
const css = readFileSync(new URL('../dist/styles.css', import.meta.url), 'utf8')

// The phases of the moon side by side, as an example of a sprite: a lit half, plus or minus a half ellipse.
function moon(frames) {
  const phases = Array.from({ length: frames }, (_, frame) => {
    const turn = frame / frames
    const waxing = turn <= 0.5
    const convex = waxing ? turn > 0.25 : turn <= 0.75
    return `<g transform="translate(${frame * 32 + 16} 16)"><circle r="14" fill="#2b303b"/><path fill="#f4e7b8" d="
      M0-14A14 14 0 0 ${+waxing} 0 14A${Math.abs(Math.cos(turn * 2 * Math.PI)) * 14} 14 0 0 ${+(waxing === convex)} 0-14"/></g>`
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${frames * 32}" height="32">${phases.join('')}</svg>`
  return { kind: 'sprite', frames, spriteUrl: `data:image/svg+xml,${encodeURIComponent(svg)}` }
}

// The image at the top. It leaves out what doesn't fit into a loop of 1.8 s.
const row = (loader, title) =>
  h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
    h('div', { style: { width: 28, textAlign: 'center' } }, h(NativeLoader, loader)), title)
const column = { display: 'grid', alignContent: 'space-between', height: 96 }
const hero = h('div', { style: { display: 'flex', font: '13px system-ui' } },
  h('div', { style: { ...column, width: 190, color: '#a9afba' } },
    row({ kind: 'bars', color: '#38bdf8' }, 'Record a voice note'),
    row({ kind: 'dots', size: 5, color: '#34d399' }, 'Reply to the review'),
    row(moon(18), 'Nightly build')),
  h('div', { style: { ...column, width: 290, paddingLeft: 24, borderLeft: '1px solid #262a33' } },
    h('div', { style: { font: '500 15px system-ui' } }, h(ShimmerText, { background: BACKGROUND }, 'Running the tests…')),
    ...['100%', '88%', '56%'].map((width) => h(Skeleton, { width, height: 12, key: width }))))

// Name, element, and how long a frame is shown in 1/100 s. That has to be a divisor of the loop.
const images = [
  ['hero', hero, 4, { width: 560, height: 144, colors: 96 }],
  ['arc', h(NativeLoader, { kind: 'arc', size: 32, color: '#eab308' }), 2],
  ['arc-steps', h(NativeLoader, { kind: 'arc', size: 32, steps: 10 }), 10],
  ['grid', h(NativeLoader, { kind: 'grid', cellSize: 8, gap: 4, color: '#38bdf8' }), 3],
  ['bars', h(NativeLoader, { kind: 'bars', width: 5, height: 32, color: '#34d399' }), 3],
  ['dots', h(NativeLoader, { kind: 'dots', size: 10 }), 3],
  ['pulse', h(NativeLoader, { kind: 'pulse', size: 32, color: '#f472b6' }), 2],
  ['progress', h(NativeLoader, { kind: 'progress', width: 120, color: '#38bdf8' }), 3],
  ['sprite', h(NativeLoader, { size: 32, ...moon(8) }), 10],
  ['shimmer-text', h(ShimmerText, { background: BACKGROUND }, 'Thinking…'), 3],
  ['skeleton', h(Skeleton, { width: 120, height: 16 }), 3]
]

const browser = await chromium.launch()

for (const [name, element, delay, { width = 160, height = 72, colors = 64 } = {}] of images) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  await page.setContent(`<style>${css}
    body { margin: 0 }
    main { height: 100vh; display: grid; place-items: center; border-radius: 6px;
      background: ${BACKGROUND}; color: #e6e8ec; font: 500 18px system-ui }
    /* Without layers of their own, scaled parts come out the same every time. */
    * { animation-play-state: paused !important; will-change: auto !important }
  </style><main>${renderToStaticMarkup(element)}</main>`)

  // All animations end up with the same start time, like in the app, where the loaders align themselves.
  const durations = await page.evaluate(() =>
    document.getAnimations().map((animation) => Math.round(animation.effect.getComputedTiming().duration / 10))
  )
  const loop = Math.max(...durations)
  if (durations.some((duration) => loop % duration) || loop % delay) {
    throw new Error(`${name}: ${delay} doesn't fit a loop of ${durations}`)
  }

  const folder = mkdtempSync(join(tmpdir(), 'record-'))
  const frames = loop / delay
  // Not from 0, where some parts are out of sight: not everyone lets GIFs play.
  const first = Math.floor(frames * 0.4)
  for (let frame = 0; frame < frames; frame++) {
    await page.evaluate(
      (time) => document.getAnimations().forEach((animation) => (animation.currentTime = time)),
      // The middle of the frame, to stay clear of the edges of steps.
      (first + frame + 0.5) * delay * 10
    )
    await page.screenshot({ path: join(folder, `${String(frame).padStart(3, '0')}.png`), omitBackground: true })
  }

  const file = fileURLToPath(new URL(`${name}.gif`, import.meta.url))
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-framerate', `100/${delay}`, '-i', join(folder, '%03d.png')],
    ...['-filter_complex', `[0]split[a][b];[a]palettegen=max_colors=${colors}[p];[b][p]paletteuse=dither=none`, file]
  ])
  execFileSync('gifsicle', ['-b', '-O3', '--loopcount=forever', `--delay=${delay}`, file])
  rmSync(folder, { recursive: true })
  console.log(`${name}.gif: ${frames} frames, ${loop / 100} s, ${statSync(file).size} bytes`)
}

await browser.close()
