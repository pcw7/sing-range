"""나무위키 음역 목록 중 차트에 없는 (제목, 가수)에 TJ 노래방 번호를 찾아 CSV 로 쓴다.

사용:
    python -X utf8 tools/lookup_tj.py --limit 80 --out db/tj_lookup_pilot.csv

TJ 곡 검색 쪽(/song/accompaniment_search, strType=1 곡제목)이 서버에서 만든 HTML 을 받아 읽는다.
응답은 질의별로 db/raw/tj_search/ 에 곡 자료(번호 · 제목 · 가수 · 아이콘)만 캐시해 다시 돌려도 같은 요청을 보내지 않는다.
"""
import argparse
import collections
import csv
import hashlib
import html
import json
import pathlib
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from import_namu import (RAW, ROOT, artist_tokens, norm_title, read_doc, squash,  # noqa: E402
                         ko, load_chart, latest_chart)

API = "https://www.tjmedia.com/song/accompaniment_search"
USER_AGENT = "Mozilla/5.0 (compatible; karaoke-range-chart/0.1)"
CACHE = ROOT / "db" / "raw" / "tj_search"
GAP = 1.2           # 요청 사이 최소 간격(초)
ROWS = 100          # 한 번에 받는 목록 수(사이트가 주는 최대)
STOP_AFTER = 3      # 오류가 이만큼 이어지면 멈춘다

ROW_SPLIT = re.compile(r'<ul class="grid-container list')
NUM = re.compile(r'<span class="num2">\s*(\d+)\s*</span>')
TITLE_LI = re.compile(r'<li class="grid-item title3">(.*?)</li>\s*<li class="grid-item title4 singer">(.*?)</li>', re.S)
ICON = re.compile(r'<p class="ico (\w+)">')
TAGS = re.compile(r"<[^>]+>")


def clean(text):
    return html.unescape(TAGS.sub("", text)).replace("\u200b", "").replace("\ufeff", "").strip()


def parse_page(page):
    """검색 결과 HTML → [{tj, title, artist, icons}] (광고 · 추적 값 없이 곡 자료만)."""
    items = []
    for block in ROW_SPLIT.split(page)[1:]:
        m_num, m_t = NUM.search(block), TITLE_LI.search(block)
        if not (m_num and m_t):
            continue
        body = m_t.group(1)
        icons = ICON.findall(body)
        title = clean(re.sub(r"<ul>.*?</ul>", "", body, flags=re.S))
        items.append({"tj": int(m_num.group(1)), "title": title,
                      "artist": clean(m_t.group(2)), "icons": icons})
    return items


def cache_path(query):
    return CACHE / (hashlib.sha1(query.encode("utf-8")).hexdigest()[:16] + ".json")


def fetch(query):
    qs = urllib.parse.urlencode({
        "pageNo": 1, "pageRowCnt": ROWS, "strSotrGubun": "ASC", "strSortType": "",
        "nationType": "", "strType": 1, "searchTxt": query,
    })
    req = urllib.request.Request(f"{API}?{qs}", headers={"User-Agent": USER_AGENT, "Referer": API})
    with urllib.request.urlopen(req, timeout=30) as res:
        page = res.read().decode("utf-8")
    if 'id="searchTxt"' not in page:
        raise RuntimeError("검색 화면이 아닌 응답")
    return parse_page(page)


def search_query(title):
    """위키 제목 → 검색어(괄호 설명을 떼고 공백을 없앤다. 사이트도 공백을 지우고 보낸다)."""
    bare = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", title or "").strip() or title
    return re.sub(r"\s+", "", bare)


def targets():
    """최고음이 있고 차트와 맞지 않은 (제목, 가수) 조합 — 중복 없이."""
    entries = []
    for path in sorted(RAW.glob("namu_*.json")):
        entries += read_doc(path)[0]
    chart = load_chart(latest_chart())
    songs = {}
    for rows in chart["charts"].values():
        for r in rows:
            songs.setdefault(r["tj"], r)
    chart_by_title = collections.defaultdict(list)
    for s in songs.values():
        chart_by_title[norm_title(s["title"])].append(artist_tokens(s["artist"]))
    groups = collections.OrderedDict()
    for e in entries:
        if e["high"] is None:
            continue
        tk = artist_tokens(e["artist"])
        if any(tk & c for c in chart_by_title.get(norm_title(e["title"]), [])):
            continue                                    # 이미 차트와 맞는 곡
        key = (norm_title(e["title"]), squash(e["artist"]))
        g = groups.setdefault(key, {"title": e["title"], "artist": e["artist"], "highs": [], "docs": set()})
        g["highs"].append(e["high"])
        g["docs"].add(e["doc"])
    return list(groups.values())


def order(groups, seed=1):
    """많은 문서에 오른 곡(인기 있을 법한 곡)과 무작위 곡을 번갈아 세운다."""
    pop = sorted(groups, key=lambda g: -len(g["docs"]))
    rnd = groups[:]
    random.Random(seed).shuffle(rnd)
    seen, out = set(), []
    for a, b in zip(pop, rnd):
        for g in (a, b):
            if id(g) not in seen:
                seen.add(id(g))
                out.append(g)
    return out


def judge(group, items):
    wt, tokens = norm_title(group["title"]), artist_tokens(group["artist"])
    cands = [i for i in items if norm_title(i["title"]) == wt and artist_tokens(i["artist"]) & tokens]
    memo = ""
    if len(items) >= ROWS:
        memo = f"검색 결과가 {ROWS}건으로 꽉 참(더 있을 수 있음)"
    if not cands:
        return "none", cands, memo
    status = "match" if len(cands) == 1 else "ambiguous"
    return status, cands, memo


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--limit", type=int, default=0, help="이번 실행에서 보낼 새 요청 수(0 이면 제한 없음)")
    ap.add_argument("--out", default=str(ROOT / "db" / "tj_lookup.csv"))
    ap.add_argument("--seed", type=int, default=1)
    args = ap.parse_args()

    groups = order(targets(), args.seed)
    print(f"대상 (제목, 가수) 조합 {len(groups)}개", file=sys.stderr)
    CACHE.mkdir(parents=True, exist_ok=True)

    sent = errors = 0
    last = 0.0
    rows = []
    for g in groups:
        query = search_query(g["title"])
        path = cache_path(query)
        items, err = None, ""
        if path.exists():
            items = json.loads(path.read_text(encoding="utf-8"))["items"]
        else:
            if args.limit and sent >= args.limit:
                continue                                # 이번 실행 몫을 다 씀 — 다음에 이어 한다
            wait = GAP - (time.monotonic() - last)
            if wait > 0:
                time.sleep(wait)
            last = time.monotonic()
            sent += 1
            try:
                items = fetch(query)
                errors = 0
                path.write_text(json.dumps({"query": query, "items": items}, ensure_ascii=False), encoding="utf-8")
            except (urllib.error.URLError, RuntimeError, TimeoutError, OSError) as ex:
                errors += 1
                err = f"{type(ex).__name__}: {ex}"
                print(f"오류({errors}): {query} {err}", file=sys.stderr)
        high = max(g["highs"])
        base = [g["title"], g["artist"], ko(high)]
        if items is None:
            rows.append(base + ["error", "", "", "", 0, err])
        else:
            status, cands, memo = judge(g, items)
            if status == "match":
                c = cands[0]
                rows.append(base + [status, c["tj"], c["title"], c["artist"], 1,
                                    " ".join(filter(None, [memo, "/".join(c["icons"])]))])
            elif status == "ambiguous":
                desc = " | ".join(f'{c["tj"]}:{c["title"]}/{c["artist"]}[{",".join(c["icons"])}]' for c in cands)
                rows.append(base + [status, "", "", "", len(cands), " ".join(filter(None, [memo, desc]))])
            else:
                rows.append(base + [status, "", "", "", 0, memo])
        if errors >= STOP_AFTER:
            print(f"오류가 {STOP_AFTER}번 이어져 멈춥니다.", file=sys.stderr)
            break

    out = pathlib.Path(args.out)
    with out.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["위키제목", "위키가수", "최고음", "상태", "tj", "tj제목", "tj가수", "후보수", "메모"])
        w.writerows(rows)
    cnt = collections.Counter(r[3] for r in rows)
    print(f"새 요청 {sent}번 · 기록 {len(rows)}줄 · " + " ".join(f"{k} {v}" for k, v in sorted(cnt.items())), file=sys.stderr)


if __name__ == "__main__":
    main()
