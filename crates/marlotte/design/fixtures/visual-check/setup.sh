#!/usr/bin/env bash
# Installs what capture.cjs needs into <repo>/target/visual-check-node (gitignored): the exact tailwindcss, postcss
# and playwright-core in package.json and package-lock.json beside this script, then Playwright's chromium headless
# shell if its revision is not already in the Playwright browser cache. Safe to run again: it changes nothing that is
# already in place.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../../../../.." && pwd)"
prefix="$repo/target/visual-check-node"
playwright="$prefix/node_modules/playwright-core"

mkdir -p "$prefix"
if [ ! -d "$playwright" ] \
  || ! cmp -s "$here/package.json" "$prefix/package.json" \
  || ! cmp -s "$here/package-lock.json" "$prefix/package-lock.json"; then
  cp "$here/package.json" "$here/package-lock.json" "$prefix/"
  npm ci --prefix "$prefix" --ignore-scripts --no-audit --no-fund
fi

# The headless shell's install location for this playwright-core; the browser is there once INSTALLATION_COMPLETE is.
shell="$(node "$playwright/cli.js" install --dry-run chromium-headless-shell | sed -n 's/^ *Install location: *//p' | head -n 1)"
if [ -z "$shell" ]; then
  echo "setup.sh: could not read the headless shell's install location from playwright-core" >&2
  exit 1
fi
if [ ! -f "$shell/INSTALLATION_COMPLETE" ]; then
  node "$playwright/cli.js" install chromium-headless-shell
fi
echo "visual-check-node ready: $(node -p "require(process.argv[1]+'/package.json').version" "$playwright")"
