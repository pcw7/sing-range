// 노래방 회사 곡 검색 주소(site/js/find.js)의 시험. tests/run.js 에서 불러 쓴다: require('./find_tests.js')(test, assert)
module.exports = function (test, assert) {
  var F = require('../site/js/find.js');

  test('Find: 검색어 — 괄호 설명 · 공백 · 끝의 부호를 뗀다', function () {
    [['너의 모든 순간(별에서온그대OST)', '너의모든순간'], ['사랑참...', '사랑참'], ['죽일 놈(Guilty)', '죽일놈'],
      ['0+0', '0+0'], ['[Live] 거리에서', '거리에서'], ['(아이들)', '(아이들)'], ['...', '...'], ['', ''], [null, '']].forEach(function (p) {
      assert.strictEqual(F.query(p[0]), p[1]);
    });
  });
  test('Find: 주소 — 특수 문자가 주소를 깨지 않는다', function () {
    assert.strictEqual(F.kyUrl('좋니'), 'https://kysing.kr/search/?category=2&keyword=%EC%A2%8B%EB%8B%88');
    assert.strictEqual(new URL(F.kyUrl('A&B=C#D 100%')).searchParams.get('keyword'), 'A&B=C#D100%');
    assert.strictEqual(new URL(F.tjUrl(49818)).searchParams.get('searchTxt'), '49818');
  });
  test('Find: 실제 자료의 모든 곡에 검색어가 있다', function () {
    var win = {};
    require('vm').runInNewContext(require('fs').readFileSync(require('path').join(__dirname, '../site/data/data.js'), 'utf8'), { window: win });
    win.KARAOKE_DATA.songs.forEach(function (s) {
      var q = F.query(s.title);
      assert.ok(q.length > 0, s.tj + ' ' + s.title);
      assert.strictEqual(new URL(F.kyUrl(s.title)).searchParams.get('keyword'), q);
    });
  });
};
