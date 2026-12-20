# 음역 노래방

노래방에서 휴대폰으로 여는 웹앱. 내 음역(최저음 ~ 최고음)을 넣으면 노래방 인기곡 가운데 내 음역에 맞는 곡을
인기순으로 보여 주고, 곡마다 원키로 되는지 · 몇 키를 조절하면 되는지 알려 준다.

- 사이트: https://pcw7.github.io/sing-range/
- 저장소: https://github.com/pcw7/sing-range

## 할 수 있는 것

- **내 음역 정하기** — 마이크로 재기(목소리에 반응하는 측정 화면), 대략 · 직접 고르기, 아는 노래 몇 곡으로 어림하기.
- **추천** — 내 음역에 맞는 곡을 `원키로 맞음` · `키 바꾸면 맞음` · `살짝 벗어남`으로 나눠 인기순으로. 곡마다 권하는 키가 나온다.
- **같이 간 사람들** — 일행의 음역을 넣으면 모두가 같은 키로 부를 수 있는 곡을 찾는다. 내 음역은 링크로 보낼 수 있다
  (음역은 주소의 `#` 뒤에 담겨 서버로 가지 않는다).
- **나선** — 최고음이 같은 곡끼리 모은 나선을 돌려 가며 "이 음까지 올라가는 노래"를 둘러본다.
- **곡 상세** — 최고음 · 최저음과 음역 막대, 키를 −6 ~ +6 으로 바꿔 보기, 그 음을 소리로 들어 보기.
  불러 보고 맞는 키를 `내 키`로 기억해 두면 부를 곡 목록과 크게 보기에 그 키가 나온다. 크게 보기에서 부르면서 고칠 수도 있다.
- **노래방에서** — 부를 곡 목록, 제목 · 키 크게 보기, 금영 · TJ 번호 검색으로 바로 가기, 홈 화면에 추가해 오프라인으로 쓰기.
- 차트(지난달과 견준 순위 변화) · 검색 · 찜.

음역 값은 아직 확인하지 않은 자료다(화면에 `미검증`으로 표시된다). 평균음은 자료가 없다.

## 여는 법

- 가장 간단히: `site/index.html` 을 더블클릭.
- 마이크로 음역을 재려면 주소가 localhost 나 https 여야 한다:

  ```
  python -m http.server 8080 --bind 127.0.0.1 --directory site
  ```

  그리고 브라우저에서 http://127.0.0.1:8080 을 연다.
- 휴대폰에서 쓰려면 `site/` 폴더를 정적 호스팅(https)에 올린다. 빌드 과정은 없다.

## 폴더

| 위치 | 내용 |
|---|---|
| `site/` | 사이트 본체. `site/data/data.js` 는 생성물이라 직접 고치지 않는다 |
| `db/songs.csv` | 곡별 음역표 — **자료의 원본**. 엑셀로 열어 고칠 수 있다 |
| `db/todo_missing.csv` | 차트에 있는데 음역이 비어 있는 곡 (인기순) |
| `db/tj_lookup.csv` | 위키 목록의 차트 밖 곡에 TJ 곡 검색으로 붙인 노래방 번호 (`tools/lookup_tj.py` 가 만든다) |
| `db/chart/` | TJ미디어 인기차트 원본 |
| `db/raw/`, `db/namu_ranges.csv` | 나무위키 음역 목록 원본과 그것을 한 표로 편 것 |
| `db/inbox/` | 따로 찾은 음역 값 (출처 주소가 있는 표). `tools/merge_inbox.py` 로 `db/songs.csv` 에 넣는다 |
| `db/private/` | 받은 원문을 잠깐 두는 곳 — **깃에 올리지 않는다** (`.gitignore`) |
| `db/artist_gender.csv` | 가수 성별 표 — Claude 가 아는 대로 적은 값. 모르는 가수는 `db/todo_gender.csv` 에 남는다 |
| `tools/` | 자료를 받고 합치는 스크립트 |
| `tests/` | `node tests/run.js` |
| `docs/SPEC.md` | 설계서 (판정 규칙 포함) |

## 자료 갱신

인기차트는 깃허브가 매달 알아서 갱신한다(`.github/workflows/monthly-chart.yml` → `tools/monthly_update.py`): 지난달 차트를 받아 점검하고,
시험을 통과하면 커밋하고 배포한다. 매달 2 · 4 · 6일 새벽에 확인하고 이미 갱신했으면 아무것도 하지 않는다. 아래는 손으로 할 때의 차례다.

```
python tools/fetch_tj_chart.py     # 지난달 TJ 인기차트 (장르 12개 × 100곡)
python tools/lookup_tj.py          # (가끔) 위키 목록의 차트 밖 곡에 TJ 번호 붙이기 → db/tj_lookup.csv. 오래 걸린다
python tools/import_namu.py        # 위키 목록 → db/songs.csv 의 '나무위키' 줄을 다시 만든다 (차트 곡 + 번호표의 차트 밖 곡)
python tools/build_data.py         # db/ → site/data/data.js
node tests/run.js
bash tools/smoke.sh                 # 창 없는 크롬 · 엣지로 앱을 한 바퀴 돌려 본다 (있을 때만)
node tools/fit_compare.js HEAD      # (판정 규칙을 고칠 때) 옛 커밋과 지금의 판정을 여섯 음역에서 견준다
```

### 빈 차트 곡을 나무위키 곡 문서에서 찾기

음역이 빈 차트 곡(`db/todo_missing.csv`)의 곡 문서를 브라우저 탭 하나로 차례로 열어 음역 값을 찾는다.
나무위키는 쪽을 브라우저에서 그리므로 스크립트로 바로 받을 수 없고, 열려 있는 탭 안에서 읽어야 한다.

```
python -X utf8 tools/namu_song_docs.py boot                      # 곡 목록 + 훑개 코드 → db/private/boot.html
python -X utf8 tools/recv_page_data.py --out db/private --minutes 120 --boot db/private/boot.html
#  탭: http://127.0.0.1:8765/boot 를 열었다가 → 같은 탭을 나무위키 문서로 옮기고 → 탭의 JS 로
#      var b = JSON.parse(window.name); sessionStorage.setItem('sr.songs', JSON.stringify(b.songs));
#      sessionStorage.setItem('sr.code', b.code); (0,eval)(b.code);
#      await SR.run(25000)      ← DONE 이 나올 때까지 되풀이 (문서 사이 2초 남짓, 합쳐 880쪽까지)
#      SR.finish('http://127.0.0.1:8765/grab?name=song_docs')
python -X utf8 tools/namu_song_docs.py distill                   # 음 이름이 보이는 글귀만 → db/private/song_docs_values.md
```

- 곡마다 `/w/<제목>` 을 열고, 가수가 본문에 없거나 값이 안 보일 때만 그 문서에 걸린 `제목(…)` 문서를 두 개까지 더 연다.
- 그려지지 않는 쪽이 세 번 이어지면 막힌 것으로 보고 멈춘다(`BLOCKED`). 캡차나 차단을 돌아가지 않는다.
- 추린 글귀에서 **누구의 값인지**(원곡 · 리메이크), **진성인지**는 사람이 가려 `db/inbox/namu_song_docs.csv` 에 넣는다.
  근거 칸에는 원문을 옮기지 않고 짧게 다시 쓴다.
- 받은 원문은 `db/private/` 밖으로 내지 않는다 — 쪽에 섞인 지역 맞춤 광고 글이 글귀에 딸려 온다.

## 배포 (GitHub Pages)

사이트는 `gh-pages` 브랜치에서 나간다. `main` 에 올리는 것만으로는 사이트가 바뀌지 않는다.
커밋한 뒤 아래 스크립트를 돌리면 시험 → `main` 올리기 → `site/` 를 `gh-pages` 로 올리기 → 빌드 대기 → 공개 주소 확인까지 한다.

```
python -X utf8 tools/stamp_assets.py   # css · js 주소에 내용 해시(?v=) 붙이기 — 커밋 전에
bash tools/deploy.sh
```

도장(`?v=`)은 배포 직후 브라우저에 남은 옛 파일과 새 파일이 섞이지 않게 하려는 것이다. 손으로 올리려면
`git subtree push --prefix site origin gh-pages`.

## 홈 화면에 추가 · 오프라인

- 안드로이드 크롬은 내 음역 창의 `홈 화면에 앱으로 추가` 단추로, 아이폰은 사파리 공유 단추의 '홈 화면에 추가'로 앱처럼 쓴다.
- `site/sw.js`(서비스 워커)가 한 번 열어 본 화면과 자산을 캐시에 두어, 오프라인에서도 열린다(https · localhost 에서만 동작).
- 페이지 이동은 네트워크 먼저라서 새 판을 배포하면 다음 새로 고침 한 번에 바뀐다. `?v=` 도장이 붙은 파일은 캐시에서 바로 나간다.
- 새 판의 자산을 모두 받은 뒤에야 옛 파일을 지우므로, 받다가 끊겨도 열리는 한 벌이 남는다.
- 지우려면 브라우저 설정의 사이트 데이터 삭제, 또는 개발자 도구 Application 에서 Unregister 와 Clear storage.
- 아이콘은 `python -X utf8 tools/make_icons.py` 로 다시 만든다.

## 음역을 직접 넣기

`db/songs.csv` 에 줄을 더하고 `python tools/build_data.py` 를 돌린다.

- 음은 `2옥타브 라`, `2옥 라#`, `A4` 어느 꼴로 적어도 된다. 한국식 옥타브 = 영문 옥타브 − 2 (2옥타브 라 = A4).
- 성별은 `남` / `여` / `혼성`, 직접 확인한 값이면 검증 칸에 `O`.
- 출처 칸이 `나무위키`로 시작하지 않는 줄은 `import_namu.py` 가 건드리지 않는다.
- 차트에 없는 곡도 TJ 번호 · 제목 · 가수를 적으면 실린다.

## 자료 출처와 이용 조건

코드는 MIT(`LICENSE`), 자료는 따로다 — 자세한 것은 `DATA-LICENSE.md`.

- 인기 순위 · 곡 번호: TJ미디어 인기차트와 곡 검색 (tjmedia.com).
- 음역: 나무위키 「고음/노래 목록/한국」, 「고음/노래 목록/한국/3옥타브」, 「고음/노래 목록/한국/4옥타브 이상」,
  「저음/노래 목록」, 「음역이 넓은 노래」. 나무위키 글은 **CC BY-NC-SA 2.0 KR** 이다 — 출처를 밝히고, 비영리로만 쓰고,
  고쳐 만든 자료도 같은 조건으로 내야 한다. 사이트에 광고를 붙이거나 유료로 만들 계획이면 이 자료는 쓸 수 없다.
- 일부 곡은 나무위키의 그 곡 문서에서 값을 가져왔다(곡 상세의 출처에 문서 주소가 나온다). 조건은 위와 같다.
- 위키에서 온 값은 확인하지 않은 값이다(화면에 `미검증`으로 표시된다).
