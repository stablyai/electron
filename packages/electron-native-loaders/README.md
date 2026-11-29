# @stablyai/electron-native-loaders

Zero-CPU OS-compositor loading spinners for [`stablyai/electron`](https://github.com/stablyai/electron) (macOS CoreAnimation, Windows DirectComposition, Linux Viz-only GPU) with automatic CSS fallback on stock Electron and web browsers.

## Install

```bash
npm install @stablyai/electron-native-loaders
```

## Quickstart (React)

```tsx
import { NativeLoader } from '@stablyai/electron-native-loaders'
import '@stablyai/electron-native-loaders/styles.css'

export function WorkingBadge() {
  return <NativeLoader kind="arc" size={14} color="#eab308" speed="normal" />
}
```

Supported primitives: `arc`, `grid`, `bars`, `dots`, `pulse`, `shimmer`, `sprite`.

## Headless Usage (Custom Tailwind / Existing Components)

Use the zero-React `/protocol` export when you already have your own styled spinner markup:

```ts
import {
  NATIVE_SENTINEL,
  getNativeLoaderStyle,
  hasNativeLoaders
} from '@stablyai/electron-native-loaders/protocol'

const native = hasNativeLoaders(window.api?.platform?.get?.()?.nativeLoaders)
const style = native ? getNativeLoaderStyle(NATIVE_SENTINEL.spin('normal')) : undefined
```

## Electron Setup

1. Install a [`stablyai/electron`](https://github.com/stablyai/electron/releases) binary (`ELECTRON_MIRROR` + `ELECTRON_CUSTOM_DIR` + `electron_use_remote_checksums=1`).
2. On Windows, enable delegated compositing in your main process:
   ```ts
   if (process.platform === 'win32' && (process.versions as Record<string, string>).nativeLoaders === '1') {
     app.commandLine.appendSwitch('enable-features', 'DelegatedCompositing:mode/full')
   }
   ```
3. In your preload script, expose `process.versions.nativeLoaders === '1'` to the renderer (or set `window.__NATIVE_LOADERS__ = true`).

> **macOS `backdrop-filter` note:** Avoid wrapping a native loader inside an ancestor with CSS `backdrop-filter` / `backdrop-blur` — Chromium's `CALayerOverlayProcessor` flattens blurred subtrees into a single texture. Apply blur to a sibling background layer (`::before`) instead.
