"""음역이 빈 차트 곡을 나무위키의 곡 문서에서 찾아보는 일의 앞뒤를 맡는다.

    python -X utf8 tools/namu_song_docs.py boot      # db/todo_missing.csv → db/private/boot.html
    python -X utf8 tools/namu_song_docs.py distill   # db/private/song_docs.json → db/private/song_docs_values.md
    python -X utf8 tools/namu_song_docs.py check     # db/private/draft_*.csv 를 받은 글귀와 대조 → db/private/review.md
    python -X utf8 tools/namu_song_docs.py promote [--drop 번호,번호]   # 통과한 줄 → db/inbox/namu_song_docs.csv

순서(README 의 '곡 문서에서 찾기' 참고):
  1. boot 로 시동 쪽을 만들고 `tools/recv_page_data.py --out db/private --minutes 120 --boot db/private/boot.html` 을 띄운다.
  2. 브라우저 탭에서 http://127.0.0.1:8765/boot 를 열었다가 같은 탭을 나무위키 문서로 옮긴다(곡 목록과 훑개 코드가
     window.name 에 실려 간다). 그 탭에서 tools/namu_song_docs.js 의 SR.step() 을 2초 넘는 간격으로 부른다.
  3. 끝나면 SR.finish('http://127.0.0.1:8765/grab?name=song_docs') 로 결과를 받는다.
  4. distill 로 값이 보이는 글귀만 추린다. 누구의 값인지(원곡 · 리메이크), 진성인지는 사람이 가려
     db/private/draft_*.csv (열: tj,최저음,최고음,출처,근거,비고,종류,확신)로 적는다.
  5. check 가 초안의 값이 그 문서에서 받은 글귀에 정말 있는지 대조한다(지어낸 값을 막는다). promote 가 통과한 줄만
     db/inbox 표로 옮긴다 — 제목 · 가수 · 성별은 db/todo_missing.csv 의 것을 쓴다.

받은 원문(db/private/)은 공개 저장소에 넣지 않는다 — 쪽에 섞인 지역 맞춤 광고 글이 글귀에 딸려 오기 때문이다.
"""
import argparse
import csv
import json
import pathlib
import re
import sys
import unicodedata
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
PRIVATE = ROOT / "db" / "private"

EMOJI = re.compile("[\ufe00-\ufe0f\u200d\U0001F000-\U0001FAFF]")
NOT_NAME = re.compile(r"(?i)\s*(feat|with|prod|duet|narr|ft\b)")


def doc_title(title):
    """TJ 제목 → 문서 이름: 그림 문자를 지우고 첫 괄호부터 뗀다."""
    t = EMOJI.sub("", unicodedata.normalize("NFC", title)).strip()
    cut = re.sub(r"^\([^)]*\)\s*", "", t).split("(")[0].strip()
    return cut or t


def artist_names(artist):
    """TJ 가수 칸 → 본문에서 찾을 이름들: 맨 앞 가수와 그 괄호 안의 다른 표기."""
    a = unicodedata.normalize("NFC", artist).strip()
    if a.startswith("("):                                   # (여자)아이들
        head = re.split(r"[,&]", a)[0].strip()
        return [n for n in (head, re.sub(r"^\([^)]*\)", "", head).strip()) if n]
    head = re.split(r"[(,&]", a)[0].strip()
    names = [head] if head else []
    m = re.match(r"[^(,&]*\(([^)]*)\)", a)
    if m and not NOT_NAME.match(m.group(1)) and m.group(1).strip():
        names.append(m.group(1).strip())
    return names


def boot(args):
    rows = list(csv.DictReader(open(args.todo, encoding="utf-8-sig")))
    if args.limit:
        rows = rows[: args.limit]
    songs = [[r["tj"], doc_title(r["제목"]), artist_names(r["가수"])] for r in rows]
    code = (ROOT / "tools" / "namu_song_docs.js").read_text(encoding="utf-8")
    data = json.dumps({"songs": songs, "code": code}, ensure_ascii=False).replace("</", "<\\/")
    html = (
        '<!doctype html><meta charset="utf-8"><title>WAIT</title><body>시동 쪽<script>\n'
        "var DATA = " + data + ";\n"
        "window.name = JSON.stringify(DATA);\n"
        "document.title = 'READY ' + DATA.songs.length;\n"
        "</script>\n"
    )
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "boot.html").write_text(html, encoding="utf-8")
    print(f"시동 쪽: {len(songs)}곡 · {len(html) // 1024}KB → {out / 'boot.html'}")


def tidy(text):
    return text.replace("♯", "#").replace("♭", "b").replace("|", "/").strip()


def distill(args):
    src = pathlib.Path(args.out) / f"{args.name}.json"
    doc = json.loads(src.read_text(encoding="utf-8"))
    songs = doc["songs"]
    n_missing = n_bad = n_kw = n_val = n_docs = 0
    lines = []
    for s in songs:
        docs = s["docs"]
        n_docs += len(docs)
        first = docs[0] if docs else {}
        n_missing += 1 if first.get("missing") else 0
        n_bad += sum(1 for d in docs if d.get("bad"))
        n_kw += 1 if any(d.get("kw") for d in docs) else 0
        block = []
        for d in docs:
            sn = [x for x in d.get("sn", []) if x.get("v")]
            if not sn and not d.get("cats"):
                continue
            marks = "가수 %s · 번호 %s" % ("O" if d.get("artist") else "X", "O" if d.get("tj") else "X")
            block.append(f"- 문서 `{d['at']}` ({marks}) 노래방: {tidy(d.get('kara', ''))[:70]}")
            if d.get("cats"):
                block.append("  분류: " + " / ".join(d["cats"]))
            for x in sn:
                block.append(f"  [{tidy(x['h'])}] {tidy(x['t'])}")
        if any(x.get("v") for d in docs for x in d.get("sn", [])):
            n_val += 1
        if block:
            lines.append(f"## {s['tj']} | {s['title']} | {' / '.join(s['artists'])}")
            lines.extend(block)
            lines.append("")
    out = pathlib.Path(args.out) / f"{args.name}_values.md"
    out.write_text("\n".join(lines), encoding="utf-8")
    print(f"곡 {len(songs)} · 연 문서 {n_docs} · 첫 문서 없음 {n_missing} · 못 읽은 쪽 {n_bad}")
    print(f"음역 낱말이 있는 곡 {n_kw} · 음 이름이 보이는 곡 {n_val} → {out} ({out.stat().st_size // 1024}KB)")


KO = {"도": 0, "레": 2, "미": 4, "파": 5, "솔": 7, "라": 9, "시": 11}
EN = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
ACC = {"": 0, "#": 1, "b": -1}
NAMES = ["도", "도#", "레", "레#", "미", "파", "파#", "솔", "솔#", "라", "라#", "시"]
J_BASE = {"lowlow": 21, "low": 33, "mid1": 45, "mid2": 57, "hi": 69, "hihi": 81, "hihihi": 93}
J_STEP = {"A": 0, "B": 2, "C": 3, "D": 5, "E": 7, "F": 8, "G": 10}
RE_NOTE = re.compile(
    r"(?P<ko>(\d)\s*옥(?:타브)?\s*(도|레|미|파|솔|라|시)([#b]?))"
    r"|(?P<ja>(?<![A-Za-z])(?i:(lowlow|low|mid ?1|mid ?2|hihihi|hihi|hi)) ?([A-G])([#b]?))"
    r"|(?P<en>(?<![A-Za-z0-9])([A-G])([#b]?)([1-7])(?![0-9A-Za-z]))"
)
INBOX_COLUMNS = ["tj", "제목", "가수", "성별", "최저음", "최고음", "출처", "근거", "비고"]


def ko(midi):
    return "" if midi is None else f"{midi // 12 - 3}옥타브 {NAMES[midi % 12]}"


def notes_in(text):
    """글 속의 음 이름들 → [(MIDI, 시작, 끝)]. 한국식(2옥타브 라) · 일본식(hiA) · 영문(A4)."""
    out = []
    for m in RE_NOTE.finditer(tidy(text)):
        g = m.groups()
        if m.group("ko"):
            midi = (int(g[1]) + 3) * 12 + KO[g[2]] + ACC[g[3]]
        elif m.group("ja"):
            midi = J_BASE[g[5].lower().replace(" ", "")] + J_STEP[g[6].upper()] + ACC[g[7]]
        else:
            midi = (int(g[11]) + 1) * 12 + EN[g[9]] + ACC[g[10]]
        out.append((midi, m.start(), m.end()))
    return out


def one_note(text):
    """칸 하나의 음 → MIDI. 빈칸은 None, 못 읽으면 ValueError."""
    if not (text or "").strip():
        return None
    found = notes_in(text)
    if not found:
        raise ValueError(f"음 표기를 읽을 수 없음: {text!r}")
    return found[0][0]


def doc_url(name):
    """문서 주소 — 한글은 그대로 두고 주소에서 뜻이 있는 글자만 바꾼다(표에서 읽기 쉽게)."""
    return "https://namu.wiki/w/" + "".join(urllib.parse.quote(ch) if ch in " ?#%&+" else ch for ch in name)


def read_drafts(args):
    """초안을 받은 글귀와 대조한다 → (통과한 줄, 문제 목록)."""
    cap = {str(s["tj"]): s for s in json.loads(
        (pathlib.Path(args.out) / f"{args.name}.json").read_text(encoding="utf-8"))["songs"]}
    todo = {r["tj"]: r for r in csv.DictReader(open(args.todo, encoding="utf-8-sig"))}
    sys.path.insert(0, str(ROOT / "tools"))
    import import_namu                                   # 성별표(db/artist_gender.csv)를 같은 규칙으로 읽는다
    genders = import_namu.load_gender()
    good, problems, seen = [], [], set()
    for f in sorted(pathlib.Path(args.out).glob("draft_*.csv")):
        for r in csv.DictReader(open(f, encoding="utf-8-sig")):
            tj = (r.get("tj") or "").strip()
            song, base = cap.get(tj), todo.get(tj)
            label = f"{tj} {(base or {}).get('제목', '?')[:22]}"
            if not song or not base:
                problems.append(f"{label}: 목록에 없는 번호")
                continue
            if tj in seen:
                problems.append(f"{label}: 같은 번호가 두 번")
                continue
            seen.add(tj)
            try:
                high, low = one_note(r.get("최고음")), one_note(r.get("최저음"))
            except ValueError as e:
                problems.append(f"{label}: {e}")
                continue
            url = (r.get("출처") or "").strip()
            name = urllib.parse.unquote(url.split("/w/", 1)[1]) if "namu.wiki/w/" in url else ""
            docs = [d for d in song["docs"] if d.get("at") == name]
            if high is None or not docs:
                problems.append(f"{label}: " + ("최고음이 빈칸" if high is None else f"열어 본 적 없는 출처 {name!r}"))
                continue
            sn = [x for d in docs for x in d.get("sn", [])]
            where = {}
            for x in sn:
                for midi, a, b in notes_in(x["t"]):
                    where.setdefault(midi, (x, a, b))
            bad = [ko(n) for n in (high, low) if n is not None and n not in where]
            if bad:
                problems.append(f"{label}: {' · '.join(bad)} 가 그 문서에서 받은 글귀에 없음")
                continue
            if not 50 <= high <= 96 or (low is not None and not 5 <= high - low <= 40):
                problems.append(f"{label}: 음역이 이상함 {ko(low)} ~ {ko(high)}")
                continue
            x, a, b = where[high]
            t = tidy(x["t"])
            good.append({
                "tj": tj, "제목": base["제목"], "가수": base["가수"],
                "성별": ((r.get("성별") or "").strip() or base.get("성별", "")
                       or import_namu.find_gender(genders, base["가수"])),
                "최저음": ko(low), "최고음": ko(high),
                "출처": doc_url(name),
                "근거": (r.get("근거") or "").strip(), "비고": (r.get("비고") or "").strip(),
                "종류": (r.get("종류") or "").strip(), "확신": (r.get("확신") or "").strip(),
                "_clip": f"[{tidy(x['h'])}] …{t[max(0, a - 70):b + 50]}…",
                "_hit": "가수 %s · 번호 %s" % ("O" if docs[0].get("artist") else "X", "O" if docs[0].get("tj") else "X"),
            })
    return good, problems


def check(args):
    good, problems = read_drafts(args)
    lines = []
    for g in sorted(good, key=lambda g: (g["확신"], g["종류"])):
        lines.append(f"{g['tj']} | {g['제목'][:26]} / {g['가수'][:16]} ({g['성별'] or '?'}) | "
                     f"{g['최저음'] or '-'} ~ {g['최고음']} | {g['종류']} · {g['확신']} | {g['_hit']} | "
                     f"{urllib.parse.unquote(g['출처'].split('/w/')[1])}\n    {g['_clip']}\n    근거: {g['근거']} / 비고: {g['비고']}")
    out = pathlib.Path(args.out) / "review.md"
    out.write_text("\n".join(lines), encoding="utf-8")
    for p in problems:
        print("문제:", p)
    print(f"통과 {len(good)} · 문제 {len(problems)} → {out}")


def promote(args):
    good, problems = read_drafts(args)
    drop = {x.strip() for x in args.drop.split(",") if x.strip()}
    target = ROOT / "db" / "inbox" / "namu_song_docs.csv"
    rows = list(csv.DictReader(open(target, encoding="utf-8-sig"))) if target.exists() else []
    have = {r["tj"] for r in rows}
    added = [{k: g[k] for k in INBOX_COLUMNS} for g in good if g["tj"] not in drop and g["tj"] not in have]
    with open(target, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=INBOX_COLUMNS)
        w.writeheader()
        w.writerows(rows + added)
    print(f"더한 줄 {len(added)} · 뺀 줄 {len(drop & {g['tj'] for g in good})} · 문제로 빠진 줄 {len(problems)} → {target}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["boot", "distill", "check", "promote"])
    ap.add_argument("--drop", default="")
    ap.add_argument("--todo", default=str(ROOT / "db" / "todo_missing.csv"))
    ap.add_argument("--out", default=str(PRIVATE))
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--name", default="song_docs")
    args = ap.parse_args()
    {"boot": boot, "distill": distill, "check": check, "promote": promote}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
