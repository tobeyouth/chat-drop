#!/bin/bash
# Generate Chat Drop extension icons.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ICONS_DIR="$SCRIPT_DIR"

node "$ICONS_DIR/generate-icons.mjs"

echo "Done!"
