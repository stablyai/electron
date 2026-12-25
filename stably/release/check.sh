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

"${electron[@]}" "$stably/release/check.js" "$version"
"${electron[@]}" "$stably/bench/poses.js"

# expect <scenario> <condition on frames per second>
expect() {
  BENCH_OPTIONS='{"scenario":"'"$1"'","offload":true,"warmup":3,"duration":1,"trace":3,"output":"frames.json"}' \
    "${electron[@]}" "$stably/bench"
  node -e '
    const { frames, error } = JSON.parse(fs.readFileSync("frames.json"))
    console.log(process.argv[1], error ?? frames)
    const { rendererMainFrames, rendererFrames, displayFrames } = frames
    process.exit(eval(process.argv[2]) ? 0 : 1)' "$1" "$2"
}
# On macOS CoreAnimation draws the spinners, and Electron displays nothing.
expect spin-50 'rendererFrames === 0 && (process.platform === "darwin" || displayFrames >= 20)'
expect cursor 'rendererMainFrames < 20 && displayFrames >= 1'
