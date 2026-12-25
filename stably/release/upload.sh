#!/usr/bin/env bash
# Adds Electron zips to a release, creating it as a draft if necessary, and
# updates SHASUMS256.txt. CI does this for what it has built; run it by hand to
# add local builds:
#
#   stably/release/upload.sh v45.8.2-stably.2 electron-v45.8.2-darwin-arm64.zip
set -euo pipefail

repo=stablyai/electron
tag=$1
shift

version=${tag#v}
for zip in "$@"; do
  if [[ ! $(basename "$zip") =~ ^electron-v"${version%%-*}"-(darwin|linux|win32)-(arm64|x64)(-symbols)?\.zip$ ]]; then
    echo "Unexpected file name: $zip" >&2
    exit 1
  fi
done

if ! gh release view "$tag" --repo "$repo" >/dev/null 2>&1; then
  gh release create "$tag" --repo "$repo" --draft --verify-tag \
    --title "Stably Electron $tag" \
    --notes-file "$(dirname "$0")/notes.md"
fi
gh release upload "$tag" "$@" --repo "$repo" --clobber

# List everything in the release, whoever has added it. GitHub computes these
# hashes itself, so also make sure that it got what is here.
sums=$(mktemp -d)/SHASUMS256.txt
gh release view "$tag" --repo "$repo" --json assets --jq \
  '.assets[] | select(.name | endswith(".zip")) | (.digest | ltrimstr("sha256:")) + " *" + .name' |
  sort -k 2 >"$sums"
for zip in "$@"; do
  hash=$(openssl dgst -sha256 -r "$zip" | cut -d ' ' -f 1)
  grep -qxF "$hash *$(basename "$zip")" "$sums" || {
    echo "GitHub has a different $(basename "$zip")" >&2
    exit 1
  }
done
gh release upload "$tag" "$sums" --repo "$repo" --clobber
cat "$sums"
