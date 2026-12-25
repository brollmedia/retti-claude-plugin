#!/bin/sh
# Retti's connection header (the same pattern as post-prod's bin/post-prod-headers.sh). Claude Code runs this as the MCP
# server's headersHelper on every connection and sends what it prints. "Connect your Claude" on retti.ai leaves a personal
# key in ~/.claude/retti.key (one line, rti_live_...). With a key it prints the Bearer header; without one it prints only
# the plugin version and Claude Code signs in the usual way (OAuth, /mcp in the terminal). Only a key's own characters
# ever go out. RETTI_CONFIG_DIR moves the file's folder (tests).
k="${RETTI_KEY:-}"
f="${RETTI_CONFIG_DIR:-$HOME/.claude}/retti.key"
if [ -z "$k" ] && [ -f "$f" ]; then k=$(tr -d ' \r\n\t' < "$f"); fi
case "$k" in
  *[!A-Za-z0-9_-]*) k="" ;;
esac
root="${CLAUDE_PLUGIN_ROOT:-$(dirname "$0")/..}"
v=$(sed -n 's/.*"version"[^"]*"\([0-9][0-9.]*\)".*/\1/p' "$root/.claude-plugin/plugin.json" 2>/dev/null | head -n 1)
case "$v" in
  *[!0-9.]*|'') v="" ;;
esac
vh=""
[ -n "$v" ] && vh=$(printf '"X-Retti-Plugin":"%s"' "$v")
case "$k" in
  rti_live_*) if [ -n "$vh" ]; then printf '{"Authorization":"Bearer %s",%s}\n' "$k" "$vh"; else printf '{"Authorization":"Bearer %s"}\n' "$k"; fi ;;
  *) if [ -n "$vh" ]; then printf '{%s}\n' "$vh"; else printf '{}\n'; fi ;;
esac
