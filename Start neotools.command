#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null; then echo "neotools needs Python 3. Get it from https://www.python.org/downloads/ and open this again."; read -r -p "Press Return to close."; exit 1; fi
python3 neotools.py start || read -r -p "Press Return to close."
