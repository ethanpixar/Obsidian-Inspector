#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNINSTALL_MJS="${SCRIPT_DIR}/uninstall.mjs"

exec node "${UNINSTALL_MJS}" "$@"
