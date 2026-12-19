/* 묶음 4 의 논리 시험: 판정이 '도전' 등급을 먼저 보는 것, 키를 고정한 모둠 판정 */
module.exports = function (test, assert) {
  var Fit = require('../site/js/fit.js');
  global.window = global.window || {};
  require('../site/data/data.js');
  var SONGS = global.window.KARAOKE_DATA.songs;
  var PRESETS = [
    { low: 40, high: 62, voice: 'm' }, { low: 43, high: 67, voice: 'm' }, { low: 45, high: 71, voice: 'm' },
    { low: 52, high: 69, voice: 'f' }, { low: 55, high: 74, voice: 'f' }, { low: 57, high: 77, voice: 'f' }
  ];
  function rk(o, n) { return (o === 0 && n === 0) ? 0 : (o <= 2 && n <= 3) ? 1 : 2; }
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

  test('판정: 넘침 0 · 모자람 5 보다 넘침 2 · 모자람 3 을 고른다', function () {
    // 0옥 솔 ~ 2옥 라# 인 곡을 0옥 미 ~ 2옥 레 로 부르기: 폭이 5반음 넓다
    var r = Fit.judge({ low: 43, high: 70, gender: 'm' }, { low: 40, high: 62, voice: 'm' });
    assert.strictEqual(r.status, 'challenge');
    assert.strictEqual(r.over, 2);
    assert.strictEqual(r.under, 3);
    assert.strictEqual(r.octave, 0);
    assert.strictEqual(r.key, -6);
    // 폭이 6반음 넓으면 어떤 조합도 도전이 못 된다 → 넘침부터 줄인다
    var h = Fit.judge({ low: 43, high: 71, gender: 'm' }, { low: 40, high: 62, voice: 'm' });
    assert.strictEqual(h.status, 'hard');
  });

  test('키 고정 판정: 넘침 1 을 피하려고 한 옥타브 내려 모자람을 키우지 않는다', function () {
    var u = { low: 43, high: 67, voice: 'm' };
    var r = Fit.judgeAtKey({ low: 45, high: 68, gender: 'm' }, u, 0);
    assert.strictEqual(r.octave, 0);
    assert.strictEqual(r.over, 1);
    assert.strictEqual(r.under, 0);
    assert.strictEqual(r.status, 'challenge');
    // 둘 다 등급 밖이면 넘침이 작은 쪽
    var f = Fit.judgeAtKey({ low: 55, high: 76, gender: 'f' }, u, 0);
    assert.strictEqual(f.octave, -1);
    assert.strictEqual(f.over, 0);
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
};
