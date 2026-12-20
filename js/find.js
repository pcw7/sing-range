/* 노래방 회사의 곡 검색으로 가는 주소 (순수 함수). 규칙은 docs/SPEC.md 15절.
   금영 번호는 싣지 않는다(이용약관) — 그 회사의 검색 결과를 열어 줄 뿐이다.
   브라우저에서는 window.Find, Node 에서는 module.exports. */
(function () {
  // 곡 제목 → 검색어: 괄호 설명(OST · 피처링)과 끝의 문장 부호, 공백을 뗀다. 다 떼어 비면 덜 뗀 것을 쓴다
  function query(title) {
    var t = String(title == null ? '' : title);
    var bare = t.replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\s+/g, '') || t.replace(/\s+/g, '');
    return bare.replace(/[.,!?~\u2026]+$/, '') || bare;
  }
  function kyUrl(title) { return 'https://kysing.kr/search/?category=2&keyword=' + encodeURIComponent(query(title)); }
  // TJ 는 곡 번호를 알고 있으므로 번호로 찾는다(그 곡 하나만 나온다)
  function tjUrl(tj) { return 'https://www.tjmedia.com/song/accompaniment_search?nationType=&strType=16&searchTxt=' + encodeURIComponent(String(tj)); }
  var Find = { query: query, kyUrl: kyUrl, tjUrl: tjUrl };
  if (typeof window !== 'undefined') window.Find = Find;
  if (typeof module !== 'undefined') module.exports = Find;
})();
