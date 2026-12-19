#!/usr/bin/env bash
# Reset SAIG #23/#32 (:3052) SQLite knowledge_base.db to clean demo state:
# - Clears dirty test tickets (e.g. "林女士实测", "Guest Alex") and duplicate/test chat sessions
# - Re-seeds official corpora (unified 1901–1910 era) and clean showcase records
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if [ -x ".venv/bin/python" ]; then
  PY_BIN=".venv/bin/python"
else
  PY_BIN="$(command -v python3.12 || command -v python3)"
fi

"$PY_BIN" - <<'PY'
import json
from server import reset_demo_data

summary = reset_demo_data()
print("[reset-demo] Clean demo database seeded:", json.dumps(summary, ensure_ascii=False))
PY

# If :3052 is currently running and already exposes /api/demo/reset, trigger an in-memory refresh too
if command -v curl >/dev/null 2>&1; then
  curl -fsS -X POST "http://127.0.0.1:${PORT:-3052}/api/demo/reset" >/dev/null 2>&1 || true
fi
