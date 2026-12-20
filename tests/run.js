// 시험: node tests/run.js  (외부 패키지 없이 assert 만 사용)
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var Notes = require('../site/js/notes.js');
var Fit = require('../site/js/fit.js');
var Pitch = require('../site/js/pitch.js');
var FX = require('../site/js/fx.js');

var pass = 0, fail = 0, pending = [];
// fn 이 Promise 를 돌려주면 끝날 때까지 기다린다(맨 아래에서 모아서 결과를 낸다).
function test(name, fn) {
  function ok() { pass++; console.log('통과  ' + name); }
  function bad(e) { fail++; console.log('실패  ' + name + '\n      ' + (e && e.message)); }
  try {
    var r = fn();
    if (r && typeof r.then === 'function') pending.push(r.then(ok, bad));
    else ok();
  } catch (e) { bad(e); }
}

// ---- Notes ----
test('Notes: 표시', function () {
  var t = [[47, '0옥타브 시', 'B2'], [60, '2옥타브 도', 'C4'], [69, '2옥타브 라', 'A4'], [70, '2옥타브 라#', 'A#4'], [72, '3옥타브 도', 'C5']];
  t.forEach(function (r) { assert.strictEqual(Notes.ko(r[0]), r[1]); assert.strictEqual(Notes.sci(r[0]), r[2]); });
  assert.strictEqual(Notes.koShort(69), '2옥 라');
});
test('Notes: parse 모든 꼴', function () {
  assert.strictEqual(Notes.parse('2옥타브 라'), 69);
  assert.strictEqual(Notes.parse('2옥 라#'), 70);
  assert.strictEqual(Notes.parse('A4'), 69);
  assert.strictEqual(Notes.parse('Bb4'), 70);
  assert.strictEqual(Notes.parse('69'), 69);
  assert.strictEqual(Notes.parse('0옥타브 시'), 47);
  assert.strictEqual(Notes.parse('abc'), null);
  assert.strictEqual(Notes.parse(''), null);
});
test('Notes: 주파수', function () {
  assert.strictEqual(Notes.midiToFreq(69), 440);
  assert.ok(Math.abs(Notes.freqToMidi(440) - 69) < 1e-9);
  assert.ok(Math.abs(Notes.freqToMidi(261.6256) - 60) < 1e-3);
});

// ---- Fit ----
var U = { low: 43, high: 67, voice: 'm' }, W = { low: 55, high: 76, voice: 'f' };
var WN = { low: 55, high: 74, voice: 'f' }, WL = { low: 52, high: 69, voice: 'f' }; // 여 보통 · 여 낮은 편
function chk(n, user, song, exp) {
  test('Fit ' + n, function () {
    var r = Fit.judge(song, user);
    Object.keys(exp).forEach(function (k) { assert.strictEqual(r[k], exp[k], k + ' 기대 ' + exp[k] + ' 실제 ' + r[k]); });
  });
}
chk(1, U, { low: 45, high: 65 }, { status: 'ok', key: 0, octave: 0, headroom: 2 });
chk(2, U, { low: 50, high: 69 }, { status: 'shift', key: -2, octave: 0, headroom: 0 });
chk(3, U, { low: 40, high: 60 }, { status: 'shift', key: 3, octave: 0 });
chk(4, U, { low: 57, high: 76, gender: 'f' }, { status: 'ok', key: 0, octave: -1, headroom: 3 });
chk(5, U, { low: 47, high: 74 }, { status: 'challenge', key: 5, octave: -1, over: 0, under: 3 });
chk(6, U, { high: 74, gender: 'm' }, { status: 'challenge', key: -6, octave: 0, over: 1, highOnly: true });
chk(7, U, { high: 69, gender: 'm' }, { status: 'shift', key: -2, highOnly: true, lowGuess: false });
chk(8, U, { high: 76, gender: 'f' }, { status: 'ok', key: 0, octave: -1, highOnly: true, lowGuess: true });
chk(9, U, { high: null }, { status: 'unknown' });
chk(10, W, { high: 69, gender: 'm' }, { status: 'shift', key: 5, octave: 0, headroom: 2, highOnly: true, lowGuess: true });
chk(11, U, { high: 79 }, { status: 'ok', key: 0, octave: -1, highOnly: true, lowGuess: false });
chk(12, U, { high: 80, gender: 'm' }, { status: 'hard', key: -6, over: 7 });
// 최저음을 모르는 다른 성별의 곡: 음역 폭을 어림해(남성 곡 19 · 여성 곡 17) 키를 올리고 내리는 쪽도 본다 (설계서 6절 2-나)
chk(13, WN, { high: 69, gender: 'm' }, { status: 'shift', key: 5, octave: 0, over: 0, under: 0, headroom: 0, lowGuess: true });
chk(14, WN, { high: 62, gender: 'm' }, { status: 'ok', key: 0, octave: 1, lowGuess: true });
chk(15, WL, { high: 69, gender: 'm' }, { status: 'ok', key: 0, octave: 0, under: 0, headroom: 0, lowGuess: true }); // 내 음역 폭(17)이 어림한 폭(19)보다 좁으면 내 폭만큼만 잡는다
// 음역이 좁아도 어림만으로 '도전' · '어려움'이 되지 않는다 — 어림한 폭은 내 음역 폭까지만 잡는다
chk(16, { low: 55, high: 70, voice: 'f' }, { high: 69, gender: 'm' }, { status: 'shift', key: 1, octave: 0, over: 0, under: 0, headroom: 0, lowGuess: true });
chk(17, { low: 57, high: 68, voice: 'f' }, { high: 69, gender: 'm' }, { status: 'shift', key: -1, octave: 0, over: 0, under: 0, lowGuess: true });
chk(18, WN, { low: 50, high: 69, gender: 'm' }, { status: 'shift', key: 5, octave: 0, highOnly: false, lowGuess: false }); // 최저음을 알면 어림하지 않는다
chk(19, WN, { high: 74, gender: 'f' }, { status: 'ok', key: 0, octave: 0, highOnly: true, lowGuess: false }); // 같은 성별은 최고음만 본다
// 낮은 쪽은 너그럽게: 2반음까지 '맞음', 넘침 ≤ 2 이면서 2 × 넘침 + 모자람 ≤ 10 이면 '도전' (설계서 6절 3)
chk(21, WN, { low: 43, high: 70, gender: 'm' }, { status: 'challenge', key: 4, octave: 0, over: 0, under: 8 });   // 좋니
chk(22, WN, { low: 42, high: 71, gender: 'm' }, { status: 'challenge', key: 3, octave: 0, over: 0, under: 10 });  // 소주 한잔
chk(23, WN, { low: 41, high: 71, gender: 'm' }, { status: 'hard', key: 3, octave: 0, over: 0, under: 11 });
chk(24, U, { low: 43, high: 68, gender: 'm' }, { status: 'shift', key: -1, octave: 0, over: 0, under: 1 });       // 기억의 습작
chk(25, U, { low: 41, high: 67, gender: 'm' }, { status: 'ok', key: 0, octave: 0, over: 0, under: 2 });
chk(26, U, { low: 40, high: 67, gender: 'm' }, { status: 'challenge', key: 0, octave: 0, over: 0, under: 3 });
chk(27, U, { low: 41, high: 60, gender: 'm' }, { status: 'shift', key: 2, octave: 0, under: 0 });                 // 다 넣을 수 있으면 봐주지 않고 다 넣는다
chk(20, WN, { high: 74 }, { status: 'ok', key: 0, octave: 0, highOnly: true, lowGuess: false }); // 성별을 모르는 곡도 어림하지 않는다

test('Fit: 딱지 · 설명 · 정렬', function () {
  assert.strictEqual(Fit.label(Fit.judge({ low: 45, high: 65 }, U)), '원키');
  assert.strictEqual(Fit.label(Fit.judge({ low: 50, high: 69 }, U)), '−2키');
  assert.strictEqual(Fit.label(Fit.judge({ low: 40, high: 60 }, U)), '+3키');
  assert.strictEqual(Fit.label(Fit.judge({ low: 47, high: 74 }, U)), '도전 · +5키 · 옥타브↓');
  assert.strictEqual(Fit.label({ status: 'challenge', key: 0, octave: 0 }), '도전 · 원키');
  assert.strictEqual(Fit.label(Fit.judge({ high: 80, gender: 'm' }, U)), '어려움');
  assert.strictEqual(Fit.label(Fit.judge({}, U)), '자료 없음');
  var s2 = { low: 50, high: 69 };
  assert.ok(Fit.explain(Fit.judge(s2, U), s2, U).indexOf('키를 2개 낮추면') === 0);
  var s8 = { high: 76, gender: 'f' };
  assert.ok(/한 옥타브 낮춰 부르면 원키로 돼요/.test(Fit.explain(Fit.judge(s8, U), s8, U)));
  assert.ok(/흔한 음역 폭으로 어림했어요/.test(Fit.explain(Fit.judge(s8, U), s8, U)));
  var s7 = { high: 69, gender: 'm' };
  assert.ok(/최고음만으로 판단했어요/.test(Fit.explain(Fit.judge(s7, U), s7, U))); // 같은 성별은 그대로
  assert.strictEqual(Fit.label(Fit.judge(s7, WN)), '+5키');
  assert.strictEqual(Fit.explain(Fit.judge(s7, WN), s7, WN), '키를 5개 올리면 최고음이 내 최고음(3옥타브 레)에 딱 맞아요. 최저음 자료가 없어 흔한 음역 폭으로 어림했어요.');
  // 어림한 최저음이 모자란 경우는 키를 고정했을 때만 나온다(권하는 키에서는 나오지 않는다)
  assert.strictEqual(Fit.explain(Fit.judgeAtKey(s7, WN, 0), s7, WN), '원키로는 최저음이 반음 5개쯤 낮을 것 같아요. 낮은 소절만 한 옥타브 올려 부르면 도전해 볼 만해요. 최저음 자료가 없어 흔한 음역 폭으로 어림했어요.');
  var s6 = { high: 74, gender: 'm' }, s5 = { low: 47, high: 74 };
  assert.strictEqual(Fit.explain(Fit.judge(s6, U), s6, U), '키를 6개 낮춰도 최고음이 반음 1개 높아요. 도전해 볼 만해요. 최저음 자료가 없어 최고음만으로 판단했어요.');
  assert.strictEqual(Fit.explain(Fit.judge(s5, U), s5, U), '원곡보다 한 옥타브 낮춰 키를 5개 올려도 최저음이 반음 3개 낮아요. 도전해 볼 만해요.');
  var s21 = { low: 43, high: 70, gender: 'm' }, s24 = { low: 43, high: 68 }, s25 = { low: 41, high: 67 };
  assert.strictEqual(Fit.explain(Fit.judge(s21, WN), s21, WN), '키를 4개 올려도 최저음이 반음 8개 낮아요. 낮은 소절만 한 옥타브 올려 부르면 도전해 볼 만해요.');
  assert.strictEqual(Fit.explain(Fit.judge(s24, U), s24, U), '키를 1개 낮추면 최고음이 내 최고음(2옥타브 솔)에 딱 맞아요. 최저음은 반음 1개 낮지만 부를 만해요.');
  assert.strictEqual(Fit.explain(Fit.judge(s25, U), s25, U), '원키로 부르면 돼요. 최저음은 반음 2개 낮지만 부를 만해요.');
  // '도전'끼리는 덜 벗어난 곡이 먼저 (키를 덜 바꾸는 것보다)
  assert.ok(Fit.compare({ status: 'challenge', key: -5, over: 0, under: 3, headroom: 0 }, { status: 'challenge', key: 0, over: 0, under: 9, headroom: 0 }) < 0);
  var a = Fit.judge({ low: 45, high: 65 }, U), b = Fit.judge({ low: 50, high: 69 }, U), c = Fit.judge({}, U);
  assert.ok(Fit.compare(a, b) < 0 && Fit.compare(b, c) < 0);
});

// ---- Pitch ----
test('Pitch.detect: 사인파', function () {
  [110, 220, 440, 880].forEach(function (f) {
    var buf = new Float32Array(4096);
    for (var i = 0; i < buf.length; i++) buf[i] = 0.5 * Math.sin(2 * Math.PI * f * i / 48000);
    var hz = Pitch.detect(buf, 48000);
    assert.ok(hz != null && Math.abs(hz - f) / f < 0.01, f + 'Hz 인데 ' + hz);
  });
  assert.strictEqual(Pitch.detect(new Float32Array(4096), 48000), null);
  var quiet = new Float32Array(4096);
  for (var j = 0; j < quiet.length; j++) quiet[j] = 0.005 * Math.sin(2 * Math.PI * 220 * j / 48000);
  assert.strictEqual(Pitch.detect(quiet, 48000), null);
});

function synth(f, sr, harm, n, amp) {
  var buf = new Float32Array(n || 4096);
  for (var i = 0; i < buf.length; i++) {
    var v = 0;
    harm.forEach(function (h, idx) { v += Math.sin(2 * Math.PI * f * h * i / sr) / (idx + 1); });
    buf[i] = (amp || 0.2) * v;
  }
  return buf;
}
function cents(a, b) { return 1200 * Math.log(a / b) / Math.LN2; }

test('Pitch.analyze: 배음 섞인 소리 (48000 · 44100)', function () {
  [82.4, 110, 196, 261.6, 440, 659.3, 880, 1046.5].forEach(function (f) {
    [48000, 44100].forEach(function (sr) {
      var r = Pitch.analyze(synth(f, sr, [1, 2, 3, 4, 5], 4096), sr);
      assert.ok(r.hz != null, f + 'Hz/' + sr + ' 못 찾음');
      assert.ok(Math.abs(cents(r.hz, f)) <= 25, f + 'Hz/' + sr + ' 인데 ' + r.hz);
      assert.ok(r.clarity >= 0.5 && r.clarity <= 1 && r.level > 0.01 && r.level <= 1);
    });
  });
});
test('Pitch.analyze: 기본음이 빠진 소리', function () {
  var r = Pitch.analyze(synth(110, 48000, [2, 3, 4, 5], 4096), 48000);
  assert.ok(r.hz != null && Math.abs(cents(r.hz, 110)) <= 25, '110Hz 인데 ' + (r.hz));
});
test('Pitch.analyze: 잡음 · 무음', function () {
  var noise = new Float32Array(4096);
  var seed = 12345;
  for (var i = 0; i < noise.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; noise[i] = 0.3 * (seed / 0x7fffffff * 2 - 1); }
  var r = Pitch.analyze(noise, 48000);
  assert.strictEqual(r.hz, null);
  assert.ok(r.level > 0.01 && r.clarity >= 0 && r.clarity <= 1);
  var z = Pitch.analyze(new Float32Array(4096), 48000);
  assert.strictEqual(z.hz, null); assert.strictEqual(z.level, 0); assert.strictEqual(z.clarity, 0);
});
// 기계가 느리거나 바쁠 때도 흔들리지 않게, 같은 자리에서 잰 기준 루프(1024 표본 × 지연 202개의 곱셈)와 견준다.
test('Pitch.analyze: 속도 (표본율 48000 · 44100 · 16000 모두 기준 루프의 5배 안)', function () {
  var x = new Float32Array(1024);
  for (var i = 0; i < 1024; i++) x[i] = Math.sin(i * 0.1);
  function ref() {
    var s = 0;
    for (var lag = 0; lag < 202; lag++) { var acf = 0, lim = 1024 - lag; for (var k = 0; k < lim; k++) acf += x[k] * x[k + lag]; s += acf; }
    return s;
  }
  function best(fn) {   // 60회씩 세 번 재서 가장 빠른 값(ms)
    var m = Infinity;
    for (var r = 0; r < 3; r++) {
      var t0 = process.hrtime.bigint();
      for (var j = 0; j < 60; j++) fn();
      m = Math.min(m, Number(process.hrtime.bigint() - t0) / 1e6);
    }
    return m;
  }
  for (var w = 0; w < 30; w++) ref();
  var base = best(ref);
  [48000, 44100, 16000].forEach(function (sr) {
    var buf = synth(196, sr, [1, 2, 3], 4096);
    for (var w2 = 0; w2 < 30; w2++) Pitch.analyze(buf, sr);
    var ms = best(function () { Pitch.analyze(buf, sr); });
    assert.ok(ms < base * 5 + 5, sr + 'Hz: ' + ms.toFixed(1) + 'ms (기준 ' + base.toFixed(1) + 'ms)');
  });
});

// ---- Tracker ----
function feed(tr, from, to, hz, clarity, step) {
  var out = [];
  for (var t = from; t <= to; t += (step || 33)) out.push(tr.push(t, hz, clarity == null ? 0.95 : clarity));
  return out;
}
function lockCount(rs) { return rs.filter(function (r) { return r.locked != null; }).length; }
test('Tracker: 196Hz 600ms 유지 → locked 55 한 번', function () {
  var tr = Pitch.createTracker();
  var rs = feed(tr, 0, 600, 196);
  assert.strictEqual(lockCount(rs), 1);
  assert.strictEqual(rs.filter(function (r) { return r.locked != null; })[0].locked, 55);
  assert.strictEqual(rs[rs.length - 1].note, 55);
  assert.strictEqual(rs[rs.length - 1].progress, 1);
});
test('Tracker: 100ms 옥타브 튐은 locked 안 됨', function () {
  var tr = Pitch.createTracker();
  var rs = feed(tr, 0, 100, 196).concat(feed(tr, 133, 233, 392), feed(tr, 266, 366, 196));
  assert.strictEqual(lockCount(rs), 0);
});
test('Tracker: clarity 낮은 프레임은 무시', function () {
  var tr = Pitch.createTracker();
  var rs = feed(tr, 0, 1000, 196, 0.5);
  assert.strictEqual(lockCount(rs), 0);
  assert.strictEqual(rs[rs.length - 1].midi, null);
  assert.strictEqual(rs[rs.length - 1].note, null);
});
test('Tracker: 120ms 끊김은 유지 · 300ms 끊김은 구간 끝', function () {
  var tr = Pitch.createTracker();
  var rs = feed(tr, 0, 300, 196);
  feed(tr, 330, 420, null, 0);
  rs = feed(tr, 417, 700, 196);
  assert.strictEqual(lockCount(rs), 1, '120ms 끊김 뒤에도 이어져야 함');
  var tr2 = Pitch.createTracker();
  feed(tr2, 0, 300, 196);
  feed(tr2, 330, 600, null, 0);
  var rs2 = feed(tr2, 630, 900, 196);
  assert.strictEqual(lockCount(rs2), 0, '300ms 끊김 뒤에는 새 구간이라 아직 잠기면 안 됨');
  assert.ok(rs2[rs2.length - 1].progress < 1);
});
test('Tracker: 미끄러지는 동안 locked 없음, 멈춰 유지하면 locked', function () {
  var tr = Pitch.createTracker();
  var rs = [], t = 0, m = 50;
  for (; t <= 990; t += 33, m += 0.33) rs.push(tr.push(t, 440 * Math.pow(2, (m - 69) / 12), 0.95));
  assert.strictEqual(lockCount(rs), 0);
  var hz = 440 * Math.pow(2, (m - 69) / 12);
  rs = feed(tr, t, t + 700, hz);
  assert.strictEqual(lockCount(rs), 1);
});
test('Tracker: reset', function () {
  var tr = Pitch.createTracker();
  feed(tr, 0, 300, 196);
  tr.reset();
  var r = tr.push(333, null, 0);
  assert.strictEqual(r.note, null); assert.strictEqual(r.midi, null); assert.strictEqual(r.progress, 0);
  assert.strictEqual(lockCount(feed(tr, 400, 800, 196)), 0);
  assert.strictEqual(lockCount(feed(tr, 833, 1000, 196)), 1);
});

// ---- Sound ----
var Sound = require('../site/js/sound.js');
test('Sound: freq · Node 에서는 못 냄', function () {
  assert.strictEqual(Sound.freq(69), 440);
  assert.ok(Math.abs(Sound.freq(57) - 220) < 1e-9);
  assert.strictEqual(Sound.supported(), false);
  assert.strictEqual(Sound.play(60), false);
  Sound.stop();
  assert.strictEqual(Sound.DEFAULT_MS, 1200);
});

// ---- FX (순수 함수) ----
test('FX: pitchColor 양끝 · 범위 밖 · 보간', function () {
  assert.strictEqual(FX.pitchColor(36), 'rgb(61, 90, 254)');
  assert.strictEqual(FX.pitchColor(84), 'rgb(255, 159, 67)');
  assert.strictEqual(FX.pitchColor(0), 'rgb(61, 90, 254)');
  assert.strictEqual(FX.pitchColor(200), 'rgb(255, 159, 67)');
  assert.strictEqual(FX.pitchColor(36 + 0.35 * 48), 'rgb(139, 92, 246)');
  assert.strictEqual(FX.pitchColor(60), 'rgb(188, 82, 200)');
});
test('FX: pitchTint 는 흰색 35% 섞기', function () {
  assert.strictEqual(FX.pitchTint(36), 'rgb(129, 148, 254)');
});
test('FX: LED 세그먼트 표 0~9', function () {
  var want = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  for (var d = 0; d <= 9; d++) assert.strictEqual(FX.SEG[d], want[d]);
  assert.strictEqual(FX.enabled(), false);   // Node 에는 화면이 없다
});

// ---- 자료 ----
test('자료: data.js', function () {
  var code = fs.readFileSync(path.join(__dirname, '../site/data/data.js'), 'utf8');
  var win = {};
  vm.runInNewContext(code, { window: win });
  var d = win.KARAOKE_DATA;
  assert.ok(d.songs.length >= 1);
  var tjs = {};
  d.songs.forEach(function (s) { tjs[s.tj] = true; });
  Object.keys(d.chart.ranks).forEach(function (g) {
    d.chart.ranks[g].forEach(function (n) { assert.ok(tjs[n], g + ' 차트의 ' + n + ' 이 songs 에 없음'); });
    if (!d.chart.prev) return;
    // 순위 변화: 순위마다 하나씩이고, 옮기기 전 순위(지금 순위 + 오른 계단)는 1 이상이며 서로 겹치지 않는다
    var mv = d.chart.moves[g], seen = {};
    assert.strictEqual(mv.length, d.chart.ranks[g].length, g);
    mv.forEach(function (m, i) {
      if (m === null) return;
      var old = i + 1 + m;
      assert.ok(old >= 1 && !seen[old], g + ' ' + (i + 1) + '위의 변화가 이상함');
      seen[old] = true;
    });
  });
});

// ---- Stage: 측정 무대의 순수 함수 (tests/stage_tests.js) ----
require('./stage_tests.js')(test, assert);

// ---- Remote: 부를 곡 목록 · 번호 크게 보기 (tests/remote_tests.js) ----
require('./remote_tests.js')(test, assert);

// ---- Keys: 곡마다 내가 고른 키 (tests/keys_tests.js) ----
require('./keys_tests.js')(test, assert);

// ---- Find: 노래방 회사 곡 검색 주소 (tests/find_tests.js) ----
require('./find_tests.js')(test, assert);

// ---- 모둠 판정 · 공유 링크 · 노래로 추정 (tests/logic3b_tests.js) ----
require('./logic3b_tests.js')(test, assert);
require('./logic4_tests.js')(test, assert);
require('./spiral_tests.js')(test, assert);
require('./cover_tests.js')(test, assert);
require('./deck_tests.js')(test, assert);
require('./tower_tests.js')(test, assert);

// ---- PWA: 서비스 워커 · manifest (tests/pwa_tests.js) ----
require('./pwa_tests.js')(test, assert);

Promise.all(pending).then(function () {
  console.log('\n통과 ' + pass + ' / 실패 ' + fail);
  process.exit(fail ? 1 : 0);
});
