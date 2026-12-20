// 곡 상세의 세로 무대(site/js/tower.js)의 시험. tests/run.js 에서 불러 쓴다: require('./tower_tests.js')(test, assert)
module.exports = function (test, assert) {
  var T = require('../site/js/tower.js'), C = require('../site/js/cover.js');
  function s(low, high) { return { title: '좋니', artist: '윤종신', low: low, high: high }; }

  test('Tower: 켜진 줄은 최저음부터 최고음까지 반음마다 하나', function () {
    var r = T._rows(s(43, 70));
    assert.strictEqual(r.length, 28);
    assert.strictEqual(r[0].m, 70); assert.strictEqual(r[27].m, 43);
    assert.ok(r.every(function (x) { return x.a === 1 && x.w >= 0.12 && x.w <= 0.96; }));
  });
  test('Tower: 최저음을 모르면 아래로 흐려지고, 최고음을 모르면 켜지 않는다', function () {
    var r = T._rows(s(null, 70));
    assert.strictEqual(r.length, 14); assert.strictEqual(r[0].a, 1);
    for (var i = 1; i < r.length; i++) assert.ok(r[i].a < r[i - 1].a && r[i].a > 0, String(i));
    assert.deepStrictEqual(T._rows(s(null, null)), []);
    assert.deepStrictEqual(T._rows(s(40, null)), []);
  });
  test('Tower: 줄의 자리 — 위가 높은 음, 이웃한 음은 맞닿는다', function () {
    assert.strictEqual(T._top(90), 0);
    assert.strictEqual(T._bottom(36), 100);
    for (var m = 36; m < 90; m++) { assert.ok(T._top(m) > T._top(m + 1)); assert.ok(Math.abs(T._top(m) - T._bottom(m + 1)) < 1e-9); }
  });
  test('Tower: 내 음역을 넘은 반음 수는 판정(fit.js)과 같다', function () {
    var Fit = require('../site/js/fit.js'), me = { low: 43, high: 67, voice: 'm' };
    assert.deepStrictEqual(T._cross(s(43, 70), me, 0), { over: 3, under: 0 });
    assert.deepStrictEqual(T._cross(s(43, 70), me, -3), { over: 0, under: 3 });
    assert.deepStrictEqual(T._cross(s(null, 70), me, -6), { over: 0, under: 0 });
    assert.deepStrictEqual(T._cross(s(43, 70), null, 0), { over: 0, under: 0 });
    for (var low = 36; low <= 60; low += 3) for (var high = low + 12; high <= 84; high += 5) for (var k = -6; k <= 6; k++) {
      var song = s(low, high), j = Fit.judgeAtKey(song, me, k), c = T._cross(song, me, j.octave * 12 + k);
      assert.deepStrictEqual([c.over, c.under], [j.over, j.under], low + '-' + high + ' 키 ' + k);
    }
  });
  test('Tower: 무대의 결은 목록의 표지와 같은 큰 굴곡을 가진다', function () {
    var w = C._widths(s(1, 2), 12);
    w.forEach(function (x, i) { assert.ok(Math.abs(x - C.at(s(1, 2), C.LO + i * 3)) <= 0.84 * 0.22 + 1e-9, String(i)); });
  });
};
