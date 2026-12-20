/* 번호 크게 보기 (전역 Remote) + 부를 곡 목록의 순수 함수(_queue). 규칙은 docs/SPEC.md "부를 곡 목록".
   브라우저에서는 window.Remote, Node 에서는 module.exports(순수 함수만 시험). */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var DW = 10, DH = 18, GAP = 2.6;   // fx.js 의 LED 한 자리 크기와 같은 값

  // ---------- 순수 함수: 부를 곡 목록 [{tj, done}] (원래 목록은 고치지 않고 새 목록을 돌려준다) ----------
  function find(list, tj) {
    for (var i = 0; i < list.length; i++) if (list[i].tj === tj) return i;
    return -1;
  }
  function copy(list) { return list.map(function (e) { return { tj: e.tj, done: !!e.done }; }); }
  function normalize(a) {   // 저장된 값을 믿지 않고 걸러 낸다
    var out = [];
    if (!Array.isArray(a)) return out;
    a.forEach(function (e) {
      if (e && typeof e.tj === 'number' && isFinite(e.tj) && find(out, e.tj) < 0) out.push({ tj: e.tj, done: e.done === true });
    });
    return out;
  }
  function add(list, tj) {
    var r = copy(list);
    if (find(r, tj) < 0) r.push({ tj: tj, done: false });
    return r;
  }
  function remove(list, tj) {
    return copy(list).filter(function (e) { return e.tj !== tj; });
  }
  function move(list, tj, dir) {   // dir: -1 위로, +1 아래로. 맨 끝이면 그대로
    var r = copy(list), i = find(r, tj), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= r.length) return r;
    var t = r[i]; r[i] = r[j]; r[j] = t;
    return r;
  }
  function setDone(list, tj, done) {
    var r = copy(list), i = find(r, tj);
    if (i >= 0) r[i].done = !!done;
    return r;
  }
  function clearDone(list) {
    return copy(list).filter(function (e) { return !e.done; });
  }
  // from 다음 자리부터 한 바퀴 돌며 안 부른 곡의 자리. 없으면 -1. (from 자신은 맨 마지막에 본다)
  function nextIndex(list, from) {
    var n = list.length;
    if (!n) return -1;
    var start = typeof from === 'number' ? from : -1;
    for (var k = 1; k <= n; k++) {
      var i = (((start + k) % n) + n) % n;
      if (!list[i].done) return i;
    }
    return -1;
  }
  // 자릿수와 폭에 맞는 가장 큰 LED 숫자 높이(px). 높이 상한 maxH 도 넘지 않는다.
  function fitSize(digits, boxW, maxH) {
    var n = Math.max(1, digits | 0), total = n * DW + (n - 1) * GAP;
    var bySize = Math.floor(boxW * DH / total);
    var s = Math.min(bySize, Math.floor(maxH > 0 ? maxH : bySize));
    return Math.max(1, s);
  }

  var Remote = {
    open: function () {}, close: function () {}, isOpen: function () { return false; },
    _fitSize: fitSize,
    _queue: { normalize: normalize, add: add, remove: remove, move: move, setDone: setDone, clearDone: clearDone, nextIndex: nextIndex, indexOf: find }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Remote;
  if (!G || typeof document === 'undefined') return;
  G.Remote = Remote;

  // ---------- 화면 ----------
  var S = null;   // 열려 있는 화면(없으면 null)

  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function btn(cls, text, fn) {
    var b = h('button', 'rm-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function listen(target, type, fn, opt) {
    target.addEventListener(type, fn, opt);
    S.listeners.push([target, type, fn]);
  }

  function open(o) {
    o = o || {};
    var items = (o.items || []).map(function (it) {
      return { tj: it.tj, title: it.title || '', artist: it.artist || '', key: it.key || null, color: it.color || '#c9cbd6', done: !!it.done, down: it.down !== false, up: it.up !== false, mine: !!it.mine };
    });
    if (!items.length) return;
    close(true);
    var idx = Math.max(0, Math.min(items.length - 1, o.index | 0));
    var showNo = o.showNo !== false;   // 거짓이면 번호 대신 제목을 크게 보인다
    var root = h('div', 'rm' + (showNo ? '' : ' rm-nonum'));
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', showNo ? '번호 크게 보기' : '크게 보기');
    root.tabIndex = -1;
    S = {
      o: o, showNo: showNo, items: items, idx: idx, root: root, listeners: [], lock: null, finished: false,
      prevFocus: document.activeElement, prevOverflow: [document.documentElement.style.overflow, document.body.style.overflow],
      led: null, ledBox: null, els: {}
    };
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.appendChild(root);
    build();
    listen(document, 'keydown', function (e) {
      if (e.key === 'Escape' || e.keyCode === 27) close();
    });
    listen(window, 'resize', function () { if (S && !S.finished) { drawLed(false); drawArt(); } });
    listen(document, 'visibilitychange', function () { if (!document.hidden) requestLock(); });
    // 좌우로 쓸어 넘기기
    var sw = null;
    listen(root, 'touchstart', function (e) {
      sw = (e.touches.length === 1 && !(e.target.closest && e.target.closest('button'))) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    listen(root, 'touchend', function (e) {
      if (!sw || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y;
      sw = null;
      if (Math.abs(dx) >= 60 && Math.abs(dy) <= Math.abs(dx) / 2) go(dx < 0 ? 1 : -1);
    }, { passive: true });
    listen(root, 'touchcancel', function () { sw = null; }, { passive: true });
    requestLock();
    show(false);
    try { root.focus(); } catch (e) {}
  }

  function requestLock() {
    try {
      if (!S || document.hidden || S.lock || !navigator.wakeLock || !navigator.wakeLock.request) return;
      var s = S;
      navigator.wakeLock.request('screen').then(function (l) {
        if (S !== s) { try { l.release(); } catch (e) {} return; }
        s.lock = l;
        l.addEventListener('release', function () { if (s.lock === l) s.lock = null; });
      }, function () {});
    } catch (e) {}
  }

  function build() {
    var root = S.root, e = S.els;
    var top = h('div', 'rm-top');
    e.count = h('div', 'rm-count');
    top.appendChild(e.count);
    var x = btn('rm-x', '✕', function () { close(); });
    x.setAttribute('aria-label', '닫기');
    top.appendChild(x);
    e.main = h('div', 'rm-main');
    e.art = h('div', 'rm-art');
    e.tjrow = h('div', 'rm-tjrow');
    e.tjrow.appendChild(h('span', 'rm-tjlab', 'TJ'));
    e.ledBox = h('div', 'rm-led');
    e.tjrow.appendChild(e.ledBox);
    e.key = h('div', 'rm-key');
    e.key.setAttribute('aria-live', 'polite');
    if (S.o.onKey) {   // 부르면서 키를 고친다: [−] [안내 또는 지우기] [+]
      e.keyrow = h('div', 'rm-keyrow');
      e.down = btn('rm-kstep', '−', function () { stepKey(-1); });
      e.down.setAttribute('aria-label', '키 낮추기');
      e.up = btn('rm-kstep', '+', function () { stepKey(1); });
      e.up.setAttribute('aria-label', '키 높이기');
      e.khelp = h('div', 'rm-khelp', '키를 바꾸면 내 키로 기억해요');
      e.kclear = btn('rm-kclear', '내 키 지우기', function () { stepKey(0); });
      e.kfoot = h('div', 'rm-kfoot');
      e.kfoot.appendChild(e.khelp); e.kfoot.appendChild(e.kclear);
      e.keyrow.appendChild(e.down); e.keyrow.appendChild(e.key); e.keyrow.appendChild(e.up);
    }
    e.title = h('div', 'rm-title');
    e.artist = h('div', 'rm-artist');
    e.main.appendChild(S.showNo ? e.tjrow : e.art);
    e.main.appendChild(e.title); e.main.appendChild(e.artist);
    e.main.appendChild(e.keyrow || e.key);
    if (e.kfoot) e.main.appendChild(e.kfoot);
    e.fin = h('div', 'rm-fin');
    e.fin.appendChild(h('div', 'rm-finbig', '다 불렀어요'));
    e.fin.appendChild(h('div', 'rm-finsub', '오늘 부를 곡을 모두 불렀어요.'));
    e.fin.style.display = 'none';
    var bar = h('div', 'rm-bar');
    e.prev = btn('', '◀ 이전', function () { go(-1); });
    e.done = btn('primary', '', function () { markDone(); });
    e.close = btn('primary', '닫기', function () { close(); });
    e.close.style.display = 'none';
    bar.appendChild(e.prev); bar.appendChild(e.done); bar.appendChild(e.close);
    S.bar = bar;
    root.appendChild(top); root.appendChild(e.main); root.appendChild(e.fin); root.appendChild(bar);
    if (S.items.length < 2) e.prev.style.display = 'none';
  }

  // LED 번호를 지금 폭에 꽉 차게 다시 만든다. roll 이 true 면 굴린다.
  function drawLed(roll) {
    if (!S.showNo) return;
    var e = S.els, it = S.items[S.idx], text = String(it.tj);
    var box = e.tjrow.clientWidth - e.tjrow.firstChild.offsetWidth - 40;
    var maxH = Math.max(40, Math.floor((window.innerHeight || 640) * 0.22));
    var size = fitSize(text.length, box > 40 ? box : 200, maxH);
    var led = FX.led(text, { size: size, color: it.color });
    e.ledBox.textContent = '';
    e.ledBox.appendChild(led);
    S.led = led;
    if (roll) FX.roll(led, text);
  }

  // 곡의 표지를 크게. 낮은 화면(눕힌 휴대폰)에서는 자리가 없어 뺀다
  function drawArt() {
    var e = S.els, vh = window.innerHeight || 640;
    if (S.showNo || !S.o.art) return;
    e.art.textContent = '';
    if (vh >= 520) e.art.appendChild(S.o.art(S.items[S.idx].tj, Math.round(Math.min(280, (window.innerWidth || 360) * 0.66)), Math.round(Math.min(240, vh * 0.27))));
  }

  function show(roll) {
    var e = S.els, it = S.items[S.idx], n = S.items.length;
    S.finished = false;
    e.main.style.display = ''; e.fin.style.display = 'none';
    e.close.style.display = 'none'; e.done.style.display = '';
    e.prev.style.display = n < 2 ? 'none' : '';
    e.prev.disabled = S.idx === 0;
    e.count.textContent = n < 2 ? '' : (S.idx + 1) + ' / ' + n;
    showKey();
    e.title.textContent = it.title;
    e.artist.textContent = it.artist;
    e.main.classList.toggle('is-done', it.done);
    e.done.textContent = it.done ? '불렀어요 · 되돌리기' : (n < 2 ? '불렀어요' : '불렀어요 · 다음 ▶');
    drawLed(roll);
    drawArt();
  }

  function showKey() {
    var e = S.els, it = S.items[S.idx], k = it.key;
    e.key.textContent = '';
    e.key.className = 'rm-key ' + (k ? k.tone : 'none');
    if (k) {
      if (k.top) e.key.appendChild(h('small', 'rm-ktop', k.top));
      e.key.appendChild(h('b', k.main.length > 4 ? 'long' : '', k.main));
      if (k.sub) e.key.appendChild(h('small', 'rm-ksub', k.sub));
    }
    if (!e.keyrow) e.key.style.display = k ? '' : 'none';
    if (!e.keyrow) return;
    e.down.disabled = !it.down; e.up.disabled = !it.up;
    e.khelp.style.display = it.mine ? 'none' : '';
    e.kclear.style.display = it.mine ? '' : 'none';
  }
  // dir: -1 낮추기, +1 높이기, 0 내 키 지우기. 새 값은 onKey 가 정해 돌려준다
  function stepKey(dir) {
    if (!S || S.finished) return;
    var it = S.items[S.idx], r = S.o.onKey(it.tj, dir);
    if (!r || !S) return;
    it.key = r.key || null; it.down = r.down !== false; it.up = r.up !== false; it.mine = !!r.mine;
    if (G.FX && G.FX.vibrate) G.FX.vibrate(8);
    showKey();
  }

  function go(d) {
    if (!S || S.finished) return;
    var j = S.idx + d;
    if (j < 0 || j >= S.items.length) return;
    S.idx = j;
    show(true);
  }

  function markDone() {
    if (!S || S.finished) return;
    var it = S.items[S.idx], o = S.o;
    if (it.done) {   // 되돌리기
      it.done = false;
      if (o.onDone) o.onDone(it.tj, false);
      show(false);
      return;
    }
    it.done = true;
    if (o.onDone) o.onDone(it.tj, true);
    if (!S) return;   // onDone 안에서 닫았을 수 있다
    var nx = nextIndex(S.items, S.idx);
    if (nx < 0) { finish(); return; }
    S.idx = nx;
    show(true);
  }

  function finish() {
    var e = S.els;
    S.finished = true;
    e.main.style.display = 'none'; e.fin.style.display = '';
    e.prev.style.display = 'none'; e.done.style.display = 'none'; e.close.style.display = '';
    e.count.textContent = '';
    try { e.close.focus(); } catch (x) {}
  }

  function close(silent) {
    var s = S;
    if (!s) return;
    S = null;
    s.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2]); });
    if (s.lock) { try { s.lock.release(); } catch (e) {} s.lock = null; }
    if (s.root.parentNode) s.root.parentNode.removeChild(s.root);
    document.documentElement.style.overflow = s.prevOverflow[0];
    document.body.style.overflow = s.prevOverflow[1];
    try { if (!silent && s.prevFocus && s.prevFocus.focus && document.body.contains(s.prevFocus)) s.prevFocus.focus(); } catch (e2) {}
    if (!silent && s.o.onClose) s.o.onClose();
  }

  Remote.open = open;
  Remote.close = function () { close(); };
  Remote.isOpen = function () { return !!S; };
})();
