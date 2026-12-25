#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f "dist/index.html" ]; then
  npm run build
fi
exec node scripts/open.mjs
