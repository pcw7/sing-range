/* 홈 화면에 추가 · 서비스 워커 등록 (전역 PWA). 브라우저에서는 window.PWA, Node 에서는 module.exports. */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var deferred = null, listeners = [];

  function canInstall() { return !!deferred; }
  function notify() { listeners.slice().forEach(function (fn) { try { fn(canInstall()); } catch (e) {} }); }
  function onChange(fn) { if (typeof fn === 'function') listeners.push(fn); }
  function isStandalone() {
    if (!G) return false;
    try { if (G.matchMedia && G.matchMedia('(display-mode: standalone)').matches) return true; } catch (e) {}
    return !!(G.navigator && G.navigator.standalone);
  }
  function isIOS() {
    if (!G || !G.navigator) return false;
    var ua = G.navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (G.navigator.platform === 'MacIntel' && G.navigator.maxTouchPoints > 1);
  }
  function install() {
    if (!deferred) return Promise.resolve(false);
    var p = deferred;
    deferred = null;
    notify();
    try {
      p.prompt();
      return Promise.resolve(p.userChoice).then(function (c) { return !!(c && c.outcome === 'accepted'); }, function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }

  // 저장소 이름을 바꾸기 전의 주소(…/singrange/)에 남은 서비스 워커와 그 캐시 항목을 치운다(2026-12 에 sing-range 로 바꿨다).
  // 그대로 두면 옛 주소가 캐시의 옛 판으로 계속 열려, 자료가 갱신되지 않는 것을 알아채기 어렵다.
  // 같은 출처(계정.github.io)를 쓰는 다른 프로젝트의 것은 건드리지 않는다 — 범위가 정확히 옛 주소인 워커와 그 경로 아래의 캐시 항목만.
  var OLD_HOME = '/singrange/';
  function pathOf(u) { try { return new URL(u).pathname; } catch (e) { return ''; } }
  function dropOldHome(sw, loc, caches) {
    var jobs = [];
    try {
      if (!loc || String(loc.pathname).indexOf(OLD_HOME) === 0) return Promise.resolve();
      if (sw && sw.getRegistrations) {
        jobs.push(sw.getRegistrations().then(function (rs) {
          return Promise.all(rs.filter(function (r) { return pathOf(r.scope) === OLD_HOME; }).map(function (r) { return r.unregister(); }));
        }));
      }
      if (caches && caches.keys) {
        jobs.push(caches.keys().then(function (ks) {
          return Promise.all(ks.filter(function (k) { return k.indexOf('singrange-') === 0; }).map(function (k) {
            return caches.open(k).then(function (c) {
              return c.keys().then(function (qs) {
                return Promise.all(qs.filter(function (q) { return pathOf(q.url).indexOf(OLD_HOME) === 0; }).map(function (q) { return c.delete(q); }));
              });
            });
          }));
        }));
      }
    } catch (e) {}
    return Promise.all(jobs).then(function () {}, function () {});
  }

  if (G && G.addEventListener) {
    G.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; notify(); });
    G.addEventListener('appinstalled', function () { deferred = null; notify(); });
    // 서비스 워커는 https 에서만 켠다. 개발용 주소(localhost · 127.0.0.1)에서는 고친 파일 대신 캐시의 옛 파일이 보이면 안 되므로
    // 꺼 두고(이미 등록된 것이 있으면 푼다), 시험할 때만 localStorage 'karaoke.sw.dev' = '1' 로 켠다.
    var loc = G.location, sw = G.navigator && G.navigator.serviceWorker;
    var local = loc && (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1');
    var devOn = false;
    try { devOn = local && G.localStorage.getItem('karaoke.sw.dev') === '1'; } catch (e) {}
    if (sw && loc && ((loc.protocol === 'https:' && !local) || devOn)) {
      G.addEventListener('load', function () {
        try { sw.register('./sw.js').catch(function () {}); } catch (e) {}
        dropOldHome(sw, loc, G.caches);
      });
    } else if (sw && local && sw.getRegistrations) {
      try {
        var mine = new URL('./sw.js', loc.href).href;   // 이 앱의 워커만 푼다(같은 주소를 쓰는 다른 프로젝트의 것은 두고)
        sw.getRegistrations().then(function (rs) {
          rs.forEach(function (r) { var w = r.active || r.waiting || r.installing; if (w && w.scriptURL === mine) r.unregister(); });
        }).catch(function () {});
        if (G.caches && G.caches.keys) G.caches.keys().then(function (ks) { ks.forEach(function (k) { if (k.indexOf('singrange-') === 0) G.caches.delete(k); }); }).catch(function () {});
      } catch (e) {}
    }
  }

  var api = { canInstall: canInstall, install: install, isStandalone: isStandalone, isIOS: isIOS, onChange: onChange, dropOldHome: dropOldHome };
  if (G) G.PWA = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
