// 측정 무대 순수 함수 시험. tests/run.js 에서 불러 쓴다: require('./stage_tests.js')(test, assert)
module.exports = function (test, assert) {
  var Stage = require('../site/js/stage.js');
  function mk(a, b, c) {
    function arr(n, base) { var r = []; for (var i = 0; i < n; i++) r.push(base + (i % 20)); return r; }
    return { ok: arr(a, 50), shift: arr(b, 55), challenge: arr(c, 60) };
  }
  test('Stage: _spanText', function () {
    assert.strictEqual(Stage._spanText(43, 67), '2옥타브');
    assert.strictEqual(Stage._spanText(43, 62), '1옥타브 7반음');
    assert.strictEqual(Stage._spanText(43, 50), '7반음');
    assert.strictEqual(Stage._spanText(43, 43), '0반음');
  });
  test('Stage: _beadPlan per 와 개수', function () {
    var p = Stage._beadPlan(mk(60, 127, 20), 90);
    assert.strictEqual(p.per, 2);
    assert.strictEqual(p.beads.ok.length, 30);
    assert.strictEqual(p.beads.shift.length, 64);
    assert.strictEqual(p.beads.challenge.length, 10);
    var q = Stage._beadPlan(mk(60, 80, 20), 90);
    assert.strictEqual(q.per, 1);
    assert.strictEqual(q.beads.shift.length, 80);
  });
  test('Stage: _beadPlan 빈 묶음 · 색 고르게', function () {
    var p = Stage._beadPlan({ ok: [], shift: [], challenge: [] }, 90);
    assert.strictEqual(p.per, 1);
    assert.strictEqual(p.beads.ok.length, 0);
    var e = Stage._beadPlan({}, 90);
    assert.strictEqual(e.beads.challenge.length, 0);
    var r = Stage._beadPlan({ ok: [70, 40, 55, 60, 50, 80], shift: [], challenge: [] }, 3);
    assert.strictEqual(r.per, 2);
    assert.deepStrictEqual(r.beads.ok, [40, 60, 80]);   // 정렬 40 50 55 60 70 80 에서 처음 · 가운데 쯤 · 끝
    assert.deepStrictEqual(Stage._beadPlan({ ok: [60, 50, 70] }, 1).beads.ok, [60]);
  });
  test('Stage: _slots 겹침 없음 · 통 폭 안', function () {
    [[90, 100, 10], [90, 105, 9], [37, 60, 12], [1, 100, 10], [5, 14, 10]].forEach(function (c) {
      var n = c[0], W = c[1], d = c[2], s = Stage._slots(n, W, d);
      assert.strictEqual(s.length, n);
      s.forEach(function (a, i) {
        assert.ok(a.x - d / 2 >= -1e-9 && a.x + d / 2 <= W + 1e-9 || W < d * 1.5, '폭 밖 ' + i);
        assert.ok(a.y >= d / 2 - 1e-9);
        for (var j = i + 1; j < n; j++) {
          var b = s[j], dist = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
          assert.ok(dist >= d - 1e-6, '겹침 ' + i + ',' + j);
        }
      });
    });
    assert.deepStrictEqual(Stage._slots(0, 100, 10), []);
  });
  test('Stage: _slots 아래 줄부터 채움', function () {
    var s = Stage._slots(25, 100, 10);
    for (var i = 1; i < s.length; i++) assert.ok(s[i].y >= s[i - 1].y - 1e-9);
  });

  test('Stage: 구슬 크기 — 가장 찬 통이 통 높이의 72% 안, 곡이 많을수록 작아진다', function () {
    var prev = 99;
    [1, 11, 31, 66, 90, 400].forEach(function (n) {
      var d = Stage._beadSize(n, 104, 300);
      assert.ok(d >= 7 && d <= 18, 'd 범위 ' + d);
      assert.ok(d <= prev, '곡이 늘면 구슬이 커지지 않는다');
      prev = d;
      if (d > 7) {
        var top = Stage._slots(n, 104, d).reduce(function (m, s) { return Math.max(m, s.y + d / 2); }, 0);
        assert.ok(top <= 300 * 0.72 + 0.01, n + '개: 높이 ' + top);
      }
    });
  });
};
