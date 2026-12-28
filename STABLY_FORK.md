# Stably Electron

[Electron](https://github.com/electron/electron) plus two Chromium patches: endless CSS animations, such as spinners,
pulses and shimmers, run **without the renderer**.

In a browser, even a "GPU accelerated" `transform` animation makes the renderer produce, submit and draw a frame up to
120 times per second, for as long as a spinner is on screen. With these patches the compositor recognizes animations that
loop forever, hands one loop to the display compositor, and goes to sleep.

- **It's regular CSS.** Tailwind's `animate-spin` and `animate-pulse`, your own `@keyframes`, any component library.
  There is nothing to mark up, and pages look the same in every other browser.
- **It's off unless you turn it on**, and then only takes over what it can reproduce exactly. Everything else keeps
  working like it does in Electron.
- **It's the same Electron otherwise**: same version, same API, same native modules.

## Use it

Releases have the same layout as Electron's, so any tool that can download Electron from a mirror works:

```bash
export ELECTRON_MIRROR="https://github.com/stablyai/electron/releases/download/"
export ELECTRON_CUSTOM_DIR="v45.8.2-stably.3"
export electron_use_remote_checksums=1
npm install electron@45.8.2
npx install-electron # downloads it now, and not when it first starts
```

Without these variables you get the original Electron. `process.versions.compositorAnimationOffload` tells which one it is.

Turn it on in the main process, before `app` is ready:

```js
if (process.versions.compositorAnimationOffload === '1') {
  app.commandLine.appendSwitch('enable-features', 'CompositorAnimationOffload')
}
```

`appendSwitch` replaces the switch if you already set `enable-features`. The `enableAnimationOffload(app)` helper in
[`@stablyai/electron-native-loaders`](packages/electron-native-loaders) takes care of that. The package also has loaders,
skeletons and shimmer text that are made for this, and `auditAnimations()` to find what still keeps your renderer busy.

Smooth animations are drawn 30 times per second. Change that with `CompositorAnimationOffload:frame_rate/60`. Animations
with a `steps()` timing function are only drawn when a step begins, so 12 steps per second cost 12 frames per second. On
macOS, a step may show up to 1/12 s late.

## What is taken over

Animations with `animation-iteration-count: infinite` (or their Web Animations equivalent) of `transform`, `rotate`,
`scale`, `translate` and `opacity`. The renderer only goes to sleep if that covers **all** animations that are running, and
nothing else asks for frames.

Animations that only change in steps are cheaper even if they aren't taken over: the page then runs for each step, and not
for each frame of the display. An example is the blinking cursor of a terminal that is made of DOM elements.

The renderer has to keep going for an animation that

- animates anything else, such as `background-position`, `width`, `filter` or a custom property;
- moves a bitmap: `<canvas>`, `<video>`, or an element that draws nothing but one image, be it an `<img>` or a background.
  For images, also add `background-image: linear-gradient(transparent, transparent)`, or use an inline SVG;
- moves something that has to be drawn as a group first: `filter`, `backdrop-filter`, `mask`, `mix-blend-mode`, a rounded
  `overflow: hidden`, or `opacity` on an element with several overlapping layers;
- sweeps through a rounded box with `overflow: hidden`, such as a shimmer in a card, if nothing else in there has a layer of
  its own. Give the box that it sweeps through `will-change: transform`;
- is nested in another looping transform, or in a scroller that moves along with it;
- leaves the plane of the screen (3D);
- is much larger than the window;
- can't be approximated to within a quarter of a pixel by 128 samples per loop, for example because something flashes by
  within a fraction of a percent of it;
- has more than two keyframes and an `easing` of its own (in the Web Animations API; the one of CSS is per keyframe).

Listening to `animationiteration` wakes the page several times per loop, and React does that on every root. If nothing in
your app uses the event, skip that listener before you create the first root, as
[Orca does](https://github.com/stablyai/orca/pull/90543).

## How it works

| Where | What |
| --- | --- |
| `cc/trees/compositor_animation_offload.*` | Decides after each commit which looping animations can be replayed. Those are taken out of the layer's transform and opacity, and attached to its quads instead. The renderer stops ticking once nothing else needs it. |
| `cc/trees/keyframe_model_sampler.*` | Reduces one loop to at most 128 samples, and verifies them against the original curve. |
| `ui/gfx/sampled_animation.*` | The immutable result. It crosses process boundaries, so it is validated when it is created. |
| `components/viz/service/display/sampled_animation_player.*` | Moves the quads to where they belong whenever viz draws, damages only what has changed, and tells when the next frame is due. |
| `ui/accelerated_widget_mac/ca_sampled_animation.*` | On macOS, CoreAnimation replays the loop, so that not even the GPU process has to do anything. It is told how often there is something new, as macOS' own compositor otherwise looks for it at the full refresh rate. |
| `third_party/blink/renderer/core/animation/keyframe_effect.*` | Tells when an animation that has to stay in the page takes its next step. A patch of its own. |

On Windows and Linux the GPU process draws the frames. macOS falls back to that if a window can't be handed to
CoreAnimation as layers, for example because it has more than 128 of them.

### Security

The renderer is not trusted. A replayed animation can only move and fade quads that the renderer may place anywhere
anyway, and stays within the clip that viz puts around each embedded frame. The GPU process rejects messages with
animations that aren't finite and bounded (samples, period, magnitude), and all of them if the feature is off. No new
interface, permission or API is exposed to pages.

### Known limitations

- `webContents.capturePage()` and visible tab capture show the right pose, but a captured video of a page where nothing
  else changes gets as few frames as the page itself produces.
- When the compositor looks for the scroller under the pointer, it sees a replayed element where it was when the renderer
  last drew a frame. Events that reach the page are not affected.

## Benchmarks and tests

CPU time in percent of one core, stock Electron 45.8.2 → `v45.8.2-stably.2` with the feature on. Medians of 3 runs of
10 seconds; the fork with the feature off is the same as stock.

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| 1 spinner | 3.7 → 0.1 (+25 → 13) | 14 → 7.7 | 8.0 → 3.9 |
| 50 spinners | 7.5 → 0.1 (+33 → 18) | 17 → 9.3 | 9.8 → 4.5 |
| 50 spinners, 12 steps per second | 3.5 → 0.1 (+10 → 9.5) | 7.9 → 5.9 | 4.1 → 2.1 |
| 30 pulsing skeletons | 6.2 → 0.1 (+30 → 17) | 15 → 8.3 | 9.1 → 4.2 |
| 10 skeletons with a moving highlight | 4.7 → 0.1 (+28 → 16) | 16 → 6.8 | 8.2 → 4.1 |
| 20 stepped spinners and 10 pulsing dots | 2.8 → 0.1 (+11 → 7.7) | 7.1 → 4.0 | 3.8 → 1.9 |
| Blinking terminal cursor (steps, in the page) | 2.6 → 1.4 (+2.0 → 3.1) | 5.3 → 2.0 | 2.8 → 1.1 |
| Spinners while text streams in | 11 → 6.0 (+36 → 25) | 20 → 12 | 11 → 7.8 |
| 10 repainting shimmers (not covered) | 22 → 20 (+34 → 34) | 25 → 27 | 15 → 15 |

- **macOS** (MacBook Air M4, 60 Hz): the app, and what WindowServer uses in brackets. It has to put every new picture on
  the screen, whoever draws it. It also works for all other apps, so differences of 1 or 2 in brackets are noise.
- **Windows** (Core Ultra 7 270K Plus): the app only. Windows' own compositor couldn't be measured. Medians of 9 runs, as
  single ones vary a lot with other work on that computer. The repainting shimmers have 21 runs, the last 12 of them with
  stock Electron twice: these two came out at 26 and 29, the fork at 27 (off) and 29 (on).
- **Linux** (Core i7-13850HX, Wayland, 60 Hz): the app and the compositor (Weston). Rows with 12 steps per second are
  medians of 9 runs.

In [Orca](https://github.com/stablyai/orca) itself, with 12 agents working (`stably/bench/orca.mjs`), the renderer goes
from 12 frames per second to 0. Renderer, GPU process and compositor together go from 3.4 to 1.6 on Linux, and without
the compositor from 7.8 to 3.4 on Windows.

[`stably/bench`](stably/bench) has the scripts that all numbers here come from:

```bash
# CPU time by process, including the system's compositor
node stably/bench/run.mjs --build stock=/path/to/electron --build fork=/path/to/stably-electron

# Compares 32 animations on screen to where they should be
POSES_OPTIONS='{"offload":true}' /path/to/stably-electron stably/bench/poses.js
```

Unit tests are part of the patch: `gfx_unittests`, `cc_unittests`, `viz_unittests` and
`accelerated_widget_mac_unittests` with `--gtest_filter=*SampledAnimation*:*KeyframeModelSampler*:*CompositorAnimationOffload*`.

With the feature turned on, 8 of Blink's `ClipPathPaintDefinitionTest`s fail as intended: they expect a frame to be
scheduled between two steps. (`blink_unittests` only build in an Electron checkout after repairing some test fakes that
Electron's own patches break.)

## Maintain it

The fork is upstream's release tag plus a few commits: this documentation, `stably/`, the npm package, the release
workflow, a line each in `shell/common/node_bindings.cc` and `shell/renderer/preload_utils.cc`, and
two in `patches/chromium`: `feat_replay_looping_animations_without_the_renderer.patch` and
`perf_don_t_run_frames_between_steps_of_main-thread_animations.patch`.

**[How to move to a new Electron release](stably/UPGRADING.md)**, and [how to release it](stably/release/README.md).

### Changes from `v45.6.1-stably.3` and earlier

Those marked loaders with special `opacity` values like `0.9962`, which rotated anything that happened to fade through
them, and had seven fixed shapes. That is gone, together with `process.versions.nativeLoaders`. Replace such elements by
regular CSS animations or version 1 of the npm package, and `DelegatedCompositing:mode/full` by
`CompositorAnimationOffload`.

On Windows, those shapes were animated by the system (DirectComposition), which needed Chromium's unfinished
`DelegatedCompositing` for the whole window. Now the GPU process draws them. For those shapes that costs this app more than
before; everything else costs less. Letting DirectComposition replay the loops, like CoreAnimation does, is possible but
hasn't been done, as we couldn't measure yet what it costs in Windows' own compositor.
