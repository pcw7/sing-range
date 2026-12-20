"""검색 등으로 따로 찾은 음역(db/inbox/*.csv)을 검사해서 db/songs.csv 에 넣는다.

받는 표의 열: tj,제목,가수,성별,최저음,최고음,출처,근거,비고
  - 최고음이 빈 줄은 넣지 않는다.
  - 음 표기는 한국식(2옥타브 라), 영문(A4), 일본식(hiA · mid2G · mid1C · lowG · hihiA)을 읽는다.
  - songs.csv 에 이미 최고음이 있는 곡은 건드리지 않는다. 최저음만 있던 곡은 그 최저음을 이어받는다.
  - 예외: 적힌 최고음이 가성뿐인 곡(메모에 '최고음은 가성')은 그보다 낮은 진성 최고음이 오면 바꾸고, 가성 값은 메모로 옮긴다.
  - 넣은 줄은 출처 칸에 URL 이 들어가고 검증 칸은 비워 둔다(미검증).

사용:
    python tools/merge_inbox.py db/inbox/search_top.csv --dry     # 넣지 않고 결과만 보기
    python tools/merge_inbox.py db/inbox/search_top.csv
"""
import argparse
import csv
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_data import CSV_COLUMNS, FALSETTO_MEMO, SONGS_CSV, parse_note  # noqa: E402

NAMES = ["도", "도#", "레", "레#", "미", "파", "파#", "솔", "솔#", "라", "라#", "시"]
J_BASE = {"lowlow": 21, "low": 33, "mid1": 45, "mid2": 57, "hi": 69, "hihi": 81, "hihihi": 93}
J_STEP = {"A": 0, "B": 2, "C": 3, "D": 5, "E": 7, "F": 8, "G": 10}
RE_J = re.compile(r"(?<![A-Za-z])(?i:(lowlow|low|mid1|mid2|hihihi|hihi|hi))\s*([A-G])\s*([#♯b♭]?)")
GENDERS = {"남", "여", "혼성", ""}


def ko(midi):
    return "" if midi is None else f"{midi // 12 - 3}옥타브 {NAMES[midi % 12]}"


def read_note(text):
    """한국식 · 영문 · 일본식 표기 → MIDI. 빈칸은 None, 못 읽으면 ValueError."""
    s = (text or "").strip()
    if not s:
        return None
    m = RE_J.search(s)
    if m and not re.search(r"옥타브|옥\s", s):
        acc = {"": 0, "#": 1, "♯": 1, "b": -1, "♭": -1}[m[3]]
        return J_BASE[m[1].lower()] + J_STEP[m[2].upper()] + acc
    return parse_note(s)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("inbox")
    ap.add_argument("--dry", action="store_true")
    args = ap.parse_args()

    with SONGS_CSV.open(encoding="utf-8-sig", newline="") as f:
        songs = list(csv.DictReader(f))
    by_tj = {int(r["tj"]): r for r in songs if (r.get("tj") or "").strip()}

    with open(args.inbox, encoding="utf-8-sig", newline="") as f:
        inbox = list(csv.DictReader(f))

    added, empty, kept, problems = [], 0, 0, []
    for row in inbox:
        label = f"{row.get('tj')} {row.get('제목')} / {row.get('가수')}"
        try:
            tj = int((row.get("tj") or "").strip())
            high = read_note(row.get("최고음"))
            low = read_note(row.get("최저음"))
        except ValueError as e:
            problems.append(f"{label}: {e}")
            continue
        if high is None:
            empty += 1
            continue
        gender = (row.get("성별") or "").strip()
        source = (row.get("출처") or "").strip()
        if gender not in GENDERS:
            problems.append(f"{label}: 성별 {gender!r}")
            continue
        if not source.startswith("http"):
            problems.append(f"{label}: 출처 URL 없음")
            continue
        if not 55 <= high <= 96 or (low is not None and not 24 <= low < high):
            problems.append(f"{label}: 값이 이상함 (최저 {ko(low)}, 최고 {ko(high)})")
            continue
        old = by_tj.get(tj)
        old_high = parse_note(old["최고음"]) if old and (old.get("최고음") or "").strip() else None
        falsetto = old_high is not None and FALSETTO_MEMO in (old.get("메모") or "") and high < old_high
        if old_high is not None and not falsetto:
            kept += 1
            continue
        memo = [(row.get("비고") or "").strip()]
        if falsetto and "가성으로는" not in memo[0]:             # 비고에 직접 적었으면 그대로 둔다
            memo.append(f"가성으로는 {ko(old_high)}까지 올라감")
        if old and low is None and (old.get("최저음") or "").strip():      # 최저음을 이미 아는 곡
            low = parse_note(old["최저음"])
            memo.append("최저음 출처: " + old.get("출처", ""))
            if low >= high:
                low = None
        new = {
            "tj": tj, "제목": (row.get("제목") or "").strip(), "가수": (row.get("가수") or "").strip(),
            "성별": gender or (old or {}).get("성별", ""), "최저음": ko(low), "최고음": ko(high),
            "평균음": "", "검증": "", "출처": source, "메모": " / ".join(m for m in memo if m),
        }
        if old:
            songs.remove(old)
        songs.append(new)
        by_tj[tj] = new
        added.append(f"{label}: {ko(low) or '?'} ~ {ko(high)}")

    print(f"받은 줄 {len(inbox)} · 넣음 {len(added)} · 값 없음 {empty} · 이미 있음 {kept} · 문제 {len(problems)}")
    for line in problems:
        print("  문제:", line)
    if args.dry:
        for line in added:
            print("  넣을 값:", line)
        return
    with SONGS_CSV.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_COLUMNS, extrasaction="ignore")
        w.writeheader()
        w.writerows(sorted(songs, key=lambda r: int(r["tj"])))


if __name__ == "__main__":
    main()
