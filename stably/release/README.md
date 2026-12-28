# Releasing

1. Set [`stably/VERSION`](../VERSION), e.g. to `45.8.2-stably.4`, and push the commit.
2. Optionally try it: `gh workflow run release.yml --repo stablyai/electron --ref <branch> -f targets="linux-x64"` builds
   without releasing.
3. Push the tag: `git tag v$(cat stably/VERSION) && git push stablyai v$(cat stably/VERSION)`. CI builds macOS, Windows and
   Linux, runs [`check.sh`](check.sh) on a machine for each of them, attests the provenance of the files, and adds them to
   a draft release.
4. Publish the draft: `gh release edit v45.8.2-stably.4 --repo stablyai/electron --draft=false --latest`.

The files can be verified with `gh attestation verify <file> --repo stablyai/electron`.

## Runners

| | Runner | Price | x64 | ARM |
| --- | --- | --- | --- | --- |
| Compile macOS | [WarpBuild](https://www.warpbuild.com/docs/ci/cloud-runners) `warp-macos-26-arm64-12x` | $0.16/minute | 201 min, $32 | 120 min, $19 |
| Compile Windows | `warp-windows-2025-x64-32x` | $0.128/minute | 187 min, $24 | 271 min, $35 |
| Compile Linux | `warp-ubuntu-2404-x64-16x-xfast` | $0.048/minute | 80 min, $4 (44% cached) | 156 min, $8 |
| Everything else | GitHub's standard runners | Free, since this repository is public | | |

The repository variables `MAC_RUNNER`, `WIN_RUNNER` and `LINUX_RUNNER` replace them.

A new Electron release costs about $125 for all six. Compiled files are cached with
[sccache](https://github.com/mozilla/sccache), so building the same code again takes about half the time or less: 51 minutes
for macOS on ARM, 100 for Windows on x64 and 30 for Linux on x64. Changing a compiler flag, such as `symbol_level`, starts
from nothing.

## Crash dumps

`electron-v*-symbols.zip` turns the addresses in a crash dump into functions and line numbers. Use the symbols of exactly
the build that has crashed, with [`minidump-stackwalk`](https://github.com/rust-minidump/rust-minidump/tree/main/minidump-stackwalk):

```bash
unzip electron-v45.8.2-darwin-arm64-symbols.zip -d symbols
minidump-stackwalk --symbols-path symbols/breakpad_symbols crash.dmp
```

## Without CI

```bash
e init --root="$BUILD_ROOT" --import=release --remote-build=none release
# Add to "gen.args" in ~/.electron_build_tools/configs/evm.release.json, as the release workflow does:
#   symbol_level = 1, target_cpu = "arm64" (or "x64"), override_electron_version = "45.8.2"
e sync && e build electron:electron_dist_zip electron:electron_symbols
cp "$BUILD_ROOT/src/out/Release/dist.zip" electron-v45.8.2-darwin-arm64.zip
stably/release/zip-symbols.py "$BUILD_ROOT/src/out/Release" electron-v45.8.2-darwin-arm64-symbols.zip
# Unpack it with `ditto -xk`, not `unzip`, and check it. This opens windows.
stably/release/check.sh 45.8.2 "$PWD/app/Electron.app/Contents/MacOS/Electron"
stably/release/upload.sh v45.8.2-stably.4 electron-v45.8.2-darwin-arm64*.zip
```

Files made this way have no provenance: say so in the release's notes.
