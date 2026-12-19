/* 음역 맞춤 판정 (순수 함수). 설계서 6절. */
(function () {
  var Notes = (typeof window !== 'undefined' && window.Notes) || (typeof require !== 'undefined' ? require('./notes.js') : null);
  var ORDER = { ok: 0, shift: 1, challenge: 2, hard: 3, unknown: 4 };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // 얼마나 부르기 좋은가: 0 = 음역 안, 1 = 도전(위로 2 · 아래로 3반음까지), 2 = 그 밖.
  // 조합을 고를 때 이 등급을 가장 먼저 본다 — 넘침을 0 으로 만들려고 모자람을 크게 키우는 조합을 고르지 않기 위해서다.
  function rankOf(over, under) { return (over === 0 && under === 0) ? 0 : (over <= 2 && under <= 3) ? 1 : 2; }
  // 같은 등급 안에서는 벗어난 양을 함께 본다(넘침은 두 배로 친다 — 높은 음이 더 힘들다).
  // 넘침만 먼저 줄이면 '넘침 3 · 모자람 2' 대신 한 옥타브 내린 '넘침 0 · 모자람 14' 를 고르게 된다.
  function costOf(over, under) { return 2 * over + under; }

  // 최저음을 모르는 곡을 성별이 다른 사람이 부를 때는 음역 폭을 어림해 최저음을 잡는다(설계서 6절 2-나).
  // 한 옥타브를 통째로 옮길지, 키를 올리고 내릴지를 가리려면 낮은 쪽이 어디쯤인지 알아야 하기 때문이다.
  // 폭: 남성 곡 19반음(한 옥타브 반) · 여성 곡 17반음. 어림값이므로 내 최저음보다 GUESS_SLACK 반음까지 낮은 것은
  // 벗어난 것으로 치지 않는다(등급 · 상태에는 봐준 값 under 를, 같은 값끼리 고를 때는 봐주기 전 값 underRaw 를 쓴다).
  var GUESS_SPAN = { m: 19, f: 17 }, GUESS_SLACK = 2;
  // 판정에 쓸 최저음: 자료가 있으면 그 값, 없는데 곡과 부르는 사람의 성별이 다르면 어림한 값, 그 밖에는 null(최고음만 본다).
  // 어림한 폭은 부르는 사람의 음역 폭보다 넓게 잡지 않는다 — 어림만으로 '안 맞는다'고 하지 않기 위해서다.
  // (음역이 좁은 사람에게 다른 성별의 곡이 모두 '도전'이 되는 것을 막고, 최고음만 보는 같은 성별의 곡과 기준을 맞춘다.)
  function lowFor(song, user) {
    if (song.low != null) return song.low;
    var g = song.gender;
    if ((g !== 'm' && g !== 'f') || g === user.voice) return null;
    return song.high - Math.min(GUESS_SPAN[g], Math.max(0, user.high - user.low));
  }

  function judge(song, user) {
    var res = { status: 'unknown', key: 0, octave: 0, over: 0, under: 0, underRaw: 0, headroom: 0, highOnly: false, lowGuess: false, avgPos: null };
    if (song.high == null) return res;
    var o, k, over, under, raw = 0, low = lowFor(song, user);
    res.highOnly = song.low == null;
    res.lowGuess = song.low == null && low != null;
    var slack = res.lowGuess ? GUESS_SLACK : 0;

    if (low != null) {
      // 최저음을 알거나 어림한 곡: 모든 조합에서 가장 좋은 것
      var best = null;
      [0, -12, 12].forEach(function (oo) {
        for (var kk = -6; kk <= 6; kk++) {
          var hi = song.high + oo + kk, lo = low + oo + kk;
          var ov = Math.max(0, hi - user.high), rw = Math.max(0, user.low - lo), un = Math.max(0, rw - slack);
          var t = [rankOf(ov, un), costOf(ov, un), ov, rw, Math.abs(kk), oo === 0 ? 0 : 1, kk];
          if (!best || less(t, best.t)) best = { t: t, o: oo, k: kk, over: ov, under: un, raw: rw };
        }
      });
      o = best.o; k = best.k; over = best.over; under = best.under; raw = best.raw;
    } else {
      // 최저음을 모르는, 성별이 같은(또는 성별을 모르는) 곡: 최고음만 본다. 높으면 키를 낮추기만 한다.
      var g = song.gender;
      o = 0;
      var hi0 = song.high;
      k = clamp(user.high - hi0, -6, 0);
      over = Math.max(0, hi0 + k - user.high);
      under = 0;
      // 성별을 모르면: 키를 가장 낮춰도(-6) 넘칠 때만 −12 도 시도
      if ((g == null || g === 'x') && over > 0 && song.high - 6 > user.high) {
        var hi1 = song.high - 12;
        var k1 = clamp(user.high - hi1, -6, 0);
        var over1 = Math.max(0, hi1 + k1 - user.high);
        if (over1 < over) { o = -12; k = k1; over = over1; }
      }
    }

    if (over === 0 && under === 0) res.status = k === 0 ? 'ok' : 'shift';
    else if (over <= 2 && under <= 3) res.status = 'challenge';
    else res.status = 'hard';
    res.key = k; res.octave = o / 12; res.over = over; res.under = under; res.underRaw = raw;
    res.headroom = user.high - (song.high + o + k);
    if (song.avg != null && user.high > user.low) res.avgPos = (song.avg + o + k - user.low) / (user.high - user.low);
    return res;
  }

  function less(a, b) {
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  }

  // ---- 모둠 판정: 키는 모두 같고 옥타브는 사람마다 따로 ----
  function statusOf(over, under, key) {
    if (over === 0 && under === 0) return key === 0 ? 'ok' : 'shift';
    if (over <= 2 && under <= 3) return 'challenge';
    return 'hard';
  }

  // 키를 key 로 고정했을 때 그 사람에게 가장 좋은 옥타브
  function judgeAtKey(song, user, key) {
    var res = { status: 'unknown', key: key, octave: 0, over: 0, under: 0, underRaw: 0, headroom: 0, highOnly: false, lowGuess: false, avgPos: null };
    if (song.high == null) return res;
    var o, over, under, raw = 0, low = lowFor(song, user);
    res.highOnly = song.low == null;
    res.lowGuess = song.low == null && low != null;
    var slack = res.lowGuess ? GUESS_SLACK : 0;
    if (low != null) {
      var best = null;
      [0, -12, 12].forEach(function (oo) {
        var ov = Math.max(0, song.high + oo + key - user.high), rw = Math.max(0, user.low - (low + oo + key)), un = Math.max(0, rw - slack);
        var t = [rankOf(ov, un), costOf(ov, un), ov, rw, oo === 0 ? 0 : 1];
        if (!best || less(t, best.t)) best = { t: t, o: oo, over: ov, under: un, raw: rw };
      });
      o = best.o; over = best.over; under = best.under; raw = best.raw;
    } else {
      var g = song.gender;
      o = 0;
      over = Math.max(0, song.high + key - user.high);
      under = 0;
      // 성별을 모르면: 키를 가장 낮춰도(-6) 넘칠 때만 −12 도 시도('judge' 와 같은 결과를 내려는 것)
      if ((g == null || g === 'x') && over > 0 && song.high - 6 > user.high) {
        var over1 = Math.max(0, song.high - 12 + key - user.high);
        if (over1 < over) { o = -12; over = over1; }
      }
    }
    res.status = statusOf(over, under, key);
    res.octave = o / 12; res.over = over; res.under = under; res.underRaw = raw;
    res.headroom = user.high - (song.high + o + key);
    if (song.avg != null && user.high > user.low) res.avgPos = (song.avg + o + key - user.low) / (user.high - user.low);
    return res;
  }

  function emptyGroup() {
    return { status: 'unknown', key: 0, octave: 0, over: 0, under: 0, underRaw: 0, headroom: 0, highOnly: false, lowGuess: false, avgPos: null, group: true, mixedOctave: false, members: [] };
  }
  // 키 k 에서 구성원마다 가장 좋은 옥타브를 골랐을 때의 모둠 값
  function groupAt(song, users, k) {
    var ms = users.map(function (u) { return judgeAtKey(song, u, k); });
    var mo = 0, mu = 0, mr = 0, shifted = 0;
    ms.forEach(function (m) { mo = Math.max(mo, m.over); mu = Math.max(mu, m.under); mr = Math.max(mr, m.underRaw); if (m.octave !== 0) shifted++; });
    return { k: k, ms: ms, over: mo, under: mu, raw: mr, t: [rankOf(mo, mu), costOf(mo, mu), mo, mr, Math.abs(k), shifted, k] };
  }
  function fillGroup(res, g) {
    var ms = g.ms, o0 = ms[0].octave, mixed = ms.some(function (m) { return m.octave !== o0; });
    res.key = g.k; res.over = g.over; res.under = g.under; res.underRaw = g.raw;
    res.status = statusOf(g.over, g.under, g.k);
    res.mixedOctave = mixed; res.octave = mixed ? 0 : o0;
    res.highOnly = ms[0].highOnly;
    res.lowGuess = ms.some(function (m) { return m.lowGuess; });
    res.headroom = Math.min.apply(null, ms.map(function (m) { return m.headroom; }));
    res.members = ms;
    return res;
  }

  function judgeGroup(song, users) {
    var res = emptyGroup();
    if (song.high == null || !users || !users.length) {
      res.members = (users || []).map(function (u) { return judgeAtKey(song, u, 0); });
      return res;
    }
    // 최저음을 알거나 어림해 쓰는 사람이 있으면 키를 올리는 쪽도 본다. 모두 최고음만 볼 때는 낮추기만 한다.
    var hi = users.some(function (u) { return lowFor(song, u) != null; }) ? 6 : 0, best = null;
    for (var k = -6; k <= hi; k++) {
      var g = groupAt(song, users, k);
      if (!best || less(g.t, best.t)) best = g;
    }
    return fillGroup(res, best);
  }

  // 키를 key 로 고정했을 때의 모둠 판정 (키 바꿔 보기용). judgeGroup 이 고른 키를 넣으면 judgeGroup 과 같은 값이 나온다.
  function judgeGroupAtKey(song, users, key) {
    var res = emptyGroup();
    res.key = key;
    if (song.high == null || !users || !users.length) {
      res.members = (users || []).map(function (u) { return judgeAtKey(song, u, key); });
      return res;
    }
    return fillGroup(res, groupAt(song, users, key));
  }

  // 한 사람에게 어떤지 짧은 한 줄
  function memberText(r) {
    if (r.status === 'unknown') return '';
    var oct = r.octave < 0 ? '한 옥타브 낮춰' : r.octave > 0 ? '한 옥타브 높여' : '';
    if (r.over === 0 && r.under === 0) return oct ? oct + ' 부르면 맞아요' : '잘 맞아요';
    var parts = [];
    if (r.over > 0) parts.push('최고음이 반음 ' + r.over + '개 높');
    if (r.under > 0) parts.push('최저음이 반음 ' + r.under + (r.lowGuess ? '개쯤 낮' : '개 낮'));
    return (oct ? oct + '도 ' : '') + parts.join('고 ') + '아요';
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
      } else if (r.lowGuess) {
        // 최저음은 어림한 값이라, 아는 쪽(최고음)으로 말한다
        s = pre + key + '면 최고음이 ' + (r.headroom === 0 ? '내 최고음(' + userHigh + ')에 딱 맞아요.' : '내 최고음보다 반음 ' + r.headroom + '개 낮아요.');
      } else {
        s = pre + key + '면 최저음까지 내 음역 안에 들어와요.';
      }
    } else {
      var pre2 = oct ? oct + ' ' : '';
      var keyTho = r.key < 0 ? '키를 ' + (-r.key) + '개 낮춰도 ' : r.key > 0 ? '키를 ' + r.key + '개 올려도 ' : '';
      var how = keyTho ? pre2 + keyTho : (oct ? oct + ' 불러도 ' : '원키로는 ');
      var parts = [];
      if (r.over > 0) parts.push('최고음이 반음 ' + r.over + '개 높아요');
      if (r.under > 0) parts.push(r.lowGuess ? '최저음이 반음 ' + r.under + '개쯤 낮을 것 같아요' : '최저음이 반음 ' + r.under + '개 낮아요');
      s = how + parts.join(', ') + '.';
      if (r.status === 'challenge') s += ' 도전해 볼 만해요.';
    }
    if (r.lowGuess) s += ' 최저음 자료가 없어 흔한 음역 폭으로 어림했어요.';
    else if (r.highOnly) s += ' 최저음 자료가 없어 최고음만으로 판단했어요.';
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

  var Fit = { judge: judge, label: label, explain: explain, compare: compare, judgeAtKey: judgeAtKey, judgeGroup: judgeGroup, judgeGroupAtKey: judgeGroupAtKey, memberText: memberText, GUESS_SPAN: GUESS_SPAN, GUESS_SLACK: GUESS_SLACK };
  if (typeof window !== 'undefined') window.Fit = Fit;
  if (typeof module !== 'undefined') module.exports = Fit;
})();
