// 번호 크게 보기 · 부를 곡 목록의 순수 함수 시험. tests/run.js 에서 불러 쓴다: require('./remote_tests.js')(test, assert)
module.exports = function (test, assert) {
  var Remote = require('../site/js/remote.js');
  var Q = Remote._queue;
  function tjs(l) { return l.map(function (e) { return e.tj; }); }
  function mk(spec) { return spec.map(function (t) { return { tj: Math.abs(t), done: t < 0 }; }); }

  test('Remote: add 는 끝에 더하고 중복은 무시, 원본은 그대로', function () {
    var a = [];
    var b = Q.add(a, 11), c = Q.add(b, 22), d = Q.add(c, 11);
    assert.deepStrictEqual(a, []);
    assert.deepStrictEqual(tjs(c), [11, 22]);
    assert.deepStrictEqual(tjs(d), [11, 22]);
    assert.strictEqual(c[1].done, false);
  });
  test('Remote: remove — 없는 곡은 그대로', function () {
    var a = mk([1, 2, 3]);
    assert.deepStrictEqual(tjs(Q.remove(a, 2)), [1, 3]);
    assert.deepStrictEqual(tjs(Q.remove(a, 99)), [1, 2, 3]);
    assert.deepStrictEqual(tjs(Q.remove([], 1)), []);
    assert.strictEqual(a.length, 3);
  });
  test('Remote: move — 위아래 · 맨 위 맨 아래 · 없는 곡', function () {
    var a = mk([1, 2, 3]);
    assert.deepStrictEqual(tjs(Q.move(a, 2, -1)), [2, 1, 3]);
    assert.deepStrictEqual(tjs(Q.move(a, 2, 1)), [1, 3, 2]);
    assert.deepStrictEqual(tjs(Q.move(a, 1, -1)), [1, 2, 3]);
    assert.deepStrictEqual(tjs(Q.move(a, 3, 1)), [1, 2, 3]);
    assert.deepStrictEqual(tjs(Q.move(a, 9, 1)), [1, 2, 3]);
    assert.deepStrictEqual(tjs(a), [1, 2, 3]);
  });
  test('Remote: move 는 부름 표시를 같이 옮긴다', function () {
    var r = Q.move(mk([1, -2, 3]), 2, -1);
    assert.deepStrictEqual(r, [{ tj: 2, done: true }, { tj: 1, done: false }, { tj: 3, done: false }]);
  });
  test('Remote: setDone · clearDone', function () {
    var a = mk([1, 2, 3]);
    var b = Q.setDone(a, 2, true);
    assert.strictEqual(b[1].done, true);
    assert.strictEqual(a[1].done, false);
    assert.strictEqual(Q.setDone(b, 2, false)[1].done, false);
    assert.deepStrictEqual(Q.setDone(a, 99, true), a);
    assert.deepStrictEqual(tjs(Q.clearDone(mk([1, -2, -3, 4]))), [1, 4]);
    assert.deepStrictEqual(Q.clearDone(mk([-1, -2])), []);
    assert.deepStrictEqual(Q.clearDone([]), []);
  });
  test('Remote: nextIndex — 다음 안 부른 곡, 한 바퀴 돌기, 모두 불렀으면 -1', function () {
    assert.strictEqual(Q.nextIndex(mk([1, 2, 3]), 0), 1);
    assert.strictEqual(Q.nextIndex(mk([1, -2, 3]), 0), 2);
    assert.strictEqual(Q.nextIndex(mk([1, 2, -3]), 1), 0);       // 끝을 넘어 처음으로
    assert.strictEqual(Q.nextIndex(mk([-1, 2, -3]), 1), 1);      // 자기 자신만 남음
    assert.strictEqual(Q.nextIndex(mk([-1, -2, -3]), 1), -1);
    assert.strictEqual(Q.nextIndex(mk([1, 2]), -1), 0);          // 처음부터 찾기
    assert.strictEqual(Q.nextIndex(mk([-1, 2]), -1), 1);
    assert.strictEqual(Q.nextIndex([], 0), -1);
  });
  test('Remote: normalize — 저장값을 걸러 낸다', function () {
    assert.deepStrictEqual(Q.normalize(null), []);
    assert.deepStrictEqual(Q.normalize('x'), []);
    assert.deepStrictEqual(Q.normalize([{ tj: 5, done: true }, { tj: 5 }, null, { tj: 'a' }, { tj: 7, done: 'yes' }, { tj: NaN }]),
      [{ tj: 5, done: true }, { tj: 7, done: false }]);
  });
  test('Remote: _fitSize — 자릿수가 많을수록 작고, 폭 · 높이 상한을 넘지 않는다', function () {
    var w = 300;
    var s5 = Remote._fitSize(5, w, 999), s4 = Remote._fitSize(4, w, 999), s6 = Remote._fitSize(6, w, 999);
    assert.ok(s4 > s5 && s5 > s6);
    function width(n, size) { return size * (n * 10 + (n - 1) * 2.6) / 18; }
    [4, 5, 6].forEach(function (n) {
      var s = Remote._fitSize(n, w, 999);
      assert.ok(width(n, s) <= w && width(n, s + 1) > w, n + '자리는 폭에 꽉 차야 한다');
    });
    assert.strictEqual(Remote._fitSize(5, w, 40), 40);
    assert.ok(Remote._fitSize(0, w, 999) >= 1);
    assert.ok(Remote._fitSize(5, 0, 999) >= 1);
  });
};
