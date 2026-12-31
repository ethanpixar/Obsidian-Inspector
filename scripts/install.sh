#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_MJS="${SCRIPT_DIR}/install.mjs"

if [[ $# -eq 0 ]]; then
  exec node "${INSTALL_MJS}" --antigravity
else
  exec node "${INSTALL_MJS}" "$@"
fi
