# 디자인 규칙 (동적 디자인 1단계)

방향과 계획은 ROADMAP.md. 이 문서는 지금 코드에 들어간 규칙만 적는다.

## 색
- 항상 어두운 무대. `:root` 변수(app.css): `--bg --card --text --dim --line --user(네온 보라) --fav`, 판정색 `--ok --shift --challenge --hard`.
- 카드 = 1px 선(`--line`), 선택 칩 = `--neon`(윤곽 + 옅은 빛), 위쪽 배경 빛 = `body::before`.
- **색은 음높이다.** 색 띠 `--band`: MIDI 36 `#3d5afe` 0% → `#8b5cf6` 35% → `#ec4899` 65% → 84 `#ff9f43` 100%.
  JS 쪽은 `FX.pitchColor(midi)`(같은 값, 범위 밖은 양끝), `FX.pitchTint(midi)`(흰색 35% 섞은 글자색).
- 곡 막대는 막대 전체 길이의 `--band` 를 창으로 들여다본다(`bandStyle`) — 위치가 곧 색. 내 음역 띠는 중립(반투명 흰색 + 양 끝 선).

## 시간 값 (CSS 변수 `--t-fast .22s`, `--t-mid .28s`, `--ease`)
- 묶음 슬라이드 220ms · 카드→상세 280ms · 목록 카드 250ms(20ms 간격, 처음 8장) · 곡 막대 350ms · 카운트업 400ms · LED 굴리기 500ms · 진동 10ms.

## FX 모듈 (`site/js/fx.js`, 전역 `FX`, Node 에서는 require)
- `pitchColor(m)` `pitchTint(m)` — 색.
- `led(text, {size, color})` — 7세그먼트 SVG(`aria-label` = 번호). `roll(ledEl, text)` — 0.5초 굴리다 왼쪽부터 멈춤. `SEG` — 숫자→세그먼트 표.
- `countUp(el, from, to, {suffix, ms})` — 숫자 올라가기.
- `burst(x, y, {color, count})` — 고정 캔버스 하나, 입자 최대 80개, DPR 최대 2, 입자가 없으면 프레임 루프 정지.
- `vibrate(ms)`, `enabled()`, `setEnabled(bool)`, `userOff()`, `reducedBySystem()` — 효과 켬/끔. `localStorage` `karaoke.fx.v1` 에 고른 값(`'1'` 켬 · `'0'` 끔)이 있으면 그것이 우선하고, 없으면 기기의 '동작 줄이기' 설정을 따른다.

## 효과를 넣을 때의 규칙
1. 효과는 '순간'과 '탐색'에만. 탭 전환 · 검색 입력 · 스크롤 같은 일하는 흐름은 막지 않는다(검색 입력 중 재렌더는 등장 효과 없음).
2. transform · opacity 위주(막대 자라기만 clip-path). 레이아웃을 건드리는 값은 애니메이션하지 않는다.
3. 시작 전에 `FX.enabled()` 를 본다. 꺼져 있으면 효과 없이 최종 모습을 바로 보인다. `Element.animate` 가 없으면 건너뛴다.
4. 같은 값의 재렌더에서 효과를 되풀이하지 않는다(카운트업은 마지막 값 기억, 찜은 단추만 바꿈).
5. 판정 로직(fit.js)과 섞지 않는다. 색 · 시간은 변수나 FX 함수로만 쓰고 숫자를 흩뿌리지 않는다.
6. 폭 360px 에서 가로 넘침 없음. 외부 글꼴 · 라이브러리 · module 스크립트 금지(file:// 로 열려야 한다).
