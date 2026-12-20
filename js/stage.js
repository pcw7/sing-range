/* 측정 무대 (전역 Stage). 마이크로 음역을 재는 전체 화면 + 결과 공개. 규칙은 docs/DESIGN.md "측정 무대".
   브라우저에서는 window.Stage, Node 에서는 module.exports(순수 함수만 시험). */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var LO = 36, HI = 84;
  var NS = 'http://www.w3.org/2000/svg';
  var TWO_PI = 6.2832;

  // ---------- 순수 함수 (문서 객체 없이 시험) ----------
  function spanText(low, high) {
    var d = Math.max(0, Math.round(high - low)), o = Math.floor(d / 12), r = d % 12;
    if (o === 0) return r + '반음';
    if (r === 0) return o + '옥타브';
    return o + '옥타브 ' + r + '반음';
  }
  // 묶음마다 구슬 하나 = per 곡. 색은 최고음을 정렬해 고르게 뽑는다.
  function beadPlan(groups, cap) {
    groups = groups || {};
    cap = cap > 0 ? cap : 90;
    var keys = ['ok', 'shift', 'challenge'], mx = 0, i, k;
    for (i = 0; i < keys.length; i++) mx = Math.max(mx, (groups[keys[i]] || []).length);
    var per = Math.max(1, Math.ceil(mx / cap)), beads = {};
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      var src = (groups[k] || []).slice().sort(function (a, b) { return a - b; });
      var n = Math.ceil(src.length / per), out = [];
      for (var j = 0; j < n; j++) out.push(src[n === 1 ? Math.floor(src.length / 2) : Math.round(j * (src.length - 1) / (n - 1))]);
      beads[k] = out;
    }
    return { per: per, beads: beads };
  }
  // 통 안에서 구슬(지름 d) n 개가 쌓일 자리. x = 통 왼쪽에서 중심까지, y = 통 바닥에서 중심까지(위로). 육각 배치.
  function slots(n, binW, d) {
    var out = [], rowH = d * 0.8660254;
    var cols = Math.max(1, Math.floor((binW - d / 2) / d));
    var shift = Math.max(0, (binW - (cols * d + d / 2)) / 2);
    for (var r = 0; out.length < n; r++) {
      for (var c = 0; c < cols && out.length < n; c++) {
        out.push({ x: shift + d / 2 + c * d + (r % 2 ? d / 2 : 0), y: d / 2 + r * rowH });
      }
    }
    return out;
  }

  // 가장 많이 든 통이 통 높이의 fill(기본 72%)쯤 차도록 고른 구슬 지름. 통 셋이 같은 크기를 써야 양이 비교된다.
  function beadSize(maxN, binW, binH, fill) {
    var lim = binH * (fill || 0.72);
    for (var d = 18; d > 7; d--) {
      var cols = Math.max(1, Math.floor((binW - d / 2) / d));
      var rows = Math.ceil(Math.max(1, maxN) / cols);
      if (d + (rows - 1) * d * 0.8660254 <= lim) return d;
    }
    return 7;
  }
  var Stage = { open: noop, reveal: noop, close: noop, isOpen: function () { return false; }, _spanText: spanText, _beadPlan: beadPlan, _slots: slots, _beadSize: beadSize };
  function noop() {}
  if (typeof module !== 'undefined' && module.exports) module.exports = Stage;
  if (!G || typeof document === 'undefined') return;
  G.Stage = Stage;

  // ---------- 작은 도구 ----------
  var S = null;   // 열려 있는 무대(없으면 null)

  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function svgEl(tag, attrs) {
    var el = document.createElementNS(NS, tag);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }
  function btn(cls, text, fn) {
    var b = h('button', 'stg-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  }
  function listen(target, type, fn) { target.addEventListener(type, fn); S.listeners.push([target, type, fn]); }
  function later(fn, ms) {
    var t = G.setTimeout(function () { var i = S && S.timers.indexOf(t); if (i >= 0) S.timers.splice(i, 1); fn(); }, ms);
    S.timers.push(t);
    return t;
  }
  function dpr() { return Math.min(G.devicePixelRatio || 1, 2); }
  // 캔버스를 CSS 크기에 맞춘다. 바뀌었으면 true.
  function fit(cv) {
    var d = dpr(), w = cv.clientWidth, hh = cv.clientHeight;
    if (!w || !hh) return false;
    var pw = Math.round(w * d), ph = Math.round(hh * d);
    if (cv.width === pw && cv.height === ph && cv._d === d) return false;
    cv.width = pw; cv.height = ph; cv._d = d;
    return true;
  }
  function ctxOf(cv) { var c = cv.getContext('2d'); c.setTransform(cv._d || 1, 0, 0, cv._d || 1, 0, 0); return c; }
  function rr(c, x, y, w, hh, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arc(x + w - r, y + r, r, -1.5708, 0);
    c.lineTo(x + w, y + hh - r); c.arc(x + w - r, y + hh - r, r, 0, 1.5708);
    c.lineTo(x + r, y + hh); c.arc(x + r, y + hh - r, r, 1.5708, 3.1416);
    c.lineTo(x, y + r); c.arc(x + r, y + r, r, 3.1416, 4.7124); c.closePath();
  }
  function pitchGradient(c, x0, y0, x1, y1) {
    var g = c.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i <= 8; i++) g.addColorStop(i / 8, FX.pitchColor(HI - (HI - LO) * i / 8));
    return g;
  }
  function stepText(n) { return n === 1 ? '① 가장 낮은 음' : '② 가장 높은 음'; }

  // ---------- 열기 · 닫기 ----------
  function begin(opts) {
    close(true);
    var root = h('div', 'stg');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '음역 재기');
    root.tabIndex = -1;
    var tunnel = h('canvas', 'stg-tunnel');
    tunnel.setAttribute('aria-hidden', 'true');
    root.appendChild(tunnel);
    S = {
      opts: opts, root: root, tunnel: tunnel, body: null, listeners: [], timers: [], raf: 0, last: 0,
      fx: FX.enabled(), phase: '', m: null, res: null, stars: null, tw: 0, th: 0,
      prevFocus: document.activeElement, prevOverflow: [document.documentElement.style.overflow, document.body.style.overflow]
    };
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.appendChild(root);
    listen(document, 'keydown', function (e) { if (e.key === 'Escape' || e.keyCode === 27) cancel(); });
    listen(document, 'visibilitychange', function () { if (document.hidden && S && S.phase === 'measure') cancel(); });
    makeStars();
    return S;
  }
  function close(silent) {
    var s = S;
    if (!s) return;
    S = null;
    if (s.raf) G.cancelAnimationFrame(s.raf);
    s.timers.forEach(function (t) { G.clearTimeout(t); });
    s.listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2]); });
    if (s.m && s.m.source) { try { s.m.source.stop(); } catch (e) {} }
    if (G.Sound && G.Sound.stop && s.m && s.m.played) { try { G.Sound.stop(); } catch (e2) {} }
    if (s.root.parentNode) s.root.parentNode.removeChild(s.root);
    document.documentElement.style.overflow = s.prevOverflow[0];
    document.body.style.overflow = s.prevOverflow[1];
    try { if (!silent && s.prevFocus && s.prevFocus.focus && document.body.contains(s.prevFocus)) s.prevFocus.focus(); } catch (e3) {}
  }
  function cancel() {
    if (!S) return;
    var cb = S.opts.onCancel;
    close();
    if (cb) cb();
  }

  // ---------- 별빛 터널 ----------
  function makeStars() {
    var a = [];
    for (var i = 0; i < 140; i++) a.push({ a: Math.random() * TWO_PI, r: Math.random(), s: 0.6 + Math.random() });
    S.stars = a;
  }
  function tunnelSize() {
    var cv = S.tunnel, changed = fit(cv);
    if (changed) { S.tw = cv.clientWidth; S.th = cv.clientHeight; }
    return changed;
  }
  function drawStatic() {   // 효과 없음: 멈춘 별 한 장
    var cv = S.tunnel;
    if (!cv.clientWidth) return;
    fit(cv); S.tw = cv.clientWidth; S.th = cv.clientHeight;
    var c = ctxOf(cv), mx = S.tw / 2, my = S.th * 0.46, R = Math.sqrt(mx * mx + my * my) * 1.05;
    c.clearRect(0, 0, S.tw, S.th);
    c.fillStyle = 'rgba(190,196,235,.5)';
    for (var i = 0; i < S.stars.length; i += 2) {
      var st = S.stars[i], r = 0.08 + st.r * 0.92;
      c.fillRect(mx + Math.cos(st.a) * r * R, my + Math.sin(st.a) * r * R, 1.4 * st.s, 1.4 * st.s);
    }
  }
  function drawTunnel(dt) {
    var m = S.m, cv = S.tunnel;
    if (tunnelSize() && !S.fx) drawStatic();
    if (!S.fx || !S.tw) return;
    var c = ctxOf(cv), W = S.tw, H = S.th, mx = W / 2, my = H * 0.46, R = Math.sqrt(mx * mx + my * my) * 1.05;
    var target = m.voiced ? 0.7 + Math.max(0, Math.min(1, (m.gm - LO) / (HI - LO))) * 3.3 : 0.2;
    m.sp += (target - m.sp) * Math.min(1, dt * 4);
    c.clearRect(0, 0, W, H);
    c.strokeStyle = m.color; c.lineCap = 'round';
    var base = m.voiced ? 0.9 : 0.35;
    for (var i = 0; i < S.stars.length; i++) {
      var st = S.stars[i], step = (st.r + 0.04) * m.sp * dt;
      st.r += step;
      if (st.r > 1) { st.r = 0.02 + Math.random() * 0.1; st.a = Math.random() * TWO_PI; continue; }
      var tail = Math.max(0, st.r - (st.r + 0.04) * m.sp * 0.07), ca = Math.cos(st.a), sa = Math.sin(st.a);
      c.globalAlpha = base * Math.min(1, st.r * 4);
      c.lineWidth = (0.6 + st.r * 1.8) * st.s;
      c.beginPath();
      c.moveTo(mx + ca * tail * R, my + sa * tail * R);
      c.lineTo(mx + ca * st.r * R, my + sa * st.r * R);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  // ---------- 화면 1: 재는 단계 ----------
  function startMeasure() {
    var o = S.opts;
    S.phase = 'measure';
    if (S.body && S.body.parentNode) S.body.parentNode.removeChild(S.body);
    var src = o.source || G.Pitch;
    var m = S.m = {
      step: 1, best: null, low: null, source: src, tracker: null, r: null, frameT: 0, muteUntil: 0, played: false,
      waiting: true, error: false, voiced: false, gm: 60, lv: 0, sp: 0.2, color: FX.pitchColor(60), tc: 60,
      lastNote: '', lastSci: '', popTimer: 0, W: 0, H: 0, grad: null, shownProg: -1
    };
    buildMeasure();
    S.root.setAttribute('data-step', '1');
    drawStaticIfNeeded();
    if (!G.Pitch || !G.Pitch.createTracker || !src || !src.start) { fail(); return; }
    m.tracker = G.Pitch.createTracker();
    try {
      src.start({ onFrame: onFrame, onError: fail });
    } catch (e) { fail(); return; }
    S.last = 0;
    if (!S.raf) S.raf = G.requestAnimationFrame(tick);
    try { S.root.focus(); } catch (e2) {}
  }
  function drawStaticIfNeeded() { if (!S.fx) later(function () { drawStatic(); }, 0); }

  function buildMeasure() {
    var m = S.m, body = h('div', 'stg-body stg-meas');
    S.body = body;
    var top = h('div', 'stg-top');
    var dots = h('div', 'stg-dots');
    m.dot1 = h('span', 'stg-dot on'); m.dot2 = h('span', 'stg-dot');
    m.stepLab = h('span', 'stg-steplab', stepText(1));
    dots.appendChild(m.dot1); dots.appendChild(m.dot2); dots.appendChild(m.stepLab);
    var x = btn('stg-x', '✕', cancel); x.setAttribute('aria-label', '닫기');
    top.appendChild(dots); top.appendChild(x);
    m.guide = h('p', 'stg-guide', '');
    var mid = h('div', 'stg-mid');
    var nw = h('div', 'stg-notewrap');
    var ring = h('div', 'stg-ring');
    var svg = svgEl('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('circle', { cx: 100, cy: 100, r: 90, fill: 'none', stroke: 'rgba(255,255,255,.1)', 'stroke-width': 8 }));
    m.arc = svgEl('circle', { cx: 100, cy: 100, r: 90, fill: 'none', stroke: '#fff', 'stroke-width': 8, 'stroke-linecap': 'round',
      'stroke-dasharray': '565.5', 'stroke-dashoffset': '565.5', transform: 'rotate(-90 100 100)' });
    svg.appendChild(m.arc);
    ring.appendChild(svg);
    var now = h('div', 'stg-now');
    now.setAttribute('aria-hidden', 'true');
    m.bigNote = h('div', 'stg-big dim', '');
    m.smallNote = h('div', 'stg-small', '');
    now.appendChild(m.bigNote); now.appendChild(m.smallNote);
    ring.appendChild(now);
    nw.appendChild(ring);
    m.gauge = h('canvas', 'stg-gauge');
    m.gauge.setAttribute('aria-hidden', 'true');
    mid.appendChild(nw); mid.appendChild(m.gauge);
    var bot = h('div', 'stg-bot');
    m.caught = h('p', 'stg-caught');
    m.caught.setAttribute('aria-live', 'polite');
    var row = h('div', 'stg-btns');
    m.listenBtn = null;
    if (G.Sound && G.Sound.supported && G.Sound.supported()) {
      m.listenBtn = btn('', '▶ 듣기', onListen);
      row.appendChild(m.listenBtn);
    }
    m.redoBtn = btn('', '다시', onRedo);
    m.nextBtn = btn('primary', '이 음으로', onNext);
    row.appendChild(m.redoBtn); row.appendChild(m.nextBtn);
    bot.appendChild(m.caught); bot.appendChild(row);
    body.appendChild(top); body.appendChild(m.guide); body.appendChild(mid); body.appendChild(bot);
    m.mid = mid; m.bot = bot; m.row = row;
    S.root.appendChild(body);
    renderStep();
  }
  function renderStep() {
    var m = S.m;
    m.stepLab.textContent = stepText(m.step);
    m.dot1.className = 'stg-dot' + (m.step === 1 ? ' on' : ' done');
    m.dot2.className = 'stg-dot' + (m.step === 2 ? ' on' : '');
    m.guide.textContent = m.step === 1
      ? "편하게 낼 수 있는 가장 낮은 음으로 '아~' 를 길게 내 주세요."
      : "이번에는 편하게 낼 수 있는 가장 높은 음으로 '아~' 를 길게 내 주세요.";
    S.root.setAttribute('data-step', String(m.step));
    renderCaught();
  }
  function renderCaught() {
    var m = S.m, has = m.best != null;
    m.caught.textContent = has ? '잡힌 음: ' + Notes.koShort(m.best) + ' (' + Notes.sci(m.best) + ')' : '아직 잡힌 음이 없어요';
    m.caught.className = 'stg-caught' + (has ? '' : ' dim');
    m.nextBtn.disabled = !has;
    if (m.listenBtn) m.listenBtn.disabled = !has;
    m.redoBtn.disabled = !has;
    m.nextBtn.textContent = '이 음으로';
  }
  function fail() {
    if (!S || !S.m || S.m.error) return;
    var m = S.m;
    m.error = true;
    try { if (m.source && m.source.stop) m.source.stop(); } catch (e) {}
    m.mid.textContent = ''; m.bot.textContent = '';
    m.guide.textContent = '';
    var p = h('p', 'stg-errmsg', "마이크를 쓸 수 없어요. '직접 고르기'를 이용해 주세요. (마이크는 https 주소나 localhost 에서만 켜집니다)");
    p.setAttribute('role', 'alert');
    m.mid.appendChild(p);
    m.bot.appendChild(btn('primary', '닫기', cancel));
    if (S.raf) { G.cancelAnimationFrame(S.raf); S.raf = 0; }
  }

  // ---------- 프레임 · 잡기 ----------
  function onFrame(f) {
    if (!S || S.phase !== 'measure' || !f) return;
    var m = S.m, now = G.performance.now();
    m.waiting = false;
    if (now < m.muteUntil) { m.tracker.reset(); m.r = null; m.frameT = 0; m.lvT = 0; return; }   // 스피커 소리는 재지 않는다
    m.r = m.tracker.push(typeof f.t === 'number' ? f.t : now, f.hz, f.clarity);
    m.frameT = now;
    m.lvT = typeof f.level === 'number' ? f.level : 0;
    if (m.r && m.r.locked != null) caught(m.r.locked);
  }
  function caught(note) {
    var m = S.m;
    if (m.best != null && (m.step === 1 ? note >= m.best : note <= m.best)) return;
    m.best = note;
    renderCaught();
    // 게이지의 그 높이에서 터뜨린다
    var r = m.gauge.getBoundingClientRect(), g = gaugeGeom(m);
    FX.burst(r.left + g.tubeX + g.tubeW / 2, r.top + g.y(note), { color: FX.pitchColor(note), count: 22 });
    FX.vibrate(10);
    m.bigNote.classList.remove('pop');
    if (S.fx) {
      void m.bigNote.offsetWidth;
      m.bigNote.classList.add('pop');
      if (m.popTimer) G.clearTimeout(m.popTimer);
      m.popTimer = later(function () { m.bigNote.classList.remove('pop'); }, 450);
    }
  }
  function onListen() {
    var m = S.m;
    if (m.best == null || !G.Sound) return;
    var ms = G.Sound.DEFAULT_MS || 1200;
    if (G.Sound.play(m.best, { ms: ms })) {
      m.played = true;
      m.muteUntil = G.performance.now() + ms + 300;
      m.tracker.reset(); m.r = null;
    }
  }
  function onRedo() {
    var m = S.m;
    m.best = null;
    m.tracker.reset(); m.r = null;
    renderCaught();
  }
  function onNext() {
    var m = S.m;
    if (m.best == null) return;
    if (m.step === 1) {
      m.low = m.best; m.best = null; m.step = 2;
      m.tracker.reset(); m.r = null;
      renderStep();
      return;
    }
    var lo = m.low, hi = m.best;
    if (hi < lo) { var t = lo; lo = hi; hi = t; }
    try { m.source.stop(); } catch (e) {}
    m.source = null;
    if (m.played && G.Sound && G.Sound.stop) { try { G.Sound.stop(); } catch (e2) {} }
    showResult(lo, hi, true);
  }

  // ---------- 게이지 ----------
  function gaugeGeom(m) {
    var W = m.gauge.clientWidth || 146, H = m.gauge.clientHeight || 300, top = 14, bot = 14, tubeX = 30, tubeW = 38;
    return { W: W, H: H, top: top, bot: bot, tubeX: tubeX, tubeW: tubeW, y: function (mm) { return top + (HI - mm) / (HI - LO) * (H - top - bot); } };
  }
  function drawGauge(dt, now) {
    var m = S.m, cv = m.gauge;
    fit(cv);
    if (!cv._d) return;
    var g = gaugeGeom(m), c = ctxOf(cv), W = g.W, H = g.H, x0 = g.tubeX, tw = g.tubeW, yT = g.y(HI), yB = g.y(LO);
    c.clearRect(0, 0, W, H);
    // 눈금: 도(C)마다
    c.font = '11px sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'right';
    for (var mm = LO; mm <= HI; mm += 12) {
      var yy = g.y(mm);
      c.fillStyle = 'rgba(154,156,171,.9)';
      c.fillText((mm - LO) / 12 + '옥', x0 - 7, yy);
      c.fillRect(x0 - 5, yy - 0.5, 5, 1);
    }
    // 관
    rr(c, x0, yT, tw, yB - yT, 8);
    c.fillStyle = 'rgba(255,255,255,.05)'; c.fill();
    // 액체
    var top = g.y(Math.max(LO, Math.min(HI, m.gm)));
    if (m.gm > LO + 0.05) {
      c.save();
      rr(c, x0, yT, tw, yB - yT, 8); c.clip();
      if (!m.grad || m.gradH !== H) { m.grad = pitchGradient(c, 0, yT, 0, yB); m.gradH = H; }
      c.fillStyle = m.grad;
      // 물결: 소리가 클수록 출렁인다(두 겹의 물결을 겹친다)
      var amp = S.fx ? 1.2 + Math.min(1, m.lv * 6) * 4.5 : 0;
      c.beginPath(); c.moveTo(x0, yB + 2);
      for (var px = 0; px <= tw; px += 2) c.lineTo(x0 + px, top + Math.sin(now * 0.008 + px * 0.3) * amp + Math.sin(now * 0.0053 - px * 0.19) * amp * 0.6);
      c.lineTo(x0 + tw, yB + 2); c.closePath(); c.fill();
      c.restore();
    }
    rr(c, x0, yT, tw, yB - yT, 8);
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 1.5; c.stroke();
    // 잡힌 음(가로 선 + 꼬리표)
    var marks = [];
    if (m.step === 2 && m.low != null) marks.push({ n: m.low, t: '최저 ', a: 0.45 });
    if (m.best != null) marks.push({ n: m.best, t: m.step === 1 ? '최저 ' : '최고 ', a: 1 });
    c.textAlign = 'left';
    var lastY = -99;
    marks.sort(function (a, b) { return b.n - a.n; });
    c.font = 'bold 11px sans-serif';
    for (var i = 0; i < marks.length; i++) {
      var mk = marks[i], my = g.y(mk.n), ty = my;
      if (Math.abs(ty - lastY) < 13) ty = lastY + 13;
      lastY = ty;
      c.globalAlpha = mk.a;
      c.strokeStyle = FX.pitchTint(mk.n); c.lineWidth = 2;
      c.beginPath(); c.moveTo(x0 - 3, my); c.lineTo(x0 + tw + 4, my); c.stroke();
      c.fillStyle = FX.pitchTint(mk.n);
      c.fillText(mk.t + Notes.koShort(mk.n), x0 + tw + 7, ty);
    }
    c.globalAlpha = 1;
  }

  // ---------- 틱 ----------
  function tick(ts) {
    if (!S) return;
    S.raf = 0;
    var dt = Math.min(0.05, (ts - S.last) / 1000 || 0.016), m = S.m;
    S.last = ts;
    var now = G.performance.now(), r = m.r;
    m.voiced = !!(r && r.midi != null && now - m.frameT < 400 && now >= m.muteUntil);
    if (m.voiced) {
      m.gm += (r.midi - m.gm) * Math.min(1, dt * 14);
      m.tc += (r.midi - m.tc) * Math.min(1, dt * 6);
      m.color = FX.pitchColor(m.tc);
    } else {
      m.gm += (LO - m.gm) * Math.min(1, dt * 1.6);
    }
    m.lv += ((m.voiced ? Math.min(1, (m.lvT || 0) * 8) : 0) - m.lv) * Math.min(1, dt * 10);
    // 지금 음
    var big, small, dim = false, col = '';
    if (m.voiced) {
      var nn = Math.round(r.midi);
      big = Notes.koShort(nn); small = Notes.sci(nn); col = FX.pitchTint(nn);
    } else {
      big = m.waiting ? '마이크 사용을 허용해 주세요' : '소리를 내 보세요'; small = ''; dim = true;
    }
    if (big !== m.lastNote) { m.bigNote.textContent = big; m.lastNote = big; }
    if (small !== m.lastSci) { m.smallNote.textContent = small; m.lastSci = small; }
    m.bigNote.className = 'stg-big' + (dim ? ' dim' : '') + (m.bigNote.classList.contains('pop') ? ' pop' : '') + (dim && m.waiting ? ' wait' : '');
    m.bigNote.style.color = col;
    m.smallNote.style.color = col;
    // 유지 고리
    var prog = m.voiced ? Math.max(0, Math.min(1, r.progress || 0)) : 0;
    if (prog !== m.shownProg) {
      m.shownProg = prog;
      m.arc.setAttribute('stroke-dashoffset', (565.5 * (1 - prog)).toFixed(1));
      m.arc.setAttribute('stroke', m.voiced ? FX.pitchColor(r.note != null ? r.note : r.midi) : '#fff');
    }
    drawTunnel(dt);
    drawGauge(dt, now);
    S.raf = G.requestAnimationFrame(tick);
  }

  // ---------- 화면 2: 결과 공개 ----------
  function showResult(low, high, fromOpen) {
    var o = S.opts;
    if (S.raf) { G.cancelAnimationFrame(S.raf); S.raf = 0; }
    S.phase = 'result';
    if (S.body && S.body.parentNode) S.body.parentNode.removeChild(S.body);
    S.root.removeAttribute('data-step');
    var groups = typeof o.groups === 'function' ? o.groups(low, high) : (o.groups || {});
    groups = groups || {};
    var plan = beadPlan(groups, 90);
    var body = h('div', 'stg-body stg-res');
    S.body = body;
    var top = h('div', 'stg-top');
    top.appendChild(h('span', 'stg-steplab', '내 음역'));
    var x = btn('stg-x', '✕', cancel); x.setAttribute('aria-label', '닫기');
    top.appendChild(x);
    var big = h('div', 'stg-rbig');
    var a = h('span', '', Notes.koShort(low)), b = h('span', '', Notes.koShort(high));
    a.style.color = FX.pitchTint(low); b.style.color = FX.pitchTint(high);
    big.appendChild(a); big.appendChild(document.createTextNode(' ~ ')); big.appendChild(b);
    var sub = h('div', 'stg-rsub', Notes.sci(low) + ' ~ ' + Notes.sci(high) + ' · ' + spanText(low, high));
    var strip = h('canvas', 'stg-strip');
    strip.setAttribute('aria-hidden', 'true');
    var bins = h('div', 'stg-bins');
    var defs = [['ok', '원키로 맞음', 'ok'], ['shift', '키 바꾸면 맞음', 'shift'], ['challenge', '살짝 벗어남', 'challenge']];
    var res = S.res = { strip: strip, low: low, high: high, t: 0, p: S.fx ? 0 : 1, bins: [], done: !S.fx, fromOpen: fromOpen, T: 0 };
    defs.forEach(function (d) {
      var cell = h('div', 'stg-bin ' + d[2]);
      var cv = h('canvas', 'stg-bincv');
      cv.setAttribute('aria-hidden', 'true');
      var lab = h('div', 'stg-binlab');
      var total = (groups[d[0]] || []).length;
      var nameEl = h('span', '', d[1]), numEl = h('b', '', String(S.fx ? 0 : total));
      lab.appendChild(nameEl); lab.appendChild(numEl); lab.appendChild(document.createTextNode('곡'));
      cell.appendChild(cv); cell.appendChild(lab);
      bins.appendChild(cell);
      res.bins.push({ key: d[0], cv: cv, numEl: numEl, total: total, beads: [], colors: plan.beads[d[0]] });
    });
    body.appendChild(top); body.appendChild(big); body.appendChild(sub); body.appendChild(strip); body.appendChild(bins);
    if (plan.per > 1) body.appendChild(h('p', 'stg-per', '구슬 1개 = ' + plan.per + '곡'));
    var span = high - low, warn = '';
    if (span < 7) warn = '음역이 좁게 재졌어요. 다시 재 보시겠어요?';
    else if (span > 30) warn = '음역이 아주 넓게 재졌어요. 주변 소리가 섞였을 수 있어요. 다시 재 보세요.';
    if (warn) { var w = h('p', 'stg-warn', warn); w.setAttribute('role', 'status'); body.appendChild(w); }
    var row = h('div', 'stg-btns stg-rbtns');
    if (fromOpen || o.onRetry) {
      row.appendChild(btn('', '다시 재기', function () {
        if (fromOpen) { startMeasure(); return; }
        var cb = o.onRetry; close(); cb();
      }));
    }
    row.appendChild(btn('primary', '추천 곡 보기', function () {
      var cb = o.onDone; close();
      if (cb) cb({ low: low, high: high });
    }));
    body.appendChild(row);
    S.root.appendChild(body);
    drawStatic();
    layoutBeads();
    drawStrip(0);
    if (S.fx) {
      res.total = 0;
      res.bins.forEach(function (bn) { if (bn.total) FX.countUp(bn.numEl, 0, bn.total, { ms: 1500 }); });
      listen(S.root, 'click', function (e) { if (S && S.phase === 'result' && S.res && !S.res.done && e.target.tagName !== 'BUTTON') finishResult(); });
      S.last = 0;
      S.raf = G.requestAnimationFrame(resTick);
    } else finishResult();
    try { S.root.focus(); } catch (e) {}
  }
  function layoutBeads() {
    var res = S.res, maxN = 0;
    res.bins.forEach(function (bn) { maxN = Math.max(maxN, bn.colors.length); });
    var cv0 = res.bins[0].cv, dAll = beadSize(maxN, cv0.clientWidth || 100, cv0.clientHeight || 130);
    res.bins.forEach(function (bn) {
      var cv = bn.cv;
      fit(cv);
      var W = cv.clientWidth || 100, H = cv.clientHeight || 130, d = dAll;
      bn.W = W; bn.H = H; bn.d = d;
      var sl = slots(bn.colors.length, W, d);
      bn.beads = sl.map(function (s, i) {
        var n = bn.colors.length;
        return { x: s.x, floor: s.y, y: H + d, vy: 0, bounces: 0, delay: (i / Math.max(1, n)) * 1.05 + Math.random() * 0.12, color: FX.pitchColor(bn.colors[i]), land: false };
      });
    });
  }
  function drawBins() {
    S.res.bins.forEach(function (bn) {
      var cv = bn.cv;
      fit(cv);
      if (!cv._d) return;
      var c = ctxOf(cv);
      c.clearRect(0, 0, bn.W, bn.H);
      var r = bn.d / 2 - 0.6;
      for (var i = 0; i < bn.beads.length; i++) {
        var b = bn.beads[i];
        if (b.y > bn.H + bn.d && !b.land) continue;
        c.fillStyle = b.color;
        c.beginPath(); c.arc(b.x, bn.H - b.y, r, 0, TWO_PI); c.fill();
      }
    });
  }
  function drawStrip(p, T) {
    var res = S.res, cv = res.strip;
    fit(cv);
    if (!cv._d) return;
    var c = ctxOf(cv), W = cv.clientWidth, H = cv.clientHeight, pad = 14, tt = 4, tb = H - 16, tH = tb - tt;
    function xOf(mm) { return pad + (mm - LO) / (HI - LO) * (W - 2 * pad); }
    c.clearRect(0, 0, W, H);
    rr(c, pad, tt, W - 2 * pad, tH, 6); c.fillStyle = 'rgba(128,128,150,.14)'; c.fill();
    var xl = xOf(res.low), xh = xOf(res.high);
    if (p > 0) {
      c.save();
      rr(c, pad, tt, W - 2 * pad, tH, 6); c.clip();
      var g = c.createLinearGradient(pad, 0, W - pad, 0);
      for (var i = 0; i <= 8; i++) g.addColorStop(i / 8, FX.pitchColor(LO + (HI - LO) * i / 8));
      c.fillStyle = g;
      var top = tb - tH * p, amp = p < 1 ? 3 * (1 - p) + 0.8 : 0;
      c.beginPath(); c.moveTo(xl, tb + 1);
      for (var x = xl; x <= xh; x += 3) c.lineTo(x, top + Math.sin(x * 0.3 + (T || 0) * 12) * amp);
      c.lineTo(xh, top + Math.sin(xh * 0.3 + (T || 0) * 12) * amp);
      c.lineTo(xh, tb + 1); c.closePath(); c.fill();
      c.restore();
    }
    c.font = '10px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = 'rgba(154,156,171,.95)';
    for (var mm = LO; mm <= HI; mm += 12) {
      var tx = xOf(mm);
      c.fillRect(tx - 0.5, tb, 1, 4);
      c.fillText((mm - LO) / 12 + '옥', tx, H - 2);
    }
  }
  function resTick(ts) {
    if (!S || S.phase !== 'result') return;
    S.raf = 0;
    var res = S.res, dt = Math.min(0.05, (ts - S.last) / 1000 || 0.016);
    S.last = ts;
    res.T += dt;
    res.p = Math.min(1, res.T / 0.6);
    var pe = 1 - Math.pow(1 - res.p, 3);
    drawStrip(pe, res.T);
    var all = true;
    res.bins.forEach(function (bn) {
      bn.beads.forEach(function (b) {
        if (b.land) return;
        all = false;
        if (res.T < b.delay) return;
        b.vy -= 640 * dt;
        b.y += b.vy * dt;
        if (b.y <= b.floor) {
          b.y = b.floor;
          if (b.bounces < 2 && Math.abs(b.vy) > 60) { b.vy = -b.vy * 0.3; b.bounces++; }
          else { b.vy = 0; b.land = true; }
        }
      });
    });
    drawBins();
    if (all && res.p >= 1) { res.done = true; return; }
    S.raf = G.requestAnimationFrame(resTick);
  }
  function finishResult() {
    var res = S.res;
    if (!res) return;
    res.done = true;
    if (S.raf) { G.cancelAnimationFrame(S.raf); S.raf = 0; }
    drawStrip(1, 0);
    res.bins.forEach(function (bn) {
      bn.beads.forEach(function (b) { b.y = b.floor; b.vy = 0; b.land = true; });
      FX.countUp(bn.numEl, bn.total, bn.total);
    });
    drawBins();
  }

  // ---------- 바깥으로 내보내는 것 ----------
  function open(opts) {
    opts = opts || {};
    begin(opts);
    startMeasure();
  }
  function reveal(opts) {
    opts = opts || {};
    begin(opts);
    var lo = Math.min(opts.low, opts.high), hi = Math.max(opts.low, opts.high);
    showResult(lo, hi, false);
  }
  Stage.open = open;
  Stage.reveal = reveal;
  Stage.close = function () { close(); };
  Stage.isOpen = function () { return !!S; };
})();
