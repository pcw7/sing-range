"""차트(db/chart/*.json)와 음역표(db/songs.csv)를 합쳐 site/data/data.js 를 만든다.

사용:
    python tools/build_data.py                 # 가장 최근 차트 파일 사용
    python tools/build_data.py --chart db/chart/tj_2026-11-01_2026-11-30.json

함께 만드는 것:
    db/todo_missing.csv   차트에 있는데 음역이 비어 있는 곡 (인기순) — 채울 차례표
"""
import argparse
import csv
import datetime as dt
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SONGS_CSV = ROOT / "db" / "songs.csv"
OUT_JS = ROOT / "site" / "data" / "data.js"
TODO_CSV = ROOT / "db" / "todo_missing.csv"

FALSETTO_MEMO = "최고음은 가성"   # import_namu.py 의 combine() 이 메모에 적는 글
CSV_COLUMNS = ["tj", "제목", "가수", "성별", "최저음", "최고음", "평균음", "검증", "출처", "메모"]

KO = {"도": 0, "레": 2, "미": 4, "파": 5, "솔": 7, "라": 9, "시": 11}
SCI = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
ACC = {"": 0, "#": 1, "♯": 1, "b": -1, "♭": -1}
RE_KO = re.compile(r"(-?\d)\s*옥(?:타브)?\s*(도|레|미|파|솔|라|시)\s*([#♯b♭]?)")
RE_SCI = re.compile(r"([A-Ga-g])\s*([#♯b♭]?)\s*(-?\d)")
GENDER = {"남": "m", "여": "f", "혼성": "x", "m": "m", "f": "f", "x": "x", "": None}
YES = {"o", "y", "yes", "확인", "검증", "1", "true"}


def parse_note(text):
    """'2옥타브 라', '2옥 라#', 'A4', 'Bb4', '3옥타브 레(D5)', '69' → MIDI 번호. 빈칸은 None.

    한국식 표기와 영문 표기가 함께 있으면 둘이 같은 음인지도 확인한다.
    """
    s = (text or "").strip()
    if not s:
        return None
    if re.fullmatch(r"\d{2,3}", s):
        return int(s)
    found = []
    m = RE_KO.search(s)
    if m:
        found.append((int(m[1]) + 3) * 12 + KO[m[2]] + ACC[m[3]])
        s_rest = s[:m.start()] + s[m.end():]
    else:
        s_rest = s
    m = RE_SCI.search(s_rest)
    if m:
        found.append((int(m[3]) + 1) * 12 + SCI[m[1].upper()] + ACC[m[2]])
    if not found:
        raise ValueError(f"음 이름을 읽을 수 없음: {text!r}")
    if len(set(found)) > 1:
        raise ValueError(f"한국식 표기와 영문 표기가 다른 음임: {text!r}")
    return found[0]


def load_chart(path):
    return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))


def chart_files():
    """모든 차트 파일, 옛것부터."""
    files = sorted((ROOT / "db" / "chart").glob("tj_*.json"))
    if not files:
        sys.exit("db/chart 에 차트 파일이 없습니다. 먼저 tools/fetch_tj_chart.py 를 돌리세요.")
    return files


def latest_chart():
    return chart_files()[-1]


def moves(chart, prev):
    """장르마다 순위순으로, 바로 앞 차트보다 오른 계단 수(내렸으면 음수). 앞 차트에 없던 곡은 None."""
    out = {}
    for g in chart["genres"]:
        before = {r["tj"]: r["rank"] for r in prev["charts"].get(g["key"], [])}
        out[g["key"]] = [before[r["tj"]] - r["rank"] if r["tj"] in before else None
                         for r in chart["charts"].get(g["key"], [])]
    return out


def load_ranges(path=None):
    """songs.csv → {tj: row dict}. 잘못된 줄은 모아서 한꺼번에 알린다."""
    path = pathlib.Path(path or SONGS_CSV)
    if not path.exists():
        return {}
    out, errors = {}, []
    with path.open(encoding="utf-8-sig", newline="") as f:
        for n, row in enumerate(csv.DictReader(f), start=2):
            raw_tj = (row.get("tj") or "").strip()
            if not raw_tj:
                continue
            try:
                tj = int(raw_tj)
                gender_raw = (row.get("성별") or "").strip()
                if gender_raw not in GENDER:
                    raise ValueError(f"성별은 남/여/혼성 중 하나: {gender_raw!r}")
                low = parse_note(row.get("최저음"))
                high = parse_note(row.get("최고음"))
                avg = parse_note(row.get("평균음"))
                if low is not None and high is not None and low > high:
                    raise ValueError("최저음이 최고음보다 높음")
                if tj in out:
                    raise ValueError("같은 tj 번호가 두 번 나옴")
                out[tj] = {
                    "title": (row.get("제목") or "").strip(),
                    "artist": (row.get("가수") or "").strip(),
                    "gender": GENDER[gender_raw],
                    "low": low, "high": high, "avg": avg,
                    "verified": (row.get("검증") or "").strip().lower() in YES,
                    "source": (row.get("출처") or "").strip() or None,
                    "memo": (row.get("메모") or "").strip() or None,
                }
            except ValueError as e:
                errors.append(f"  {n}번째 줄 (tj={raw_tj}): {e}")
    if errors:
        sys.exit("db/songs.csv 에 고칠 곳이 있습니다:\n" + "\n".join(errors))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--chart", default=None)
    ap.add_argument("--songs", default=None, help="읽을 songs.csv (시험용)")
    ap.add_argument("--out", default=None, help="data.js 를 쓸 곳 (시험용)")
    ap.add_argument("--todo", default=None, help="todo_missing.csv 를 쓸 곳 (시험용)")
    args = ap.parse_args()

    chart_path = pathlib.Path(args.chart) if args.chart else latest_chart()
    chart = load_chart(chart_path)
    ranges = load_ranges(args.songs)
    genre_keys = [g["key"] for g in chart["genres"]]

    songs = {}          # tj → song
    for order, key in enumerate(genre_keys):
        for row in chart["charts"].get(key, []):
            s = songs.setdefault(row["tj"], {
                "tj": row["tj"], "title": row["title"], "artist": row["artist"],
                "genres": [], "_best": None,
            })
            s["genres"].append(key)
            # 인기 정렬 열쇠: 종합 차트 순위가 먼저, 그다음은 장르 차트 순위
            cand = (0 if key == "all" else 1, row["rank"], order)
            if s["_best"] is None or cand < s["_best"]:
                s["_best"] = cand

    # 지난 차트에만 있는 곡도 남긴다(찜 · 부를 곡 · 내 키에 담아 둔 곡이 사라지지 않게). 순위는 없고 장르는 마지막으로 실렸던 차트의 것
    earlier = [p for p in chart_files() if p.name < chart_path.name]
    for path in reversed(earlier):
        old, found = load_chart(path), {}
        for key in genre_keys:
            for row in old["charts"].get(key, []):
                if row["tj"] in songs:
                    continue
                s = found.setdefault(row["tj"], {"tj": row["tj"], "title": row["title"], "artist": row["artist"],
                                                 "genres": [], "_best": None})
                s["genres"].append(key)
        songs.update(found)

    for tj, r in ranges.items():          # 차트 밖의 곡도 음역표에 있으면 싣는다
        if tj not in songs:
            if not r["title"]:
                sys.exit(f"db/songs.csv: tj={tj} 는 차트에 없는 곡이라 제목 · 가수를 적어야 합니다.")
            songs[tj] = {"tj": tj, "title": r["title"], "artist": r["artist"],
                         "genres": [], "_best": None}

    ordered = sorted(songs.values(), key=lambda s: (s["_best"] is None, s["_best"] or (), s["tj"]))
    out_songs, missing = [], []
    for i, s in enumerate(ordered, start=1):
        r = ranges.get(s["tj"], {})
        in_chart = s["_best"] is not None
        song = {
            "tj": s["tj"], "title": s["title"], "artist": s["artist"],
            "genres": [g for g in s["genres"] if g != "all"],
            "pop": i if in_chart else None,
            "gender": r.get("gender"),
            "high": r.get("high"), "low": r.get("low"), "avg": r.get("avg"),
            "verified": bool(r.get("verified")),
            "source": r.get("source"), "memo": r.get("memo"),
        }
        out_songs.append(song)
        # 적힌 최고음이 가성(휘슬 포함)뿐인 곡 — 진성 최고음을 모르므로 판정이 다르다(fit.js). 그런 곡에만 붙인다
        if song["high"] is not None and FALSETTO_MEMO in (song["memo"] or ""):
            song["falsetto"] = True
        if in_chart and song["high"] is None:
            missing.append(song)

    data = {
        "generatedAt": dt.date.today().isoformat(),
        "chart": {
            "source": chart["source"], "from": chart["from"], "to": chart["to"],
            "genres": chart["genres"],
            "ranks": {k: [row["tj"] for row in chart["charts"].get(k, [])] for k in genre_keys},
        },
        "songs": out_songs,
    }
    if earlier:
        prev = load_chart(earlier[-1])
        data["chart"]["prev"] = {"from": prev["from"], "to": prev["to"]}
        data["chart"]["moves"] = moves(chart, prev)
    out_js = pathlib.Path(args.out) if args.out else OUT_JS
    out_js.parent.mkdir(parents=True, exist_ok=True)
    out_js.write_text(
        "// 생성물 — 직접 고치지 않는다. tools/build_data.py 가 만든다.\n"
        "window.KARAOKE_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")

    with (pathlib.Path(args.todo) if args.todo else TODO_CSV).open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(CSV_COLUMNS)
        for s in missing:
            w.writerow([s["tj"], s["title"], s["artist"], "", "", "", "", "", "", ""])

    with_high = sum(1 for s in out_songs if s["high"] is not None)
    with_low = sum(1 for s in out_songs if s["low"] is not None)
    with_avg = sum(1 for s in out_songs if s["avg"] is not None)
    print(f"곡 {len(out_songs)} · 최고음 있음 {with_high} · 최저음 있음 {with_low} · 평균음 있음 {with_avg}"
          f" · 차트곡 중 음역 없음 {len(missing)}")
    print(out_js)


if __name__ == "__main__":
    main()
