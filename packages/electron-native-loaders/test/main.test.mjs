import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { enableAnimationOffload, supportsAnimationOffload } from '../dist/main.js'

function fakeApp(switches = {}, ready = false) {
  return {
    switches,
    isReady: () => ready,
    commandLine: {
      getSwitchValue: (name) => switches[name] ?? '',
      appendSwitch: (name, value) => {
        switches[name] = value
      }
    }
  }
}

function setSupport(value) {
  Object.defineProperty(process, 'versions', {
    value: { ...process.versions, compositorAnimationOffload: value },
    configurable: true
  })
}

beforeEach(() => setSupport('1'))
afterEach(() => setSupport(undefined))

test('does nothing on stock Electron', () => {
  setSupport(undefined)
  const app = fakeApp({ 'enable-features': 'A' })
  assert.equal(supportsAnimationOffload(), false)
  assert.equal(enableAnimationOffload(app), false)
  assert.deepEqual(app.switches, { 'enable-features': 'A' })
})

test('keeps features that are already enabled', () => {
  const app = fakeApp({ 'enable-features': 'A,B:x/1<Trial' })
  assert.equal(enableAnimationOffload(app), true)
  assert.equal(app.switches['enable-features'], 'A,B:x/1<Trial,CompositorAnimationOffload')
})

test('can be called again with other options', () => {
  const app = fakeApp()
  enableAnimationOffload(app, { frameRate: 20 })
  enableAnimationOffload(app, { frameRate: 60 })
  assert.equal(app.switches['enable-features'], 'CompositorAnimationOffload:frame_rate/60')
})

test('refuses what would silently not work', () => {
  assert.throws(() => enableAnimationOffload(fakeApp({}, true)), /before app is ready/)
  for (const frameRate of [0, -1, 1.5, NaN, 1000]) {
    assert.throws(() => enableAnimationOffload(fakeApp(), { frameRate }), RangeError)
  }
})
