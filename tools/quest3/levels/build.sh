#!/usr/bin/env bash
# Odtwarza godot/BagaBooQuest/levels z oryginalnej gry: przechwycenie scen i wypalenie światła, w czterech równoległych partiach.
# Wymaga: npm ci w katalogu głównym i w tests/, npm install w tools/quest3, przeglądarka Chromium (CHROMIUM_PATH). Użycie: tools/quest3/levels/build.sh [katalog surowych danych]
set -euo pipefail
cd "$(dirname "$0")/../../.."; RAW="${1:-$(mktemp -d)}"; OUT=godot/BagaBooQuest/levels
mapfile -t PARTS < <(node -e "const l=JSON.parse(require('fs').readFileSync('godot/BagaBooQuest/game-data.json')).levels.filter(x=>x.kind!='virtual').map(x=>x.id);for(let k=0;k<4;k++)console.log(l.filter((x,i)=>i%4==k).join())")
pids=(); for p in "${PARTS[@]}"; do [ -n "${BAKE_ONLY:-}" ] && continue; node tools/quest3/levels/capture.mjs "$RAW" "$p" & pids+=($!); done; for p in "${pids[@]:-}"; do [ -n "$p" ] && wait "$p"; done
pids=(); for p in "${PARTS[@]}"; do node tools/quest3/levels/bake.mjs "$RAW" "$OUT" "$p" & pids+=($!); done; for p in "${pids[@]}"; do wait "$p"; done
