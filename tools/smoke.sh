#!/usr/bin/env bash
# 창 없는 브라우저(크롬 · 엣지)로 사이트를 한 바퀴 돌려 본다: 탭 다섯 개 · 묶음 · 나선 · 검색 · 곡 상세.
# 멈춤(끝까지 못 감) · 스크립트 오류 · 가로 넘침을 잡는다.  쓰는 법: bash tools/smoke.sh
# (가상 시간으로 빨리 돌리므로 찍히는 ms 는 첫 경우만 믿을 만하다 — 속도는 실제 브라우저에서 잰다.)
set -u
cd "$(dirname "$0")/.."
PORT="${PORT:-8791}"
BROWSER=""
for b in "/c/Program Files/Google/Chrome/Application/chrome.exe" "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
         "$(command -v google-chrome 2>/dev/null)" "$(command -v chromium 2>/dev/null)" "$(command -v chromium-browser 2>/dev/null)"; do
  if [ -n "$b" ] && [ -x "$b" ]; then BROWSER="$b"; break; fi
done
if [ -z "$BROWSER" ]; then echo "크롬 · 엣지를 찾지 못해 건너뜁니다"; exit 2; fi
PROF="$(mktemp -d)"
PROFW="$(cygpath -w "$PROF" 2>/dev/null || echo "$PROF")"      # 윈도우 프로그램에는 윈도우 경로로
python -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!
trap 'kill "$SRV" 2>/dev/null; rm -rf "$PROF" 2>/dev/null' EXIT
sleep 1
OUT="$(timeout 150 "$BROWSER" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFW" \
  --virtual-time-budget=30000 --dump-dom "http://127.0.0.1:$PORT/tests/smoke.html" 2>/dev/null \
  | sed -n '/<pre id="out">/,/<\/pre>/p' | sed 's/<[^>]*>//g')"
echo "$OUT"
if ! echo "$OUT" | grep -q "^done"; then echo "실패: 끝까지 가지 못했습니다(멈춤 또는 시간 초과)"; exit 1; fi
if echo "$OUT" | grep -q "^ERR"; then echo "실패: 오류가 있습니다"; exit 1; fi
echo "통과"
