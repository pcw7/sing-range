#!/usr/bin/env node
// 판정 규칙(site/js/fit.js)을 바꿀 때 전후를 견준다.
//
//   node tools/fit_compare.js [옛 커밋(기본 HEAD)] [--examples N] [--range 최저-최고-m|f ...]
//
// 옛 커밋의 판정 코드와 지금 작업 폴더의 판정 코드를, 최고음이 있는 모든 곡 × 대략 고르기의 여섯 음역에 돌려
// 상태 분포(원키 · 키 조절 · 도전 · 어려움)와 달라진 곡 수를 보여 준다. --range 로 다른 음역을 더 볼 수 있다(예: 57-73-f).
// 저장소 밖(임시 폴더)에 옛 코드를 풀어 쓰고, 끝나면 지운다. 아무것도 고치지 않는다.
var fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');

var root = path.join(__dirname, '..');
var args = process.argv.slice(2), rev = 'HEAD', examples = 0, extra = [];
for (var i = 0; i < args.length; i++) {
  if (args[i] === '--examples') examples = parseInt(args[++i], 10) || 0;
  else if (args[i] === '--range') {
    var m = /^(\d+)-(\d+)-([mf])$/.exec(args[++i] || '');
    if (!m) { console.error('--range 는 최저-최고-m|f 꼴로 적는다 (예: 57-73-f)'); process.exit(2); }
    extra.push([(m[3] === 'm' ? '남 ' : '여 ') + m[1] + '–' + m[2], +m[1], +m[2], m[3]]);
  } else rev = args[i];
}

function show(file) { return cp.execFileSync('git', ['show', rev + ':' + file], { cwd: root, maxBuffer: 1 << 26 }); }
var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fitcmp-'));
var OLD, NEW, songs;
try {
  ['fit.js', 'notes.js'].forEach(function (f) { fs.writeFileSync(path.join(tmp, f), show('site/js/' + f)); });
  OLD = require(path.join(tmp, 'fit.js'));
  NEW = require(path.join(root, 'site/js/fit.js'));
  global.window = {};
  require(path.join(root, 'site/data/data.js'));
  songs = global.window.KARAOKE_DATA.songs.filter(function (s) { return s.high != null; });
  delete global.window;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

var PRESETS = [['남 낮은 편', 40, 62, 'm'], ['남 보통', 43, 67, 'm'], ['남 높은 편', 45, 71, 'm'],
  ['여 낮은 편', 52, 69, 'f'], ['여 보통', 55, 74, 'f'], ['여 높은 편', 57, 77, 'f']].concat(extra);
var ST = ['ok', 'shift', 'challenge', 'hard'];
function dist(list, fit, u) {
  var c = { ok: 0, shift: 0, challenge: 0, hard: 0, unknown: 0 };
  list.forEach(function (s) { c[fit.judge(s, u).status]++; });
  return ST.map(function (k) { return c[k]; }).join(' · ');
}
function same(a, b) { return a.status === b.status && a.key === b.key && a.octave === b.octave && a.over === b.over && a.under === b.under; }

console.log('옛 판정: ' + rev + ' / 새 판정: 작업 폴더 — 최고음 있는 곡 ' + songs.length + '곡 (원키 · 키 조절 · 도전 · 어려움)');
PRESETS.forEach(function (p) {
  var u = { low: p[1], high: p[2], voice: p[3] };
  // 성별이 다르고 최저음이 없는 곡(어림이 쓰이는 곡)과 그 밖의 곡을 따로 센다
  var cross = songs.filter(function (s) { return s.low == null && (s.gender === 'm' || s.gender === 'f') && s.gender !== u.voice; });
  var rest = songs.filter(function (s) { return cross.indexOf(s) < 0; });
  var changed = songs.filter(function (s) { return !same(OLD.judge(s, u), NEW.judge(s, u)); });
  var restChanged = changed.filter(function (s) { return rest.indexOf(s) >= 0; }).length;
  console.log(p[0] + ' (' + p[1] + '–' + p[2] + ')');
  console.log('  전체 ' + songs.length + '곡: ' + dist(songs, OLD, u) + '  →  ' + dist(songs, NEW, u) + '   달라진 곡 ' + changed.length);
  console.log('  다른 성별 · 최저음 없음 ' + cross.length + '곡: ' + dist(cross, OLD, u) + '  →  ' + dist(cross, NEW, u));
  console.log('  그 밖 ' + rest.length + '곡 중 달라진 곡 ' + restChanged);
  changed.slice(0, examples).forEach(function (s) {
    console.log('    ' + String(s.title).slice(0, 18) + ' / ' + String(s.artist).slice(0, 10) + ' (최고 ' + s.high + '): ' +
      OLD.label(OLD.judge(s, u)) + ' → ' + NEW.label(NEW.judge(s, u)));
  });
});
