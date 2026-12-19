// 시험: node tests/run.js  (외부 패키지 없이 assert 만 사용)
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var Notes = require('../site/js/notes.js');
var Fit = require('../site/js/fit.js');
var Pitch = require('../site/js/pitch.js');
var FX = require('../site/js/fx.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('통과  ' + name); }
  catch (e) { fail++; console.log('실패  ' + name + '\n      ' + e.message); }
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
chk(7, U, { high: 69, gender: 'm' }, { status: 'shift', key: -2, highOnly: true });
chk(8, U, { high: 76, gender: 'f' }, { status: 'ok', key: 0, octave: -1, highOnly: true });
chk(9, U, { high: null }, { status: 'unknown' });
chk(10, W, { high: 69, gender: 'm' }, { status: 'shift', key: -5, octave: 1, highOnly: true });
chk(11, U, { high: 79 }, { status: 'ok', key: 0, octave: -1, highOnly: true });
chk(12, U, { high: 80, gender: 'm' }, { status: 'hard', key: -6, over: 7 });

test('Fit: 딱지 · 설명 · 정렬', function () {
  assert.strictEqual(Fit.label(Fit.judge({ low: 45, high: 65 }, U)), '원키');
  assert.strictEqual(Fit.label(Fit.judge({ low: 50, high: 69 }, U)), '−2키');
  assert.strictEqual(Fit.label(Fit.judge({ low: 40, high: 60 }, U)), '+3키');
  assert.strictEqual(Fit.label(Fit.judge({ low: 47, high: 74 }, U)), '도전 · 옥타브↓');
  assert.strictEqual(Fit.label(Fit.judge({ high: 80, gender: 'm' }, U)), '어려움');
  assert.strictEqual(Fit.label(Fit.judge({}, U)), '자료 없음');
  var s2 = { low: 50, high: 69 };
  assert.ok(Fit.explain(Fit.judge(s2, U), s2, U).indexOf('키를 2개 낮추면') === 0);
  var s8 = { high: 76, gender: 'f' };
  assert.ok(/한 옥타브 낮춰 부르면 원키로 돼요/.test(Fit.explain(Fit.judge(s8, U), s8, U)));
  assert.ok(/최고음만으로 판단했어요/.test(Fit.explain(Fit.judge(s8, U), s8, U)));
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
  });
});

console.log('\n통과 ' + pass + ' / 실패 ' + fail);
process.exit(fail ? 1 : 0);
