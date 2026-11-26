#!/bin/bash
# Daily: rebuild the year card and push it. Run by launchd (jp.wang.github-profile).
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
cd "$(dirname "$0")/.."
git pull -q --rebase
node scripts/build.mjs
git add assets
git diff --cached --quiet && exit 0
git -c user.name=wifecooky -c user.email=wifecooky@gmail.com commit -q -m "refresh year card"
git push -q
