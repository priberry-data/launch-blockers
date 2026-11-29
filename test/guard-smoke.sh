#!/usr/bin/env bash
# Runs the installed deploy guard the way Claude Code runs a hook: the exact command written to
# .claude/settings.json, through bash, with the hook JSON on stdin and CLAUDE_PROJECT_DIR set.
# On Windows this runs in Git Bash, the shell Claude Code uses there, and it tries the project folder
# both as Windows writes it (C:\...) and as Git Bash writes it (/c/...).
# Run from the repo root: bash test/guard-smoke.sh
set -euo pipefail
ROOT=$(pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
native() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
fail() { echo "FAIL: $*" >&2; exit 1; }

for s in leaky clean; do
  cp -R "$ROOT/samples/$s" "$work/$s"
  node "$ROOT/bin/launch-blockers.mjs" install "$(native "$work/$s")" >/dev/null
done

# The guard's entry in settings.json, exactly as install wrote it.
hookcmd() {
  node -e 'const s = require(process.argv[1]); const h = s.hooks.PreToolUse.flatMap((m) => m.hooks).find((h) => h.command.includes("/hooks/launch-blockers/guard.mjs")); if (!h) process.exit(1); process.stdout.write(h.command)' "$(native "$1/.claude/settings.json")"
}
# run <sample> <project dir as Claude Code passes it> <shell command the agent wants to run>
run() {
  local cmd json
  cmd=$(hookcmd "$work/$1")
  json=$(node -e 'process.stdout.write(JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: process.argv[2] }, cwd: process.argv[1] }))' "$2" "$3")
  printf '%s' "$json" | CLAUDE_PROJECT_DIR="$2" bash -c "$cmd"
}
decision() { node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { const o = s ? JSON.parse(s) : null; process.stdout.write(o ? o.hookSpecificOutput?.permissionDecision ?? "none" : "empty"); })'; }

forms=("native" "posix")
for form in "${forms[@]}"; do
  if [ "$form" = native ]; then L=$(native "$work/leaky"); C=$(native "$work/clean"); else L="$work/leaky"; C="$work/clean"; fi
  [ "$form" = posix ] && [ "$L" = "$(native "$work/leaky")" ] && continue # not Windows: one form is enough

  out=$(run leaky "$L" "vercel --prod")
  [ "$(printf '%s' "$out" | decision)" = deny ] || fail "$form: vercel --prod on a leaky project wasn't refused: $out"
  printf '%s' "$out" | grep -q VITE_OPENAI_API_KEY || fail "$form: the refusal doesn't name the leaked key"

  out=$(run leaky "$L" 'bash -c "wrangler pages deploy dist"')
  [ "$(printf '%s' "$out" | decision)" = deny ] || fail "$form: wrangler behind bash -c wasn't refused: $out"

  out=$(run leaky "$L" "npm test")
  [ -z "$out" ] || fail "$form: npm test isn't a deploy, but the guard answered: $out"

  out=$(run leaky "$L" "git push origin main")
  [ "$(printf '%s' "$out" | decision)" = ask ] || fail "$form: git push to main wasn't asked: $out"

  out=$(run clean "$C" "vercel --prod")
  [ "$(printf '%s' "$out" | decision)" = none ] || fail "$form: a CLEAR check granted or refused permission: $out"
  printf '%s' "$out" | grep -q CLEAR || fail "$form: the clean project wasn't CLEAR: $out"
  echo "ok: guard ($form paths)"
done

# If node can't run, the command is held (exit 2), never let through.
set +e
printf '%s' '{"tool_name":"Bash","tool_input":{"command":"vercel --prod"}}' | PATH=/nonexistent CLAUDE_PROJECT_DIR="$(native "$work/leaky")" "$BASH" -c "$(hookcmd "$work/leaky")" 2>/dev/null
code=$?
set -e
[ "$code" = 2 ] || fail "with no node on PATH the guard exited $code, not 2"
echo "ok: held when node is missing"

# The Claude Code plugin: the command from hooks/hooks.json, with CLAUDE_PLUGIN_ROOT pointing at a copy of the
# plugin's hooks/ folder that has no node_modules near it (a plugin is fetched without them).
mkdir -p "$work/plugin"
cp -R "$ROOT/hooks" "$work/plugin/hooks"
plugcmd=$(node -e 'process.stdout.write(require(process.argv[1]).hooks.PreToolUse[0].hooks[0].command)' "$(native "$ROOT/hooks/hooks.json")")
for form in native posix; do
  if [ "$form" = native ]; then P=$(native "$work/plugin"); L=$(native "$work/leaky"); else P="$work/plugin"; L="$work/leaky"; fi
  [ "$form" = posix ] && [ "$P" = "$(native "$work/plugin")" ] && continue
  json=$(node -e 'process.stdout.write(JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "vercel --prod" }, cwd: process.argv[1] }))' "$L")
  out=$(printf '%s' "$json" | (cd "$work" && CLAUDE_PLUGIN_ROOT="$P" CLAUDE_PROJECT_DIR="$L" bash -c "$plugcmd"))
  [ "$(printf '%s' "$out" | decision)" = deny ] || fail "plugin ($form): vercel --prod on a leaky project wasn't refused: $out"
  echo "ok: plugin guard ($form paths)"
done
set +e
printf '%s' '{"tool_name":"Bash","tool_input":{"command":"vercel --prod"}}' | PATH=/nonexistent CLAUDE_PLUGIN_ROOT="$(native "$work/plugin")" "$BASH" -c "$plugcmd" 2>/dev/null
code=$?
set -e
[ "$code" = 2 ] || fail "plugin: with no node on PATH the guard exited $code, not 2"
echo "ok: plugin guard held when node is missing"
