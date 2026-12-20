// 지금 부를 곡 고르기(site/js/deck.js)의 시험. tests/run.js 에서 불러 쓴다: require('./deck_tests.js')(test, assert)
module.exports = function (test, assert) {
  var D = require('../site/js/deck.js');
  // 앞의 ranked 곡만 인기차트에 있는 n 곡
  function list(n, ranked) {
    var a = [];
    for (var i = 0; i < n; i++) a.push({ tj: i, title: '곡' + i, artist: '가수', pop: ranked == null || i < ranked ? i + 1 : null });
    return a;
  }
  function tjs(a) { return a.map(function (s) { return s.tj; }); }
  function sorted(a) { return tjs(a).sort(function (x, y) { return x - y; }); }

  test('Deck: 많이 부르는 앞쪽 곡에서만 뽑고, 같은 날은 같은 순서 · 다른 날은 다른 순서', function () {
    var a = list(100), d1 = D.pick(a, { day: '2026-12-20' }), d2 = D.pick(a, { day: '2026-12-21' });
    assert.strictEqual(d1.length, 30);
    assert.deepStrictEqual(sorted(d1), tjs(a.slice(0, 30)));
    assert.deepStrictEqual(tjs(D.pick(a, { day: '2026-12-20' })), tjs(d1));
    assert.notDeepStrictEqual(tjs(d1), tjs(d2));
    assert.deepStrictEqual(sorted(d2), sorted(d1));
  });
  test('Deck: 이미 담은 곡은 빼되, 남는 곡이 없으면 그대로 보인다', function () {
    var a = list(5);
    assert.deepStrictEqual(sorted(D.pick(a, { skip: function (s) { return s.tj < 2; } })), [2, 3, 4]);
    assert.deepStrictEqual(sorted(D.pick(a, { skip: function () { return true; } })), [0, 1, 2, 3, 4]);
    assert.deepStrictEqual(D.pick([], {}), []);
  });
  test('Deck: 차트 곡이 셋 이상이면 차트 곡만, 모자라면 모두에서 고른다', function () {
    assert.deepStrictEqual(sorted(D.pick(list(10, 3), {})), [0, 1, 2]);
    assert.strictEqual(D.pick(list(10, 2), {}).length, 10);
  });
  test('Deck: 제목과 가수가 같은 곡은 한 번만, 원래 목록은 그대로', function () {
    var a = list(4); a[2].title = a[0].title;
    var before = JSON.stringify(a);
    assert.deepStrictEqual(sorted(D.pick(a, {})), [0, 1, 3]);
    assert.strictEqual(JSON.stringify(a), before);
  });
};
