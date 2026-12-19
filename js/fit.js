/* 음역 맞춤 판정 (순수 함수). 설계서 6절. */
(function () {
  var Notes = (typeof window !== 'undefined' && window.Notes) || (typeof require !== 'undefined' ? require('./notes.js') : null);
  var ORDER = { ok: 0, shift: 1, challenge: 2, hard: 3, unknown: 4 };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function judge(song, user) {
    var res = { status: 'unknown', key: 0, octave: 0, over: 0, under: 0, headroom: 0, highOnly: false, avgPos: null };
    if (song.high == null) return res;
    var o, k, over, under;

    if (song.low != null) {
      // 최저음을 아는 곡: 모든 조합에서 가장 좋은 것
      var best = null;
      [0, -12, 12].forEach(function (oo) {
        for (var kk = -6; kk <= 6; kk++) {
          var hi = song.high + oo + kk, lo = song.low + oo + kk;
          var ov = Math.max(0, hi - user.high), un = Math.max(0, user.low - lo);
          var t = [ov, un, Math.abs(kk), oo === 0 ? 0 : 1, kk];
          if (!best || less(t, best.t)) best = { t: t, o: oo, k: kk, over: ov, under: un };
        }
      });
      o = best.o; k = best.k; over = best.over; under = best.under;
    } else {
      res.highOnly = true;
      var g = song.gender;
      o = 0;
      if ((g === 'm' || g === 'f') && g !== user.voice) o = user.voice === 'm' ? -12 : 12;
      var hi0 = song.high + o;
      k = clamp(user.high - hi0, -6, 0);
      over = Math.max(0, hi0 + k - user.high);
      under = 0;
      if ((g == null || g === 'x') && over > 0) {
        var hi1 = song.high - 12;
        var k1 = clamp(user.high - hi1, -6, 0);
        var over1 = Math.max(0, hi1 + k1 - user.high);
        if (over1 < over) { o = -12; k = k1; over = over1; }
      }
    }

    if (over === 0 && under === 0) res.status = k === 0 ? 'ok' : 'shift';
    else if (over <= 2 && under <= 3) res.status = 'challenge';
    else res.status = 'hard';
    res.key = k; res.octave = o / 12; res.over = over; res.under = under;
    res.headroom = user.high - (song.high + o + k);
    if (song.avg != null && user.high > user.low) res.avgPos = (song.avg + o + k - user.low) / (user.high - user.low);
    return res;
  }

  function less(a, b) {
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  }

  function label(r) {
    var s;
    if (r.status === 'unknown') return '자료 없음';
    if (r.status === 'challenge') s = '도전';
    else if (r.status === 'hard') s = '어려움';
    else if (r.key === 0) s = '원키';
    else s = (r.key < 0 ? '−' : '+') + Math.abs(r.key) + '키';
    if (r.octave !== 0) s += ' · 옥타브' + (r.octave < 0 ? '↓' : '↑');
    return s;
  }

  function explain(r, song, user) {
    if (r.status === 'unknown') return '이 곡은 음역 자료가 없어서 맞는지 알 수 없어요.';
    var oct = r.octave < 0 ? '원곡보다 한 옥타브 낮춰' : r.octave > 0 ? '원곡보다 한 옥타브 높여' : '';
    var key = r.key < 0 ? '키를 ' + (-r.key) + '개 낮추' : r.key > 0 ? '키를 ' + r.key + '개 올리' : '';
    var userHigh = Notes.ko(user.high);
    var s;
    if (r.status === 'ok') {
      s = r.octave !== 0 ? oct + ' 부르면 원키로 돼요.' : '원키로 불러도 내 음역 안에 들어와요.';
    } else if (r.status === 'shift') {
      var pre = oct ? oct + ' 부르고 ' : '';
      if (r.key < 0) {
        s = pre + key + '면 최고음이 ' + (r.headroom === 0 ? '내 최고음(' + userHigh + ')에 딱 맞아요.' : '내 최고음보다 반음 ' + r.headroom + '개 낮아져요.');
      } else {
        s = pre + key + '면 최저음까지 내 음역 안에 들어와요.';
      }
    } else {
      var pre2 = oct ? oct + ' ' : '';
      var how = key ? pre2 + key + '어도 ' : (oct ? oct + ' 불러도 ' : '원키로는 ');
      var parts = [];
      if (r.over > 0) parts.push('최고음이 반음 ' + r.over + '개 높아요');
      if (r.under > 0) parts.push('최저음이 반음 ' + r.under + '개 낮아요');
      s = how + parts.join(', ') + '.';
      if (r.status === 'challenge') s += ' 도전해 볼 만해요.';
    }
    if (r.highOnly) s += ' 최저음 자료가 없어 최고음만으로 판단했어요.';
    return s;
  }

  // '잘 맞는 순' 정렬용
  function compare(a, b) {
    var d = ORDER[a.status] - ORDER[b.status];
    if (d) return d;
    d = Math.abs(a.key) - Math.abs(b.key);
    if (d) return d;
    return Math.abs(a.headroom - 2) - Math.abs(b.headroom - 2);
  }

  var Fit = { judge: judge, label: label, explain: explain, compare: compare };
  if (typeof window !== 'undefined') window.Fit = Fit;
  if (typeof module !== 'undefined') module.exports = Fit;
})();
