/* 묶음 4 의 논리 시험: 판정이 '도전' 등급을 먼저 보는 것, 키를 고정한 모둠 판정 */
module.exports = function (test, assert) {
  var Fit = require('../site/js/fit.js');
  global.window = global.window || {};
  require('../site/data/data.js');
  var ALL = global.window.KARAOKE_DATA.songs, FAL = ALL.filter(function (s) { return s.falsetto; });
  var SONGS = ALL.filter(function (s) { return !s.falsetto; });   // 일반 규칙을 보는 곡
  var PRESETS = [
    { low: 40, high: 62, voice: 'm' }, { low: 43, high: 67, voice: 'm' }, { low: 45, high: 71, voice: 'm' },
    { low: 52, high: 69, voice: 'f' }, { low: 55, high: 74, voice: 'f' }, { low: 57, high: 77, voice: 'f' }
  ];
  function rk(o, n) { return (o === 0 && n <= 2) ? 0 : (o <= 2 && 2 * o + n <= 10) ? 1 : 2; }
  // 모든 (옥타브, 키) 조합 중 가장 좋은 등급
  function bestRank(s, u) {
    var best = 2;
    [0, -12, 12].forEach(function (oo) {
      for (var k = -6; k <= 6; k++) {
        best = Math.min(best, rk(Math.max(0, s.high + oo + k - u.high), Math.max(0, u.low - (s.low + oo + k))));
      }
    });
    return best;
  }

  test("판정: '도전'으로 부를 조합이 있으면 '어려움'을 내지 않는다 (최저음을 아는 곡 전부)", function () {
    var n = 0;
    SONGS.forEach(function (s) {
      if (s.high == null || s.low == null) return;
      PRESETS.forEach(function (u) {
        var r = Fit.judge(s, u), b = bestRank(s, u);
        assert.strictEqual(rk(r.over, r.under), b, s.tj + ' ' + JSON.stringify(u));
        if (b === 0) assert.ok(r.status === 'ok' || r.status === 'shift');
        if (b === 1) assert.strictEqual(r.status, 'challenge');
        if (b === 2) assert.strictEqual(r.status, 'hard');
        n++;
      });
    });
    assert.ok(n > 200);
  });

  test('판정: 높은 음을 넘기는 것보다 낮은 음이 모자라는 쪽을 고른다', function () {
    // 0옥 솔 ~ 2옥 라# 인 곡을 0옥 미 ~ 2옥 레 로 부르기: 폭이 5반음 넓다
    var r = Fit.judge({ low: 43, high: 70, gender: 'm' }, { low: 40, high: 62, voice: 'm' });
    assert.strictEqual(r.status, 'challenge');
    // −6키(넘침 2 · 모자람 3, 벗어난 양 7)보다 한 옥타브 내려 +4키(넘침 0 · 모자람 5)가 덜 벗어난다
    assert.deepStrictEqual([r.over, r.under, r.octave, r.key], [0, 5, -1, 4]);
    // 폭이 10반음 넓으면 도전, 11반음 넓으면 어떤 조합도 도전이 못 된다
    assert.strictEqual(Fit.judge({ low: 40, high: 72, gender: 'm' }, { low: 40, high: 62, voice: 'm' }).status, 'challenge');
    var h = Fit.judge({ low: 40, high: 73, gender: 'm' }, { low: 40, high: 62, voice: 'm' });
    assert.strictEqual(h.status, 'hard');
  });

  test('키 고정 판정: 넘침 1 을 피하려고 한 옥타브 내려 모자람을 키우지 않는다', function () {
    var u = { low: 43, high: 67, voice: 'm' };
    var r = Fit.judgeAtKey({ low: 45, high: 68, gender: 'm' }, u, 0);
    assert.strictEqual(r.octave, 0);
    assert.strictEqual(r.over, 1);
    assert.strictEqual(r.under, 0);
    assert.strictEqual(r.status, 'challenge');
    // 한 옥타브 내리면 음역 안에 들어오는 곡은 내린다
    var f = Fit.judgeAtKey({ low: 55, high: 76, gender: 'f' }, u, 0);
    assert.strictEqual(f.octave, -1);
    assert.strictEqual(f.over, 0);
    assert.strictEqual(f.under, 0);
  });

  test('키 고정 판정: 둘 다 등급 밖이면 벗어난 양이 작은 옥타브 (넘침 3 · 모자람 2 > 넘침 0 · 모자람 14)', function () {
    var u = { low: 43, high: 67, voice: 'm' }, s = { low: 42, high: 71, gender: 'm' };
    var r = Fit.judgeAtKey(s, u, -1);
    assert.strictEqual(r.octave, 0);
    assert.strictEqual(r.over, 3);
    assert.strictEqual(r.under, 2);
    assert.strictEqual(r.status, 'hard');
    // 키마다 벗어난 양(넘침 × 2 + 모자람)이 가장 작은 옥타브인지 전부 확인
    for (var k = -6; k <= 6; k++) {
      var got = Fit.judgeAtKey(s, u, k), best = Infinity;
      [0, -12, 12].forEach(function (oo) {
        var ov = Math.max(0, s.high + oo + k - u.high), un = Math.max(0, u.low - (s.low + oo + k));
        best = Math.min(best, 2 * ov + un);
      });
      if (got.over > 2 || got.under > 3) assert.strictEqual(2 * got.over + got.under, best, '키 ' + k);
    }
  });

  test('전체 판정: 권하는 조합은 어떤 (옥타브, 키)보다 벗어난 양이 크지 않다 (같은 등급 안에서)', function () {
    SONGS.forEach(function (s) {
      if (s.high == null || s.low == null) return;
      PRESETS.forEach(function (u) {
        var r = Fit.judge(s, u), mine = 2 * r.over + r.under, mr = rk(r.over, r.under);
        [0, -12, 12].forEach(function (oo) {
          for (var k = -6; k <= 6; k++) {
            var ov = Math.max(0, s.high + oo + k - u.high), un = Math.max(0, u.low - (s.low + oo + k));
            if (rk(ov, un) === mr) assert.ok(2 * ov + un >= mine, s.tj + ' o' + oo + ' k' + k);
          }
        });
      });
    });
  });

  test('키 고정 모둠 판정: judgeGroup 이 고른 키를 넣으면 judgeGroup 과 같다', function () {
    var groups = [
      [PRESETS[1]], [PRESETS[1], PRESETS[4]], [PRESETS[0], PRESETS[2], PRESETS[5]], [PRESETS[3], PRESETS[4]]
    ];
    var n = 0;
    SONGS.forEach(function (s) {
      if (s.high == null) return;
      groups.forEach(function (us) {
        var g = Fit.judgeGroup(s, us);
        assert.deepStrictEqual(Fit.judgeGroupAtKey(s, us, g.key), g, String(s.tj));
        n++;
      });
    });
    assert.ok(n > 800);
  });

  test('키 고정 모둠 판정: 한 명이면 judgeAtKey 와 같고, 키마다 구성원 줄이 나온다', function () {
    var u = PRESETS[1], s = { low: 50, high: 72, gender: 'm' };
    for (var k = -6; k <= 6; k++) {
      var g = Fit.judgeGroupAtKey(s, [u], k), a = Fit.judgeAtKey(s, u, k);
      assert.strictEqual(g.key, k);
      assert.strictEqual(g.status, a.status);
      assert.strictEqual(g.over, a.over);
      assert.strictEqual(g.under, a.under);
      assert.strictEqual(g.octave, a.octave);
      assert.strictEqual(g.members.length, 1);
      assert.strictEqual(g.group, true);
    }
    var two = Fit.judgeGroupAtKey(s, [u, PRESETS[4]], -5);
    assert.strictEqual(two.members.length, 2);
    assert.strictEqual(two.over, Math.max(two.members[0].over, two.members[1].over));
    assert.strictEqual(Fit.judgeGroupAtKey({}, [u], 2).status, 'unknown');
    assert.strictEqual(Fit.judgeGroupAtKey({}, [u], 2).key, 2);
  });

  test('가성만 아는 곡: 자료의 표시가 메모와 같고 최고음이 있다', function () {
    assert.ok(FAL.length > 100, String(FAL.length));
    ALL.forEach(function (s) { assert.strictEqual(!!s.falsetto, s.high != null && (s.memo || '').indexOf('최고음은 가성') >= 0, String(s.tj)); });
  });

  test('가성만 아는 곡: 가성 음까지 원키로 다 들어올 때만 맞음이고, 그 밖에는 모른다고 한다', function () {
    PRESETS.forEach(function (u) {
      FAL.forEach(function (s) {
        var r = Fit.judge(s, u), at = s.high + 12 * r.octave;
        assert.ok(r.status === 'ok' || r.status === 'unknown', s.tj + ' ' + r.status);
        assert.strictEqual(r.key, 0);
        if (r.status === 'unknown') { assert.strictEqual(r.octave, 0); return; }
        assert.ok(at <= u.high, String(s.tj));
        if (s.low != null) assert.ok(u.low - (s.low + 12 * r.octave) <= 2, String(s.tj));
        if (r.octave) assert.ok(s.low != null || r.lowGuess, String(s.tj));   // 낮은 쪽을 전혀 모르면 옥타브를 바꿔 맞다고 하지 않는다
      });
    });
    var f = { high: 70, gender: 'm', falsetto: true }, u = { low: 43, high: 67, voice: 'm' };
    assert.strictEqual(Fit.judge(f, u).status, 'unknown');                  // 진성이면 −3키인 곡
    assert.strictEqual(Fit.judge({ high: 70, gender: 'm' }, u).key, -3);
    // 여성 곡을 남성이 한 옥타브 낮춰: 진성 최고음을 5반음 낮게 보고 최저음을 어림한다
    assert.strictEqual(Fit.judge({ high: 75, gender: 'f', falsetto: true }, u).status, 'ok');
    assert.strictEqual(Fit.judge({ high: 74, gender: 'f', falsetto: true }, u).status, 'unknown');
    assert.strictEqual(Fit.judge({ high: 78, falsetto: true }, u).status, 'unknown');
    assert.ok(/진성/.test(Fit.explain(Fit.judge(f, u), f, u)));
  });

  test('가성만 아는 곡: 모둠은 모두가 원키로 맞을 때만 맞음이다', function () {
    var us = [PRESETS[1], PRESETS[2]];
    FAL.forEach(function (s) {
      var g = Fit.judgeGroup(s, us), all = us.every(function (u) { return Fit.judge(s, u).status === 'ok'; });
      assert.strictEqual(g.status, all ? 'ok' : 'unknown', String(s.tj));
      assert.deepStrictEqual(Fit.judgeGroupAtKey(s, us, g.key), g, String(s.tj));
    });
  });
};
