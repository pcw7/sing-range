// 소리 결 표지(site/js/cover.js)의 시험. tests/run.js 에서 불러 쓴다: require('./cover_tests.js')(test, assert)
module.exports = function (test, assert) {
  var C = require('../site/js/cover.js');
  function s(low, high) { return { title: '좋니', artist: '윤종신', low: low, high: high }; }

  test('Cover: 켜진 줄은 곡의 음역이다 (한 줄 = 3반음)', function () {
    assert.deepStrictEqual(C._lit(s(43, 70)), { from: 0, to: 9, tail: false });
    assert.deepStrictEqual(C._lit(s(60, 62)), { from: 6, to: 6, tail: false });
  });
  test('Cover: 최저음을 모르면 아래로 흐려지고, 최고음을 모르면 켜지 않는다', function () {
    assert.deepStrictEqual(C._lit(s(null, 70)), { from: 5, to: 9, tail: true });
    assert.deepStrictEqual(C._lit(s(null, 45)), { from: 0, to: 1, tail: true });
    assert.strictEqual(C._lit(s(null, null)), null);
    assert.strictEqual(C._lit(s(50, null)), null);
  });
  test('Cover: 범위를 벗어난 음은 끝 줄에 둔다', function () {
    assert.deepStrictEqual(C._lit(s(30, 95)), { from: 0, to: C.ROWS - 1, tail: false });
    assert.deepStrictEqual(C._lit(s(28, 35)), { from: 0, to: 0, tail: false });
  });
  test('Cover: 무늬는 같은 곡이면 같고, 곡이나 가수가 다르면 다르다', function () {
    var a = C._widths(s(1, 2), 12);
    assert.deepStrictEqual(C._widths(s(40, 70), 12), a);      // 음역은 무늬에 영향을 주지 않는다
    assert.notDeepStrictEqual(C._widths({ title: '좋니', artist: '다른 가수' }, 12), a);
    a.forEach(function (w) { assert.ok(w >= 0.12 && w <= 0.96, String(w)); });
  });
  test('Cover: 줄을 두 배로 잘게 나눠도 켜진 높이와 큰 굴곡이 같다', function () {
    assert.deepStrictEqual(C._lit(s(43, 70), 24), { from: 0, to: 18, tail: false });
    assert.deepStrictEqual(C._lit(s(null, 70), 24), { from: 9, to: 18, tail: true });
    var a = C._widths(s(1, 2), 12), b = C._widths(s(1, 2), 24);
    a.forEach(function (w, i) { assert.ok(Math.abs(w - b[i * 2]) <= 0.84 * 0.22 + 1e-9, i + ': ' + w + ' ' + b[i * 2]); });
  });
  test('Cover: 실제 곡의 표지가 거의 겹치지 않고, 그림 밖으로 나가지 않는다', function () {
    var vm = require('vm'), fs = require('fs'), path = require('path'), box = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/data/data.js'), 'utf8'), box);
    var seen = {}, songs = box.window.KARAOKE_DATA.songs, same = 0;
    songs.forEach(function (x) {
      var d = C._path(C._widths(x, C.ROWS), 0, C.ROWS - 1);
      assert.ok(d.indexOf('NaN') < 0 && d.indexOf('--') < 0, x.title);
      var name = x.title + '|' + x.artist;                    // 제목과 가수가 같은 곡(반주만 다른 판)은 같은 그림이 맞다
      if (seen[d] && seen[d] !== name) same++;
      seen[d] = name;
    });
    assert.strictEqual(same, 0);
  });
};
