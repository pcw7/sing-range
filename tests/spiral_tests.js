// 음역 나선의 순수 함수 시험. tests/run.js 에서 불러 쓴다: require('./spiral_tests.js')(test, assert)
module.exports = function (test, assert) {
  var Spiral = require('../site/js/spiral.js');
  function near(a, b, msg) { assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ' ' + a + ' ≈ ' + b); }

  test('Spiral: _buckets — null · 범위 밖은 버리고 인기순, busiest', function () {
    var songs = [
      { title: 'b', pop: 5, high: 67 }, { title: 'a', pop: 5, high: 67 }, { title: 'c', pop: null, high: 67 },
      { title: 'd', pop: 1, high: 67 }, { title: 'x', pop: 1, high: null }, { title: 'lo', pop: 1, high: 30 },
      { title: 'hi', pop: 1, high: 90 }, { title: 'e', pop: 2, high: 60 }, { title: 'f', pop: 2, high: 60 }
    ];
    var r = Spiral._buckets(songs, null, 36, 84);
    assert.deepStrictEqual(r.byMidi[67].map(function (s) { return s.title; }), ['d', 'a', 'b', 'c']);
    assert.strictEqual(r.byMidi[30], undefined);
    assert.strictEqual(r.byMidi[90], undefined);
    assert.strictEqual(r.maxCount, 4);
    assert.strictEqual(r.busiest, 67);
    var t = Spiral._buckets([{ title: 'p', high: 60 }, { title: 'q', high: 62 }], null, 36, 84);
    assert.strictEqual(t.busiest, 60);   // 같으면 낮은 음
    var u = Spiral._buckets(songs, function (s) { return s.high == null ? null : s.high + 12; }, 36, 84);
    assert.strictEqual(u.byMidi[72].length, 2);
    assert.strictEqual(Spiral._buckets([], null, 36, 84).busiest, null);
  });
  test('Spiral: _geom — 폭 360 · 높이 300 에서 합리적', function () {
    var g = Spiral._geom(360, 300);
    assert.ok(g.radius > 60 && g.radius < 150, 'radius ' + g.radius);
    assert.ok(g.stepY > 10 && g.stepY < 40, 'stepY ' + g.stepY);
    assert.ok(g.perspective > 0 && g.perspective < 1);
    assert.ok(g.radius * 2 + 44 <= 360);
  });
  test('Spiral: _node — 정면 · 12반음 위 · 6반음은 가장 뒤', function () {
    var g = Spiral._geom(360, 300);
    var f = Spiral._node(60, 60, g);
    assert.strictEqual(f.x, 0); assert.strictEqual(f.y, 0); assert.strictEqual(f.z, 0);
    assert.strictEqual(f.depth, 1); assert.strictEqual(f.opacity, 1); assert.strictEqual(f.scale, 1);
    var up = Spiral._node(72, 60, g);
    near(up.x, 0); near(up.z, 0); near(up.y, -12 * g.stepY);
    var back = Spiral._node(66, 60, g);
    near(back.z, -2 * g.radius); near(back.depth, 0);
    assert.ok(back.opacity < f.opacity && back.scale < f.scale);
    assert.ok(Spiral._node(61, 60, g).x > 0, '높은 음은 오른쪽으로 돌아 나온다');
    assert.strictEqual(Spiral._node(60 + 14, 60, g).opacity, 0);
    near(Spiral._node(61.5, 60.5, g).x, Spiral._node(61, 60, g).x);   // 소수 cursor
  });
  test('Spiral: _dragToSemis — 방향 · 축 하나만', function () {
    var g = Spiral._geom(360, 300);
    assert.ok(Spiral._dragToSemis(0, 40, g) > 0);
    assert.ok(Spiral._dragToSemis(0, -40, g) < 0);
    assert.ok(Spiral._dragToSemis(40, 0, g) < 0);
    assert.ok(Spiral._dragToSemis(-40, 0, g) > 0);
    near(Spiral._dragToSemis(0, g.stepY * 3, g), 3);
    near(Spiral._dragToSemis(5, 40, g), Spiral._dragToSemis(0, 40, g));   // 가로는 무시
    near(Spiral._dragToSemis(40, 5, g), Spiral._dragToSemis(40, 0, g));   // 세로는 무시
    assert.strictEqual(Spiral._dragToSemis(0, 0, g), 0);
  });
  test('Spiral: _snap — 가까운 정수, 범위로 자름', function () {
    assert.strictEqual(Spiral._snap(60.4, 36, 84), 60);
    assert.strictEqual(Spiral._snap(60.6, 36, 84), 61);
    assert.strictEqual(Spiral._snap(10, 36, 84), 36);
    assert.strictEqual(Spiral._snap(99.9, 36, 84), 84);
  });
};
