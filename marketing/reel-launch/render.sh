#!/usr/bin/env bash
# Renders out/beyours-launch-reel.mp4. Needs ffmpeg and libraqm (brew install ffmpeg libraqm).
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
  .venv/bin/pip -q install pillow
fi
# Pillow finds Homebrew's libraqm (Arabic text shaping) through this path.
DYLD_LIBRARY_PATH=/opt/homebrew/lib .venv/bin/python render_reel.py "$@"
