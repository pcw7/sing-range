# 디자인 규칙

방향과 계획은 ROADMAP.md. 이 문서는 지금 코드에 들어간 규칙만 적는다.

## 색
- 항상 어두운 무대. `:root` 변수(app.css): `--bg --card --text --dim --line --user(네온 보라) --fav`, 판정색 `--ok --shift --challenge --hard`.
- 목록은 카드가 아니라 테두리 없는 줄이다(`.card`). 표지와 최고음 글자가 줄을 구별한다. 위쪽 배경 빛 = `body::before`. 네온 윤곽과 빛 번짐은 단추에 쓰지 않는다 — 빛나는 것은 음높이를 보이는 그림(나선 · 측정 무대 · LED 숫자)뿐이다.
- **색은 음높이다.** 색 띠 `--band`: MIDI 36 `#3d5afe` 0% → `#8b5cf6` 35% → `#ec4899` 65% → 84 `#ff9f43` 100%.
  JS 쪽은 `FX.pitchColor(midi)`(같은 값, 범위 밖은 양끝), `FX.pitchTint(midi)`(흰색 35% 섞은 글자색).
- 목록의 큰 음은 음높이 색, 그 아래 작은 글은 판정색. 원키가 내 음역에 안 맞는 것만으로는 숫자를 경고색으로 바꾸지 않는다(상세의 `원키` 는 맞으면 초록, 아니면 흰색).
- 내 음역 선은 중립(흰색)이고, 맞지 않는 키로 선을 넘었을 때만 주황(`--challenge`)이다. 원곡 자리는 점선 괄호.

## 글자 크기 (CSS 변수, 세 CSS 파일 모두)
- 다섯 가지만 쓴다: `--f1 11px` 꼬리표 · 눈금 · 탭 이름 / `--f2 13px` 곁글 · 안내 / `--f3 15px` 본문 · 단추 · 곡 제목 / `--f4 20px` 창 제목 · 목록의 최고음 / `--f5 28px` 큰 제목 · 큰 숫자.
  `font-size` 에 px 을 바로 적지 않는다. `+ − ✕` 같은 기호도 이 가운데서 고른다.
- 떨어져서 보는 화면(크게 보기 · 측정 무대)의 가장 큰 글만 `--far`(폭의 10%, 최대 40px). 나선 마디 안의 수는 마디 크기를 따른다(10~16px).
- 곡 줄의 둘째 줄은 자간을 −.02em 으로 좁힌다(13px 이어도 가수와 음역이 한 줄에 드는 곡 수가 12px 때와 같다).

## 고르기와 단추
- 큰 선택 = 한 줄 전환 단추 `.group-pick`(둘 중 하나는 `pickTrack()` — 부를 곡/찜 · 나/모두 · 남성/여성 음역). 거르기 = 밑줄 글자 `.gtabs`. 켬/끔 · 정렬 = 줄 끝 단추 `.gend`, 창 안에서는 한 줄짜리 `.setrow`. 켬/끔 그림은 `.sw`.
- 누르는 면은 테두리 없이 `--btn`. 한 화면에 채운 단추(`.btn.primary`)는 하나. 고른 것 · 켜진 것만 테두리나 `--on` 바탕이 생긴다.
- 값을 한 칸씩 옮기는 단추는 어디서나 둥근 `−` `+`(`.kstep` · `.rm-kstep` · `.spr-btn`), 왼쪽이 낮게 · 오른쪽이 높게. 44px 이상.
- 글자만 있는 단추(듣기 · 바로 가기 · 지우기)는 `--user` 글자색 또는 밑줄.
- 긴 창의 끝내기 단추는 맨 아래에 붙여 둔다(`.sbar`, 곡 상세는 `.dbar`).
- 자주 안 쓰는 단추는 줄마다 늘어놓지 않는다: 부를 곡은 평소 `✓` 하나, `순서 · 빼기` 를 눌렀을 때만 `▲ ▼ ✕`.

## 시간 값 (CSS 변수 `--t-fast .22s`, `--t-mid .28s`, `--ease`)
- 묶음 슬라이드 · 전환 단추 바탕 220ms · 무대 글 260ms · 무대 결 560ms · 표지→상세 무대 380ms · 키를 옮길 때 무대 280ms · 목록 카드 250ms(20ms 간격, 처음 8장) · 표지의 결 420ms(낮은 음부터 위로 켜짐, clip-path) · 카운트업 400ms · LED 굴리기 500ms · 진동 10ms.

## 소리 결 표지 (`site/js/cover.js`, 전역 `Cover`)
- `make(song, size)` → SVG. 도형은 둘 이하(`.cv-off` 바탕 결, `.cv-on` 켜진 결). 색 띠는 문서에 한 번 넣은 그라데이션(`#cv`, 흐려지는 것 `#cv0`~`#cv11`)을 함께 쓴다.
- 켜진 높이와 색 = 자료, 줄의 길이 = `제목|가수` 로 만든 무늬. 소리의 모양인 것처럼 설명하지 않는다.
- 크게: `make(song, 너비, {h, rows})` — 줄을 12의 배수로 잘게 나눠도 큰 굴곡은 같아 같은 곡으로 보인다(추천 무대 150×176, 24줄).
- 시험용: `_widths _lit _path`(tests/cover_tests.js).

## 곡 상세 무대 (`site/js/tower.js`, 전역 `Tower`)
- `make(song, {range, highText, lowText, onDrag})` → `{el, place(shift, bad), ring(midi, ms), shift()}`. 결은 `Cover.at(song, midi)` 로 그려 목록의 표지와 같은 굴곡이다.
- 그림(`.tw-move`)은 위아래로 18반음씩 더 그려 두고 `translateY` 로만 옮긴다. 줄마다 색은 옮겨 간 자리의 음높이 색으로 바꾼다.
- `fly(song, rect, el, done)`: 목록의 표지가 커지며 원곡 자리에 겹치고, 그대로 멈춘다(늘 원키로 열린다). 효과를 끄면 바로 그 자리.
- 내용(`detailView`)과 창(`openSheet(…, 'song')`)을 나눠 두었다 — 넓은 화면에서 옆 칸에 그대로 넣기 위해서다.
- 시험용: `_rows _top _bottom _cross`(tests/tower_tests.js — 넘은 반음 수가 `fit.js` 와 같은지도 본다).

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
6. 폭 360px 과 1200px 에서 가로 넘침 없음. 외부 글꼴 · 라이브러리 · module 스크립트 금지(file:// 로 열려야 한다).

## 측정 무대 (2단계, `site/js/stage.js` + `css/stage.css`, 전역 `Stage`)
- 전체 화면 고정 층(z 50, `100dvh`, 뒤 스크롤 잠금). 닫기 ✕ · Esc · 화면 가려짐 → source 끄고 `onCancel()`. RAF 는 열려 있는 동안만, 닫으면 리스너 · 타이머 · 캔버스 정리.
- 재는 단계: 별빛 터널(별 140개, 목소리 높을수록 빠름, 색 = `pitchColor`) · 유지 고리(tracker progress) · 액체 게이지(MIDI 36~84, 도마다 눈금). `Pitch.createTracker` 의 `locked` 가 ① 낮을 때만 ② 높을 때만 잡힌 음을 바꾼다(`burst` + 진동 10ms + 이름 튐 420ms).
- `▶ 듣기` 중과 그 뒤 300ms 는 프레임을 버리고 tracker 를 reset. 단계는 `.stg[data-step]`.
- 결과: 음역 띠 차오름 0.6초, 구슬 떨어지기 약 2초(통마다 최대 90개, 넘으면 구슬 1개 = N곡, 눌러서 건너뜀), 곡 수 카운트업 1.5초.
  통은 남는 높이를 채우고(164~334px), 구슬 지름은 가장 찬 통이 72% 쯤 차도록 고른다(`_beadSize`, 통 셋이 같은 크기). 물리 엔진 없이 `_slots` 로 자리를 미리 정한다.
- `FX.enabled()` 꺼짐: 별은 멈춘 한 장, 물결 · 낙하 · 카운트업 없이 끝 모습. 게이지 높이와 유지 고리는 정보라 그대로.
- API: `Stage.open({groups, onDone, onCancel, source})`, `Stage.reveal({low, high, groups, onDone, onRetry})`, `close()`, `isOpen()`. `groups` 는 함수 `(low, high) -> {ok, shift, challenge}`(곡별 최고음 배열)도 받는다.
- 시험용: `_spanText(low, high)`, `_beadPlan(groups, cap)`, `_slots(n, binW, d)`(tests/stage_tests.js). 확인 쪽: tests/stage_preview.html.

## 음역 나선 (`site/js/spiral.js` + `css/spiral.css`, 전역 `Spiral`)
- 최고음이 같은 곡끼리 한 마디에 모아, 12반음 = 한 바퀴 · 한 옥타브 = 한 층인 나선에 늘어놓은 장면. 곡 목록은 앱이 그리고 Spiral 은 장면과 조작만 맡는다.
- 마디는 `translate3d` 로만 놓는다(부모를 돌리지 않아 글자가 늘 정면). `d = midi − cursor` 에서 각도 `d × 30°`, `x = R·sin`, `z = R·cos − R`, `y = −d × stepY`. 뒤로 갈수록 흐리고(`depth` 0~1) 작다(`perspective`). 먼 마디(|d| ≥ 13 또는 장면 밖)는 `display:none`.
- 마디 지름: 0곡 8px, 곡이 있으면 18~44px(곡 수의 제곱근에 비례, 가장 많은 음 = 44px). 색 = `FX.pitchColor(midi)`. 내 음역 안은 밝고 빛나며(`box-shadow`), 밖은 어두운 막을 덮는다. 양 끝 마디에 "내 최저음" · "내 최고음" 꼬리표. 정면 마디 둘레에 고정 고리.
- 조작: 끌기(`touch-action: none`, 세로와 가로 중 많이 움직인 축 하나만, 8px 미만은 누르기), 놓으면 가장 가까운 음에 달라붙고 `onSelect`. 아래 한 줄에 `−` · 바로 가기(내 최저음 · 내 최고음 · 곡 많은 음) · `+`, 키보드(`role="slider"`, ↑→ +1 · ↓← −1 · PageUp/Down ±12 · Home/End). 마우스 휠은 가로채지 않는다.
- `FX.enabled()`: 켬이면 놓은 뒤 속도만큼 조금 더 미끄러지고 이동은 0.18~0.48초 감속. 끔이면 바로 그 자리로 간다(장면 자체는 같다). 가만히 있을 때는 `requestAnimationFrame` 을 돌리지 않는다.
- 레일: 마디 아래 캔버스 하나(.spr-rail)에 나선 길을 0.25반음 간격 점으로 이어 그린다(색 = 그 음의 pitchColor, 불투명도 = _node opacity × 0.35, 내 음역 구간은 더 밝고 굵게). 크기는 measure() 에서만 맞추고(DPR 최대 2) paint() 마다 다시 그린다. 효과 끔에서도 그린다.
- 꼬리표(내 최저음 · 내 최고음)와 도 마디의 옥타브 글자(.spr-oct, --dim `--f1`, depth 0.35 이상일 때만)는 마디의 자식이 아니라 장면의 따로 된 요소다. z-index 는 마디 < 글자 < 고리. 꼬리표는 마디 오른쪽 옆(오른쪽 밖으로 나가면 왼쪽), 옥타브 글자는 왼쪽 옆이며 마디가 안 보이면 함께 숨긴다.
- API: `Spiral.mount(el, {songs, pitchOf, range, startMidi, min, max, onSelect})` → `{destroy, setMidi(midi, {animate}), getMidi}`. `destroy` 는 리스너 · 프레임 · DOM 을 모두 정리하고 여러 번 불러도 안전하다.
- 시험용: `_buckets`, `_geom`, `_node`, `_dragToSemis`, `_snap`(tests/spiral_tests.js). 확인 쪽: tests/spiral_preview.html.
