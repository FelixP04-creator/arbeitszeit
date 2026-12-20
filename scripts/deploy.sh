#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

REMOTE="$(git remote get-url origin)"
STAGE="$ROOT/.deploy"

npm run build

rm -rf "$STAGE"
mkdir -p "$STAGE"
cp -R dist/. "$STAGE/"
cd "$STAGE"

git init -q
git checkout -q -b gh-pages
git add -A
git -c user.name="Stundenklar Deploy" \
    -c user.email="felixp04@users.noreply.github.com" \
    commit -qm "Deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)"
git push -f "$REMOTE" gh-pages

cd "$ROOT"
rm -rf "$STAGE"
echo "Deployed: https://felixp04-creator.github.io/arbeitszeit/"
