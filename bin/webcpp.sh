#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
WEBCPP_JS="$SCRIPT_DIR/webcpp.js"

if [[ ! -f "$WEBCPP_JS" ]]; then
  echo "Error: webcpp driver not found at $WEBCPP_JS" >&2
  exit 1
fi

exec node "$WEBCPP_JS" "$@"
