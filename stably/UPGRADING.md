# Moving to a new Electron release

Our changes are a handful of commits on top of upstream's release tag. Everything that changes Chromium is in two files in
`patches/chromium`:

- `feat_replay_looping_animations_without_the_renderer.patch`
- `perf_don_t_run_frames_between_steps_of_main-thread_animations.patch`

You need a computer that can [build Electron](https://www.electronjs.org/docs/latest/development/build-instructions-gn),
with [`@electron/build-tools`](https://github.com/electron/build-tools) (`e`). A Mac is best, since the macOS part can only
be tested there.

## 1. Carry the commits over

On the branch of the last release:

```bash
stably/upgrade.sh 46.0.0
```

This creates the branch `v46.0.0-native-loaders` from upstream's tag, cherry-picks our commits, and sets
[`stably/VERSION`](VERSION).

## 2. Apply the patches to the new Chromium

```bash
e sync --3
```

This fetches the Chromium that the release needs, and applies Electron's patches and ours with a three-way merge. If it stops
at one of ours, go to `src`, where Chromium is:

```bash
git status                # what is in conflict
# Edit the files, then:
git add -u && git am --continue
cd electron && e patches chromium && git commit -am "chore: update patches"
```

Then run `e sync --3` again, until it finishes.

| Update | What to expect |
| --- | --- |
| Patch release (45.8.2 → 45.8.3) | Usually nothing to do |
| New major version | Some conflicts, mostly in lists of includes where both sides have added a line: keep both |

We have tried the patches of 45.8.2 on later versions. That was only the merge, without building the result:

| | Conflicts | Those that aren't just lines next to each other |
| --- | --- | --- |
| 46.0.0-beta.8 | 10, in 7 of 49 files | `output_presenter_gl.cc`: `CARendererLayerParams` takes three more arguments. Add them to our call. |
| 47.0.0-nightly.20261222 | 12, in 9 of 49 files | The same |

## 3. Build and test

```bash
e build electron
e build cc_unittests viz_unittests gfx_unittests accelerated_widget_mac_unittests   # the last one only on macOS
```

In `src/out/Release`, or whatever your build folder is called:

```bash
FILTER='*SampledAnimation*:*KeyframeModelSampler*:*CompositorAnimationOffload*'
for test in viz_unittests gfx_unittests accelerated_widget_mac_unittests; do ./$test --gtest_filter="$FILTER"; done
./cc_unittests                                                 # everything, with the feature off
./cc_unittests --enable-features=CompositorAnimationOffload    # and on
```

Then check the app itself. This opens windows, compares 32 animations on screen to where they should be, and makes sure that
the renderer sleeps meanwhile:

```bash
stably/release/check.sh 46.0.0 "$PWD/../out/Release/Electron.app/Contents/MacOS/Electron"
```

**All of it has to pass.** A conflict that was resolved the wrong way can still compile, and show a spinner in the wrong place
or not at all.

## 4. Release

1. Push the branch, and follow [Releasing](release/README.md). CI repeats the checks on Windows, Linux and macOS.
2. Measure it with [`stably/bench`](bench) and update the table in [STABLY_FORK.md](../STABLY_FORK.md#benchmarks-and-tests).
3. Make it the default branch: `gh repo edit stablyai/electron --default-branch v46.0.0-native-loaders`.

## 5. Update Orca

In [stablyai/orca](https://github.com/stablyai/orca), change `electron` in `package.json` as usual, and in
`config/stably-electron-release.json` the version, the tag, and the checksums from the release's `SHASUMS256.txt`.

Orca doesn't have to wait for this. If the two versions differ, it is packaged with upstream's Electron, and the setting for
low-power animations is hidden until they match again.
