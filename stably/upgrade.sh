#!/usr/bin/env bash
# Puts our commits on top of another Electron release, in a new branch:
#
#   stably/upgrade.sh 46.0.0
#
# Run it on the branch of the last release. If a commit conflicts, resolve it,
# `git cherry-pick --continue`, and run this again. See stably/UPGRADING.md.
set -euo pipefail
cd "$(dirname "$0")/.."

new=${1#v}
branch=v$new-native-loaders
[[ -z $(git status --porcelain --untracked-files=no) ]] || { echo "Commit or finish what you are doing first." >&2; exit 1; }

if [[ $(git branch --show-current) != "$branch" ]]; then
  old=$(cut -d - -f 1 stably/VERSION)
  for tag in "v$old" "v$new"; do
    git rev-parse -q --verify "refs/tags/$tag" >/dev/null ||
      git fetch --no-tags https://github.com/electron/electron.git "refs/tags/$tag:refs/tags/$tag"
  done
  commits=v$old..$(git rev-parse HEAD)
  git switch -c "$branch" "v$new"
  git cherry-pick "$commits"
fi

echo "$new-stably.1" >stably/VERSION
perl -pi -e "s/(SCCACHE_S3_KEY_PREFIX: electron-v)\d+/\${1}${new%%.*}/" .github/workflows/release.yml
git commit -qam "chore: prepare v$new-stably.1"
echo "$branch is ready. Next: e sync --3"
