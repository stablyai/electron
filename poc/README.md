# Zero-CPU Native OS-Compositor Loaders for Electron (`v45.4.1`)

Offloads loading indicators directly to **Windows DirectComposition (`IDCompositionAnimation`)**, **macOS CoreAnimation (`CABasicAnimation`)**, and a **Linux Viz-only GPU-process timer (`Display::DrawAndSwap`)** inside Chromium's own compositor layer tree—achieving **0.00% Renderer CPU across all 3 OSes** (and **0.00% GPU/Viz CPU on Windows + macOS**) while preserving **100% DOM z-order, HTML context menus, modals, and `overflow: hidden` clipping**.

## Measured Results (50 Spinners, 6.0s window)

### Windows (`v45.4.1`, DirectComposition `IDCompositionAnimation`)
| Mode | Total %CPU | Renderer % | GPU/Viz % | Browser % |
|---|---:|---:|---:|---:|
| `idle` | 0.00% | 0.00% | 0.00% | 0.00% |
| `css_50` (standard CSS `animate-spin`) | 18.23% | 5.73% | 11.72% | 0.78% |
| `js10_50` (shared 10Hz JS timer) | 11.72% | 6.25% | 4.43% | 1.04% |
| **`dcomp_50` (DirectComposition patch)** | **0.26%** | **0.00%** | **0.00%** | 0.26% |
| **`dcomp_showcase` (Arc + 3×3 Grid + Bars + Dots + Modal)** | **0.00%** | **0.00%** | **0.00%** | **0.00%** |

### Linux Wayland (`v45.4.1`, Viz-only GPU-process 20Hz timer)
| Mode | Total %CPU | Renderer % | GPU/Viz % | Browser % |
|---|---:|---:|---:|---:|
| `idle` | 0.17% | 0.00% | 0.17% | 0.00% |
| `css_50` (standard CSS `animate-spin`) | 17.64% | 8.65% | 6.99% | 1.83% |
| `js10_50` (shared 10Hz JS timer) | 9.15% | 5.82% | 2.66% | 0.67% |
| **`viz_50` (Viz-only GPU patch @ 20 FPS)** | **4.33%** | **0.00%** | 3.33% | 1.00% |

### macOS (CoreAnimation `CABasicAnimation` + `CALayer`)
- Native 7-loader showcase (`CALayer` + `CAAnimation` @ 120Hz): **0.00% App CPU** (`0:00.12 → 0:00.12` over 3.5s).

## Patches Included (`patches/chromium/`)
- `poc_native_dcomp_loaders.patch` — Windows (`ui/gl/dc_layer_tree.cc`)
- `poc_native_ca_spinner.patch` — macOS (`ui/accelerated_widget_mac/ca_renderer_layer_tree.mm`)
- `poc_native_linux_viz_loaders.patch` — Linux (`components/viz/service/display/display.{h,cc}`)

## Running the Interactive Demo
```bash
# Windows
out/Testing/electron.exe poc/demo-app

# Linux (Wayland)
out/Testing/electron poc/demo-app --no-sandbox --ozone-platform=wayland
```
