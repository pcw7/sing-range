# 음역 노래방

노래방에서 휴대폰으로 여는 웹앱. 내 음역(최저음 ~ 최고음)을 넣으면 노래방 인기곡 가운데 내 음역에 맞는 곡을
인기순으로 보여 주고, 곡마다 원키로 되는지 · 몇 키를 조절하면 되는지 알려 준다.

- 사이트: https://pcw7.github.io/singrange/
- 저장소: https://github.com/pcw7/singrange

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
| `db/chart/` | TJ미디어 인기차트 원본 |
| `db/raw/`, `db/namu_ranges.csv` | 나무위키 음역 목록 원본과 그것을 한 표로 편 것 |
| `db/artist_gender.csv` | 가수 성별 표 |
| `tools/` | 자료를 받고 합치는 스크립트 |
| `tests/` | `node tests/run.js` |
| `docs/SPEC.md` | 설계서 (판정 규칙 포함) |

## 자료 갱신

```
python tools/fetch_tj_chart.py     # 지난달 TJ 인기차트 (장르 12개 × 100곡)
python tools/import_namu.py        # 위키 목록 → db/songs.csv 의 '나무위키' 줄을 다시 만든다
python tools/build_data.py         # db/ → site/data/data.js
node tests/run.js
```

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

- 인기 순위: TJ미디어 인기차트 (tjmedia.com).
- 음역: 나무위키 「고음/노래 목록/한국」, 「고음/노래 목록/한국/3옥타브」, 「고음/노래 목록/한국/4옥타브 이상」,
  「저음/노래 목록」, 「음역이 넓은 노래」. 나무위키 글은 **CC BY-NC-SA 2.0 KR** 이다 — 출처를 밝히고, 비영리로만 쓰고,
  고쳐 만든 자료도 같은 조건으로 내야 한다. 사이트에 광고를 붙이거나 유료로 만들 계획이면 이 자료는 쓸 수 없다.
- 위키에서 온 값은 확인하지 않은 값이다(화면에 `미검증`으로 표시된다).
