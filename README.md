> **Stably Fork Notice:** This repository is a fork of [electron/electron](https://github.com/electron/electron) adding **zero-CPU native OS-compositor loaders** (macOS CoreAnimation, Windows DirectComposition, and Linux Viz-only GPU offloading) with full DOM z-order support. See **[STABLY_FORK.md](STABLY_FORK.md)** for what this fork adds, measured benchmarks, and usage.


## Cutting a Stably Release

Releases are built on GitHub Actions via [`.github/workflows/release.yml`](.github/workflows/release.yml) (32-core GitHub Larger Runners for Linux/Windows, Blacksmith M4 12-vCPU for macOS, and Cloudflare R2 `sccache` for ~99% warm cache hits).

### 1. Trigger a release build

**Via GitHub CLI:**
```bash
gh workflow run release.yml --repo stablyai/electron \
  --ref v45.4.1-native-loaders \
  -f release_tag=v45.4.1-stably.2
```

**Or via GitHub UI:** **Actions → Release Patched Electron (Win + Linux + macOS) → Run workflow**:
- Set `release_tag` to `v<electron-version>-stably.<N>` (e.g. `v45.4.1-stably.2`).
- Toggle platforms (`win32-x64`, `linux-x64`, `darwin-arm64` are enabled by default; `win32-arm64`, `linux-arm64`, and `darwin-x64` cross-compile on the same runners when checked).
- Alternatively, pushing a git tag matching `v*-stably.*` triggers the workflow automatically.

When all selected targets succeed, the `publish` job generates a combined `SHASUMS256.txt` and publishes the zips to the GitHub Release for `release_tag`.

### 2. Bumping upstream Electron

1. Create/rebase a branch off the new upstream Electron tag (e.g. `v46.0.0-native-loaders`).
2. Re-apply the 3 patches in `patches/chromium/` (`poc_native_ca_spinner.patch`, `poc_native_dcomp_loaders.patch`, `poc_native_linux_viz_loaders.patch`) and update `SCCACHE_S3_KEY_PREFIX` in `.github/workflows/release.yml` (e.g. `electron-v46`).
3. Run the workflow above with `release_tag=v46.0.0-stably.1` (first build warms the R2 `sccache`; subsequent patch releases hit ~99% cache).

### 3. Consuming a release in Orca

```bash
export ELECTRON_MIRROR="https://github.com/stablyai/electron/releases/download/"
export ELECTRON_CUSTOM_DIR="v45.4.1-stably.1"
export electron_use_remote_checksums=1
```

Runtime detection: `process.versions.nativeLoaders === "1"`. On Windows, pass `--enable-features=DelegatedCompositing:mode/full` in the main process.

> **macOS `backdrop-filter` note:** Avoid placing a native loader inside an ancestor with CSS `backdrop-filter` / `backdrop-blur`. On macOS, Chromium's `CALayerOverlayProcessor` flattens blurred subtrees into a single render-pass texture, preventing individual loader `CALayer` promotion. If an overlay needs blur, apply `backdrop-filter` to a sibling background layer (e.g. a `::before` pseudo-element) rather than wrapping the loader.

---

[![Electron Logo](https://electronjs.org/images/electron-logo.svg)](https://electronjs.org)

[![GitHub Actions Build Status](https://github.com/electron/electron/actions/workflows/build.yml/badge.svg)](https://github.com/electron/electron/actions/workflows/build.yml)

:memo: Available Translations: 🇨🇳 🇧🇷 🇪🇸 🇯🇵 🇷🇺 🇫🇷 🇺🇸 🇩🇪.
View these docs in other languages on our [Crowdin](https://crowdin.com/project/electron) project.

The Electron framework lets you write cross-platform desktop applications
using JavaScript, HTML and CSS. It is based on [Node.js](https://nodejs.org/) and
[Chromium](https://www.chromium.org) and is used by the
[Visual Studio Code](https://github.com/Microsoft/vscode/) and many other [apps](https://electronjs.org/apps).

Follow [@electronjs](https://twitter.com/electronjs) on Twitter for important
announcements.

This project adheres to the Contributor Covenant
[code of conduct](https://github.com/electron/electron/tree/main/CODE_OF_CONDUCT.md).
By participating, you are expected to uphold this code. Please report unacceptable
behavior to [coc@electronjs.org](mailto:coc@electronjs.org).

## Installation

To install prebuilt Electron binaries, use [`npm`](https://docs.npmjs.com/).
The preferred method is to install Electron as a development dependency in your
app:

```sh
npm install electron --save-dev
```

For more installation options and troubleshooting tips, see
[installation](docs/tutorial/installation.md). For info on how to manage Electron versions in your apps, see
[Electron versioning](docs/tutorial/electron-versioning.md).

## Platform support

Each Electron release provides binaries for macOS, Windows, and Linux.

* macOS (Ventura and up): Electron provides 64-bit Intel and Apple Silicon / ARM binaries for macOS.
* Windows (Windows 10 and up): Electron provides `x64` (`amd64`) and `arm64` binaries for Windows.
* Linux: Electron provides `x64` (`amd64`) and `arm64` binaries for Linux. Electron supports major Linux distributions (e.g., Ubuntu, Fedora, Debian) in versions that are still supported by both Chromium and the distro maker (without requiring a paid subscription). The prebuilt binaries are built on Ubuntu.

In general, Electron tries to [align with Chromium on platform support](https://support.google.com/chrome/answer/95346).

## Electron Fiddle

Use [`Electron Fiddle`](https://github.com/electron/fiddle)
to build, run, and package small Electron experiments, to see code examples for all of Electron's APIs, and
to try out different versions of Electron. It's designed to make the start of your journey with
Electron easier.

## Resources for learning Electron

* [electronjs.org/docs](https://electronjs.org/docs) - All of Electron's documentation
* [electron/fiddle](https://github.com/electron/fiddle) - A tool to build, run, and package small Electron experiments

## Programmatic usage

Most people use Electron from the command line, but if you require `electron` inside
your **Node app** (not your Electron app) it will return the file path to the
binary. Use this to spawn Electron from Node scripts:

```javascript
const electron = require('electron')
const proc = require('node:child_process')

// will print something similar to /Users/maf/.../Electron
console.log(electron)

// spawn Electron
const child = proc.spawn(electron)
```

### Mirrors

* [China](https://npmmirror.com/mirrors/electron/)

See the [Advanced Installation Instructions](https://www.electronjs.org/docs/latest/tutorial/installation#mirror) to learn how to use a custom mirror.

## Documentation translations

We crowdsource translations for our documentation via [Crowdin](https://crowdin.com/project/electron).
We currently accept translations for Chinese (Simplified), French, German, Japanese, Portuguese,
Russian, and Spanish.

## Contributing

If you are interested in reporting/fixing issues and contributing directly to the code base, please see [CONTRIBUTING.md](CONTRIBUTING.md) for more information on what we're looking for and how to get started.

## Community

Info on reporting bugs, getting help, finding third-party tools and sample apps,
and more can be found on the [Community page](https://www.electronjs.org/community).

## License

[MIT](https://github.com/electron/electron/blob/main/LICENSE)

When using Electron logos, make sure to follow [OpenJS Foundation Trademark Policy](https://trademark-policy.openjsf.org/).
