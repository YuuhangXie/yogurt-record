#!/bin/sh
# After a version bump reaches main, tag that exact commit to build a release draft.
set -eu
cd "$(dirname "$0")/../.."

version=${1:-}
printf '%s\n' "$version" | grep -qE '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-beta\.[1-9][0-9]*)?$' ||
  { echo 'Usage: sh app/scripts/release.sh X.Y.Z[-beta.N]' >&2; exit 1; }
[ "$(git branch --show-current)" = main ] || { echo 'Release from main.' >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo 'Commit or stash local changes first.' >&2; exit 1; }
git fetch origin refs/heads/main:refs/remotes/origin/main
[ "$(git rev-parse HEAD)" = "$(git rev-parse refs/remotes/origin/main)" ] ||
  { echo 'Local main must match origin/main.' >&2; exit 1; }
[ "$version" = "$(node -p "require('./app/package.json').version")" ] ||
  { echo 'Merge the matching app/package.json version before tagging.' >&2; exit 1; }

git tag -a "v$version" -m "Yogurt Record $version"
git push origin "refs/tags/v$version"
echo "GitHub Actions will build v$version. Beta tags publish a prerelease after validation."
