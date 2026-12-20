/* 음역 나선 (전역 Spiral) — 최고음이 같은 곡끼리 한 마디에 모아 나선(12반음 = 한 바퀴)에 늘어놓은 장면.
   장면과 조작만 맡고 곡 목록은 앱이 그린다. 규칙은 docs/DESIGN.md "음역 나선".
   브라우저에서는 window.Spiral, Node 에서는 module.exports(순수 함수만 시험). */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var DEG = Math.PI / 180;
  var STEP_DEG = 30;          // 한 반음 = 30도
  var FAR = 13;               // 이 반음 수보다 먼 마디는 그리지 않는다
  var TAP_PX = 8;             // 이보다 덜 움직이면 '누르기'

  // ---------- 순수 함수 ----------
  function cmpSong(a, b) {    // 인기순(pop 오름차순, null 은 뒤), 같으면 제목순
    var pa = typeof a.pop === 'number' ? a.pop : Infinity, pb = typeof b.pop === 'number' ? b.pop : Infinity;
    if (pa !== pb) return pa < pb ? -1 : 1;
    var ta = String(a.title || ''), tb = String(b.title || '');
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  }
  function buckets(songs, pitchOf, min, max) {
    var by = {}, maxCount = 0, busiest = null;
    (songs || []).forEach(function (s) {
      var m = pitchOf ? pitchOf(s) : s.high;
      if (typeof m !== 'number' || !isFinite(m)) return;
      m = Math.round(m);
      if (m < min || m > max) return;
      (by[m] = by[m] || []).push(s);
    });
    Object.keys(by).forEach(function (k) {
      by[k].sort(cmpSong);
      var n = by[k].length, m = +k;
      if (n > maxCount || (n === maxCount && m < busiest)) { maxCount = n; busiest = m; }
    });
    return { byMidi: by, maxCount: maxCount, busiest: busiest };
  }
  function geom(width, height) {
    var w = width > 0 ? width : 360, h = height > 0 ? height : 300;
    var stepY = h * 0.07;
    return {
      radius: Math.min(w * 0.3, h * 0.36),
      stepY: stepY,
      perspective: 0.5,                                    // 맨 뒤 마디의 크기 = 1 − 0.5
      reach: Math.max(4, Math.min(FAR, h / 2 / stepY + 1.5))   // 이 반음 수에서 완전히 사라진다
    };
  }
  function node(midi, cursor, g) {
    var d = midi - cursor, th = d * STEP_DEG * DEG, R = g.radius;
    var depth = (Math.cos(th) + 1) / 2;
    var reach = g.reach || FAR, ad = Math.abs(d), edge = ad >= reach ? 0 : ad <= reach - 2 ? 1 : (reach - ad) / 2;
    return {
      x: R * Math.sin(th) + 0,
      y: -d * g.stepY + 0,
      z: R * Math.cos(th) - R + 0,
      depth: depth,
      opacity: (0.2 + 0.8 * depth) * edge,
      scale: 1 - (g.perspective == null ? 0.5 : g.perspective) * (1 - depth)
    };
  }
  function dragToSemis(dx, dy, g) {   // 아래로(+dy) 끌면 +, 오른쪽으로(+dx) 끌면 −. 많이 움직인 축 하나만
    if (Math.abs(dx) > Math.abs(dy)) return 0 - dx / (g.radius * 0.5);
    return dy / g.stepY + 0;
  }
  function snap(cursor, min, max) { return Math.max(min, Math.min(max, Math.round(cursor))); }

  var Spiral = { _buckets: buckets, _geom: geom, _node: node, _dragToSemis: dragToSemis, _snap: snap };

  // ---------- 장면 ----------
  function fxOn() { return !!(G && G.FX && G.FX.enabled && G.FX.enabled()); }
  function noteName(m) { return G && G.Notes ? G.Notes.koShort(m) : String(m); }
  function sciName(m) { return G && G.Notes ? G.Notes.sci(m) : ''; }
  function colorOf(m) { return G && G.FX && G.FX.pitchColor ? G.FX.pitchColor(m) : 'var(--user)'; }
  function el(tag, cls, text) {
    var e = G.document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function mount(host, opts) {
    opts = opts || {};
    var min = typeof opts.min === 'number' ? opts.min : 36, max = typeof opts.max === 'number' ? opts.max : 84;
    var range = opts.range && typeof opts.range.low === 'number' && typeof opts.range.high === 'number' ? opts.range : null;
    var B = buckets(opts.songs, opts.pitchOf, min, max);
    var clampMidi = function (m) { return Math.max(min, Math.min(max, Math.round(m))); };
    var start = typeof opts.startMidi === 'number' ? opts.startMidi
      : range ? range.high : B.busiest != null ? B.busiest : Math.round((min + max) / 2);
    var cursor = clampMidi(start), reported = null, target = clampMidi(start);
    var destroyed = false, raf = 0, anim = null, drag = null, g = geom(360, 300);
    var offs = [];   // [대상, 이름, 함수] — 정리할 리스너
    function on(t, n, f, o) { t.addEventListener(n, f, o); offs.push([t, n, f, o]); }

    host.textContent = '';
    var root = el('div', 'spr');
    var head = el('div', 'spr-head'), big = el('span', 'spr-big'), sci = el('span', 'spr-sci'), cnt = el('span', 'spr-cnt');
    head.appendChild(big); head.appendChild(sci); head.appendChild(cnt);
    var scene = el('div', 'spr-scene');
    scene.tabIndex = 0;
    scene.setAttribute('role', 'slider');
    scene.setAttribute('aria-label', '최고음 고르기');
    scene.setAttribute('aria-valuemin', String(min));
    scene.setAttribute('aria-valuemax', String(max));
    var ring = el('div', 'spr-ring');
    var nodes = [], labels = [];
    var rail = el('canvas', 'spr-rail'), rctx = rail.getContext ? rail.getContext('2d') : null, rdpr = 1, rw = 360, rh = 300;
    scene.appendChild(rail);
    for (var m = min; m <= max; m++) {
      var n = (B.byMidi[m] || []).length;
      var d = n ? Math.round(18 + 26 * Math.sqrt(n / B.maxCount)) : 8;
      var e = el('div', 'spr-n' + (n ? '' : ' spr-zero'), n ? String(n) : '');
      e.setAttribute('data-midi', String(m));
      e.style.width = e.style.height = d + 'px';
      e.style.marginLeft = e.style.marginTop = (-d / 2) + 'px';
      e.style.background = colorOf(m);
      e.style.fontSize = Math.max(10, Math.min(16, Math.round(d * 0.42))) + 'px';
      var inR = !range || (m >= range.low && m <= range.high);
      if (range) e.className += inR ? ' spr-in' : ' spr-out';
      if (inR && range) e.style.boxShadow = '0 0 ' + Math.round(8 + d / 3) + 'px ' + colorOf(m);
      var ti = nodes.length;
      if (range && (m === range.low || m === range.high)) {
        labels.push({ i: ti, e: el('span', 'spr-tag', range.low === range.high ? '내 최저·최고음' : m === range.low ? '내 최저음' : '내 최고음'), w: 0, min: 0 });
      }
      if (m % 12 === 0) labels.push({ i: ti, e: el('span', 'spr-oct', noteName(m)), w: 0, min: 0.35, left: true });
      scene.appendChild(e);
      nodes.push({ m: m, e: e, d: d, base: inR ? 1 : 0.5, shown: true });
    }
    labels.forEach(function (l) { l.e.style.display = 'none'; scene.appendChild(l.e); });
    scene.appendChild(ring);
    var ctrl = el('div', 'spr-ctrl');
    // 한 줄: [−] 바로 가기 [+]
    var row = el('div', 'spr-row');
    var bDown = el('button', 'spr-btn', '−'), bUp = el('button', 'spr-btn', '+');
    bDown.type = bUp.type = 'button';
    bDown.setAttribute('aria-label', '한 음 낮게'); bUp.setAttribute('aria-label', '한 음 높게');
    var chips = el('div', 'spr-jumps');
    function chip(text, midi) {
      var c = el('button', 'spr-jump', text);
      c.type = 'button';
      on(c, 'click', function () { go(midi, true); });
      chips.appendChild(c);
    }
    if (range) { chip('내 최저음', range.low); chip('내 최고음', range.high); }
    if (B.busiest != null) chip('곡 많은 음', B.busiest);
    row.appendChild(bDown); row.appendChild(chips); row.appendChild(bUp);
    ctrl.appendChild(row);
    root.appendChild(head); root.appendChild(scene); root.appendChild(ctrl);
    host.appendChild(root);

    function measure() {
      var h = Math.max(260, Math.min(340, Math.round((G.innerHeight || 700) * 0.4)));
      scene.style.height = h + 'px';
      rw = scene.clientWidth || host.clientWidth || 360; rh = h;
      g = geom(rw, h);
      rdpr = Math.min(2, (G.devicePixelRatio || 1));
      rail.width = Math.round(rw * rdpr); rail.height = Math.round(rh * rdpr);
      rail.style.width = rw + 'px'; rail.style.height = rh + 'px';
      labels.forEach(function (l) { l.e.style.display = ''; l.w = l.e.offsetWidth; l.e.style.display = 'none'; l.on = false; });
      paint();
    }
    var lastSel = null;
    function drawRail() {   // 나선 길을 0.25반음 간격 점으로 이어 그린다(마디 아래 캔버스)
      if (!rctx) return;
      rctx.setTransform(rdpr, 0, 0, rdpr, 0, 0);
      rctx.clearRect(0, 0, rw, rh);
      rctx.lineCap = 'round';
      var prev = null, reach = Math.ceil(g.reach * 4) / 4;
      for (var d = -reach; d <= reach + 1e-9; d += 0.25) {
        var mm = cursor + d;
        if (mm < min || mm > max) { prev = null; continue; }
        var p = node(mm, cursor, g), cur = { x: rw / 2 + p.x, y: rh / 2 + p.y, a: p.opacity };
        if (prev && (prev.a > 0.02 || cur.a > 0.02)) {
          var inR = !range || (mm >= range.low && mm <= range.high);
          rctx.globalAlpha = Math.min(1, ((prev.a + cur.a) / 2) * (range && inR ? 0.6 : 0.35));
          rctx.lineWidth = range && inR ? 2.5 : 1.5;
          rctx.strokeStyle = G.FX && G.FX.pitchColor ? G.FX.pitchColor(mm) : '#fff';
          rctx.beginPath(); rctx.moveTo(prev.x, prev.y); rctx.lineTo(cur.x, cur.y); rctx.stroke();
        }
        prev = cur;
      }
      rctx.globalAlpha = 1;
    }
    function paint() {
      var sel = snap(cursor, min, max);
      for (var i = 0; i < nodes.length; i++) {
        var o = nodes[i], p = node(o.m, cursor, g);
        if (Math.abs(o.m - cursor) >= FAR || p.opacity <= 0.01) {
          if (o.shown) { o.e.style.display = 'none'; o.shown = false; }
          continue;
        }
        if (!o.shown) { o.e.style.display = ''; o.shown = true; }
        o.e.style.transform = 'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0) scale(' + p.scale.toFixed(3) + ')';
        o.e.style.opacity = (p.opacity * o.base).toFixed(3);
        o.e.style.zIndex = String(1 + Math.round(p.depth * 100));
      }
      for (var j = 0; j < labels.length; j++) {
        var l = labels[j], no = nodes[l.i], q = node(no.m, cursor, g);
        if (!no.shown || q.depth < l.min) { if (l.on) { l.e.style.display = 'none'; l.on = false; } continue; }
        var rr = Math.max(no.d * q.scale / 2 + 8, 38 * q.depth * q.depth), right = !l.left;
        if (right && q.x + rr + l.w > rw / 2 - 2) right = false;
        var tx = right ? q.x + rr : q.x - rr;
        l.e.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px,0) translate(' + (right ? '0' : '-100%') + ',-50%)';
        l.e.style.opacity = (q.opacity * no.base).toFixed(3);
        if (!l.on) { l.e.style.display = ''; l.on = true; }
      }
      drawRail();
      if (sel !== lastSel) {
        if (lastSel != null) nodes[lastSel - min].e.classList.remove('spr-sel');
        nodes[sel - min].e.classList.add('spr-sel');
        lastSel = sel;
        var list = B.byMidi[sel] || [];
        big.textContent = noteName(sel);
        sci.textContent = sciName(sel);
        cnt.textContent = list.length + '곡';
        scene.setAttribute('aria-valuenow', String(sel));
        scene.setAttribute('aria-valuetext', noteName(sel) + ', ' + list.length + '곡');
        bDown.disabled = sel <= min; bUp.disabled = sel >= max;
      }
    }
    function stopAnim() { if (raf && G.cancelAnimationFrame) G.cancelAnimationFrame(raf); raf = 0; anim = null; }
    function settle() {
      if (destroyed) return;
      var sel = snap(cursor, min, max);
      cursor = sel; target = sel; paint();
      if (reported !== sel) {
        reported = sel;
        if (opts.onSelect) opts.onSelect(sel, (B.byMidi[sel] || []).slice());
      }
    }
    function animateTo(to, ms) {
      stopAnim();
      var from = cursor, t0 = null;
      anim = true;
      function step(now) {
        if (destroyed || !anim) return;
        if (t0 == null) t0 = now;
        var t = Math.min(1, (now - t0) / ms), k = 1 - Math.pow(1 - t, 3);
        cursor = from + (to - from) * k;
        if (t >= 1) { raf = 0; anim = null; cursor = to; settle(); return; }
        paint();
        raf = G.requestAnimationFrame(step);
      }
      raf = G.requestAnimationFrame(step);
    }
    function go(midi, animate) {
      if (destroyed) return;
      var to = clampMidi(midi);
      target = to;
      stopAnim();
      if (animate && fxOn() && G.requestAnimationFrame && to !== cursor) {
        animateTo(to, Math.round(Math.min(480, 180 + Math.abs(to - cursor) * 14)));
      } else { cursor = to; settle(); }
    }

    // ---- 끌기 ----
    on(scene, 'pointerdown', function (ev) {
      if (destroyed || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
      stopAnim();
      drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, c: cursor, moved: false, hit: ev.target, log: [[ev.timeStamp, cursor]] };
      try { scene.setPointerCapture(ev.pointerId); } catch (x) {}
    });
    on(scene, 'pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.sqrt(dx * dx + dy * dy) < TAP_PX) return;
      drag.moved = true;
      cursor = Math.max(min, Math.min(max, drag.c + dragToSemis(dx, dy, g)));
      drag.log.push([ev.timeStamp, cursor]);
      if (drag.log.length > 8) drag.log.shift();
      paint();
    });
    function release(ev, cancelled) {
      if (!drag || ev.pointerId !== drag.id) return;
      var dr = drag; drag = null;
      try { scene.releasePointerCapture(ev.pointerId); } catch (x) {}
      if (!dr.moved) {
        var t = dr.hit && dr.hit.closest ? dr.hit.closest('.spr-n') : null;
        if (!cancelled && t) go(+t.getAttribute('data-midi'), true); else go(cursor, false);
        return;
      }
      var to = snap(cursor, min, max);
      if (!cancelled && fxOn() && G.requestAnimationFrame) {
        var a = dr.log[0], b = dr.log[dr.log.length - 1], dt = b[0] - a[0];
        if (dt > 0 && ev.timeStamp - b[0] < 80) {
          var v = Math.max(-0.015, Math.min(0.015, (b[1] - a[1]) / dt));   // 반음/ms
          to = snap(cursor + v * 180, min, max);
        }
        target = to;
        if (to !== cursor) { animateTo(to, 360); return; }
        animateTo(to, 140);
        return;
      }
      go(to, false);
    }
    on(scene, 'pointerup', function (ev) { release(ev, false); });
    on(scene, 'pointercancel', function (ev) { release(ev, true); });

    // ---- 키보드 · 단추 ----
    on(scene, 'keydown', function (ev) {
      var k = ev.key, to = null;
      if (k === 'ArrowUp' || k === 'ArrowRight') to = target + 1;
      else if (k === 'ArrowDown' || k === 'ArrowLeft') to = target - 1;
      else if (k === 'PageUp') to = target + 12;
      else if (k === 'PageDown') to = target - 12;
      else if (k === 'Home') to = min;
      else if (k === 'End') to = max;
      if (to == null) return;
      ev.preventDefault();
      go(to, true);
    });
    on(bDown, 'click', function () { go(target - 1, true); });
    on(bUp, 'click', function () { go(target + 1, true); });
    on(G, 'resize', measure);

    measure();
    settle();   // 처음 고른 음을 알린다

    return {
      destroy: function () {
        if (destroyed) return;
        destroyed = true;
        stopAnim();
        offs.forEach(function (o) { o[0].removeEventListener(o[1], o[2], o[3]); });
        offs = []; drag = null;
        host.textContent = '';
      },
      setMidi: function (midi, o) { go(midi, !!(o && o.animate)); },
      getMidi: function () { return snap(cursor, min, max); }
    };
  }
  Spiral.mount = mount;

  if (G) G.Spiral = Spiral;
  if (typeof module !== 'undefined' && module.exports) module.exports = Spiral;
})();
