"""site/index.html 이 부르는 css · js 주소에 내용 해시(?v=)를 붙인다.

GitHub Pages 는 파일을 10분쯤 캐시한다. 주소에 도장이 없으면 배포 직후에 '새 index.html + 옛 js' 처럼
섞인 상태가 생길 수 있다. 내용이 바뀐 파일만 도장이 바뀐다(여러 번 돌려도 결과가 같다).

    python -X utf8 tools/stamp_assets.py           # 도장 갱신
    python -X utf8 tools/stamp_assets.py --check   # 갱신이 필요하면 종료 코드 1
"""
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
INDEX = SITE / "index.html"
RE_REF = re.compile(r'(?P<attr>src|href)="(?P<path>(?:css|js|data)/[^"?#]+)(?:\?v=[0-9a-f]+)?"')


def stamp_of(path: pathlib.Path) -> str:
    data = path.read_bytes().replace(b"\r\n", b"\n")   # 줄 끝 차이로 도장이 흔들리지 않게
    return hashlib.sha1(data).hexdigest()[:8]


def main() -> int:
    check = "--check" in sys.argv[1:]
    html = INDEX.read_text(encoding="utf-8")
    missing = []

    def repl(m: re.Match) -> str:
        target = SITE / m.group("path")
        if not target.is_file():
            missing.append(m.group("path"))
            return m.group(0)
        return f'{m.group("attr")}="{m.group("path")}?v={stamp_of(target)}"'

    new = RE_REF.sub(repl, html)
    if missing:
        print("없는 파일:", ", ".join(missing))
        return 2
    if new == html:
        print("도장 그대로")
        return 0
    if check:
        print("도장을 갱신해야 합니다: python -X utf8 tools/stamp_assets.py")
        return 1
    INDEX.write_text(new, encoding="utf-8", newline="\n")
    print("도장 갱신:", len(RE_REF.findall(new)), "개 주소")
    return 0


if __name__ == "__main__":
    sys.exit(main())
