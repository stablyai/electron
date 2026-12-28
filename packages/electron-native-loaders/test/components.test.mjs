import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NativeLoader, ShimmerText, Skeleton } from '../dist/index.js'

const css = readFileSync(new URL('../dist/styles.css', import.meta.url), 'utf8')
const render = (type, props, ...children) => renderToStaticMarkup(createElement(type, props, ...children))

test('keyframes only contain what can be offloaded', () => {
  const blocks = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)]
  assert.ok(blocks.length > 5)
  for (const [, body] of blocks) {
    for (const [, property] of body.matchAll(/^\s*([a-z-]+):/gm)) {
      assert.match(property, /^(transform|opacity)$/)
    }
  }
})

test('all classes and animations exist', () => {
  const markup = [
    ...['arc', 'grid', 'bars', 'dots', 'pulse', 'progress'].map((kind) => render(NativeLoader, { kind })),
    render(NativeLoader, { kind: 'sprite', frames: 8, spriteUrl: 'a.png' }),
    render(Skeleton, { width: 100, height: 10 }),
    render(ShimmerText, {}, 'text'),
    render(ShimmerText, { background: '#fff' }, 'text')
  ].join('')
  for (const [, classes] of markup.matchAll(/class="([^"]+)"/g)) {
    for (const name of classes.split(' ')) {
      if (!name.startsWith('snl-kind-')) {
        assert.ok(css.includes(`.${name}`), name)
      }
    }
  }
  for (const [, name] of css.matchAll(/animation(?:-name)?: (snl-[\w-]+)/g)) {
    assert.ok(css.includes(`@keyframes ${name} {`), name)
  }
})

test('is only announced if it has a label', () => {
  assert.match(render(NativeLoader, { kind: 'arc' }), /aria-hidden="true"/)
  assert.match(render(NativeLoader, { kind: 'arc', label: 'Loading' }), /role="status" aria-label="Loading"/)
})

test('sprite urls are quoted', () => {
  const markup = render(NativeLoader, { kind: 'sprite', frames: 8, spriteUrl: 'a"); color: red; x("' })
  assert.match(markup, /url\(&quot;a\\&quot;\); color: red; x\(\\&quot;&quot;\)/)
})

test('loaders align their own animations, and leave those of className alone', () => {
  const animations = [{ animationName: 'snl-rotate' }, { animationName: 'fade-in' }, {}]
  const { onAnimationStart } = NativeLoader({ kind: 'arc' }).props
  onAnimationStart({ currentTarget: { getAnimations: () => animations } })
  assert.deepEqual(animations.map(({ startTime }) => startTime), [0, undefined, undefined])
})

test('what sweeps through a box, or is only an image, gets what it needs to be offloaded', () => {
  assert.match(css, /\.snl-kind-progress,\n\.snl-skeleton \{\n  will-change: transform;/)
  assert.match(render(NativeLoader, { kind: 'sprite', frames: 8, spriteUrl: 'a.png' }), /url\([^)]*\), linear-gradient\(/)
})
