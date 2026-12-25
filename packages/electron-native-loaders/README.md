# @stablyai/electron-native-loaders

Loading indicators, skeletons and shimmer text for React whose animations run without the renderer in
[Stably Electron](https://github.com/stablyai/electron/blob/HEAD/STABLY_FORK.md). In stock Electron and in browsers they are
ordinary composited CSS animations, and look the same.

Stably Electron does this for any endless animation of `transform` and `opacity`, so you don't need this package to
benefit from it. It helps you to turn it on, to find the animations that are still in the way, and to replace them.

```bash
npm install @stablyai/electron-native-loaders
```

## Turn it on

In the main process, before `app` is ready:

```js
import { app } from 'electron'
import { enableAnimationOffload } from '@stablyai/electron-native-loaders/main'

enableAnimationOffload(app)
```

This returns `false` and does nothing in stock Electron. Smooth animations are drawn 30 times per second; pass
`{ frameRate: 60 }` for more.

## Find what is in the way

A single animation that can't be offloaded keeps the renderer busy, no matter how many others can. Run this in the
renderer during development:

```js
import { auditAnimations } from '@stablyai/electron-native-loaders'

console.table(auditAnimations().map(({ name, offloadable, reasons }) => ({ name, offloadable, reasons: reasons.join('; ') })))
```

| name | offloadable | reasons |
| --- | --- | --- |
| spin | true | |
| shimmer | false | animates backgroundPositionX; only transform and opacity can be offloaded |

## Components

```tsx
import { NativeLoader, ShimmerText, Skeleton } from '@stablyai/electron-native-loaders'
import '@stablyai/electron-native-loaders/styles.css'

<NativeLoader kind="arc" size={14} color="#eab308" label="Working" />
<ShimmerText background="#101216">Thinking…</ShimmerText>
<Skeleton width={240} height={16} />
```

| `kind` | Options | |
| --- | --- | --- |
| `arc` | `size`, `steps` | A ring with a gap that rotates; `steps` makes it tick, which takes fewer frames |
| `grid` | `rows`, `cols`, `cellSize`, `gap` | A wave of dots |
| `bars` | `count`, `width`, `height` | An equalizer |
| `dots` | `count`, `size` | Bouncing dots |
| `pulse` | `size` | A dot with an expanding halo |
| `progress` | `width`, `height` | An indeterminate progress bar |
| `sprite` | `size`, `frames`, `spriteUrl` | Your own animation, from an image with all frames side by side |

All of them take `speed` (`fast`, `normal`, `slow`), `color`, `className`, and `label` for screen readers. Loaders of the
same kind stay in phase no matter when they were mounted, unless you pass `sync={false}`. They hold still if the user
prefers reduced motion.

`ShimmerText` dims the letters with a band of the `background` color instead of the usual `background-clip: text`
gradient, which has to repaint the text on every frame. Without a solid `background` it pulses.

## Move from 0.x

- `NativeLoader` has the same shapes. `kind="shimmer"` is now called `progress`, or use `Skeleton` or `ShimmerText`.
- The `/protocol` entry point and its opacity sentinels are gone. Use regular CSS animations.
- `hasNativeLoaders()` is now `supportsAnimationOffload()`, and only of interest in the main process and in preload scripts.
