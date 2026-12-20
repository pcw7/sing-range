/* 아는 노래로 음역 추정 (순수 함수). "원키로 편하게 부르나요?"를 몇 번 물어 편하게 내는 가장 높은 음을 좁힌다. */
(function () {
  var MAX = 6, MAX_ASKED = 14;   // 답은 6개까지. '모르는 노래'를 포함해 묻는 곡은 14곡까지

  function create(songs, voice) {
    return {
      voice: voice,
      cands: (songs || []).filter(function (s) { return s.gender === voice && s.high != null && !s.falsetto; }),
      lo: voice === 'm' ? 55 : 60,
      hi: voice === 'm' ? 77 : 84,
      asked: {},
      askedN: 0,
      oks: 0,
      highs: 0
    };
  }

  function popOf(s) { return s.pop == null ? Infinity : s.pop; }

  function next(st) {
    if (st.oks + st.highs >= MAX || st.askedN >= MAX_ASKED || st.lo >= st.hi) return null;
    var mid = (st.lo + st.hi) / 2, pool = [], bd = Infinity;
    st.cands.forEach(function (s) {
      if (st.asked[s.tj] || !(s.high > st.lo && s.high <= st.hi)) return;
      var d = Math.abs(s.high - mid);
      pool.push({ s: s, d: d });
      if (d < bd) bd = d;
    });
    // 인기차트에 있는 곡이 구간 안에 남아 있으면 그 곡들만 본다 — 차트에 없는 곡은 모르는 노래이기 쉽다
    var charted = pool.filter(function (c) { return c.s.pop != null; });
    if (charted.length) {
      pool = charted; bd = Infinity;
      pool.forEach(function (c) { if (c.d < bd) bd = c.d; });
    }
    // 구간 가운데에 가장 가까운 곡들(반음 하나 차이까지) 중에서 가장 인기 있는 곡 — 아는 노래일 가능성이 높다
    var best = null;
    pool.forEach(function (c) {
      if (c.d > bd + 1) return;
      if (!best || popOf(c.s) < popOf(best.s) || (popOf(c.s) === popOf(best.s) && c.d < best.d)) best = c;
    });
    return best ? best.s : null;
  }

  function answer(st, tj, kind) {
    if (!st.asked[tj]) st.askedN++;
    st.asked[tj] = true;
    var s = null;
    st.cands.forEach(function (c) { if (c.tj === tj) s = c; });
    if (!s) return;
    if (kind === 'ok') { st.lo = Math.max(st.lo, s.high); st.oks++; }
    else if (kind === 'high') { st.hi = Math.min(st.hi, s.high - 1); st.highs++; }
  }

  function result(st) {
    var n = st.oks + st.highs;
    if (!n) return null;
    var high = st.oks ? st.lo : st.hi;
    return {
      low: Math.max(36, high - (st.voice === 'm' ? 24 : 19)),
      high: high,
      answered: n,
      sure: st.oks > 0 && st.hi - st.lo <= 2,
      // 어림이 틀린다면 어느 쪽인가: 편하게 부른 곡이 없으면 위쪽 끝을 준 것이라 더 낮을 수 있고('lower'),
      // 편하게 부른 곡은 있는데 그 위를 다 좁히지 못했으면 더 높을 수 있다('higher').
      maybe: !st.oks ? 'lower' : (st.hi - st.lo > 2 ? 'higher' : null)
    };
  }

  function progress(st) { return { answered: st.oks + st.highs, max: MAX }; }

  var Guess = { create: create, next: next, answer: answer, result: result, progress: progress };
  if (typeof window !== 'undefined') window.Guess = Guess;
  if (typeof module !== 'undefined') module.exports = Guess;
})();
