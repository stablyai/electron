# Stably Electron Fork — Zero-CPU Native OS-Compositor Loaders

This fork of Electron (`v45.4.1`, Chromium `156.0.8078.100`) adds **native OS-compositor offloading for loading indicators** directly inside Chromium's `Viz` layer tree—eliminating the 60–120Hz multi-process wakeup loop caused by CSS/JS spinners while preserving **100% DOM z-order, HTML context menus, modals, and `overflow: hidden` clipping**.

## Why This Fork Exists
Even a "GPU-composited" CSS `transform: rotate(...)` spinner wakes up Chromium's Renderer (`cc`) → Mojo IPC → `Viz` GPU process → OS compositor 60–120 times per second. On Windows and Linux, 50 worktree spinners burn **~18% CPU** continuously.

Instead of floating a separate native window on top of Electron (which breaks DOM z-order and covers HTML context menus/modals), this fork attaches native OS compositor animations directly to the `CALayer` / `IDCompositionVisual` layers Chromium *already* creates in DOM order.

## What This Fork Adds

### 1. Three Minimal `Viz`-Only Chromium Patches (`patches/chromium/`)
All three patches are intentionally scoped to Chromium's display backend (~100–150 lines each) with **zero Blink, `cc`, or Mojo changes**, making rebases across Electron upgrades fast and low-risk:

| Platform | Patch File | Target | Mechanism |
|---|---|---|---|
| **macOS** | `patches/chromium/poc_native_ca_spinner.patch` | `ui/accelerated_widget_mac/ca_renderer_layer_tree.mm` | `CABasicAnimation` / `CAKeyframeAnimation` / `CAAnimationGroup` on promoted `CALayer`s (runs in `WindowServer`) |
| **Windows** | `patches/chromium/poc_native_dcomp_loaders.patch` | `ui/gl/dc_layer_tree.cc` | `IDCompositionAnimation` on promoted `IDCompositionVisual`s with `--enable-features=DelegatedCompositing:mode/full` (runs in DWM) |
| **Linux** | `patches/chromium/poc_native_linux_viz_loaders.patch` | `components/viz/service/display/display.{h,cc}` | GPU-process-only 20Hz timer updating `SharedQuadState`s with minimal damage rects (0% Renderer CPU, zero Mojo IPC) |

### 2. Seven Loader Primitives + Speed Tiers + 16 Phase Steps
Triggered by narrow sentinel `opacity` values on promoted elements (`contain: strict; will-change: transform;`), automatically reset to `1.0` at composite time:

| Primitive | Sentinel Opacity | Options |
|---|---|---|
| **Arc Spin** (`rotateZ`) | `0.9960` / `0.9962` / `0.9964` | `fast` (0.65s) / `normal` (0.95s) / `slow` (1.5s) |
| **Grid / Matrix Wave** (`opacity`) | `0.9910 .. 0.9942` | 16 staggered phase steps (`0.0002` step) |
| **Equalizer Bars** (`scaleY`) | `0.9860 .. 0.9892` | 16 staggered phase steps |
| **Bouncing Dots** (`translateY`) | `0.9810 .. 0.9842` | 16 staggered phase steps |
| **Breathing Pulse** (`scale` + `opacity`) | `0.9780` / `0.9782` / `0.9784` | `fast` (0.9s) / `normal` (1.3s) / `slow` (2.0s) |
| **Linear Shimmer** (`translateX` sweep) | `0.9750` / `0.9752` / `0.9754` | `fast` (0.8s) / `normal` (1.2s) / `slow` (1.8s) |
| **Discrete Sprite Strip** (`contentsRect` / stepped `offsetX`) | `0.9720` / `0.9722` / `0.9724` | `8` / `10` / `12` frames @ 10 FPS (for braille/custom frame animations without touching C++) |

### 3. Runtime Feature Detection Flag
- `shell/common/node_bindings.cc` & `shell/renderer/preload_utils.cc` expose `process.versions.nativeLoaders = "1"` in both main and sandboxed preload contexts.

### 4. React Component & Web Fallback (`poc/native-loader/`)
- Drop-in `<NativeLoader kind="arc" | "grid" | "bars" | "dots" | "pulse" | "shimmer" | "sprite" />` component that auto-detects `process.versions.nativeLoaders` and falls back seamlessly to CSS keyframes on Web share URLs and stock Electron.
- On Windows, enable `app.commandLine.appendSwitch("enable-features", "DelegatedCompositing:mode/full")` in your Electron main process.

## Measured Benchmarks (50 Spinners, 6.0s Window)

| Platform & Mode | Total %CPU | Renderer % | GPU/Viz % | Browser % |
|---|---:|---:|---:|---:|
| **Windows** — 50× CSS `animate-spin` | 18.23% | 5.73% | 11.72% | 0.78% |
| **Windows** — 50× Shared 10Hz JS | 11.72% | 6.25% | 4.43% | 1.04% |
| **Windows — 50× DirectComposition patch** | **0.26%** | **0.00%** | **0.00%** | 0.26% |
| **Linux (Wayland)** — 50× CSS `animate-spin` | 17.64% | 8.65% | 6.99% | 1.83% |
| **Linux (Wayland)** — 50× Shared 10Hz JS | 9.15% | 5.82% | 2.66% | 0.67% |
| **Linux (Wayland) — 50× Viz-only patch (20 FPS)** | **4.33%** | **0.00%** | 3.33% | 1.00% |
| **macOS** — Native `CALayer` + `CAAnimation` (120Hz) | **0.00%** | **0.00%** | **0.00%** | 0.00% |

## Interactive Demo
See [`poc/demo-app/`](poc/demo-app/) and [`poc/README.md`](poc/README.md) for the live showcase (including right-click HTML context menus over native loaders and an in-app CPU meter).

## Caveats

> **macOS `backdrop-filter` note:** Avoid placing a native loader inside an ancestor with CSS `backdrop-filter` / `backdrop-blur`. On macOS, Chromium's `CALayerOverlayProcessor` flattens blurred subtrees into a single render-pass texture, preventing individual loader `CALayer` promotion. If an overlay needs blur, apply `backdrop-filter` to a sibling background layer (e.g. a `::before` pseudo-element) rather than wrapping the loader.
