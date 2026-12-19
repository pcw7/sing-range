/* 서비스 워커: 오프라인에서도 열리게 한다. 규칙은 README "홈 화면에 추가 · 오프라인".
   - 페이지 이동: 네트워크 먼저(no-store). 성공하면 캐시에 넣고, 그 HTML 이 가리키는 자산을 모두 캐시에 넣은 뒤에야 옛 파일을 지운다. 실패하면 캐시.
   - ?v= 가 붙은 같은 출처 파일: 캐시 먼저(내용이 바뀌면 주소가 바뀐다).
   - ?v= 가 없는 같은 출처 파일(아이콘 · manifest): 네트워크 먼저, 실패하면 캐시.
   - 범위 밖 · 다른 출처 · GET 이 아닌 요청은 건드리지 않는다. */
var CACHE = 'singrange-v1';

// HTML 에서 캐시할 자산 주소(상대 경로, 도장 포함)를 순서대로 뽑는다. 순수 함수.
function assetUrls(html) {
  var re = /(?:src|href)="((?:(?:css|js|data|icons)\/[^"#]+)|manifest\.webmanifest)"/g;
  var out = [], seen = {}, m;
  while ((m = re.exec(String(html || ''))) !== null) {
    if (!seen[m[1]]) { seen[m[1]] = true; out.push(m[1]); }
  }
  return out;
}

if (typeof self !== 'undefined' && self.registration && typeof self.addEventListener === 'function') {
  (function () {
    var SCOPE = self.registration.scope;   // 예: https://계정.github.io/sing-range/

    function abs(rel) { return new URL(rel, SCOPE).href; }
    function okOnly(res) { if (!res || !res.ok) throw new Error('응답 ' + (res && res.status)); return res; }

    // 받은 HTML 을 캐시에 넣고, 자산을 모두 채운 뒤에만 옛 파일을 지운다.
    function precache(cache, htmlRes) {
      var copy = htmlRes.clone();
      return htmlRes.text().then(function (html) {
        var urls = assetUrls(html).map(abs);
        return Promise.all(urls.map(function (u) {
          return cache.match(u).then(function (hit) {
            if (hit) return;
            return fetch(u, { cache: u.indexOf('?v=') > 0 ? 'default' : 'no-store' }).then(okOnly).then(function (r) { return cache.put(u, r); });
          });
        })).then(function () {
          // 모두 성공했을 때만: 새 HTML 을 올리고 옛 파일을 지운다.
          return cache.put(SCOPE, copy).then(function () {
            var keep = {}; keep[SCOPE] = true;
            urls.forEach(function (u) { keep[u] = true; });
            return cache.keys().then(function (keys) {
              return Promise.all(keys.filter(function (k) { return !keep[k.url]; }).map(function (k) { return cache.delete(k); }));
            });
          });
        });
      });
    }

    function refresh() {
      return fetch(SCOPE, { cache: 'no-store' }).then(okOnly).then(function (res) {
        return caches.open(CACHE).then(function (cache) { return precache(cache, res); });
      });
    }

    self.addEventListener('install', function (e) {
      self.skipWaiting();
      e.waitUntil(refresh().catch(function () {}));   // 첫 방문에서도 오프라인 한 벌을 만든다. 실패해도 설치는 된다.
    });

    self.addEventListener('activate', function (e) {
      e.waitUntil(caches.keys().then(function (names) {
        return Promise.all(names.filter(function (n) { return n !== CACHE; }).map(function (n) { return caches.delete(n); }));
      }).then(function () { return self.clients.claim(); }));
    });

    self.addEventListener('fetch', function (e) {
      var req = e.request, url;
      if (req.method !== 'GET') return;
      url = new URL(req.url);
      if (url.origin !== self.location.origin || url.href.indexOf(SCOPE) !== 0) return;
      if (url.href === abs('sw.js')) return;

      if (req.mode === 'navigate') {
        // 앱 화면(범위의 뿌리 · index.html)만 다룬다. 다른 파일을 주소창으로 연 경우까지 '앱의 HTML' 로 캐시에 넣으면 오프라인 한 벌이 망가진다.
        var root = new URL(SCOPE).pathname;
        if (url.pathname !== root && url.pathname !== root + 'index.html') return;
        e.respondWith(fetch(req, { cache: 'no-store' }).then(okOnly).then(function (res) {
          var copy = res.clone();   // 응답을 넘기기 전에 바로 복사한다(넘긴 뒤에는 본문이 잠겨 복사할 수 없다)
          e.waitUntil(caches.open(CACHE).then(function (cache) { return precache(cache, copy); }).catch(function () {}));
          return res;
        }).catch(function () {
          return caches.match(SCOPE).then(function (hit) { return hit || Response.error(); });
        }));
        return;
      }

      if (url.search.indexOf('v=') >= 0) {   // 도장 붙은 파일: 캐시 먼저
        e.respondWith(caches.match(req).then(function (hit) {
          if (hit) return hit;
          return fetch(req).then(function (res) {
            if (res.ok) { var c = res.clone(); caches.open(CACHE).then(function (cache) { cache.put(req, c); }); }
            return res;
          });
        }));
        return;
      }

      e.respondWith(fetch(req, { cache: 'no-store' }).then(function (res) {   // 그 밖의 같은 출처 파일: 네트워크 먼저
        if (res.ok) { var c = res.clone(); caches.open(CACHE).then(function (cache) { cache.put(req, c); }); }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) { return hit || Response.error(); });
      }));
    });
  })();
}

if (typeof module !== 'undefined') module.exports = { assetUrls: assetUrls };
