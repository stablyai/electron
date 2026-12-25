# Releasing

1. Set [`stably/VERSION`](../VERSION), e.g. to `45.8.2-stably.2`, and push the commit.
2. Optionally try it: `gh workflow run release.yml --repo stablyai/electron --ref <branch>` builds without releasing.
3. Push the tag: `git tag v$(cat stably/VERSION) && git push stablyai v$(cat stably/VERSION)`. CI builds Windows and
   Linux, runs [`check.sh`](check.sh) on a machine for each of them, attests the provenance of the files, and adds them to
   a draft release.
4. Add macOS. Without a runner for it (repository variable `MAC_RUNNER`) that happens on a Mac:

   ```bash
   e init --root="$BUILD_ROOT" --import=release --remote-build=none release
   # Add to "gen.args" in ~/.electron_build_tools/configs/evm.release.json, as the release workflow does:
   #   symbol_level = 0, blink_symbol_level = 0, v8_symbol_level = 0,
   #   target_cpu = "arm64" (or "x64"), override_electron_version = "45.8.2"
   e sync && e build electron:electron_dist_zip
   cp "$BUILD_ROOT/src/out/Release/dist.zip" electron-v45.8.2-darwin-arm64.zip
   # Unpack it with `ditto -xk`, not `unzip`, and check it. This opens windows.
   stably/release/check.sh 45.8.2 "$PWD/app/Electron.app/Contents/MacOS/Electron"
   stably/release/upload.sh v45.8.2-stably.2 electron-v45.8.2-darwin-arm64.zip
   ```

5. Publish the draft: `gh release edit v45.8.2-stably.2 --repo stablyai/electron --draft=false --latest`.

Files built by CI can be verified with `gh attestation verify <file> --repo stablyai/electron`.
