# 자료의 출처와 이용 조건

이 저장소의 코드는 MIT 라이선스(`LICENSE`)이지만, **자료 파일은 그렇지 않다.**

## 음역 자료 — CC BY-NC-SA 2.0 KR

아래 파일의 음역 값(최고음 · 최저음 · 발성)은 나무위키의 다음 문서에서 가져와 정리한 것이다.

- 「고음/노래 목록/한국」 https://namu.wiki/w/고음/노래%20목록/한국
- 「고음/노래 목록/한국/3옥타브」 https://namu.wiki/w/고음/노래%20목록/한국/3옥타브
- 「고음/노래 목록/한국/4옥타브 이상」 https://namu.wiki/w/고음/노래%20목록/한국/4옥타브%20이상
- 「저음/노래 목록」 https://namu.wiki/w/저음/노래%20목록
- 「음역이 넓은 노래」 https://namu.wiki/w/음역이%20넓은%20노래

가져온 날: 2026-12-19. 해당 파일:

- `db/raw/namu_*.json` — 문서의 표를 그대로 옮긴 것
- `db/namu_ranges.csv` — 위 표를 한 표로 편 것
- `db/songs.csv` 에서 출처가 `나무위키`로 시작하는 줄 — 차트 곡, 그리고 번호표(`db/tj_lookup.csv`)로 찾은 차트 밖 곡과 맞춰 고른 값
- `db/tj_lookup.csv` 의 위키제목 · 위키가수 · 최고음 칸
- `db/songs.csv` 에서 출처가 `https://namu.wiki/` 로 시작하는 줄과 `db/inbox/namu_song_docs.csv` — 그 주소의 곡 문서에 적힌 값
- `site/data/data.js` 의 `high` · `low` · `memo` 값

나무위키의 글은 [CC BY-NC-SA 2.0 KR](https://creativecommons.org/licenses/by-nc-sa/2.0/kr/) 로 배포된다. 따라서 위 파일도
같은 조건을 따른다: **출처를 밝히고, 비영리로만 쓰고, 고쳐 만든 것도 같은 조건으로 배포한다.**

값은 위키 편집자들이 적은 것이며 이 저장소에서 따로 검증하지 않았다.

## 인기 순위 — TJ미디어

`db/chart/` 와 `site/data/data.js` 의 곡 번호 · 제목 · 가수 · 순위는 TJ미디어 인기차트(https://www.tjmedia.com/chart/top100)
에서 받은 것이다. 차트 밖 곡의 번호 · 제목 · 가수 표기(`db/tj_lookup.csv` 의 tj · tj제목 · tj가수 칸, `db/songs.csv` 의 해당 줄)는
TJ미디어 곡 검색에서 한 곡씩 찾은 것이다. 이 자료의 권리는 TJ미디어에 있으며, 이 저장소의 라이선스가 적용되지 않는다.
권리자의 요청이 있으면 내린다.
