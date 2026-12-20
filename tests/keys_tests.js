// 곡마다 내가 고른 키(site/js/keys.js)의 시험. tests/run.js 에서 불러 쓴다: require('./keys_tests.js')(test, assert)
module.exports = function (test, assert) {
  var K = require('../site/js/keys.js');

  test('Keys: 기억 · 바꾸기 · 지우기, 원본은 그대로', function () {
    var a = {}, b = K.set(a, 14515, -3), c = K.set(b, 14515, 2), d = K.clear(c, 14515);
    assert.deepStrictEqual(a, {});
    assert.strictEqual(K.get(a, 14515), null);
    assert.strictEqual(K.get(b, 14515), -3);
    assert.strictEqual(K.get(c, 14515), 2);
    assert.strictEqual(K.get(d, 14515), null);
    assert.strictEqual(K.get(c, 14515), 2);
  });
  test('Keys: 원키(0)를 고른 것은 고르지 않은 것과 다르다', function () {
    assert.strictEqual(K.get(K.set({}, 1, 0), 1), 0);
    assert.strictEqual(K.get({}, 1), null);
  });
  test('Keys: 범위를 벗어나거나 정수가 아닌 키는 기억하지 않는다', function () {
    [7, -7, 1.5, NaN, Infinity, '2', null, undefined].forEach(function (k) {
      assert.deepStrictEqual(K.set({ 5: 1 }, 5, k), { 5: 1 });
    });
    assert.deepStrictEqual(K.set(K.set({}, 1, -6), 2, 6), { 1: -6, 2: 6 });
  });
  test('Keys: 한 칸씩 옮기고 끝에서는 멈춘다', function () {
    assert.strictEqual(K.step(0, -1), -1);
    assert.strictEqual(K.step(-1, 1), 0);
    assert.strictEqual(K.step(6, 1), 6);
    assert.strictEqual(K.step(-6, -1), -6);
  });
  test('Keys: 저장된 값이 깨져 있으면 쓸 수 있는 것만 남긴다', function () {
    [null, undefined, 3, 'x', [1, 2], true].forEach(function (v) { assert.deepStrictEqual(K.normalize(v), {}); });
    assert.deepStrictEqual(K.normalize({ 11: 0, 12: -2, 13: 9, 14: '1', x: 1, 15: null }), { 11: 0, 12: -2 });
    assert.strictEqual(K.get({}, 'constructor'), null);
  });
};
