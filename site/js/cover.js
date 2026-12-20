/* 소리 결 표지 — 앨범 사진 대신 곡의 음역으로 그린 그림. 규칙은 docs/DESIGN.md
   세로 = 음높이(위가 높은 음). 켜진 줄의 높이와 색은 자료이고, 줄의 길이는 곡 이름에서 만든 무늬다(자료가 아니다).
   브라우저에서는 window.Cover, Node 에서는 module.exports 로 읽힌다. */
(function () {
  var G = typeof window !== 'undefined' ? window : null;
  var ROWS = 12, STEP = 3, LO = 42, HI = LO + ROWS * STEP;   // 한 줄 = 3반음, MIDI 42 ~ 77 (대부분의 곡이 드는 범위. 벗어나면 끝 줄)
  var TAIL = [1, 0.78, 0.56, 0.34, 0.14];                    // 최저음을 모르는 곡: 최고음 줄부터 아래로 흐려진다
  var NS = 'http://www.w3.org/2000/svg';

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rnd(seed, i) {
    var x = Math.imul(seed ^ Math.imul(i + 1, 2654435761), 1597334677);
    x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13;
    return (x >>> 0) / 4294967296;
  }
  // 줄마다의 길이(0.12 ~ 0.96). 세 줄마다 큰 굴곡 하나를 두고 잔 흔들림을 조금 섞는다. 같은 곡은 늘 같은 모양
  function widths(song, rows) {
    var seed = hash(song.title + '|' + song.artist), out = [];
    for (var r = 0; r < rows; r++) {
      var k = Math.floor(r / 3), f = (r % 3) / 3;
      var a = (rnd(seed, k + 40) * (1 - f) + rnd(seed, k + 41) * f) * 0.78 + rnd(seed, r + 99) * 0.22;
      out.push(0.12 + 0.84 * a);
    }
    return out;
  }
  function rowOf(midi) { return Math.max(0, Math.min(ROWS - 1, Math.floor((midi - LO) / STEP))); }
  // 켜지는 줄 {from, to, tail}. 줄 0 이 맨 아래. 최고음을 모르면 null, tail = 최저음을 몰라 흐려지는 곡
  function lit(song) {
    if (song.high == null) return null;
    var to = rowOf(song.high);
    if (song.low != null) return { from: Math.min(rowOf(song.low), to), to: to, tail: false };
    return { from: Math.max(0, to - TAIL.length + 1), to: to, tail: true };
  }
  // 그림 안의 좌표는 48 × 48. 한 줄 = 높이 4, 사이 1.2 를 띄운 둥근 막대
  function bar(w, r) {
    var len = Math.round(w * 480) / 10, x = Math.round((48 - len) * 5) / 10, y = 48 - (r + 1) * 4 + 0.6;
    return 'M' + (x + 1.2).toFixed(1) + ' ' + y.toFixed(1) + 'h' + Math.max(0, len - 2.4).toFixed(1) + 'a1.4 1.4 0 0 1 0 2.8h-' + Math.max(0, len - 2.4).toFixed(1) + 'a1.4 1.4 0 0 1 0-2.8z';
  }
  function pathOf(w, from, to) { var d = ''; for (var r = from; r <= to; r++) d += bar(w[r], r); return d; }

  // 색 띠는 모든 표지가 함께 쓴다(문서에 한 번만 넣는다): cv = 그대로, cv0 ~ cv11 = 그 줄부터 아래로 흐려지는 것
  function el(tag, attrs) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function defs() {
    if (document.getElementById('cv')) return;
    var FX = G.FX, svg = el('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' });
    function grad(id, stops) {
      var g = el('linearGradient', { id: id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 48, x2: 0, y2: 0 });
      stops.forEach(function (s) { g.appendChild(el('stop', { offset: s[0], 'stop-color': FX.pitchColor(LO + s[0] * (HI - LO)), 'stop-opacity': s[1] })); });
      svg.appendChild(g);
    }
    var all = []; for (var i = 0; i <= 12; i++) all.push([i / 12, 1]);
    grad('cv', all);
    for (var t = 0; t < ROWS; t++) {
      var st = [];
      for (var d = Math.min(TAIL.length - 1, t); d >= 0; d--) st.push([(t - d + 0.5) / ROWS, TAIL[d]]);
      grad('cv' + t, st);
    }
    document.body.appendChild(svg);
  }
  // 표지 하나 = svg + 도형 2개 이하. 장식이라 화면 읽기에는 숨긴다(음 이름은 글로 따로 적는다)
  function make(song, size) {
    defs();
    var w = widths(song, ROWS), on = lit(song);
    var svg = el('svg', { 'class': 'cv' + (on ? '' : ' none'), width: size, height: size, viewBox: '0 0 48 48', 'aria-hidden': 'true' });
    svg.appendChild(el('path', { 'class': 'cv-off', d: pathOf(w, 0, ROWS - 1) }));
    if (on) svg.appendChild(el('path', { 'class': 'cv-on', d: pathOf(w, on.from, on.to), fill: 'url(#cv' + (on.tail ? on.to : '') + ')' }));
    return svg;
  }

  var Cover = { make: make, _widths: widths, _lit: lit, _path: pathOf, ROWS: ROWS };
  if (G) G.Cover = Cover;
  if (typeof module !== 'undefined' && module.exports) module.exports = Cover;
})();
