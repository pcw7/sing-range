"""나무위키 음역 목록 중 차트에 없는 (제목, 가수)에 TJ 노래방 번호를 찾아 CSV 로 쓴다.

사용:
    python -X utf8 tools/lookup_tj.py --limit 80 --out db/tj_lookup_pilot.csv
    python -X utf8 tools/lookup_tj.py --artist-pass     # 제목 검색이 100건으로 꽉 찼는데 못 맞춘 줄만 가수 검색으로 한 번 더
    python -X utf8 tools/lookup_tj.py --offline         # 캐시만 읽는다(요청 없음)
    python -X utf8 tools/lookup_tj.py --selftest        # 후보 고르는 규칙 검사(요청 없음)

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
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from import_namu import (RAW, ROOT, VARIANT, artist_tokens, norm_title, read_doc, squash,  # noqa: E402
                         ko, load_chart, latest_chart)

API = "https://www.tjmedia.com/song/accompaniment_search"
USER_AGENT = "Mozilla/5.0 (compatible; karaoke-range-chart/0.1)"
CACHE = ROOT / "db" / "raw" / "tj_search"
GAP = 1.2           # 요청 사이 최소 간격(초)
ROWS = 100          # 한 번에 받는 목록 수(사이트가 주는 최대)
ARTIST_PAGES = 3    # 가수 검색에서 읽는 최대 쪽 수
STOP_AFTER = 3      # 오류가 이만큼 이어지면 멈춘다

ROW_SPLIT = re.compile(r'<ul class="grid-container list')
NUM = re.compile(r'<span class="num2">\s*(\d+)\s*</span>')
TITLE_LI = re.compile(r'<li class="grid-item title3">(.*?)</li>\s*<li class="grid-item title4 singer">(.*?)</li>', re.S)
ICON = re.compile(r'<p class="ico (\w+)">')
TAGS = re.compile(r"<[^>]+>")


def clean(text):
    return html.unescape(TAGS.sub("", text)).replace("\u200b", "").replace("\ufeff", "").replace("\ufe0f", "").strip()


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


def cache_path(query, str_type=1, page=1):
    """제목 검색은 예전 이름 그대로, 가수 검색은 a_ 접두어 + 쪽 번호."""
    h = hashlib.sha1(query.encode("utf-8")).hexdigest()[:16]
    return CACHE / (h + ".json" if str_type == 1 else f"a_{h}_p{page}.json")


def read_cache(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))["items"]
    except (OSError, ValueError, KeyError):
        return None                                     # 없거나 쓰는 중이라 덜 써진 파일


def fetch(query, str_type=1, page=1):
    qs = urllib.parse.urlencode({
        "pageNo": page, "pageRowCnt": ROWS, "strSotrGubun": "ASC", "strSortType": "",
        "nationType": "", "strType": str_type, "searchTxt": query,
    })
    req = urllib.request.Request(f"{API}?{qs}", headers={"User-Agent": USER_AGENT, "Referer": API})
    with urllib.request.urlopen(req, timeout=30) as res:
        page_html = res.read().decode("utf-8")
    if 'id="searchTxt"' not in page_html:
        raise RuntimeError("검색 화면이 아닌 응답")
    return parse_page(page_html)


def search_query(title):
    """위키 제목 → 검색어(괄호 설명을 떼고 공백을 없앤다. 사이트도 공백을 지우고 보낸다)."""
    bare = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", title or "").strip() or title
    return re.sub(r"\s+", "", bare)


def artist_query(artist):
    """위키 가수 → 가수 검색어: 괄호 안(소속 그룹)이 있으면 그것, 없으면 이름."""
    text = unicodedata.normalize("NFKC", artist or "")
    m = re.search(r"\(([^)]+)\)", text)
    name = m.group(1) if m else text
    name = re.split(r"[,&/+]|feat\.?", name, flags=re.I)[0]
    return re.sub(r"\s+", "", name)


def plain_query(query):
    """검색어에서 글자 · 숫자가 아닌 것을 모두 뺀다."""
    return re.sub(r"[^0-9a-zA-Z가-힣ぁ-んァ-ヶ一-龥]", "", query)


def targets():
    """최고음이 있고 차트와 맞지 않은 (제목, 가수, 변형 여부) 조합 — 중복 없이."""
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
        key = (norm_title(e["title"]), squash(e["artist"]), e["variant"])
        g = groups.setdefault(key, {"title": e["title"], "artist": e["artist"], "variant": e["variant"],
                                    "highs": [], "docs": set()})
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


# ---- 후보 고르기 -------------------------------------------------------------
# TJ 제목의 변형 표기: 괄호 속 말에 있을 때만 변형으로 친다(Feat · Prod · OST 표기는 변형이 아니다).
TJ_VARIANT = re.compile(VARIANT.pattern + r"|version|m/?v\b|remaster|리마스터", re.I)
PAREN = re.compile(r"\(([^)]*)\)|\[([^\]]*)\]")


def is_variant_title(title):
    return any(TJ_VARIANT.search(a or b) for a, b in PAREN.findall(title or ""))


def exact_artist(tj_artist, wiki_artist):
    """TJ 가수 표기가 위키 가수 칸(또는 괄호 앞 이름)과 정규화해서 똑같은가 — 별칭 · 소속 그룹으로 맞은 것은 아님."""
    primary = re.split(r"[(,]", unicodedata.normalize("NFKC", wiki_artist or ""))[0]
    return squash(tj_artist) in {squash(wiki_artist), squash(primary)} - {""}


def pick(cands, wiki_artist):
    """같은 곡 후보가 여럿일 때 a~d 규칙으로 줄인다 → (남은 후보, 적용한 규칙 이름들)."""
    steps = [("a:MR 제외", lambda c: "mr" not in c["icons"]),
             ("b:변형 표기 제외", lambda c: not is_variant_title(c["title"])),
             ("c:가수 표기 일치", lambda c: exact_artist(c["artist"], wiki_artist))]
    cur, notes = list(cands), []
    for name, ok in steps:
        if len(cur) <= 1:
            break
        keep = [c for c in cur if ok(c)]
        if keep and len(keep) < len(cur):
            cur = keep
            notes.append(name)
    if len(cur) > 1 and len({(squash(c["title"]), squash(c["artist"])) for c in cur}) == 1:
        cur = [min(cur, key=lambda c: c["tj"])]
        notes.append("d:중복 번호")
    return cur, notes


def judge(group, items):
    """→ (상태, 고른 후보 목록, 규칙들, 메모)."""
    wt, tokens = norm_title(group["title"]), artist_tokens(group["artist"])
    cands = [i for i in items if norm_title(i["title"]) == wt and artist_tokens(i["artist"]) & tokens]
    if not cands:
        return "none", [], [], ""
    if len(cands) == 1:
        return "match", cands, [], ""
    left, notes = pick(cands, group["artist"])
    return ("match" if len(left) == 1 else "ambiguous"), left, notes, f"후보 {len(cands)}개"


def describe(cs):
    return " | ".join(f'{c["tj"]}:{c["title"]}/{c["artist"]}[{",".join(c["icons"])}]' for c in cs)


def selftest():
    def c(tj, title, artist, *icons):
        return {"tj": tj, "title": title, "artist": artist, "icons": list(icons)}
    g = lambda title, artist: {"title": title, "artist": artist}
    cases = [
        ("a MR 제외", g("고해", "임재범"), [c(9033, "고해", "임재범"), c(62067, "고해", "임재범", "mr")], 9033, ["a:MR 제외"]),
        ("a MR 뿐이면 그대로", g("고해", "임재범"), [c(62067, "고해", "임재범", "mr")], 62067, []),
        ("b 변형 제외", g("눈물", "플라워"), [c(8412, "눈물", "플라워"), c(38900, "눈물(2011 Ver.)", "플라워"),
                                          c(5, "눈물 (Live)", "플라워")], 8412, ["b:변형 표기 제외"]),
        ("b OST 는 변형 아님", g("NEO", "하현우"), [c(76222, "NEO(메이플스토리OST)", "하현우"),
                                               c(1, "NEO (Remix)", "하현우")], 76222, ["b:변형 표기 제외"]),
        ("c 가수 표기 일치", g("기억의 습작", "김동률(전람회)"), [c(2200, "기억의 습작", "전람회"),
                                                   c(14653, "기억의 습작", "김동률(전람회)")], 14653, ["c:가수 표기 일치"]),
        ("d 중복 번호 → 작은 번호", g("약속", "버즈"), [c(13034, "약속", "버즈"), c(9000, "약속 ", "버즈")], 9000, ["d:중복 번호"]),
        ("a+b+d", g("사랑", "가수"), [c(30, "사랑", "가수"), c(10, "사랑", "가수"), c(62000, "사랑", "가수", "mr"),
                                    c(40, "사랑(Live)", "가수")], 10, ["a:MR 제외", "b:변형 표기 제외", "d:중복 번호"]),
        ("d 괄호 설명이 다르면 합치지 않음", g("사랑", "가수"), [c(1, "사랑", "가수"), c(2, "사랑 (Part.2)", "가수")], None, []),
        ("가수 별칭: 구성원 → 그룹", g("선택", "김종국"), [c(7, "선택", "터보"), c(8, "선택", "백지영")], 7, []),
        ("가수 별칭: 영문/한글 그룹명", g("꿈결처럼", "정은지(Apink)"), [c(9, "꿈결처럼", "에이핑크")], 9, []),
        ("가수 표기: (G)I-DLE", g("I Want That", "민니((여자)아이들)"), [c(10, "I Want That", "(G)I-DLE")], 10, []),
        ("가수 표기: Feat 꼬리", g("눈물", "플라워"), [c(11, "눈물", "플라워(Feat.누구)")], 11, []),
        ("다른 가수의 같은 제목은 안 맞춤", g("선물", "김장훈"), [c(12, "선물", "멜로망스")], None, []),
        ("기호 · 전각 차이는 제목 같음", g("다 알면서...", "A"), [c(13, "다 알면서", "A")], 13, []),
        ("끝까지 여럿", g("사랑", "가수"), [c(1, "사랑", "가수"), c(2, "사랑 (Part.2)", "가수")], None, []),
    ]
    bad = 0
    for name, grp, items, want, want_notes in cases:
        status, chosen, notes, _ = judge(grp, items)
        got = chosen[0]["tj"] if status == "match" else None
        ok = got == want and notes == want_notes
        bad += not ok
        print(("통과 " if ok else "실패 ") + name + ("" if ok else f" → {status} {got} {notes}"))
    sys.exit(1 if bad else 0)


def tidy(text):
    return (text or "").replace("\ufe0f", "").replace("\u200b", "").strip()


def fill_row(g, items, base, full):
    """한 줄 만들기. full = 제목 검색이 꽉 찼는가."""
    status, chosen, notes, memo = judge(g, items)
    extra = "검색 결과가 100건으로 꽉 참" if full else ""
    if status == "match":
        c = chosen[0]
        how = ("규칙 " + "·".join(notes) + f" ({memo})") if notes else ""
        return base + [status, c["tj"], tidy(c["title"]), tidy(c["artist"]), 1,
                       " ".join(filter(None, [extra, how, "/".join(c["icons"])]))], notes
    if status == "ambiguous":
        return base + [status, "", "", "", len(chosen), " ".join(filter(None, [extra, describe(chosen)]))], notes
    return base + [status, "", "", "", 0, extra], notes


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--limit", type=int, default=0, help="이번 실행에서 보낼 새 요청 수(0 이면 제한 없음)")
    ap.add_argument("--out", default=str(ROOT / "db" / "tj_lookup.csv"))
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--artist-pass", action="store_true",
                    help="제목 검색이 꽉 찼는데 못 맞춘 줄만 가수 검색(strType=2)으로 한 번 더")
    ap.add_argument("--punct-pass", action="store_true",
                    help="검색 결과가 빈 줄 중 검색어에 기호(! ? . ' , & ~ 등)가 있던 것만 기호를 뺀 검색어로 한 번 더")
    ap.add_argument("--offline", action="store_true", help="요청을 보내지 않고 캐시만 읽는다")
    ap.add_argument("--selftest", action="store_true", help="후보 고르는 규칙 검사(요청 없음)")
    args = ap.parse_args()
    if args.selftest:
        selftest()

    all_groups = targets()
    groups = order([g for g in all_groups if not g["variant"]], args.seed)
    variants = [g for g in all_groups if g["variant"]]
    print(f"대상 조합 {len(all_groups)}개 (변형 줄 {len(variants)}개는 조회하지 않음)", file=sys.stderr)
    CACHE.mkdir(parents=True, exist_ok=True)

    state = {"sent": 0, "errors": 0, "last": 0.0, "stop": False, "need": 0}

    def get(query, str_type=1, page=1):
        """캐시 → 없으면 요청. 못 얻으면 (None, 까닭)."""
        path = cache_path(query, str_type, page)
        items = read_cache(path)
        if items is not None:
            return items, ""
        state["need"] += 1
        if args.offline or state["stop"] or (args.limit and state["sent"] >= args.limit):
            return None, "skip"                          # 이번 실행 몫을 다 씀 — 다음에 이어 한다
        wait = GAP - (time.monotonic() - state["last"])
        if wait > 0:
            time.sleep(wait)
        state["last"] = time.monotonic()
        state["sent"] += 1
        try:
            items = fetch(query, str_type, page)
            state["errors"] = 0
            path.write_text(json.dumps({"query": query, "items": items}, ensure_ascii=False), encoding="utf-8")
            return items, ""
        except (urllib.error.URLError, RuntimeError, TimeoutError, OSError) as ex:
            state["errors"] += 1
            err = f"{type(ex).__name__}: {ex}"
            print(f"오류({state['errors']}): {query} {err}", file=sys.stderr)
            if state["errors"] >= STOP_AFTER:
                state["stop"] = True
                print(f"오류가 {STOP_AFTER}번 이어져 멈춥니다.", file=sys.stderr)
            return None, err

    rows, rule_cnt, full_none, empty_none = [], collections.Counter(), [], []
    for g in groups:
        items, err = get(search_query(g["title"]))
        base = [g["title"], g["artist"], ko(max(g["highs"]))]
        if items is None:
            if err != "skip":
                rows.append(base + ["error", "", "", "", 0, err])
            continue
        row, notes = fill_row(g, items, base, len(items) >= ROWS)
        rows.append(row)
        for n in notes:
            rule_cnt[n.split(":")[0]] += 1
        if row[3] == "none" and not items:
            empty_none.append((len(rows) - 1, g))
        if row[3] == "none" and len(items) >= ROWS:
            full_none.append((len(rows) - 1, g))

    if args.punct_pass:
        todo = [(i, g, plain_query(search_query(g["title"]))) for i, g in empty_none]
        todo = [t for t in todo if t[2] and t[2] != search_query(t[1]["title"])]
        print(f"기호 빼고 다시 찾을 줄 {len(todo)} (고유 검색어 {len({t[2] for t in todo})}개)", file=sys.stderr)
        done = 0
        for idx, g, q in todo:
            items, _ = get(q)
            if items is None:
                continue
            row, notes = fill_row(g, items, rows[idx][:3], len(items) >= ROWS)
            if row[3] != "none":
                row[8] = ("기호를 뺀 검색어로 찾음 " + str(row[8])).strip()
                rows[idx] = row
                done += 1
        print(f"기호 뺀 검색어로 새로 맞춘 줄 {done}", file=sys.stderr)

    title_need = state["need"]
    if args.artist_pass:
        print(f"가수 검색 대상 {len(full_none)}줄 · 고유 가수 검색어 {len({artist_query(g['artist']) for _, g in full_none})}개 "
              f"(쪽당 최대 {ARTIST_PAGES}쪽까지 읽음)", file=sys.stderr)
        done = 0
        for idx, g in full_none:
            q = artist_query(g["artist"])
            items, partial = [], False
            for page in range(1, ARTIST_PAGES + 1):
                got, _ = get(q, 2, page)
                if got is None:
                    partial = True
                    break
                items += got
                if len(got) < ROWS:
                    break
            if partial and not items:
                continue
            row, notes = fill_row(g, items, rows[idx][:3], False)
            if row[3] != "none":
                row[8] = ("가수 검색으로 찾음 " + str(row[8])).strip()
                rows[idx] = row
                done += 1
                for n in notes:
                    rule_cnt[n.split(":")[0]] += 1
        print(f"가수 검색으로 새로 맞춘 줄 {done}", file=sys.stderr)

    for g in variants:
        rows.append([g["title"], g["artist"], ko(max(g["highs"])), "variant", "", "", "", 0,
                     "위키 줄이 변형(라이브 · 버전 등)이라 번호를 붙이지 않음"])

    out = pathlib.Path(args.out)
    with out.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["위키제목", "위키가수", "최고음", "상태", "tj", "tj제목", "tj가수", "후보수", "메모"])
        w.writerows(rows)
    cnt = collections.Counter(r[3] for r in rows)
    print(f"새 요청 {state['sent']}번 · 기록 {len(rows)}줄 · " + " ".join(f"{k} {v}" for k, v in sorted(cnt.items()))
          + " · 규칙으로 고른 줄 " + " ".join(f"{k}:{v}" for k, v in sorted(rule_cnt.items())), file=sys.stderr)
    if args.offline or args.limit:
        print(f"아직 캐시에 없는 요청: 제목 검색 {title_need}번 · 가수 검색 {state['need'] - title_need}번", file=sys.stderr)


if __name__ == "__main__":
    main()
