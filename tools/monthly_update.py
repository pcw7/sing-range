"""매달 인기차트 갱신을 한 번에: 지난달 차트 받기 → 값 점검 → 음역 붙이기 → data.js → 도장.

사용:
    python -X utf8 tools/monthly_update.py             # 지난달 차트가 이미 있으면 아무것도 하지 않는다
    python -X utf8 tools/monthly_update.py --check     # 받아서 점검만 한다(파일을 바꾸지 않는다)

깃허브가 매달 돌린다(.github/workflows/monthly-chart.yml). 받은 값이 이상하면 파일을 쓰기 전에 멈추고(끝 값 1), 결과가 줄어도 멈춘다.
"""
import argparse
import json
import os
import subprocess
import sys

import fetch_tj_chart as tj
from build_data import OUT_JS, ROOT, chart_files, load_chart

MIN_ROWS = 80        # 장르마다 이만큼은 있어야 한다(보통 100)
MIN_OVERLAP = 0.5    # 바로 앞 차트와 겹치는 비율(2026-10 → 11 은 장르마다 0.88 ~ 0.97)


def problems(new, old):
    """새 차트가 이상하면 까닭 목록. 빈 목록이면 괜찮다."""
    bad = []
    for key, label, _ in tj.GENRES:
        rows = new["charts"].get(key, [])
        if len(rows) < MIN_ROWS:
            bad.append(f"{label}: {len(rows)}곡뿐")
            continue
        ranks = [r["rank"] for r in rows]
        if sorted(ranks) != list(range(1, len(rows) + 1)):
            bad.append(f"{label}: 순위가 1부터 이어지지 않음")
        if len({r["tj"] for r in rows}) != len(rows):
            bad.append(f"{label}: 같은 곡이 두 번 나옴")
        if any(not r["title"] or not r["artist"] for r in rows):
            bad.append(f"{label}: 제목이나 가수가 빈 줄이 있음")
        before = {r["tj"] for r in old["charts"].get(key, [])}
        if before:
            share = len(before & {r["tj"] for r in rows}) / len(rows)
            if share < MIN_OVERLAP:
                bad.append(f"{label}: 앞 차트와 겹치는 곡이 {share:.0%} 뿐")
    return bad


def counts():
    """지금 data.js 의 (곡 수, 최고음 있는 곡 수)."""
    text = OUT_JS.read_text(encoding="utf-8")
    songs = json.loads(text[text.index("{"):text.rindex("}") + 1])["songs"]
    return len(songs), sum(1 for s in songs if s["high"] is not None)


def run(*args):
    subprocess.run([sys.executable, "-X", "utf8", *args], cwd=ROOT, check=True)


def tell(changed, month):
    """깃허브의 다음 단계에 결과를 넘긴다."""
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"changed={'true' if changed else 'false'}\nmonth={month}\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--check", action="store_true", help="받아서 점검만 하고 파일은 바꾸지 않는다")
    args = ap.parse_args()

    start, end = (d.isoformat() for d in tj.last_month())
    month = start[:7]
    path = ROOT / "db" / "chart" / f"tj_{start}_{end}.json"
    if path.exists() and not args.check:
        print(f"{month} 차트는 이미 있습니다. 할 일이 없습니다.")
        tell(False, month)
        return

    earlier = [p for p in chart_files() if p.name < path.name]
    old = load_chart(earlier[-1] if earlier else chart_files()[-1])
    new = tj.collect(start, end)
    bad = problems(new, old)
    if bad:
        sys.exit("차트가 이상해서 멈춥니다: " + " · ".join(bad))
    print(f"{month} 차트 점검 통과: " + " · ".join(f"{g['label']} {len(new['charts'][g['key']])}" for g in new["genres"]))
    if args.check:
        tell(False, month)
        return

    before = counts()
    path.write_text(json.dumps(new, ensure_ascii=False, indent=1), encoding="utf-8")
    run("tools/import_namu.py")
    run("tools/build_data.py")
    run("tools/stamp_assets.py")
    after = counts()
    print(f"곡 {before[0]} → {after[0]} · 최고음 있는 곡 {before[1]} → {after[1]}")
    if after[0] < before[0] or after[1] < before[1]:
        sys.exit("곡이나 음역 값이 줄었습니다. 올리지 않고 멈춥니다.")
    tell(True, month)


if __name__ == "__main__":
    main()
