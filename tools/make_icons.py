"""앱 아이콘 4개를 만든다: site/icons/ 에 icon-192 · icon-512 · icon-maskable-512 · apple-touch-icon(180).

    python -X utf8 tools/make_icons.py

어두운 바탕에 길이와 위치가 다른 음역 막대 세 줄(음높이 색 띠 가로 그라데이션). 글자는 넣지 않는다.
4배로 그려 줄여서 가장자리를 부드럽게 한다. maskable 은 그림이 가운데 80% 안에 들어온다.
"""
import pathlib
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / "site" / "icons"
BG = (16, 16, 20)
STOPS = [(0x3d, 0x5a, 0xfe), (0x8b, 0x5c, 0xf6), (0xec, 0x48, 0x99), (0xff, 0x9f, 0x43)]
# (왼쪽, 오른쪽) — 그림 영역 안의 0~1 비율. 줄마다 길이와 위치가 다르다.
BARS = [(0.30, 1.00), (0.00, 0.72), (0.18, 0.88)]


def color_at(t):
    t = min(max(t, 0.0), 1.0) * (len(STOPS) - 1)
    i = min(int(t), len(STOPS) - 2)
    f = t - i
    return tuple(round(STOPS[i][k] + (STOPS[i + 1][k] - STOPS[i][k]) * f) for k in range(3))


def draw(size, art):
    """size px 아이콘. art = 그림이 차지하는 한 변 비율(가운데)."""
    s = size * 4
    img = Image.new("RGB", (s, s), BG)
    box = s * art
    x0 = (s - box) / 2
    bar_h = box * 0.22
    gap = box * 0.13
    total = bar_h * 3 + gap * 2
    y = (s - total) / 2
    grad = Image.new("RGB", (s, s))
    gd = ImageDraw.Draw(grad)
    for x in range(s):
        gd.line([(x, 0), (x, s)], fill=color_at((x - x0) / box))
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    for a, b in BARS:
        md.rounded_rectangle([x0 + box * a, y, x0 + box * b, y + bar_h], radius=bar_h / 2, fill=255)
        y += bar_h + gap
    img.paste(grad, (0, 0), mask)
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192, 0.68).save(OUT / "icon-192.png", optimize=True)
    draw(512, 0.68).save(OUT / "icon-512.png", optimize=True)
    draw(512, 0.56).save(OUT / "icon-maskable-512.png", optimize=True)
    draw(180, 0.68).save(OUT / "apple-touch-icon.png", optimize=True)
    print("아이콘 4개:", OUT)


if __name__ == "__main__":
    main()
