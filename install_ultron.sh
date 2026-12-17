#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
PY="$HOME/ultron/.venv/bin/python"
if [ ! -x "$PY" ]; then echo "No encuentro ~/ultron/.venv"; exit 1; fi
"$PY" -m pip install -r requirements-ultron.txt
echo "Dependencias instaladas. Inicia con: $PY ultron_core.py"
