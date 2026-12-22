#!/bin/bash
# Rescan ~/neotools, then serve the dashboard at http://127.0.0.1:4747/dashboard/
# Only listens on this computer (127.0.0.1). Press Ctrl+C to stop.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
python3 -I "$ROOT/dashboard/scan.py" "$ROOT" || exit 1
(sleep 1; open "http://127.0.0.1:4747/dashboard/") &
exec python3 -I "$ROOT/dashboard/server.py" 4747
