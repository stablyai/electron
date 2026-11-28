# Zero-CPU Native OS-Compositor Loaders for Electron (`v45.4.1`)

Offloads loading indicators directly to **Windows DirectComposition (`IDCompositionAnimation`)** and **macOS CoreAnimation (`CABasicAnimation`)** inside Chromium's own compositor layer tree—achieving **0.00% Renderer CPU and 0.00% GPU/Viz CPU** while preserving **100% DOM z-order, HTML context menus, modals, and `overflow: hidden` clipping**.

## Measured Results (Windows `v45.4.1`, 50 Spinners, 6s window)

| Mode | Total %CPU | Renderer % | GPU/Viz % | Browser % |
|---|---:|---:|---:|---:|
| `idle` | 0.00% | 0.00% | 0.00% | 0.00% |
| `css_50` (standard CSS `animate-spin`) | 18.23% | 5.73% | 11.72% | 0.78% |
| `js10_50` (shared 10Hz JS timer) | 11.72% | 6.25% | 4.43% | 1.04% |
| **`dcomp_50` (our DirectComposition patch)** | **0.26%** | **0.00%** | **0.00%** | 0.26% |
| **`dcomp_showcase` (Arc + 3×3 Grid + Bars + Dots + Modal)** | **0.00%** | **0.00%** | **0.00%** | **0.00%** |

## Patches Included
- `patches/chromium/poc_native_dcomp_loaders.patch` — Windows (`ui/gl/dc_layer_tree.cc`)
- `patches/chromium/poc_native_ca_spinner.patch` — macOS (`ui/accelerated_widget_mac/ca_renderer_layer_tree.mm`)
