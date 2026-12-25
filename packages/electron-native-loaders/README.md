# @stablyai/electron-native-loaders

Loading indicators, skeletons and shimmer text for React whose animations run without the renderer in
[Stably Electron](https://github.com/stablyai/electron/blob/HEAD/STABLY_FORK.md). In stock Electron and in browsers they are
ordinary composited CSS animations, and look the same.

Stably Electron does this for any endless animation of `transform` and `opacity`, so you don't need this package to
benefit from it. It helps you to turn it on, to find the animations that are still in the way, and to replace them.

<img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/hero.gif" width="560" alt="A dark app window with a list of tasks, each with a small animated loader, next to shimmering text and three skeleton lines">

The images on this page are recordings of the real components at their real speed. They only show the look, not the CPU
use.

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

## Components

```tsx
import { NativeLoader, ShimmerText, Skeleton } from '@stablyai/electron-native-loaders'
import '@stablyai/electron-native-loaders/styles.css'
```

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Look&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Code |
| --- | --- |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/arc.gif" width="160" alt="A yellow ring with a gap, rotating smoothly"> | `<NativeLoader kind="arc" size={32} color="#eab308" />`<br>A ring with a gap that rotates. Options: `size`, `steps` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/arc-steps.gif" width="160" alt="A white ring with a gap, rotating in ten steps"> | `<NativeLoader kind="arc" size={32} steps={10} />`<br>With `steps` it ticks, which takes fewer frames |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/grid.gif" width="160" alt="Three by three blue squares, lighting up in a diagonal wave"> | `<NativeLoader kind="grid" cellSize={8} gap={4} color="#38bdf8" />`<br>A wave of dots. Options: `rows`, `cols`, `cellSize`, `gap` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/bars.gif" width="160" alt="Five green bars, growing and shrinking one after the other"> | `<NativeLoader kind="bars" width={5} height={32} color="#34d399" />`<br>An equalizer. Options: `count`, `width`, `height` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/dots.gif" width="160" alt="Three white dots, bouncing one after the other"> | `<NativeLoader kind="dots" size={10} />`<br>Bouncing dots. Options: `count`, `size` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/pulse.gif" width="160" alt="A pink dot with a ring that expands and fades out"> | `<NativeLoader kind="pulse" size={32} color="#f472b6" />`<br>A dot with an expanding halo. Options: `size` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/progress.gif" width="160" alt="A blue segment, sliding along a track from left to right"> | `<NativeLoader kind="progress" width={120} color="#38bdf8" />`<br>An indeterminate progress bar. Options: `width`, `height` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/sprite.gif" width="160" alt="A moon, going through its eight phases"> | `<NativeLoader kind="sprite" size={32} frames={8} spriteUrl={moonUrl} />`<br>Your own animation, from an image with all frames side by side. Options: `size`, `frames`, `spriteUrl` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/shimmer-text.gif" width="160" alt="The word Thinking, with a dim band sweeping across the letters"> | `<ShimmerText background="#101216">Thinking…</ShimmerText>`<br>Text with a band that sweeps across. Options: `background`, `duration` |
| <img src="https://raw.githubusercontent.com/stablyai/electron/HEAD/packages/electron-native-loaders/media/skeleton.gif" width="160" alt="A gray placeholder bar, with a highlight sweeping across"> | `<Skeleton width={120} height={16} />`<br>A placeholder with a highlight that sweeps across. Options: `width`, `height`, `duration` |

Every `kind` takes `speed` (`fast`, `normal`, `slow`), `color` (otherwise it has the color of the text), `className`, and
`label` for screen readers. Loaders of the same kind stay in phase no matter when they were mounted, unless you pass
`sync={false}`. Everything holds still if the user prefers reduced motion.
`dots` and `pulse` draw slightly outside of their box, so leave some room around them.

`ShimmerText` dims the letters with a band of the `background` color instead of the usual `background-clip: text`
gradient, which has to repaint the text on every frame. Without a solid `background` it pulses.

## Find what is in the way

A single animation that can't be offloaded keeps the renderer busy, no matter how many others can. Run this in the
renderer during development:

```js
import { auditAnimations } from '@stablyai/electron-native-loaders'

console.table(
  auditAnimations().map(({ name, offloadable, reasons }) => ({
    name,
    offloadable,
    reasons: reasons.join('; ')
  }))
)
```

| name | offloadable | reasons |
| --- | --- | --- |
| spin | true | |
| shimmer | false | animates backgroundPositionX; only transform and opacity can be offloaded |

## Move from 0.x

- `NativeLoader` has the same shapes. `kind="shimmer"` is now called `progress`, or use `Skeleton` or `ShimmerText`.
- The `/protocol` entry point and its opacity sentinels are gone. Use regular CSS animations.
- `hasNativeLoaders()` is now `supportsAnimationOffload()`, and only of interest in the main process and in preload scripts.
