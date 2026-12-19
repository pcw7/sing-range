# 음역 노래방 — 설계서

## 1. 무엇인가

노래방에서 휴대폰으로 여는 정적 웹앱이다. 내 음역(최저음 ~ 최고음)을 알려 주면

- 내 음역에 맞는 곡을 **노래방 인기순**으로 보여 주고,
- 곡마다 **원키로 되는지 · 몇 키를 조절하면 되는지** 알려 준다.

## 2. 제약

- 빌드 도구 · 외부 라이브러리 · CDN · 웹폰트를 쓰지 않는다.
- `site/index.html` 을 더블클릭(file://)해도 돌아가야 한다. 그래서 `<script type="module">` 과 `fetch` 로
  로컬 파일을 읽는 방식은 쓰지 않는다. 일반 `<script>` 와 전역 객체(`window.Notes` 등)로 만든다.
- 화면 글은 모두 한글이다.
- 곡 자료(음역 · 곡 정보)를 지어내지 않는다. `site/data/data.js` 는 생성물이므로 고치지 않는다.
  시험용 가짜 곡은 `tests/` 안에서만 쓴다.
- 휴대폰 세로 화면이 먼저다(폭 360px 에서 깨지지 않게). 넓은 화면에서는 가운데에 최대 560px.
- 어두운 노래방에서 보므로 어두운 테마가 기본이고, `prefers-color-scheme: light` 이면 밝은 테마다.
- 곡 제목 · 가수 이름을 화면에 넣을 때는 `textContent` 나 이스케이프 함수를 거친다.

## 3. 파일

```
site/index.html
site/css/app.css
site/js/notes.js     음 이름 ↔ MIDI 번호          → window.Notes
site/js/fit.js       음역 맞춤 판정 (순수 함수)    → window.Fit
site/js/pitch.js     마이크로 음높이 재기          → window.Pitch
site/js/sound.js     음 들려주기                   → window.Sound
site/js/stage.js     측정 무대                     → window.Stage
site/js/app.js       화면
site/data/data.js    (이미 있음 · 생성물)          → window.KARAOKE_DATA
tests/run.js         node tests/run.js
```

`notes.js` · `fit.js` · `pitch.js` 는 브라우저에서는 전역 객체로, Node 에서는 `module.exports` 로도 읽히게 한다
(파일 끝에서 `if (typeof module !== 'undefined') module.exports = ...`).

## 4. 자료 — `window.KARAOKE_DATA`

```js
{
  generatedAt: "2026-12-19",
  chart: {
    source: "TJ미디어 인기차트", from: "2026-11-01", to: "2026-11-30",
    genres: [{key: "all", label: "종합"}, {key: "kpop", label: "가요"}, ...],   // 12개
    ranks: { all: [71127, 14260, ...], kpop: [...], ... }    // TJ 곡번호, 순위순 (각 100곡)
  },
  songs: [{
    tj: 49818,                 // TJ 곡번호 (곡의 고유 키)
    title: "좋니", artist: "윤종신",
    genres: ["kpop", "ballad"],   // 이 곡이 실린 장르 차트 ("all" 은 빠져 있음)
    pop: 5,                    // 전체 인기 순서 (1이 가장 인기). 차트 밖 곡은 null
    gender: "m",               // 원곡 가수: "m" 남 · "f" 여 · "x" 혼성 · null 모름
    high: 73, low: null, avg: null,   // MIDI 번호. 없으면 null — 없는 곡이 많다
    verified: false,           // 사람이 확인한 값인가
    source: "…", memo: "…"     // 출처 · 덧붙임 (없으면 null)
  }]
}
```

`high` 는 있는데 `low` · `avg` 가 없는 곡이 대부분이고, 셋 다 없는 곡도 많다. 모든 화면이 이 경우를 다뤄야 한다.

## 5. 음 표기 — `Notes`

MIDI 번호로 다룬다(C4 = 60). 화면에는 한국식 옥타브 표기를 쓴다. **한국식 옥타브 = 영문 옥타브 − 2.**

| MIDI | 한국식 | 영문 |
|---|---|---|
| 47 | 0옥타브 시 | B2 |
| 60 | 2옥타브 도 | C4 |
| 69 | 2옥타브 라 | A4 |
| 70 | 2옥타브 라# | A#4 |
| 72 | 3옥타브 도 | C5 |

반음은 올림표만 쓴다: 도 도# 레 레# 미 파 파# 솔 솔# 라 라# 시.

- `Notes.ko(69)` → `"2옥타브 라"` · `Notes.koShort(69)` → `"2옥 라"` · `Notes.sci(69)` → `"A4"`
- `Notes.parse(text)` → MIDI 번호 또는 `null`. 받아들이는 꼴: `"2옥타브 라"`, `"2옥 라#"`, `"A4"`, `"Bb4"`, `"69"`.
- `Notes.freqToMidi(hz)` (소수) · `Notes.midiToFreq(midi)` — A4 = 440Hz.

## 6. 맞춤 판정 — `Fit`

노래방 기계의 키 조절은 반음 단위이고, 여기서는 **−6 ~ +6** 까지만 쓴다. 다른 성별의 곡은 한 옥타브 낮춰(높여) 부르는
것도 고려한다.

```
Fit.judge(song, user) → { status, key, octave, over, under, headroom, highOnly, avgPos }

  user   = { low, high, voice }      voice: 'm' 남성 음역 · 'f' 여성 음역
  status = 'ok' 원키 · 'shift' 키 조절 · 'challenge' 도전 · 'hard' 어려움 · 'unknown' 자료 없음
  key    = 권하는 키 조절 (−6..+6, 0 이면 원키)
  octave = −1 한 옥타브 낮춰 부르기 · 0 그대로 · +1 한 옥타브 높여 부르기
  over   = 권한 대로 불러도 내 최고음을 넘는 반음 수
  under  = 내 최저음보다 내려가는 반음 수 (최저음을 모르는 곡은 0)
  headroom = 내 최고음 − (조절한 뒤 곡의 최고음)
  highOnly = 최저음 자료가 없어 최고음만으로 판정했는가
  avgPos = 평균음이 내 음역의 어디쯤인가 (0 = 내 최저음, 1 = 내 최고음). 평균음이 없으면 null
```

판정 순서 (o 는 옥타브 이동 반음 수, k 는 키 조절):

0. `song.high` 가 없으면 `status = 'unknown'` (나머지 값은 0 · null).
1. **최저음을 아는 곡**: o ∈ {0, −12, +12} 와 k ∈ {−6 … +6} 의 모든 조합에 대해
   `hi = high + o + k`, `lo = low + o + k`, `over = max(0, hi − user.high)`, `under = max(0, user.low − lo)` 를 구하고
   가장 좋은 조합을 고른다. 비교는 앞의 것이 우선이다:
   ⓪ 등급이 낮다 ① 벗어난 양 `2 × over + under` 가 작다 ② over 가 작다 ③ |k| 가 작다 ④ o 가 0 이다 ⑤ k 가 작다(낮추는 쪽).
   등급은 `over == 0 && under == 0` 이면 0, `over <= 2 && under <= 3` 이면 1, 그 밖은 2 다(3번의 status 와 같은 경계).
   등급을 먼저 보는 까닭: over 부터 줄이면 '넘침 0 · 모자람 5'(어려움)를 고르느라 '넘침 2 · 모자람 3'(도전)을 놓친다
   (2026-12-20 에 바꿈 — 최저음을 아는 곡 중 프리셋마다 1~12곡이 '어려움'에서 '도전'으로 옮겨 갔다).
   벗어난 양을 함께 보는 까닭: over 만 먼저 줄이면 옥타브를 고를 때 '넘침 3 · 모자람 2' 대신 한 옥타브 내린
   '넘침 0 · 모자람 14' 를 고른다. 넘침을 두 배로 치므로 같은 옥타브 안에서는 전과 같이 넘침부터 줄어든다
   (전체 판정의 결과는 그대로이고, 키를 고정한 판정의 옥타브만 11% 쯤 달라졌다).
2. **최저음을 모르는 곡**: 최고음만 본다(`highOnly = true`, `under = 0`).
   - o: `song.gender` 가 'm' 또는 'f' 이고 `user.voice` 와 다르면 — 사용자가 'm' 이면 −12, 'f' 이면 +12. 그 밖에는 0.
   - `hi0 = high + o`, `k = clamp(user.high − hi0, −6, 0)` (높으면 낮추기만 한다), `over = max(0, hi0 + k − user.high)`.
   - `song.gender` 가 null 또는 'x' 이고 over > 0 이면, o = −12 로 한 번 더 계산해서 over 가 더 작을 때 그쪽을 쓴다.
3. status: `over == 0 && under == 0` 이면 k 가 0 일 때 `'ok'`, 아니면 `'shift'`.
   그렇지 않고 `over <= 2 && under <= 3` 이면 `'challenge'`, 나머지는 `'hard'`.
4. `octave = o / 12`, `headroom = user.high − (high + o + k)`.

그 밖의 함수:

- `Fit.label(result)` → 카드의 짧은 딱지. `"원키"`, `"−2키"`, `"+3키"`, `"도전"`, `"어려움"`, `"자료 없음"`.
  octave 가 0 이 아니면 `"−2키 · 옥타브↓"` 처럼 덧붙인다(↑ 는 높여 부르기).
- `Fit.explain(result, song, user)` → 상세 화면에 쓸 한두 문장. 예: "키를 2개 낮추면 최고음이 내 최고음(2옥타브 솔)에
  딱 맞아요.", "원곡보다 한 옥타브 낮춰 부르면 원키로 돼요.", "키를 6개 낮춰도 최고음이 반음 1개 높아요.",
  highOnly 이면 "최저음 자료가 없어 최고음만으로 판단했어요." 를 덧붙인다.
- `Fit.compare(a, b)` → '잘 맞는 순' 정렬용. status 순서(ok, shift, challenge, hard, unknown) → |key| 작은 순 →
  |headroom − 2| 작은 순(내 최고음보다 살짝 낮은 곡이 가장 부르기 좋다).

### 시험할 경우 (tests/run.js 에 그대로 넣는다)

사용자 U = `{low: 43, high: 67, voice: 'm'}`, W = `{low: 55, high: 76, voice: 'f'}`.

| # | 사용자 | 곡 | 기대 |
|---|---|---|---|
| 1 | U | low 45, high 65 | ok, key 0, octave 0, headroom 2 |
| 2 | U | low 50, high 69 | shift, key −2, octave 0, headroom 0 |
| 3 | U | low 40, high 60 | shift, key +3, octave 0 |
| 4 | U | low 57, high 76, gender f | ok, key 0, octave −1, headroom 3 |
| 5 | U | low 47, high 74 | challenge, key +5, octave −1, over 0, under 3 |
| 6 | U | high 74, gender m | challenge, key −6, octave 0, over 1, highOnly |
| 7 | U | high 69, gender m | shift, key −2, highOnly |
| 8 | U | high 76, gender f | ok, key 0, octave −1, highOnly |
| 9 | U | high 없음 | unknown |
| 10 | W | high 69, gender m | shift, key −5, octave +1, highOnly |
| 11 | U | high 79, gender 없음 | ok, key 0, octave −1, highOnly |
| 12 | U | high 80, gender m | hard, key −6, over 7 |

## 7. 화면

위쪽에 앱 이름과 **내 음역 표시**(예: "내 음역 0옥 솔 ~ 2옥 솔 ✎")가 항상 보이고, 누르면 음역 편집 창이 뜬다.
아래쪽에 탭 4개: **추천 · 차트 · 검색 · 찜**.

### 내 음역 편집 (아래에서 올라오는 창)

- 목소리: `남성 음역` / `여성 음역` (최저음 자료가 없는 곡의 옥타브 판단에 쓴다).
- 대략 고르기 — 버튼 6개 (값은 대략적인 것임을 적는다):
  남 · 낮은 편 40–62 / 남 · 보통 43–67 / 남 · 높은 편 45–71 / 여 · 낮은 편 52–69 / 여 · 보통 55–74 / 여 · 높은 편 57–77
- 직접 고르기 — 최저음 · 최고음 각각 `−` `+` 단추로 반음씩. "2옥타브 솔 (G4)" 처럼 보여 준다.
- 마이크로 재기 — 단추 하나(측정 무대로 이동). 아래 8절.
- 안내 글: "최고음은 한 번 겨우 내는 음이 아니라, 노래하면서 편하게 낼 수 있는 가장 높은 음으로 넣어 주세요."
- `localStorage` 의 `karaoke.range.v1` 에 `{low, high, voice}` 로 저장한다.

### 추천 탭 (첫 화면)

- 음역을 아직 안 정했으면: "먼저 내 음역을 알려 주세요" + 목소리 고르기(남성 · 여성) + `마이크로 내 음역 재기`(목소리를 고르기 전에는 못 누름) + `대략 고르기 · 직접 고르기`.
- 정했으면: `원키` · `키 조절` · `도전` 세 묶음(각 곡 수 표시) 중 하나를 골라 본다.
  - 장르 칩(전체 + 장르들), 정렬 `인기순`(기본, `pop` 순 · null 은 뒤) / `잘 맞는 순`.
  - 맨 아래에 "음역 자료가 있는 곡 N곡 / 전체 M곡" 을 적는다.

### 차트 탭

- 장르 칩 12개(가로로 넘겨 보기) → 그 장르의 1~100위. 줄마다 순위 · 제목 · 가수 · TJ 번호 · 판정 딱지.
- `내 음역에 맞는 곡만` 토글 (ok · shift 만 남긴다).

### 검색 탭

- 제목 · 가수 · TJ 번호로 찾는다. 띄어쓰기와 대소문자는 무시한다. 결과는 100곡까지.

### 찜 탭

- 카드의 ♥ 로 찜한 곡 목록. `localStorage` 의 `karaoke.favs.v1` (TJ 번호 배열).

### 곡 카드

- 제목(굵게) · 가수 · **TJ 번호**(노래방 기계에 누를 번호라 잘 보이게, 숫자 폭 고정) · 판정 딱지 · ♥.
- 음역 막대: 가로축은 MIDI 36(0옥타브 도) ~ 84(4옥타브 도). 옥타브마다 눈금. 내 음역은 옅은 띠, 곡의 음역은 진한 막대,
  평균음이 있으면 점. 최저음이 없으면 최고음 위치에 표시만 하고 왼쪽으로 흐려지는 꼬리를 그린다.
- 막대 아래에 "최저 0옥 시 · 최고 2옥 라#" (없는 값은 "최저음 자료 없음").

### 곡 상세 (카드를 누르면 아래에서 올라오는 창)

- 제목 · 가수 · TJ 번호(크게) · 최고음 / 최저음 / 평균음 (한국식 + 영문, 없으면 "자료 없음").
- `Fit.explain` 문장. 음역 막대 두 줄: 원곡 / 권한 키로 불렀을 때.
- 자료 상태: `검증됨` 또는 `미검증`, 출처, 덧붙임.
- 링크: "TJ 노래방 영상 찾기" → `https://www.youtube.com/user/ziller/search?query=<TJ번호>` (새 창).

## 8. 마이크로 재기 — `Pitch` · 측정 무대 `Stage` · 소리 `Sound`

- `Pitch.analyze(buf, sampleRate)` → `{hz, clarity, level}`. 약 12kHz 로 솎은 뒤 정규화 자기상관(60Hz ~ 1100Hz, 포물선 보간).
  level 은 RMS(0.006 미만이면 hz null), clarity 는 고른 봉우리의 값(0.5 미만이면 hz null). `Pitch.detect` 는 `analyze().hz`.
- `Pitch.createTracker(opts)` — 시계 없는 상태 기계. `push(tMs, hz, clarity)` → `{midi, note, progress, locked}`.
  선명도 0.8 이상인 음이 ±0.8반음 안에서 0.5초 이어지면 그 순간 한 번만 `locked`(정수 음). 150ms 이하의 끊김은 이어 주고,
  음이 벗어나면 새 구간. 0옥 도(MIDI 36) 아래 · 86 위는 버린다(전기 잡음 50 · 60Hz 가 최저음으로 잡히지 않게).
  **이 값들(문턱 0.006 · 선명도 0.8 · 허용 폭 0.8 · 0.5초)은 실제 목소리 없이 정한 것이다** — 휴대폰에서 안 잡히거나 엉뚱하게 잡히면 여기부터 고친다.
- `Pitch.start({onFrame, onPitch, onError})` / `Pitch.stop()` — AudioContext 는 start 를 부른 자리(클릭 안)에서 바로 만들고
  마이크가 오면 resume. 울림 제거 · 잡음 억제는 끄고(길게 끄는 음을 지운다) 자동 음량 조절만 켠다(기기마다 음량 차이가 커서). 초당 30회 이하로 분석해 `onFrame({hz, clarity, level, t})`. `getFloatTimeDomainData` 가 없으면 바이트 판으로 대신.
- 재기는 측정 무대(`Stage.open`, 파일 `stage.js`)에서 한다. 내 음역 편집 창의 '마이크로 재기' 단추 · 첫 방문 화면의 단추가 연다.
  끝나면 `onDone({low, high})` 로 음역을 저장하고 추천 탭 '원키' 맨 위로 간다. 처음 음역을 대략 · 직접 고르기로 정한 경우
  '완료' 뒤에 `Stage.reveal` 로 결과 화면만 보인다(이미 음역이 있던 사람이 고칠 때는 없음).
- 마이크를 못 쓰면(`Stage` 없음 · `getUserMedia` 없음 · 권한 거부): "이 환경에서는 마이크를 쓸 수 없어요(https 주소나 localhost 에서만 켜집니다)."
  마이크 단추는 숨기고 직접 고르기를 이용하게 한다.
- `Sound.play(midi, {ms})` — '이 음 들어보기'. 휴대폰 스피커가 낮은 기본음을 못 내므로 배음 1~6 을 섞은 음색(PeriodicWave) +
  저역 통과 필터 + 부드러운 시작 · 끝으로 낸다. AudioContext 는 첫 재생 때(클릭 안에서) 만든다. `Sound.supported()` 가 거짓이면 단추를 만들지 않는다.
  곡 상세의 최고음 · 최저음 옆, '권하는 키' 구역, 음역 편집의 최저 · 최고음 옆에 있다. 소리가 안 나면 무음 모드 안내를 한 줄 둔다.

## 9. 시험 — `node tests/run.js`

외부 패키지 없이 `assert` 만 쓴다. 실패하면 0 이 아닌 값으로 끝난다.

- Notes: 5절의 표와 parse 의 모든 꼴.
- Fit: 6절의 12가지.
- Pitch.detect: 110 · 220 · 440 · 880Hz 사인파(48000Hz, 4096표본)를 ±1% 안으로 맞힌다. 무음은 null.
- 자료: `site/data/data.js` 를 `vm` 으로 읽어 곡이 1곡 이상이고, 차트의 모든 TJ 번호가 `songs` 에 있는지 본다.

## 10. 보기 좋게

- 색(어두운 테마 기준, 밝은 테마는 알맞게): 바탕 `#101014`, 카드 `#1a1b22`, 글 `#f2f2f5`, 흐린 글 `#9a9cab`,
  내 음역 띠 `#7c8cff`, 원키 `#3ddc97`, 키 조절 `#ffc857`, 도전 `#ff8c42`, 어려움 `#8a8d9b`.
- 글꼴: 시스템 글꼴(`-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`).
- 누르는 것은 높이 44px 이상. 목록은 처음 50곡만 그리고 `더 보기` 로 이어 그린다(곡이 약 900곡).

## 11. 부를 곡 목록 · 번호 크게 보기 (`site/js/remote.js`, 전역 `Remote`)

- 저장: `localStorage` `karaoke.queue.v1` = `[{tj, done}]`(순서가 곧 부를 순서). 찜(`karaoke.favs.v1`)과 별개.
- 넷째 탭은 "내 곡"(`app.js` 가 글자를 바꾼다. 안 부른 곡 수가 붙는다). 안에 `[부를 곡 N] [찜 N]` 묶음 고르기 — 부를 곡이 있으면 그쪽이 먼저.
- 곡 카드의 `＋`(담기) / `✓`(담김, 다시 누르면 뺌), 곡 상세의 `부를 곡에 담기` · `번호 크게 보기`(그 곡 하나).
- 부를 곡 화면: `번호 크게 보기`, 곡마다 `▲ ▼ 불렀어요 ✕`, 맨 아래 `부른 곡 지우기` · `모두 지우기`(한 번 더 눌러야 지움).
- 목록 다루기는 DOM 없는 순수 함수 `Remote._queue`: `add remove move setDone clearDone nextIndex normalize`(모두 새 목록을 돌려줌).
- `Remote.open({items:[{tj,title,artist,keyText,color,done}], index, onDone(tj,done), onClose})` / `close()` / `isOpen()`.
  전체 화면 층(z 50): 순번 · ✕, 폭을 꽉 채우는 LED 번호(`_fitSize(digits, boxW, maxH)`), 큰 키 문구, 제목 · 가수, `◀ 이전` · `불렀어요 · 다음 ▶`(좌우 쓸기도).
  마지막 곡을 부르면 "다 불렀어요". 열려 있는 동안 `navigator.wakeLock`(없으면 건너뜀). ✕ · Esc 로 닫고 리스너를 모두 정리.
- 내 음역 편집 창 맨 아래: `window.PWA` 가 있고 앱으로 열린 게 아니면 `홈 화면에 앱으로 추가`(설치 가능할 때) 또는 아이폰 안내 한 줄.
- 시험: `tests/remote_tests.js`(`_queue` · `_fitSize`).

## 12. 일행 · 공유 링크 · 아는 노래로 추정 (묶음 3b)

- 모둠 판정 `Fit.judgeGroup(song, users)`: 키는 모두 같고 옥타브는 사람마다 따로. 후보 키(최저음을 아는 곡 −6~+6, 모르면 −6~0)마다
  구성원별 `Fit.judgeAtKey`(그 키에서 가장 좋은 옥타브 — [등급, 벗어난 양, 넘침, 옥타브를 옮겼는가] 순)를 구해
  [등급, 벗어난 양, 가장 큰 넘침, |키|, 옥타브 옮긴 사람 수, 키]가 가장 작은 키를 고른다(등급 · 벗어난 양은 6절과 같다).
  `Fit.judgeGroupAtKey(song, users, key)` 는 키를 고정한 모둠 판정이다(키 바꿔 보기용. judgeGroup 이 고른 키를 넣으면 같은 값).
  한 명이면 `Fit.judge` 와 같다. `mixedOctave` 는 옥타브가 갈린 경우, `members` 는 입력 순서대로. 한 줄 문구는 `Fit.memberText`.
- 공유 링크 `Share`: 주소 `#r=m43-67&n=이름`(voice+최저-최고 MIDI, 이름은 URL 인코딩, 20자). # 뒤는 서버로 가지 않는다.
  `url(base, o)` 는 base 의 `?` 뒤와 `#` 뒤를 버린다(다른 앱이 붙인 추적 값을 받는 사람에게 넘기지 않는다. 이 앱은 `?` 값을 쓰지 않는다).
  `decode` 는 엄격(voice m/f, 정수, 24 ≤ low ≤ high ≤ 96, 아니면 null). 이름이 깨졌으면 빈 이름. 이름은 화면에 `textContent` 로만 넣는다.
- 아는 노래로 추정 `Guess`: 같은 성별 곡에서 구간 [lo, hi](남 55–77, 여 60–84)의 가운데에 최고음이 가까운 곡들(가장 가까운 곡에서
  반음 하나 차이까지) 중 가장 인기 있는 곡을 골라 "원키로 편하게 부르나요?"를 묻는다. 답(편해요 · 힘들어요)은 6개까지,
  '모르는 노래'를 포함해 묻는 곡은 14곡까지. 편해요 → lo = 그 곡 최고음, 힘들어요 → hi = 최고음 − 1, 모르는 노래 → 구간 그대로.
  결과 high = (편하다는 답이 있으면 lo, 없으면 hi), low = max(36, high − 24(남) / 19(여)).
  `maybe` 는 어림이 틀릴 수 있는 방향이다: 편하다는 답이 없으면 `'lower'`(실제는 더 낮을 수 있다), 편하다는 답은 있는데
  구간이 2반음 넘게 남았으면 `'higher'`, 아니면 `null`. `sure` 는 `maybe === null` 과 같다. 화면은 이 방향대로 문구를 붙인다.
- 화면(`app.js`): 일행은 `karaoke.party.v1`(`[{id,name,low,high,voice}]`, 8명까지), 기준은 `karaoke.who.v1`(`'me'`|`'all'`).
  추천 탭 위의 `[나] [모두 N명] [일행]` 으로 바꾸고, '모두'일 때 머리줄이 "모두 N명 기준"이 되며 모든 탭의 판정 · 번호 크게 보기의
  키가 모둠 기준이 된다. 곡 상세에는 구성원별 줄이 붙는다. 일행이 없어지면 '나'로 돌아간다.
  공유는 '내 음역' 창의 `내 음역 공유` → 기기의 공유 창(`navigator.share`) → 없거나 실패하면(닫은 것은 제외) 복사 → 복사도 안 되면
  읽기 전용 주소 칸. 공유 주소로 열면 `공유받은 음역` 창(일행에 추가 · 내 음역으로 쓰기)이 뜨고, 닫을 때 주소의 # 를 지운다.
- 시험: `tests/logic3b_tests.js`.

## 13. 키 바꿔 보기 · 첫 방문 건반 · 나선 탭 (묶음 4)

- 곡 상세 `키 바꿔 보기`: 내 음역이 있고 최고음을 아는 곡에서 `원곡` · `권하는 키로 불렀을 때` 두 막대를 하나로 합친다.
  `−` `+`(−6 ~ +6) · 큰 글씨(`원키` / `−2키` / `+3키`) · `권하는 키로` 칩. 처음 값은 권하는 키이고, 이 구역은 미리 보기일 뿐 권하는 키를 바꾸지 않는다.
  혼자는 `Fit.judgeAtKey`, '모두'는 `Fit.judgeGroupAtKey` 로 판정하고(막대의 옥타브는 나), 막대 · 한 줄 설명 · 구성원별 줄 · `▶ 이 키의 최고음 듣기` 가 함께 바뀐다.
  막대는 새로 만들지 않고 스타일만 바꿔 미끄러진다(효과 켬 0.22초). 옮긴 상태에서는 원곡 자리가 테두리만 있는 막대(ghost)로 보이고, 막대를 누르고 있으면 원곡 자리가 또렷해진다.
  음역이 없거나 최고음을 모르는 곡은 예전처럼 `원곡` 막대만 보인다.
- 첫 방문 건반: 음역을 정하기 전 화면 맨 위의 글상자 자리에 건반(MIDI 36~84) · 음높이 색 띠 · 옥타브 글자가 있는 머리 구역이 온다.
  효과 켬이면 처음 한 번 사람 목소리 구간(0옥 미 ~ 3옥 파)으로 확대되며 글 두 줄이 차례로 나온다(3초 안쪽, 누르면 건너뜀). 끔이면 끝 모습으로 멈춰 있다.
  목소리를 고르면 건반 위에 흔한 음역(남 43~67 · 여 55~74)이 빛나는 띠로 보인다. 아래 단추들은 처음부터 눌린다.
- 나선 탭: 탭은 `추천 · 차트 · 나선 · 검색 · 내 곡`. `Spiral.mount` 로 최고음이 같은 곡끼리 모은 장면을 그리고, 고른 음(`state.spiralMidi`)의 곡 카드를 아래에 보인다.
  음역이 있으면 나선 자리는 `song.high + 12 × Fit.judge(song, range).octave`(내 음역 기준, 모둠과 무관). `Spiral` 이 없으면 "나선을 불러오지 못했어요".
