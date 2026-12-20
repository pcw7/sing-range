"""TJ미디어 인기차트(장르별 TOP100)를 받아 db/chart/ 에 저장한다.

사용:
    python tools/fetch_tj_chart.py                      # 지난달 1일 ~ 말일
    python tools/fetch_tj_chart.py --from 2026-11-01 --to 2026-11-30

요청은 장르마다 1번(모두 12번)이고, 사이 간격을 둔다.
"""
import argparse
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

API = "https://www.tjmedia.com/legacy/api/topAndHot100"
REFERER = "https://www.tjmedia.com/chart/top100"
USER_AGENT = "Mozilla/5.0 (compatible; karaoke-range-chart/0.1)"

# (키, 표시 이름, TJ 의 strType 값)
GENRES = [
    ("all", "종합", ""),
    ("kpop", "가요", "1"),
    ("ballad", "발라드", "4"),
    ("dance", "댄스", "5"),
    ("trot", "트로트", "6"),
    ("folk", "포크", "7"),
    ("ost", "OST", "8"),
    ("rock", "락/메탈", "9"),
    ("hiphop", "랩/힙합", "10"),
    ("rnb", "R&B/어반", "11"),
    ("pop", "POP", "2"),
    ("jpop", "JPOP", "3"),
]

ROOT = pathlib.Path(__file__).resolve().parent.parent


def clean(text):
    """TJ 응답에 섞여 있는 폭 없는 공백을 지운다."""
    return (text or "").replace("\u200b", "").replace("\ufeff", "").strip()


def last_month():
    first_this = dt.date.today().replace(day=1)
    last_prev = first_this - dt.timedelta(days=1)
    return last_prev.replace(day=1), last_prev


def fetch(str_type, start, end):
    body = urllib.parse.urlencode({
        "chartType": "TOP",
        "searchStartDate": start,
        "searchEndDate": end,
        "strType": str_type,
    }).encode()
    req = urllib.request.Request(API, data=body, headers={
        "User-Agent": USER_AGENT,
        "Referer": REFERER,
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    })
    with urllib.request.urlopen(req, timeout=30) as res:
        data = json.loads(res.read().decode("utf-8"))
    if str(data.get("resultCode")) != "99":
        raise RuntimeError(f"조회 실패: resultCode={data.get('resultCode')}")
    items = (data.get("resultData") or {}).get("items") or []
    return [{
        "rank": int(it["rank"]),
        "tj": int(it["pro"]),
        "title": clean(it.get("indexTitle")),
        "artist": clean(it.get("indexSong")),
    } for it in items]


def collect(start, end):
    """장르 12개를 차례로 받아 저장할 꼴로 묶는다."""
    charts = {}
    for key, label, str_type in GENRES:
        rows = fetch(str_type, start, end)
        charts[key] = rows
        print(f"{label}: {len(rows)}곡", file=sys.stderr)
        time.sleep(0.8)
    return {
        "source": "TJ미디어 인기차트",
        "from": start,
        "to": end,
        "fetchedAt": dt.date.today().isoformat(),
        "genres": [{"key": k, "label": label} for k, label, _ in GENRES],
        "charts": charts,
    }


def main():
    d_from, d_to = last_month()
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--from", dest="start", default=d_from.isoformat())
    ap.add_argument("--to", dest="end", default=d_to.isoformat())
    args = ap.parse_args()

    out = collect(args.start, args.end)
    out_dir = ROOT / "db" / "chart"
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"tj_{args.start}_{args.end}.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(path)


if __name__ == "__main__":
    main()
