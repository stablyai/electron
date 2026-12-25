#!/usr/bin/env bash
# Starts a build, compares animations on screen to where they should be, and
# makes sure that the renderer sleeps meanwhile. Takes the version and the
# command to run Electron, with absolute paths:
#
#   stably/release/check.sh 45.8.2 /path/to/electron [switches]
set -euo pipefail

version=$1
shift
electron=("$@")
stably=$(cd "$(dirname "$0")/.." && pwd)
if command -v cygpath >/dev/null; then stably=$(cygpath -m "$stably"); fi
cd "$(mktemp -d)"

# expect_output <line> <arguments>. On Windows, bash only waits for Electron
# because of the pipe, and doesn't get its exit code.
expect_output() {
  "${electron[@]}" "${@:2}" 2>&1 | tee output.txt || true
  grep -q "^$1" output.txt || { echo "Expected: $1" >&2; exit 1; }
}
expect_output "Electron $version, compositorAnimationOffload: 1" "$stably/release/check.js" "$version"
expect_output "failed: none" "$stably/bench/poses.js"

# expect_frames <scenario> <condition on frames per second>
expect_frames() {
  rm -f frames.json
  BENCH_OPTIONS='{"scenario":"'"$1"'","offload":true,"warmup":3,"duration":1,"trace":3,"output":"frames.json"}' \
    "${electron[@]}" "$stably/bench" 2>&1 | cat
  node -e '
    const { frames, error } = JSON.parse(fs.readFileSync("frames.json"))
    console.log(process.argv[1], error ?? frames)
    const { rendererMainFrames, rendererFrames, displayFrames } = frames
    process.exit(eval(process.argv[2]) ? 0 : 1)' "$1" "$2"
}
# On macOS CoreAnimation draws the spinners, and Electron displays nothing.
expect_frames spin-50 'rendererFrames === 0 && (process.platform === "darwin" || displayFrames >= 20)'
expect_frames cursor 'rendererMainFrames < 20 && displayFrames >= 1'
