/* 화면 효과 모듈 (전역 FX). 판정 로직과 섞지 않는다. 규칙은 docs/DESIGN.md.
   브라우저에서는 window.FX, Node 에서는 module.exports 로 읽힌다. */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var KEY_FX = 'karaoke.fx.v1';
  var LO = 36, HI = 84;
  // 색 띠: 낮은 음 남보라 -> 보라 -> 분홍 -> 주황
  var STOPS = [[0, [61, 90, 254]], [0.35, [139, 92, 246]], [0.65, [236, 72, 153]], [1, [255, 159, 67]]];
  var SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

  function rgbAt(midi) {
    var t = (midi - LO) / (HI - LO);
    if (!(t > 0)) t = 0; if (t > 1) t = 1;
    for (var i = 1; i < STOPS.length; i++) {
      if (t <= STOPS[i][0]) {
        var a = STOPS[i - 1], b = STOPS[i], f = (t - a[0]) / (b[0] - a[0]);
        return [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * f); });
      }
    }
    return STOPS[STOPS.length - 1][1].slice();
  }
  function pitchColor(midi) { var c = rgbAt(midi); return 'rgb(' + c[0] + ', ' + c[1] + ', ' + c[2] + ')'; }
  function pitchTint(midi) {
    var c = rgbAt(midi).map(function (v) { return Math.round(v + (255 - v) * 0.35); });
    return 'rgb(' + c[0] + ', ' + c[1] + ', ' + c[2] + ')';
  }

  // ---------- 효과 켜짐 ----------
  // 앱에서 직접 고른 값이 있으면 그것을 따르고('1' 켬 · '0' 끔), 고른 적이 없으면 시스템의 '동작 줄이기'를 따른다.
  function enabled() {
    if (!G) return false;
    var choice = null;
    try { choice = G.localStorage.getItem(KEY_FX); } catch (e) {}
    if (choice === '1') return true;
    if (choice === '0') return false;
    return !reducedBySystem();
  }
  function setEnabled(on) { try { G.localStorage.setItem(KEY_FX, on ? '1' : '0'); } catch (e) {} }
  function userOff() { try { return G.localStorage.getItem(KEY_FX) === '0'; } catch (e) { return false; } }
  function reducedBySystem() { try { return !!(G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function vibrate(ms) { if (enabled() && G.navigator && G.navigator.vibrate) { try { G.navigator.vibrate(ms || 10); } catch (e) {} } }

  // ---------- LED 숫자판 (7세그먼트, SVG) ----------
  var NS = 'http://www.w3.org/2000/svg';
  var DW = 10, DH = 18, GAP = 2.6, TH = 1.9;
  function hseg(x, y, len) { var t = TH / 2; return [x, y, x + t, y - t, x + len - t, y - t, x + len, y, x + len - t, y + t, x + t, y + t]; }
  function vseg(x, y, len) { var t = TH / 2; return [x, y, x + t, y + t, x + t, y + len - t, x, y + len, x - t, y + len - t, x - t, y + t]; }
  var SHAPES = {
    a: hseg(1.7, 1, 6.6), b: vseg(8.9, 1.9, 6.4), c: vseg(8.9, 9.7, 6.4),
    d: hseg(1.7, 17, 6.6), e: vseg(1.1, 9.7, 6.4), f: vseg(1.1, 1.9, 6.4), g: hseg(1.7, 9, 6.6)
  };
  function pts(a) { var s = []; for (var i = 0; i < a.length; i += 2) s.push(a[i] + ',' + a[i + 1]); return s.join(' '); }
  function showChar(digit, ch) {
    var on = SEG[ch] || (ch === '-' ? 'g' : '');
    for (var k in digit) digit[k].setAttribute('opacity', on.indexOf(k) >= 0 ? '1' : '0.1');
  }
  // 반환: <span class="led" role="img" aria-label="번호"> 안에 svg. el.ledSet(text) 로 글자만 바꾼다(자릿수 고정).
  function led(text, opt) {
    opt = opt || {};
    text = String(text);
    var size = opt.size || 20, color = opt.color || '#f2f2f5';
    var n = text.length, total = n * DW + (n - 1) * GAP;
    var wrap = document.createElement('span');
    wrap.className = 'led';
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', text);
    wrap.style.cssText = 'display:inline-block;line-height:0;vertical-align:middle';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + total + ' ' + DH);
    svg.setAttribute('height', size);
    svg.setAttribute('width', Math.round(size * total / DH * 10) / 10);
    svg.setAttribute('aria-hidden', 'true');
    svg.style.display = 'block';
    if (size >= 24) svg.style.filter = 'drop-shadow(0 0 3px ' + color + ')';
    var digits = [];
    for (var i = 0; i < n; i++) {
      var g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', 'translate(' + (i * (DW + GAP)) + ' 0)');
      g.setAttribute('fill', color);
      var d = {};
      Object.keys(SHAPES).forEach(function (k) {
        var p = document.createElementNS(NS, 'polygon');
        p.setAttribute('points', pts(SHAPES[k]));
        g.appendChild(p); d[k] = p;
      });
      showChar(d, text.charAt(i));
      svg.appendChild(g); digits.push(d);
    }
    wrap.appendChild(svg);
    wrap.ledSet = function (t) { for (var j = 0; j < digits.length; j++) showChar(digits[j], t.charAt(j)); };
    return wrap;
  }
  // 숫자가 0.5초쯤 무작위로 돌다가 왼쪽 자리부터 멈춘다. 효과가 꺼져 있으면 아무것도 하지 않는다(이미 최종 숫자).
  function roll(el, text) {
    if (!enabled() || !el || !el.ledSet) return;
    text = String(text);
    var n = text.length, t0 = Date.now(), TOTAL = 500, timer;
    function frame() {
      if (!el.isConnected) { clearInterval(timer); return; }
      var el_t = Date.now() - t0, out = '';
      for (var i = 0; i < n; i++) {
        var stopAt = 200 + (i + 1) * (TOTAL - 200) / n;
        out += (el_t >= stopAt || !/\d/.test(text.charAt(i))) ? text.charAt(i) : String(Math.floor(Math.random() * 10));
      }
      el.ledSet(out);
      if (el_t >= TOTAL) { clearInterval(timer); el.ledSet(text); }
    }
    frame();
    timer = setInterval(frame, 45);
  }

  // ---------- 숫자 올라가기 ----------
  function countUp(el, from, to, opt) {
    opt = opt || {};
    var suffix = opt.suffix || '', ms = opt.ms || 400;
    if (el.fxRaf && G.cancelAnimationFrame) G.cancelAnimationFrame(el.fxRaf);
    if (!enabled() || from === to || !G.requestAnimationFrame) { el.textContent = to + suffix; return; }
    var t0 = null;
    el.textContent = from + suffix;
    function step(ts) {
      if (t0 == null) t0 = ts;
      var f = Math.min(1, (ts - t0) / ms);
      f = 1 - Math.pow(1 - f, 3);
      el.textContent = Math.round(from + (to - from) * f) + suffix;
      if (f < 1 && el.isConnected !== false) el.fxRaf = G.requestAnimationFrame(step); else { el.fxRaf = 0; el.textContent = to + suffix; }
    }
    el.fxRaf = G.requestAnimationFrame(step);
  }

  // ---------- 입자 ----------
  var MAX_P = 80, parts = [], cv = null, cx = null, raf = 0, lastTs = 0;
  function ensureCanvas() {
    if (!cv) {
      cv = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:1000';
      document.body.appendChild(cv);
      cx = cv.getContext('2d');
    }
    var d = Math.min(G.devicePixelRatio || 1, 2), w = Math.round(G.innerWidth * d), h = Math.round(G.innerHeight * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    cx.setTransform(d, 0, 0, d, 0, 0);
  }
  function tick(ts) {
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    ensureCanvas();
    cx.clearRect(0, 0, G.innerWidth, G.innerHeight);
    var alive = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += 520 * dt; p.vx *= 0.985;
      p.x += p.vx * dt; p.y += p.vy * dt;
      cx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.4));
      cx.fillStyle = p.color;
      cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.2832); cx.fill();
      alive.push(p);
    }
    cx.globalAlpha = 1;
    parts = alive;
    if (parts.length) raf = G.requestAnimationFrame(tick);
    else { raf = 0; cx.clearRect(0, 0, G.innerWidth, G.innerHeight); }   // 입자가 없으면 루프를 멈춘다
  }
  function burst(x, y, opt) {
    if (!enabled() || !G.requestAnimationFrame) return;
    opt = opt || {};
    var count = Math.min(opt.count || 24, MAX_P), color = opt.color || '#ff5c8a';
    var over = parts.length + count - MAX_P;
    if (over > 0) parts.splice(0, over);
    for (var i = 0; i < count; i++) {
      var a = Math.random() * 6.2832, sp = 90 + Math.random() * 230, life = 0.55 + Math.random() * 0.5;
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90, life: life, max: life, r: 1.6 + Math.random() * 2.4, color: color });
    }
    if (!raf) { lastTs = 0; ensureCanvas(); raf = G.requestAnimationFrame(tick); }
  }

  var FX = {
    pitchColor: pitchColor, pitchTint: pitchTint, SEG: SEG,
    enabled: enabled, setEnabled: setEnabled, userOff: userOff, reducedBySystem: reducedBySystem, vibrate: vibrate,
    led: led, roll: roll, countUp: countUp, burst: burst
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = FX;
  if (G) G.FX = FX;
})();
