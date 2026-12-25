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
export ELECTRON_CUSTOM_DIR="v45.8.2-stably.2"
export electron_use_remote_checksums=1
npm install electron@45.8.2
```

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
- moves a bitmap (`<img>`, `<canvas>`, `<video>`); use an inline SVG or a background image;
- moves something that has to be drawn as a group first: `filter`, `backdrop-filter`, `mask`, `mix-blend-mode`, a rounded
  `overflow: hidden`, or `opacity` on an element with several overlapping layers;
- is nested in another looping transform, or in a scroller that moves along with it;
- leaves the plane of the screen (3D);
- is much larger than the window;
- can't be approximated to within a quarter of a pixel by 128 samples per loop, for example because something flashes by
  within a fraction of a percent of it;
- has more than two keyframes and an `easing` of its own (in the Web Animations API; the one of CSS is per keyframe).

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

To move to a new Electron release:

1. `git switch -c v<version>-native-loaders v<version>` and cherry-pick these commits.
2. `e sync`. If the patch doesn't apply, fix it up in `src`, `git am --continue`, and run `e patches chromium`.
3. Build and run the tests above, with the feature off and on.
4. Set `stably/VERSION`, and update `SCCACHE_S3_KEY_PREFIX` in the release workflow for a new major version.

Then [release it](stably/release/README.md).

### Changes from `v45.6.1-stably.3` and earlier

Those marked loaders with special `opacity` values like `0.9962`, which rotated anything that happened to fade through
them, and had seven fixed shapes. That is gone, together with `process.versions.nativeLoaders`. Replace such elements by
regular CSS animations or version 1 of the npm package, and `DelegatedCompositing:mode/full` by
`CompositorAnimationOffload`.

On Windows, those shapes were animated by the system (DirectComposition), which needed Chromium's unfinished
`DelegatedCompositing` for the whole window. Now the GPU process draws them. For those shapes that costs this app more than
before; everything else costs less. Letting DirectComposition replay the loops, like CoreAnimation does, is possible but
hasn't been done, as we couldn't measure yet what it costs in Windows' own compositor.
