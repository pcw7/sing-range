"""나무위키 음역 목록(db/raw/namu_*.json)을 읽어 두 가지를 만든다.

  1) db/namu_ranges.csv — 목록 전체를 한 표로 (가수 · 제목 · 최저음 · 최고음 · 발성 · 성별 · 문서)
  2) db/songs.csv       — 차트 곡과 제목 · 가수가 맞는 것에 TJ 번호를 붙여 넣는다

songs.csv 에서 출처가 '나무위키'로 시작하지 않는 줄(직접 넣은 값)은 건드리지 않고, 그 곡은 덮어쓰지 않는다.
성별 칸은 적힌 최고음을 낸 목소리의 성별이다: 위키 줄이 남성 · 여성 가수 절에 있으면 그것, 아니면
db/artist_gender.csv (가수,성별 — 가수 칸은 TJ 표기 또는 위키 목록의 가수 칸)에서 음을 낸 사람 → 곡의 가수 순으로 찾는다.

차트 밖 곡: db/tj_lookup.csv (tools/lookup_tj.py 가 만든다)에서 상태가 match 인 줄은 TJ 표기 제목 · 가수와 TJ 번호로
songs.csv 에 함께 넣는다(차트 곡과 같은 규칙 · 같은 출처 표기). 같은 TJ 번호로 가는 위키 줄은 combine 으로 합친다.

사용: python tools/import_namu.py [--near]     # --near: 제목은 같은데 가수가 안 맞은 것 보기
  --lookup 경로 / --no-lookup      차트 밖 곡 조회표 (기본 db/tj_lookup.csv 가 있으면 사용)
  --songs-in / --songs-out / --ranges-out 경로   읽고 쓰는 파일을 바꾼다(시험용 — 실제 파일을 건드리지 않는다)
  --todo-gender 경로               성별이 빈 가수를 곡 수 많은 순으로 CSV 에 쓴다
"""
import argparse
import collections
import csv
import json
import pathlib
import re
import sys
import unicodedata

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_data import CSV_COLUMNS, ROOT, SONGS_CSV, chart_files, latest_chart, load_chart, parse_note  # noqa: E402

RAW = ROOT / "db" / "raw"
ALL_CSV = ROOT / "db" / "namu_ranges.csv"
GENDER_CSV = ROOT / "db" / "artist_gender.csv"
NAMES = ["도", "도#", "레", "레#", "미", "파", "파#", "솔", "솔#", "라", "라#", "시"]
VARIANT = re.compile(r"live|라이브|remix|리믹스|ver\b|ver\.|버전|acoustic|어쿠스틱|inst|cover|커버|콘서트|방송|무대|\bmix\b|\bedit\b|remake|리메이크|재녹음|remaster|리마스터|version", re.I)

# TJ 제목과 위키 제목이 달라 저절로 이어지지 않는 차트 곡: TJ 번호 → 함께 찾아볼 위키 제목(가수는 그대로 맞춰 본다)
TITLE_ALIASES = {15851: ["내 사람"]}      # TJ 「내 사람 : Partner For Life」 — 진성 값은 위키의 「내 사람」 줄에만 있다

# 같은 가수의 다른 표기 → 대표 꼴 (모두 squash 로 정규화한 꼴)
ALIASES = {
    "엠씨더맥스": "mcthemax", "버즈": "buzz", "포맨": "4men", "케이윌": "kwill",
    "플라이투더스카이": "flytothesky", "아이유": "iu", "더넛츠": "thenuts", "더원": "theone",
    "테일러스위프트": "taylorswift", "넬": "nell", "데이식스": "day6", "빅뱅": "bigbang", "바이브": "vibe",
    "윤도현밴드": "yb", "트와이스": "twice", "시아준수": "김준수", "xia": "김준수", "엑소": "exo",
    "방탄소년단": "bts", "블랙핑크": "blackpink", "뉴진스": "newjeans", "아이브": "ive", "에스파": "aespa",
    "르세라핌": "lesserafim", "세븐틴": "seventeen", "샤이니": "shinee", "레드벨벳": "redvelvet",
    "마마무": "mamamoo", "악동뮤지션": "akmu", "악뮤": "akmu", "엔플라잉": "nflying", "씨엔블루": "cnblue",
    "ft아일랜드": "ftisland", "멜로망스": "melomance", "비투비": "btob", "먼데이키즈": "mondaykiz",
    "엠투엠": "mtom", "씨야": "seeya", "다비치": "davichi", "캔": "can", "더크로스": "thecross",
    "플라워": "flower", "소녀시대": "girlsgeneration", "에일리": "ailee", "거미": "gummy",
    "지드래곤": "gdragon", "동방신기": "tvxq", "에픽하이": "epikhigh", "여자아이들": "gidle", "아이들": "gidle",
    "있지": "itzy", "스트레이키즈": "straykids", "하이라이트": "highlight", "비스트": "beast",
    "브라운아이드소울": "browneyedsoul", "브라운아이즈": "browneyes", "볼빨간사춘기": "bol4",
    "잔나비": "jannabi", "자우림": "jaurim",
    # TJ 표기와 위키 표기가 다른 것(db/raw/tj_search 캐시에서 같은 곡임을 확인한 것만)
    "에이핑크": "apink", "아이즈원": "izone", "에이티즈": "ateez", "테이": "tei",
    "티파니영": "티파니", "skinnybrown": "스키니브라운", "k2김성면": "김성면",
    "팀": "tim", "바비킴": "bobbykim",
}

# 그룹의 구성원 이름으로 적힌 줄을 그룹 곡과 맞추기 위한 표 (구성원 → 그룹). 제목까지 같아야 맞은 것으로 친다.
MEMBER_OF = {
    "권정열": ["10cm"], "신용재": ["4men"], "환희": ["flytothesky"], "브라이언": ["flytothesky"],
    "김종완": ["nell"], "김재중": ["tvxq"], "김준수": ["tvxq"], "태양": ["bigbang"], "대성": ["bigbang"],
    "gdragon": ["bigbang"], "나얼": ["browneyes", "browneyedsoul"], "윤민수": ["vibe"], "윤도현": ["yb"],
    "이수": ["mcthemax"], "민경훈": ["buzz"], "김진호": ["sg워너비"], "이석훈": ["sg워너비"],
    "김용준": ["sg워너비"], "안지영": ["bol4"], "하현우": ["국카스텐"], "이해리": ["davichi"],
    "강민경": ["davichi"], "최정훈": ["jannabi"], "유회승": ["nflying"], "이홍기": ["ftisland"],
    "김민석": ["melomance"], "김윤아": ["jaurim"], "조유진": ["체리필터"], "박완규": ["부활"],
    "정동하": ["부활"], "배기성": ["can"], "이종원": ["can"], "전인혁": ["야다"], "김혁건": ["thecross"],
    "고유진": ["flower"], "오진성": ["izi"], "임재욱": ["포지션"], "김성면": ["k2"], "이재훈": ["쿨"],
    "김태우": ["god"], "정용화": ["cnblue"],
    # 캐시에서 TJ 가 그룹 이름으로 올린 같은 제목의 곡이 확인된 구성원
    "김종국": ["터보"], "제시카": ["girlsgeneration"], "닝닝": ["aespa"], "윈터": ["aespa"],
    "릴리": ["nmixx"], "나르샤": ["브라운아이드걸스"], "한승연": ["카라"],
}


def ko(midi):
    return "" if midi is None else f"{midi // 12 - 3}옥타브 {NAMES[midi % 12]}"


def note_or_none(text):
    try:
        return parse_note(text)
    except ValueError:
        return None


def squash(text):
    text = unicodedata.normalize("NFKC", text or "").lower()
    return re.sub(r"[^0-9a-z가-힣ぁ-んァ-ヶ一-龥]", "", text)


def norm_title(text):
    bare = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", text or "")
    return squash(bare) or squash(text)


def artist_tokens(text):
    text = unicodedata.normalize("NFKC", text or "").lower()
    parts = re.split(r"[()\[\]·•・,&/+]|feat\.?|narr\.?|prod\.?|with\b", text)
    tokens = {ALIASES.get(t, t) for t in ({squash(p) for p in parts} - {""})}
    whole = squash(text)                                # "(G)I-DLE" 처럼 괄호가 이름 안에 있는 표기
    if whole:
        tokens.add(ALIASES.get(whole, whole))
    for t in list(tokens):
        tokens.update(MEMBER_OF.get(t, []))
    return tokens


def read_doc(path):
    doc = json.loads(path.read_text(encoding="utf-8"))
    name = doc["title"].replace(" - 나무위키", "")
    is_high_list = path.name.startswith("namu_high")
    entries, skipped = [], 0
    for table in doc["tables"]:
        rows = table["rows"]
        if not any("가수" in r for r in rows[:3]):
            continue                                    # 광고 등 목록이 아닌 표
        path_text = " > ".join(table["h"])
        gender = "남" if "남성 가수" in path_text else "여" if "여성 가수" in path_text else ""
        cur_high = note_or_none(table["h"][-1]) if is_high_list and table["h"] else None
        cols = None
        for row in rows:
            if "가수" in row:
                cols = row
                continue
            if len(set(row)) == 1:                      # 칸을 합친 소제목 줄
                text, n = row[0], note_or_none(row[0])
                if text.startswith("최고음"):
                    cur_high = n if "이하" not in text else None
                elif n is not None and is_high_list:
                    cur_high = n
                continue
            if cols is None or len(row) != len(cols):
                skipped += 1
                continue
            rec = dict(zip(cols, row))
            artist = rec.get("가수", "")
            title = rec.get("제목") or rec.get("노래 제목") or ""
            low = high = None
            voice_high = voice_low = ""
            if "음역" in rec and "~" in rec["음역"]:
                a, b = rec["음역"].split("~", 1)
                low, high = note_or_none(a), note_or_none(b)
                voices = [v.strip() for v in rec.get("진성/가성", "").split(",")]
                voice_low, voice_high = (voices[0], voices[1]) if len(voices) > 1 else ("", voices[0])
            if "최저음" in rec:
                low = note_or_none(rec["최저음"])
            if "최고음" in rec:
                high = note_or_none(rec["최고음"])
            if "음높이" in rec:                          # '최저음이 낮은 노래' 표
                low = note_or_none(rec["음높이"])
                voice_low = rec.get("발성", "")
            elif "발성" in rec:
                voice_high = rec["발성"]
            if high is None and "음높이" not in rec and "음역" not in rec:
                high = cur_high
            if not artist or not title or (low is None and high is None) or \
                    (low is not None and high is not None and low > high):
                skipped += 1
                continue
            entries.append({
                "artist": artist, "title": title, "low": low, "high": high,
                "voice_high": voice_high, "voice_low": voice_low, "gender": gender, "doc": name,
                "variant": bool(VARIANT.search(title)),
            })
    return entries, skipped


FALSETTO = re.compile(r"가성|휘슬|팔세토")
ODD_LOW = re.compile(r"프라이|서브|그로울|인헤일|스크리밍|변조")     # 노래 음역으로 치지 않는 저음 발성


def combine(hits):
    """같은 곡의 여러 줄 → (최저음, 최고음, 메모들).

    최고음은 진성 값을 쓴다(가성이 더 높으면 메모에 적는다). 진성 값이 여럿이면
      - 줄마다 가수 칸이 다르면(그룹의 구성원별 값) 가장 높은 값,
      - 가수 칸이 같으면(판이 다른 것으로 보임) 높은 값을 쓰되, 5반음 넘게 벌어지면 낮은 값을 쓴다.
    최저음이 여럿이면 덜 극단적인(높은) 값을 쓴다. 고른 까닭은 모두 메모에 남긴다.
    """
    chest, falsetto = {}, set()
    for e in hits:
        if e["high"] is None:
            continue
        v = e["voice_high"]
        if FALSETTO.search(v) and "진성" not in v:
            falsetto.add(e["high"])
        else:
            chest.setdefault(e["high"], set()).add(squash(e["artist"]))
    lows = sorted({e["low"] for e in hits if e["low"] is not None and not ODD_LOW.search(e["voice_low"])})
    memo, high, low = [], None, None
    if chest:
        values = sorted(chest)
        high = values[-1]
        if len(values) > 1:
            same_singer = len(set().union(*chest.values())) == 1
            if same_singer and values[-1] - values[0] > 5:
                high = values[0]
            memo.append("목록에 진성 최고음이 여러 값(" + ", ".join(ko(v) for v in values) + f") → {ko(high)} 사용")
        if falsetto and max(falsetto) > high:
            memo.append(f"가성으로는 {ko(max(falsetto))}까지 올라감")
    elif falsetto:
        high = max(falsetto)
        memo.append("최고음은 가성")
    if lows:
        low = lows[-1]
        if len(lows) > 1:
            memo.append("목록에 최저음이 여러 값(" + ", ".join(ko(v) for v in lows) + f") → {ko(low)} 사용")
    if low is not None and high is not None and low > high:
        low = None
    return low, high, memo


def gender_key(name):
    key = squash(name)
    return ALIASES.get(key, key)


def find_gender(genders, artist):
    """가수 칸 전체가 표에 있으면 그것을, 없으면 맨 앞 가수(괄호 · 쉼표 앞)를 찾는다."""
    primary = re.split(r"[(,]", unicodedata.normalize("NFKC", artist))[0]
    return genders.get(gender_key(artist)) or genders.get(gender_key(primary)) or ""


SINGER_SEP = re.compile(r"\s*(?:,|·|•|&|/)\s*")


def singer_gender(genders, cell):
    """위키 가수 칸(그 음을 낸 사람)의 성별. 여러 명이 적혀 있으면 모두 같은 성별일 때만 쓴다."""
    text = unicodedata.normalize("NFKC", cell or "")
    whole = genders.get(gender_key(text))
    if whole:
        return whole
    names = [n.strip() for n in SINGER_SEP.split(re.sub(r"\([^)]*\)", "", text)) if n.strip()]
    found = {genders.get(gender_key(n), "") for n in names}
    return found.pop() if len(found) == 1 else ""


def pick_gender(genders, artist, hits, high):
    """곡의 성별 = 적힌 최고음을 낸 목소리의 성별.

    ① 위키 줄이 '남성 가수 / 여성 가수' 절에 있으면 그것  ② 위키 줄의 가수(그 음을 낸 사람)가 성별표에 있으면 그것
    ③ 곡의 가수 칸 전체가 성별표에 있으면 그것, 없으면 맨 앞 가수.
    피처링 · 듀엣 곡은 곡의 가수 칸과 음을 낸 사람이 다를 수 있어서 ②를 ③보다 먼저 본다.
    줄이 여럿이면 고른 최고음과 같은 값을 낸 줄을 먼저 본다(구성원 · 듀엣 상대마다 줄이 따로 있을 때).
    """
    ordered = sorted(hits, key=lambda e: e["high"] != high)      # 안정 정렬 — 고른 값을 낸 줄이 앞으로
    return (next((e["gender"] for e in ordered if e["gender"]), "")
            or next((g for g in (singer_gender(genders, e["artist"]) for e in ordered) if g), "")
            or find_gender(genders, artist))


def load_gender():
    if not GENDER_CSV.exists():
        return {}
    with GENDER_CSV.open(encoding="utf-8-sig", newline="") as f:
        return {gender_key(r["가수"]): r["성별"].strip() for r in csv.DictReader(f) if r.get("성별", "").strip()}


def off_chart_rows(lookup, by_title, chart_songs, manual, genders):
    """tj_lookup.csv 의 match 줄 → songs.csv 줄(차트 밖 곡). 제목 · 가수는 TJ 표기, 음역은 위키 값."""
    by_tj = collections.OrderedDict()                   # tj → (TJ 제목, TJ 가수, 위키 줄들)
    with lookup.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if r.get("상태") != "match" or not (r.get("tj") or "").strip():
                continue
            tj = int(r["tj"])
            if tj in chart_songs or tj in manual:       # 차트 곡은 위 규칙이, 직접 넣은 곡은 사람이 맡는다
                continue
            key = squash(r["위키가수"])
            title = norm_title(r["위키제목"])
            hits = [e for e in by_title.get(title, []) if squash(e["artist"]) == key and not e["variant"]]
            slot = by_tj.setdefault(tj, [r["tj제목"], r["tj가수"], []])
            slot[2] += [e for e in hits if e not in slot[2]]
    out = []
    for tj, (title, artist, hits) in by_tj.items():
        low, high, memo = combine(hits)
        if low is None and high is None:
            continue
        gender = pick_gender(genders, artist, hits, high)
        docs = sorted({e["doc"] for e in hits})
        out.append({
            "tj": tj, "제목": title, "가수": artist, "성별": gender,
            "최저음": ko(low), "최고음": ko(high), "평균음": "", "검증": "",
            "출처": "나무위키 「" + "」「".join(docs) + "」", "메모": " / ".join(memo),
        })
    return sorted(out, key=lambda r: r["tj"])


def write_todo_gender(path, rows):
    """성별이 빈 가수를 곡 수 많은 순으로 — 사람이 채워 db/artist_gender.csv 에 옮긴다."""
    count = collections.Counter(r["가수"] for r in rows if not r["성별"])
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["가수", "곡수", "성별"])
        for artist, n in sorted(count.items(), key=lambda kv: (-kv[1], kv[0])):
            w.writerow([artist, n, ""])


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--near", action="store_true")
    ap.add_argument("--lookup", default=str(ROOT / "db" / "tj_lookup.csv"))
    ap.add_argument("--no-lookup", action="store_true")
    ap.add_argument("--songs-in", default=str(SONGS_CSV))
    ap.add_argument("--songs-out", default=str(SONGS_CSV))
    ap.add_argument("--ranges-out", default=str(ALL_CSV))
    ap.add_argument("--todo-gender", default=None)
    ap.add_argument("--report", action="store_true", help="차트별 채움 비율 · 값이 여러 개인 곡 · 성별이 빈 가수")
    args = ap.parse_args()

    raw_files = sorted(RAW.glob("namu_*.json"))
    if not raw_files:
        sys.exit("db/raw 에 나무위키 원본(namu_*.json)이 없습니다. "
                 "이대로 돌리면 songs.csv 의 나무위키 줄이 모두 지워지므로 멈춥니다.")
    entries = []
    for path in raw_files:
        got, skipped = read_doc(path)
        entries += got
        print(f"{path.name}: {len(got)}줄 읽음, {skipped}줄 건너뜀", file=sys.stderr)

    with pathlib.Path(args.ranges_out).open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["가수", "제목", "최저음", "최고음", "최고음 발성", "최저음 발성", "성별", "문서"])
        for e in entries:
            w.writerow([e["artist"], e["title"], ko(e["low"]), ko(e["high"]),
                        e["voice_high"], e["voice_low"], e["gender"], e["doc"]])

    by_title = collections.defaultdict(list)
    for e in entries:
        by_title[norm_title(e["title"])].append(e)

    chart = load_chart(latest_chart())
    songs = {}                                          # 지난 차트에만 있는 곡도 값을 잃지 않게 함께 맞춘다(새 차트의 표기가 먼저)
    for path in reversed(chart_files()):
        for rows in load_chart(path)["charts"].values():
            for r in rows:
                songs.setdefault(r["tj"], r)

    genders = load_gender()
    kept = []                                           # 직접 넣은 줄
    songs_in = pathlib.Path(args.songs_in)
    if songs_in.exists():
        with songs_in.open(encoding="utf-8-sig", newline="") as f:
            kept = [r for r in csv.DictReader(f) if not (r.get("출처") or "").startswith("나무위키")]
    manual = {int(r["tj"]) for r in kept if (r.get("tj") or "").strip()}

    out, near, conflicts = [], [], 0
    for tj, song in songs.items():
        cands = [e for t in [song["title"]] + TITLE_ALIASES.get(tj, []) for e in by_title.get(norm_title(t), [])]
        tokens = artist_tokens(song["artist"])
        hits = [e for e in cands if artist_tokens(e["artist"]) & tokens]
        if not hits:
            near += sorted({(song["artist"], e["artist"], song["title"]) for e in cands})
            continue
        if tj in manual:
            continue
        main_hits = [e for e in hits if not e["variant"]] or hits
        low, high, memo = combine(main_hits)
        if low is None and high is None:
            continue
        conflicts += any("여러 값" in m for m in memo)
        gender = pick_gender(genders, song["artist"], main_hits, high)
        docs = sorted({e["doc"] for e in main_hits})
        out.append({
            "tj": tj, "제목": song["title"], "가수": song["artist"], "성별": gender,
            "최저음": ko(low), "최고음": ko(high), "평균음": "", "검증": "",
            "출처": "나무위키 「" + "」「".join(docs) + "」", "메모": " / ".join(memo),
        })

    n_chart = len(out)
    lookup = pathlib.Path(args.lookup)
    if not args.no_lookup and lookup.exists():
        out += off_chart_rows(lookup, by_title, songs, manual, genders)
    n_off = len(out) - n_chart

    with pathlib.Path(args.songs_out).open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_COLUMNS, extrasaction="ignore")
        w.writeheader()
        w.writerows(kept)
        w.writerows(sorted(out, key=lambda r: r["tj"]))

    n_low = sum(1 for r in out if r["최저음"])
    n_gender = sum(1 for r in out if r["성별"])
    print(f"목록 {len(entries)}줄 → 차트 {len(songs)}곡 중 {n_chart}곡 맞음 + 차트 밖 {n_off}곡 "
          f"(최저음도 있음 {n_low}, 성별 있음 {n_gender}, 값 여러 개 {conflicts}) · 직접 넣은 줄 {len(kept)}"
          f" · 제목만 같고 가수가 다른 것 {len(near)}")
    if args.todo_gender:
        write_todo_gender(pathlib.Path(args.todo_gender), out)
    if args.report:
        have = {r["tj"] for r in out} | manual
        for g in chart["genres"]:
            rows = chart["charts"].get(g["key"], [])
            print(f"  {g['label']}: {sum(1 for r in rows if r['tj'] in have)}/{len(rows)}")
        print("값이 여러 개:", " | ".join(f"{r['제목']}({r['메모']})" for r in out if "여러 값" in r["메모"]))
        print("성별 빈 가수:", ", ".join(sorted({r["가수"] for r in out if not r["성별"]})))
    if args.near:
        for a, b, t in sorted(near):
            print(f"  {t} | TJ: {a} | 위키: {b}")


if __name__ == "__main__":
    main()
