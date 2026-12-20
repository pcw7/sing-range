/* 곡 상세의 세로 음높이 무대. 위가 높은 음이고 한 줄 = 반음이다. 규칙은 docs/DESIGN.md
   - 곡의 결(표지와 같은 모양)이 키를 바꾸는 만큼 통째로 오르내린다. 색은 옮겨 간 자리의 음높이 색.
   - 내 최고음 · 최저음은 제자리에 있는 가로선. 선을 넘는 줄이 곧 힘든 음이다.
   - 무대를 위아래로 끌면 키가 바뀌고(onDrag), 가만히 누르고 있으면 원곡 자리로 돌아가 보인다.
   브라우저에서는 window.Tower, Node 에서는 module.exports 로 읽힌다(계산만 시험한다). */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var Cover = (G && G.Cover) || (typeof require !== 'undefined' ? require('./cover.js') : null);
  var LO = 36, HI = 91, N = HI - LO;        // 화면에 보이는 범위(0옥 도 ~ 4옥 솔). 맨 위는 제목 자리라 조금 넉넉하다
  var PAD = 18, ALL = N + PAD * 2;          // 옥타브(12) + 키(6)만큼 옮겨도 빈 데가 없도록 위아래로 더 그려 둔다
  var TAIL = 14;                            // 최저음을 모르는 곡은 최고음 아래 14반음에 걸쳐 흐려진다
  var NS = 'http://www.w3.org/2000/svg', HOLD = 220;

  // 켜지는 줄 [{m: 원곡의 음, w: 길이, a: 진하기}] — 높은 음부터. 최고음을 모르면 빈 목록
  function rows(song) {
    var out = [];
    if (song.high == null) return out;
    var low = song.low != null ? Math.min(song.low, song.high) : song.high - TAIL + 1;
    for (var m = song.high; m >= low; m--) out.push({ m: m, w: Cover.at(song, m), a: song.low != null ? 1 : Math.max(0.08, 1 - (song.high - m) / TAIL) });
    return out;
  }
  // 음 m 의 줄 윗변 · 아랫변의 자리(무대 높이에 대한 %)
  function top(m) { return (HI - m - 1) / N * 100; }
  function bottom(m) { return (HI - m) / N * 100; }
  // shift 만큼 옮겼을 때 내 음역을 벗어난 반음 수
  function cross(song, range, shift) {
    if (!range || song.high == null) return { over: 0, under: 0 };
    return { over: Math.max(0, song.high + shift - range.high), under: song.low == null ? 0 : Math.max(0, range.low - song.low - shift) };
  }

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function div(cls, parent, text) {
    var e = document.createElement('div');
    e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // opt: { range, highText, lowText, onDrag(반음 수, 'start' | 'move' | 'end') — 없으면 끌 수 없다 }
  // 돌려주는 값: { el, place(shift, bad), ring(midi, ms), shift() }
  function make(song, opt) {
    opt = opt || {};
    var FX = G.FX, range = opt.range, at = 0, held = false;
    var box = document.createElement('div');
    box.className = 'tw' + (opt.onDrag ? ' drag' : '') + (FX.enabled() ? ' fx' : '');
    // 움직이는 그림: 너비 100 · 한 반음 = 1. 가로세로 비율을 맞추지 않고 무대에 꽉 채운다
    var svg = el('svg', { 'class': 'tw-move', viewBox: '0 0 100 ' + ALL, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    svg.style.top = -PAD / N * 100 + '%'; svg.style.height = ALL / N * 100 + '%';
    function bar(m, w, attrs) {
      attrs.x = ((1 - w) * 50).toFixed(2); attrs.width = (w * 100).toFixed(2);
      attrs.y = (HI + PAD - m - 1 + 0.15).toFixed(2); attrs.height = 0.7; attrs.rx = 0.65; attrs.ry = 0.35;
      return el('rect', attrs, svg);
    }
    for (var m = LO - PAD; m < HI + PAD; m++) bar(m, Cover.at(song, m), { 'class': song.high == null ? 'tw-off none' : 'tw-off' });
    var lit = rows(song).map(function (r) { return { m: r.m, el: bar(r.m, r.w, { 'class': 'tw-on', opacity: r.a.toFixed(2) }) }; });
    box.appendChild(svg);
    // 옥타브 눈금
    for (var o = 48, i = 1; o < HI - 12; o += 12, i++) { var t = div('tw-oct', box, i + '옥'); t.style.top = bottom(o) + '%'; }
    // 원곡 자리: 왼쪽의 세로 괄호
    var orig = null;
    if (song.high != null) {
      orig = div('tw-orig' + (song.low == null ? ' open' : ''), box);
      var ob = song.low != null ? song.low : song.high - 5;
      orig.style.top = Math.max(0, top(song.high)) + '%'; orig.style.height = (bottom(ob) - Math.max(0, top(song.high))) + '%';
      div('tw-orig-t', orig, '원곡');
    }
    var hi = null, lo = null;
    if (range) {
      hi = div('tw-line hi', box); hi.style.top = top(range.high) + '%'; div('tw-who', hi, opt.highText || ''); div('tw-gap', hi);
      lo = div('tw-line lo', box); lo.style.top = bottom(range.low) + '%'; div('tw-who', lo, opt.lowText || ''); div('tw-gap', lo);
    }
    var peek = div('tw-peek', box, '원곡 자리');

    function move(shift) {
      svg.style.transform = 'translateY(' + (-shift / ALL * 100).toFixed(3) + '%)';
      lit.forEach(function (r) { if (!r.ring) r.el.style.fill = FX.pitchColor(r.m + shift); });
    }
    // bad: 맞지 않는 키(넘은 반음 수를 주황으로)
    function place(shift, bad) {
      at = shift;
      if (!held) move(shift);
      if (orig) orig.style.display = shift ? '' : 'none';
      if (!range) return;
      var c = cross(song, range, shift);
      hi.className = 'tw-line hi' + (bad && c.over ? ' bad' : ''); hi.lastChild.textContent = c.over ? '반음 ' + c.over + '개 높아요' : '';
      lo.className = 'tw-line lo' + (bad && c.under ? ' bad' : ''); lo.lastChild.textContent = c.under ? '반음 ' + c.under + '개 낮아요' : '';
    }
    // 소리를 들려주는 동안 그 음의 줄을 밝힌다
    function ring(midi, ms) {
      lit.forEach(function (r) {
        if (r.m + at !== midi) return;
        r.ring = (r.ring || 0) + 1;
        var mine = r.ring;
        r.el.style.fill = '#fff'; r.el.style.opacity = 1;
        if (FX.enabled() && r.el.animate) r.el.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(1.25)' }, { transform: 'scaleX(1)' }], { duration: 300, iterations: Math.max(1, Math.round(ms / 300)) });
        setTimeout(function () { if (r.ring !== mine) return; r.ring = 0; r.el.style.opacity = ''; r.el.style.fill = FX.pitchColor(r.m + at); }, ms);
      });
    }

    // 끌기 · 누르고 있기
    if (opt.onDrag) {
      var p = null;
      var hold = function (on) { held = on; box.classList.toggle('peek', on); move(on ? 0 : at); };
      box.addEventListener('pointerdown', function (e) {
        if (e.button || e.target.closest('button')) return;
        p = { y: e.clientY, step: box.getBoundingClientRect().height / N, n: 0, drag: false, timer: setTimeout(function () { if (p && !p.drag && at !== 0) hold(true); }, HOLD) };
        try { box.setPointerCapture(e.pointerId); } catch (err) {}
      });
      box.addEventListener('pointermove', function (e) {
        if (!p) return;
        var dy = p.y - e.clientY;
        if (!p.drag) {
          if (Math.abs(dy) < 6) return;
          p.drag = true; clearTimeout(p.timer); if (held) hold(false);
          opt.onDrag(0, 'start');
        }
        var n = Math.round(dy / p.step);
        if (n !== p.n) { p.n = n; opt.onDrag(n, 'move'); }
      });
      var end = function () {
        if (!p) return;
        clearTimeout(p.timer);
        var was = p.drag; p = null;
        if (held) hold(false);
        if (was) opt.onDrag(0, 'end');
      };
      box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    }
    place(0, false);
    peek.setAttribute('aria-hidden', 'true');
    return { el: box, place: place, ring: ring, shift: function () { return at; } };
  }

  // 목록의 표지(rect 자리에 있던 것)가 커지며 무대의 원곡 자리에 겹친다. 끝나면 done
  function fly(song, rect, box, done) {
    var s = box.getBoundingClientRect(), big = Math.abs(rect.height - rect.width) > 2;
    if (!s.width || !box.animate) { done(); return; }
    var c = Cover.make(song, rect.width, big ? { h: rect.height, rows: 24 } : null);
    c.setAttribute('class', 'cv tw-fly');
    c.style.left = rect.left + 'px'; c.style.top = rect.top + 'px';
    document.body.appendChild(c);
    var y = s.top + (HI - Cover.HI) / N * s.height, k = (Cover.HI - Cover.LO) / N * s.height;
    var to = 'translate(' + (s.left - rect.left) + 'px,' + (y - rect.top) + 'px) scale(' + s.width / rect.width + ',' + k / rect.height + ')';
    c.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: to, opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.3,.6,.2,1)', fill: 'forwards' });
    box.querySelector('.tw-move').animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: 380 });   // 제목과 선은 처음부터 보인다
    setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); done(); }, 380);
  }

  var Tower = { make: make, fly: fly, _rows: rows, _top: top, _bottom: bottom, _cross: cross };
  if (G) G.Tower = Tower;
  if (typeof module !== 'undefined' && module.exports) module.exports = Tower;
})();
