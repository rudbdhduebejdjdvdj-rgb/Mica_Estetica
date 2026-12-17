#!/bin/bash
set -e
cd "$(dirname "$0")"
PY="$HOME/ultron/.venv/bin/python"
if [ ! -x "$PY" ]; then echo "No encuentro $PY. Crea el entorno e instala Python."; exit 1; fi
exec "$PY" server.py --host 127.0.0.1 --port 8765 --tv-ip 192.168.0.156
