#!/usr/bin/env node
// Compares Electron builds: node run.mjs --build stock=/path/to/electron --build fork=/path/to/electron
//   [--scenario spin-50]... [--duration 20] [--warmup 5] [--rounds 3] [--trace 3] [--compositor-pid N] [--output results.json]
//   [-- extra Electron arguments]
// A scenario is one of those in scenarios.html, or the absolute path of a page of your own that ends in .html.
// A build named `old` is given the sentinel styles of the previous fork, one named `fork` is run with the feature off and on.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, release, tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'

const { values: args, positionals: electronArgs } = parseArgs({
  allowPositionals: true,
  options: {
    build: { type: 'string', multiple: true },
    scenario: { type: 'string', multiple: true },
    duration: { type: 'string', default: '20' },
    warmup: { type: 'string', default: '5' },
    rounds: { type: 'string', default: '3' },
    trace: { type: 'string', default: '3' },
    'compositor-pid': { type: 'string' },
    output: { type: 'string' }
  }
})
const scenarios = args.scenario ?? ['idle', 'cursor', 'spin-1', 'spin-50', 'steps-50', 'pulse-30', 'shimmer-10', 'sweep-10', 'sidebar', 'log', 'busy', 'orca-agents', 'orca-shimmer']
const builds = args.build.map((entry) => entry.split(/=(.*)/s).slice(0, 2))
const temporary = mkdtempSync(path.join(tmpdir(), 'offload-run-'))

/** @returns {{ name: string, executable: string, options: object }[]} */
function variantsOf(scenario) {
  return builds.flatMap(([name, executable]) => {
    if (name === 'old') {
      const sentinel = scenario === 'spin-50' ? 'sentinel-50' : scenario
      return [{ name, executable, options: { scenario: sentinel, features: ['DelegatedCompositing:mode/full'] } }]
    }
    if (name === 'fork') {
      return [
        { name: 'fork, off', executable, options: { scenario } },
        { name: 'fork, on', executable, options: { scenario, offload: true } }
      ]
    }
    return [{ name, executable, options: { scenario } }]
  })
}

function measure({ executable, options }, round) {
  const output = path.join(temporary, 'result.json')
  rmSync(output, { force: true })
  const env = { ...process.env, ELECTRON_ENABLE_LOGGING: '0' }
  delete env.ELECTRON_RUN_AS_NODE
  env.BENCH_OPTIONS = JSON.stringify({
    ...options,
    output,
    duration: Number(args.duration),
    warmup: Number(args.warmup),
    trace: round === 0 ? Number(args.trace) : 0,
    compositorPid: args['compositor-pid']
  })
  const { status, stderr } = spawnSync(executable, [...electronArgs, import.meta.dirname], { env, encoding: 'utf8', timeout: 180_000 })
  try {
    return JSON.parse(readFileSync(output, 'utf8'))
  } catch {
    return { error: `exit ${status}: ${stderr?.slice(-2000)}` }
  }
}

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
const results = {}
// Interleaved, so that whatever else the computer does affects all of them alike.
for (let round = 0; round < Number(args.rounds); round += 1) {
  for (const scenario of scenarios) {
    const variants = variantsOf(scenario)
    for (const variant of round % 2 ? variants.toReversed() : variants) {
      const result = measure(variant, round)
      ;((results[scenario] ??= {})[variant.name] ??= []).push(result)
      console.error(round + 1, scenario, variant.name, JSON.stringify(result.error ?? { ...result.cpu, wakeups: result.wakeups, ...result.frames }))
    }
  }
}

const rows = []
for (const [scenario, variants] of Object.entries(results)) {
  for (const [variant, runs] of Object.entries(variants)) {
    const good = runs.filter((run) => !run.error)
    if (good.length === 0) {
      rows.push({ scenario, variant, error: runs[0].error })
      continue
    }
    const row = { scenario, variant }
    for (const role of Object.keys(good[0].cpu)) {
      row[role] = median(good.map((run) => run.cpu[role]))
    }
    const appCpu = (run) => run.cpu.browser + run.cpu.renderer + run.cpu.gpu + run.cpu.other
    row.app = Math.round(median(good.map(appCpu)) * 100) / 100
    row.total = Math.round(median(good.map((run) => appCpu(run) + (run.cpu.compositor ?? 0))) * 100) / 100
    row.wakeups = median(good.map((run) => run.wakeups))
    rows.push({ ...row, ...good[0].frames })
  }
}
console.table(rows)
if (args.output) {
  const system = { platform: process.platform, release: release(), arch: process.arch, cpu: cpus()[0]?.model, cores: cpus().length }
  writeFileSync(args.output, JSON.stringify({ date: new Date().toISOString(), system, options: args, rows, results }, null, 2))
}
rmSync(temporary, { recursive: true, force: true })
