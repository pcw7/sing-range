#!/usr/bin/env bash
# 배포 한 번에: 시험 → 도장 확인 → main 올리기 → site/ 를 gh-pages 로 올리기 → 빌드 대기 → 공개 주소 확인
#   bash tools/deploy.sh
# 커밋하지 않은 변경이 있거나 도장이 낡았으면 멈춘다(먼저 `python -X utf8 tools/stamp_assets.py` 후 커밋).
set -euo pipefail
cd "$(dirname "$0")/.."
BASE="https://pcw7.github.io/singrange"

node tests/run.js | tail -1
python -X utf8 tools/stamp_assets.py --check
if [ -n "$(git status --porcelain)" ]; then
  echo "커밋하지 않은 변경이 있어 멈춥니다."; git status --short; exit 1
fi
git push -q origin main
git subtree push --prefix site origin gh-pages 2>&1 | tail -1
HEAD_SHA=$(git ls-remote origin refs/heads/gh-pages | cut -c1-40)

status=""
for _ in $(seq 1 30); do
  status=$(gh api repos/pcw7/singrange/pages/builds/latest --jq '.status + " " + .commit' 2>/dev/null || true)
  [ "$status" = "built $HEAD_SHA" ] && break
  sleep 6
done
echo "빌드: ${status:-알 수 없음}"
[ "$status" = "built $HEAD_SHA" ] || { echo "빌드가 끝나지 않았습니다."; exit 1; }

fail=0
for ref in "" sw.js manifest.webmanifest icons/icon-192.png icons/icon-512.png icons/icon-maskable-512.png icons/apple-touch-icon.png $(grep -oE '(src|href)="(css|js|data)/[^"]+"' site/index.html | sed -E 's/^[a-z]+="//; s/"$//'); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 20 "$BASE/$ref")
  [ "$code" = "200" ] || { echo "$code /$ref"; fail=1; }
done
[ "$fail" = "0" ] && echo "공개 주소 확인: 모두 200 ($BASE/)" || { echo "응답이 200 이 아닌 주소가 있습니다."; exit 1; }
