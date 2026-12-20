/* 지금 부를 곡 — 추천 맨 위 무대에 한 곡씩 보일 곡을 고른다. DOM 을 쓰지 않는 순수 함수만 둔다.
   브라우저에서는 window.Deck, Node 에서는 module.exports 로 읽힌다. */
(function () {
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return h >>> 0;
  }
  // songs: 많이 부르는 순서로 늘어놓은, 부를 수 있는 곡. 앞에서 max 곡을 뽑아 날짜(day)마다 다른 순서로 섞는다.
  // 제목과 가수가 같은 곡(반주만 다른 판)은 하나만. skip(song) 이 참인 곡(이미 담은 곡)은 빼되, 그러면 남는 곡이 없을 때는 빼지 않는다.
  // 인기차트에 있는 곡(pop)이 셋 이상이면 그중에서만 고른다 — 차트 밖의 곡은 제목순이라 '많이 부르는 곡'이 아니다.
  function pick(songs, opt) {
    opt = opt || {};
    var max = opt.max || 30, hot = songs.filter(function (s) { return s.pop != null; });
    var from = hot.length >= 3 ? hot : songs;
    function take(skip) {
      var seen = {}, out = [];
      for (var i = 0; i < from.length && out.length < max; i++) {
        var name = from[i].title + '|' + from[i].artist;
        if (seen[name] || (skip && skip(from[i]))) continue;
        seen[name] = 1; out.push({ s: from[i], k: hash(name + '|' + (opt.day || '')), i: i });
      }
      return out;
    }
    var got = take(opt.skip);
    if (!got.length) got = take(null);
    got.sort(function (a, b) { return a.k - b.k || a.i - b.i; });
    return got.map(function (x) { return x.s; });
  }
  var Deck = { pick: pick };
  if (typeof window !== 'undefined') window.Deck = Deck;
  if (typeof module !== 'undefined' && module.exports) module.exports = Deck;
})();
