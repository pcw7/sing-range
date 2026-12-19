// PWA 시험: 서비스 워커의 자산 주소 뽑기, manifest, 아이콘, index.html 연결. tests/run.js 가 불러 간다.
var fs = require('fs');
var path = require('path');
var SITE = path.join(__dirname, '..', 'site');

module.exports = function (test, assert) {
  var sw = require('../site/sw.js');
  var html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');

  test('PWA: assetUrls 도장 붙은 · 없는 · 바깥 · 중복 · manifest · 아이콘', function () {
    var h = '<link rel="manifest" href="manifest.webmanifest">' +
      '<link rel="icon" href="icons/icon-192.png">' +
      '<link rel="stylesheet" href="css/app.css?v=0dd087d8">' +
      '<script src="js/a.js?v=1234abcd"></script><script src="js/b.js"></script>' +
      '<script src="js/a.js?v=1234abcd"></script>' +
      '<script src="https://cdn.example.com/x.js"></script><script src="//x.com/js/y.js"></script>' +
      '<a href="#top">위</a><link href="other/z.css">';
    assert.deepStrictEqual(sw.assetUrls(h), ['manifest.webmanifest', 'icons/icon-192.png', 'css/app.css?v=0dd087d8', 'js/a.js?v=1234abcd', 'js/b.js']);
    assert.deepStrictEqual(sw.assetUrls(''), []);
    assert.deepStrictEqual(sw.assetUrls(null), []);
  });

  test('PWA: 실제 index.html 의 자산이 모두 있는 파일', function () {
    var urls = sw.assetUrls(html);
    assert.ok(urls.length >= 12, '자산 수 ' + urls.length);
    assert.ok(urls.indexOf('manifest.webmanifest') >= 0);
    urls.forEach(function (u) {
      var f = path.join(SITE, u.split('?')[0]);
      // js/remote.js 처럼 다른 갈래가 만드는 파일도 여기서 잡힌다.
      assert.ok(fs.existsSync(f), '없는 파일 ' + u);
    });
  });

  test('PWA: manifest 가 JSON 이고 아이콘 파일이 실제로 있다', function () {
    var m = JSON.parse(fs.readFileSync(path.join(SITE, 'manifest.webmanifest'), 'utf8'));
    assert.strictEqual(m.name, '음역 노래방');
    assert.strictEqual(m.start_url, './');
    assert.strictEqual(m.scope, './');
    assert.strictEqual(m.display, 'standalone');
    assert.ok(m.icons.some(function (i) { return i.sizes === '192x192'; }));
    assert.ok(m.icons.some(function (i) { return i.sizes === '512x512' && i.purpose === 'maskable'; }));
    m.icons.forEach(function (i) {
      var f = path.join(SITE, i.src);
      assert.ok(fs.existsSync(f), '없는 아이콘 ' + i.src);
      var b = fs.readFileSync(f);
      assert.strictEqual(b.slice(1, 4).toString(), 'PNG');
      var side = parseInt(i.sizes, 10);
      assert.strictEqual(b.readUInt32BE(16), side);   // PNG 폭
      assert.strictEqual(b.readUInt32BE(20), side);   // PNG 높이
    });
    var apple = fs.readFileSync(path.join(SITE, 'icons', 'apple-touch-icon.png'));
    assert.strictEqual(apple.readUInt32BE(16), 180);
  });

  test('PWA: index.html 의 manifest · 아이콘 · 메타 · 스크립트 순서', function () {
    assert.ok(/<link rel="manifest" href="manifest\.webmanifest">/.test(html));
    assert.ok(/<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/.test(html));
    assert.ok(/<link rel="icon" href="icons\/icon-192\.png">/.test(html));
    assert.ok(/name="apple-mobile-web-app-capable"/.test(html));
    assert.ok(/name="apple-mobile-web-app-status-bar-style" content="black-translucent"/.test(html));
    assert.ok(/name="apple-mobile-web-app-title"/.test(html));
    assert.ok(/name="mobile-web-app-capable"/.test(html));
    var order = ['js/stage.js', 'js/remote.js', 'js/pwa.js', 'js/app.js'].map(function (s) { return html.indexOf('src="' + s); });
    order.forEach(function (i) { assert.ok(i >= 0, '스크립트 빠짐'); });
    assert.ok(order[0] < order[1] && order[1] < order[2] && order[2] < order[3], '스크립트 순서');
  });

  test('PWA: pwa.js 는 Node 에서 불러도 죽지 않고 API 가 있다', function () {
    var p = require('../site/js/pwa.js');
    assert.strictEqual(p.canInstall(), false);
    assert.strictEqual(p.isStandalone(), false);
    assert.strictEqual(p.isIOS(), false);
    p.onChange(function () {});
    assert.strictEqual(typeof p.install, 'function');
  });

  // ---- 서비스 워커를 가짜 환경에서 실제로 돌려 본다 (설치 → 새 판 반영 → 오프라인) ----
  // 진짜 브라우저처럼 캐시 열기가 다음 차례(매크로 태스크)에 끝나게 해서, 응답 본문을 이미 읽어 간 뒤의 동작까지 본다.
  // 전역(self · caches · fetch)을 잠깐 바꾸므로 이 시험은 파일의 맨 끝에 둔다.
  function runSw(files) {
    var ORIGIN = 'https://example.test', SCOPE = ORIGIN + '/app/';
    var store = new Map(), handlers = {}, online = true;
    function keyOf(k) { return typeof k === 'string' ? k : k.url; }
    var cache = {
      match: function (k) { var r = store.get(keyOf(k)); return Promise.resolve(r ? r.clone() : undefined); },
      put: function (k, r) { store.set(keyOf(k), r); return Promise.resolve(); },
      keys: function () { return Promise.resolve(Array.from(store.keys()).map(function (u) { return { url: u }; })); },
      delete: function (k) { return Promise.resolve(store.delete(keyOf(k))); }
    };
    var saved = { self: global.self, caches: global.caches, fetch: global.fetch };
    global.caches = {
      open: function () { return new Promise(function (res) { setTimeout(function () { res(cache); }, 0); }); },
      match: function (k) { return cache.match(k); },
      keys: function () { return Promise.resolve(['singrange-v1']); },
      delete: function () { return Promise.resolve(true); }
    };
    global.fetch = function (input) {
      if (!online) return Promise.reject(new TypeError('offline'));
      var rel = keyOf(input).replace(SCOPE, '');
      if (!(rel in files)) return Promise.resolve(new Response('없음', { status: 404 }));
      return Promise.resolve(new Response(files[rel], { status: 200 }));
    };
    global.self = {
      registration: { scope: SCOPE }, location: { origin: ORIGIN },
      addEventListener: function (n, f) { handlers[n] = f; },
      skipWaiting: function () {}, clients: { claim: function () { return Promise.resolve(); } }
    };
    var file = require.resolve('../site/sw.js');
    delete require.cache[file];
    require(file);
    function fire(name, req) {
      var waits = [], answer = null;
      handlers[name]({ request: req, waitUntil: function (p) { waits.push(p); }, respondWith: function (p) { answer = Promise.resolve(p); } });
      return { answer: answer, settle: function () { return Promise.all(waits); } };
    }
    return {
      SCOPE: SCOPE, store: store, fire: fire,
      setOnline: function (v) { online = v; },
      get: function (rel, mode) { return fire('fetch', { method: 'GET', mode: mode || 'no-cors', url: SCOPE + rel }); },
      restore: function () { global.self = saved.self; global.caches = saved.caches; global.fetch = saved.fetch; delete require.cache[file]; }
    };
  }
  function page(v) { return '<link rel="stylesheet" href="css/app.css?v=' + v + '"><link rel="manifest" href="manifest.webmanifest"><script src="js/app.js?v=' + v + '"></script>'; }

  test('sw: 설치 → 새 판 반영(옛 파일 정리) → 오프라인에서 새 판 → 자산 404 면 옛 한 벌 유지', async function () {
    var files = { '': page('aaa'), 'css/app.css?v=aaa': 'css-a', 'js/app.js?v=aaa': 'js-a', 'manifest.webmanifest': '{}' };
    var sw = runSw(files);
    try {
      await sw.fire('install', null).settle();
      assert.ok(sw.store.has(sw.SCOPE), '설치 때 첫 화면을 저장');
      assert.ok(sw.store.has(sw.SCOPE + 'js/app.js?v=aaa'), '설치 때 자산을 저장');

      // 새 판 배포: 도장이 바뀐다
      delete files['css/app.css?v=aaa']; delete files['js/app.js?v=aaa'];
      files[''] = page('bbb'); files['css/app.css?v=bbb'] = 'css-b'; files['js/app.js?v=bbb'] = 'js-b';
      var ev = sw.get('', 'navigate');
      var body = await (await ev.answer).text();           // 브라우저가 응답 본문을 먼저 읽어 간다
      assert.ok(body.indexOf('v=bbb') > 0, '한 번의 이동으로 새 화면');
      await ev.settle();
      assert.ok((await sw.store.get(sw.SCOPE).clone().text()).indexOf('v=bbb') > 0, '저장된 첫 화면도 새 판');
      assert.ok(sw.store.has(sw.SCOPE + 'js/app.js?v=bbb') && sw.store.has(sw.SCOPE + 'css/app.css?v=bbb'), '새 파일 저장');
      assert.ok(!sw.store.has(sw.SCOPE + 'js/app.js?v=aaa') && !sw.store.has(sw.SCOPE + 'css/app.css?v=aaa'), '옛 파일 정리');

      // 자산 하나가 404 인 판: 화면은 새 것을 주되, 저장된 한 벌은 옛 것(bbb) 그대로
      files[''] = page('ccc'); files['css/app.css?v=ccc'] = 'css-c';   // js/app.js?v=ccc 없음
      var ev2 = sw.get('', 'navigate');
      assert.ok((await (await ev2.answer).text()).indexOf('v=ccc') > 0);
      await ev2.settle();
      assert.ok((await sw.store.get(sw.SCOPE).clone().text()).indexOf('v=bbb') > 0, '불완전한 판은 저장된 첫 화면을 바꾸지 않는다');
      assert.ok(sw.store.has(sw.SCOPE + 'js/app.js?v=bbb'), '옛 한 벌이 남아 있다');

      // 오프라인
      sw.setOnline(false);
      assert.ok((await (await sw.get('', 'navigate').answer).text()).indexOf('v=bbb') > 0, '오프라인에서 저장된 판');
      assert.strictEqual(await (await sw.get('js/app.js?v=bbb').answer).text(), 'js-b', '도장 붙은 파일은 캐시에서');
      assert.strictEqual(await (await sw.get('manifest.webmanifest').answer).text(), '{}', '도장 없는 파일은 오프라인이면 캐시에서');

      // 앱 화면이 아닌 주소 · 다른 방식의 요청은 건드리지 않는다
      assert.strictEqual(sw.get('data/data.js', 'navigate').answer, null, '다른 파일을 주소창으로 연 것은 넘긴다');
      assert.strictEqual(sw.fire('fetch', { method: 'POST', mode: 'cors', url: sw.SCOPE + 'x' }).answer, null, 'GET 이 아니면 넘긴다');
      assert.strictEqual(sw.fire('fetch', { method: 'GET', mode: 'cors', url: 'https://other.test/a.js?v=1' }).answer, null, '다른 출처는 넘긴다');
    } finally { sw.restore(); }
  });

  test('PWA: 옛 주소(/singrange/)에 남은 워커와 캐시 항목만 치운다', async function () {
    var pwa = require('../site/js/pwa.js');
    var gone = [], deleted = [], opened = [];
    function reg(scope) { return { scope: scope, unregister: function () { gone.push(scope); return Promise.resolve(true); } }; }
    var sw = { getRegistrations: function () {
      return Promise.resolve([reg('https://x.github.io/singrange/'), reg('https://x.github.io/sing-range/'),
        reg('https://x.github.io/singrange/sub/'), reg('https://x.github.io/other/')]);
    } };
    var entries = ['https://x.github.io/singrange/', 'https://x.github.io/singrange/js/app.js?v=1', 'https://x.github.io/sing-range/js/app.js?v=1'];
    var cache = {
      keys: function () { return Promise.resolve(entries.map(function (u) { return { url: u }; })); },
      delete: function (q) { deleted.push(q.url); return Promise.resolve(true); }
    };
    var caches = {
      keys: function () { return Promise.resolve(['singrange-v1', 'other-v1']); },
      open: function (k) { opened.push(k); return Promise.resolve(cache); }
    };
    await pwa.dropOldHome(sw, { pathname: '/sing-range/' }, caches);
    assert.deepStrictEqual(gone, ['https://x.github.io/singrange/'], '범위가 정확히 옛 주소인 워커만');
    assert.deepStrictEqual(opened, ['singrange-v1'], '이 앱의 캐시만 연다');
    assert.deepStrictEqual(deleted, entries.slice(0, 2), '옛 경로의 항목만 지운다');
    gone = []; deleted = [];
    await pwa.dropOldHome(sw, { pathname: '/singrange/' }, caches);      // 옛 주소에서 열렸으면 아무것도 하지 않는다
    assert.deepStrictEqual([gone, deleted], [[], []]);
    await pwa.dropOldHome(null, null, null);                             // 없는 환경에서도 조용히
    await pwa.dropOldHome({ getRegistrations: function () { return Promise.reject(new Error('x')); } }, { pathname: '/a/' }, null);
  });
};
