#!/bin/bash
# Switch between claude-hud and coder-hud statusline plugins.
# Usage: ./switch-hud.sh [claude-hud | coder-hud]

set -e
SETTINGS="$HOME/.claude/settings.json"

CLAUDE_HUD_CMD='bash -c '\''plugin_dir=$(ls -d "$HOME"/.claude/plugins/cache/claude-hud/claude-hud/*/ 2>/dev/null | sort -t. -k1,1n -k2,2n -k3,3n -k4,4n | tail -1); runtime=$(command -v bun 2>/dev/null || command -v node 2>/dev/null); src=$([ "$(basename "$runtime")" = "bun" ] && echo "src/index.ts" || echo "dist/index.js"); exec "$runtime" "${plugin_dir}${src}"'\'''

# Auto-detect coder-hud location
SCRIPT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CODER_HUD_CMD="node ${SCRIPT_DIR}/dist/index.js"

current() {
  if command -v jq &>/dev/null; then
    jq -r '.statusLine.command // "none"' "$SETTINGS" 2>/dev/null
  else
    grep -o '"command":\s*"[^"]*"' "$SETTINGS" | head -1 | sed 's/.*: *"//' | sed 's/"$//'
  fi
}

case "${1:-}" in
  claude-hud)
    if command -v jq &>/dev/null; then
      jq --arg cmd "$CLAUDE_HUD_CMD" '.statusLine.command = $cmd' "$SETTINGS" > "$SETTINGS.tmp" && mv "$SETTINGS.tmp" "$SETTINGS"
    else
      echo "Error: jq required for safe JSON editing" >&2; exit 1
    fi
    echo "Switched to claude-hud"
    ;;
  coder-hud)
    if command -v jq &>/dev/null; then
      jq --arg cmd "$CODER_HUD_CMD" '.statusLine.command = $cmd' "$SETTINGS" > "$SETTINGS.tmp" && mv "$SETTINGS.tmp" "$SETTINGS"
    else
      echo "Error: jq required for safe JSON editing" >&2; exit 1
    fi
    echo "Switched to coder-hud"
    ;;
  status|"")
    echo "Current statusline: $(current)"
    echo ""
    echo "Usage: $0 [claude-hud | coder-hud | status]"
    ;;
  *)
    echo "Unknown option: $1"
    echo "Usage: $0 [claude-hud | coder-hud | status]"
    exit 1
    ;;
esac
