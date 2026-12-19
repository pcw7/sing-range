// 묶음 3b 논리 시험: 모둠 판정 · 공유 링크 · 음역 추정 (tests/run.js 가 연결한다)
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var Fit = require('../site/js/fit.js');
var Share = require('../site/js/share.js');
var Guess = require('../site/js/guess.js');

module.exports = function (test, assert) {
  var win = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/data/data.js'), 'utf8'), { window: win });
  var SONGS = win.KARAOKE_DATA.songs;
  var WITH_HIGH = SONGS.filter(function (s) { return s.high != null; });
  var RANGES = [[40, 62, 'm'], [43, 67, 'm'], [45, 71, 'm'], [52, 69, 'f'], [55, 74, 'f'], [57, 77, 'f']].map(function (r) {
    return { low: r[0], high: r[1], voice: r[2] };
  });
  var A = RANGES[1], B = RANGES[4]; // 남 43–67, 여 55–74
  var FIELDS = ['status', 'key', 'over', 'under', 'octave'];
  var MORE = FIELDS.concat(['underRaw', 'lowGuess', 'highOnly', 'headroom']);
  // 판정에 최저음(자료 또는 어림값)을 쓰는가 — 판정 코드와 따로 적어 둔 규칙: 자료가 있거나, 곡과 부르는 사람의 성별이 다를 때
  function hasLow(s, u) { return s.low != null || ((s.gender === 'm' || s.gender === 'f') && s.gender !== u.voice); }

  test('모둠: 한 명짜리 = 혼자 판정 (실제 자료 × 6음역)', function () {
    assert.ok(WITH_HIGH.length > 100);
    WITH_HIGH.forEach(function (s) {
      RANGES.forEach(function (u) {
        var g = Fit.judgeGroup(s, [u]), j = Fit.judge(s, u);
        MORE.forEach(function (f) { assert.strictEqual(g[f], j[f], s.tj + ' ' + f + ' ' + u.low + '-' + u.high); });
        assert.strictEqual(j.lowGuess, s.low == null && hasLow(s, u));
        assert.strictEqual(g.mixedOctave, false);
        assert.strictEqual(g.members.length, 1);
        assert.strictEqual(g.group, true);
        assert.strictEqual(g.avgPos, null);
      });
    });
  });

  test('판정: 어림한 최저음만으로는 안 맞는다고 하지 않는다 (실제 자료 × 넓은 · 좁은 음역)', function () {
    var us = RANGES.concat([[57, 73, 'f'], [57, 68, 'f'], [60, 60, 'f'], [45, 58, 'm'], [50, 55, 'm']].map(function (r) {
      return { low: r[0], high: r[1], voice: r[2] };
    }));
    var seen = 0;
    WITH_HIGH.forEach(function (s) {
      us.forEach(function (u) {
        var j = Fit.judge(s, u);
        if (!j.lowGuess) return;
        seen++;
        // 권하는 키에서는 어림한 최저음이 내 음역 안에 들어온다 → 상태는 최고음으로만 갈린다
        assert.strictEqual(j.under, 0, s.tj + ' under ' + u.low + '-' + u.high);
        assert.strictEqual(j.underRaw, 0, s.tj + ' underRaw ' + u.low + '-' + u.high);
        assert.strictEqual(j.status === 'ok' || j.status === 'shift', j.over === 0);
        assert.ok(Math.abs(j.key) <= 6 && Math.abs(j.octave) <= 1);
        if (j.over === 0) assert.ok(j.headroom >= 0);
      });
    });
    assert.ok(seen > 1000);
  });

  test('모둠: 최고음 자료 없는 곡은 unknown', function () {
    var g = Fit.judgeGroup({ tj: 1 }, [A, B]);
    assert.strictEqual(g.status, 'unknown');
    assert.strictEqual(g.group, true);
  });

  test('모둠: 두 명이 각자 다른 옥타브를 골라 같은 키로 맞는다', function () {
    // 남 43–67 은 원곡 그대로, 여 55–74 는 한 옥타브 높여(+12) 부르면 맞는 곡: 45–65 → 57–77?  여 최고 74 라서 안 맞음 → 55–74 에 맞게 조정
    var s = { low: 45, high: 62, gender: 'm' }; // 남: 원키 / 여: +12 → 57–74 안
    var g = Fit.judgeGroup(s, [A, B]);
    assert.strictEqual(g.status, 'ok');
    assert.strictEqual(g.key, 0);
    assert.strictEqual(g.mixedOctave, true);
    assert.strictEqual(g.octave, 0);
    assert.strictEqual(g.members.length, 2);
    assert.strictEqual(g.members[0].octave, 0);
    assert.strictEqual(g.members[1].octave, 1);
    // 순서를 바꾸면 members 도 바뀐다
    var g2 = Fit.judgeGroup(s, [B, A]);
    assert.strictEqual(g2.members[0].octave, 1);
    assert.strictEqual(g2.members[1].octave, 0);
    assert.strictEqual(g2.key, 0);
  });

  test('모둠: 옥타브가 모두 같으면 mixedOctave 가 거짓이고 octave 값을 돌려준다', function () {
    var s = { low: 45, high: 62, gender: 'm' };
    var g = Fit.judgeGroup(s, [A, A]);
    assert.strictEqual(g.mixedOctave, false);
    assert.strictEqual(g.octave, 0);
    var s2 = { low: 57, high: 74 };
    var g2 = Fit.judgeGroup(s2, [A, { low: 40, high: 66, voice: 'm' }]);
    assert.strictEqual(g2.mixedOctave, false);
    assert.strictEqual(g2.octave, g2.members[0].octave);
  });

  test('모둠: 누구에게도 안 맞으면 hard', function () {
    var s = { low: 30, high: 88, gender: 'm' };
    var g = Fit.judgeGroup(s, [A, B]);
    assert.strictEqual(g.status, 'hard');
    assert.ok(g.over > 2 || g.under > 3);
  });

  test('모둠: 키 하나로 둘 다 맞추는 키 조절', function () {
    var s = { low: 50, high: 69, gender: 'm' }; // 남 A 는 -2 키가 필요
    var g = Fit.judgeGroup(s, [A, A]);
    assert.strictEqual(g.status, 'shift');
    assert.strictEqual(g.key, -2);
    assert.strictEqual(g.headroom, 0);
  });

  function combos() {
    var out = [];
    RANGES.forEach(function (a, i) {
      out.push([a]);
      RANGES.forEach(function (b, j) { if (j >= i) out.push([a, b]); });
    });
    out.push([RANGES[0], RANGES[2], RANGES[3]], RANGES.slice());
    return out;
  }

  test('모둠: key 에서 구성원 judgeAtKey 가 members 와 같고 over · under 는 최댓값', function () {
    var cs = combos();
    SONGS.forEach(function (s, idx) {
      if (s.high == null || idx % 3) return;
      cs.forEach(function (us) {
        var g = Fit.judgeGroup(s, us);
        assert.strictEqual(g.members.length, us.length);
        var mo = 0, mu = 0, mr = 0, hr = Infinity;
        us.forEach(function (u, i) {
          var m = Fit.judgeAtKey(s, u, g.key);
          assert.deepStrictEqual(g.members[i], m);
          mo = Math.max(mo, m.over); mu = Math.max(mu, m.under); mr = Math.max(mr, m.underRaw); hr = Math.min(hr, m.headroom);
        });
        assert.strictEqual(g.over, mo);
        assert.strictEqual(g.under, mu);
        assert.strictEqual(g.underRaw, mr);
        assert.strictEqual(g.headroom, hr);
        // 모두 최고음만 보는 모둠은 키를 낮추기만 한다. 최저음을 알거나 어림해 쓰는 사람이 있으면 올리는 쪽도 본다.
        if (!us.some(function (u) { return hasLow(s, u); })) assert.ok(g.key <= 0 && g.key >= -6);
        else assert.ok(Math.abs(g.key) <= 6);
      });
    });
  });

  test('모둠: 모든 후보 키를 직접 돌려 본 것보다 나쁘지 않다', function () {
    var cs = combos();
    SONGS.forEach(function (s, idx) {
      if (s.high == null || idx % 3 !== 1) return;
      cs.forEach(function (us) {
        // 고르는 순서: [등급(0 음역 안 · 1 도전 · 2 그 밖), 넘침 × 2 + 모자람, 가장 큰 넘침, 봐주기 전의 모자람, |키|]
        var rk = function (o, n) { return (o === 0 && n === 0) ? 0 : (o <= 2 && n <= 3) ? 1 : 2; };
        var g = Fit.judgeGroup(s, us), mine = [rk(g.over, g.under), 2 * g.over + g.under, g.over, g.underRaw, Math.abs(g.key)];
        var top = us.some(function (u) { return hasLow(s, u); }) ? 6 : 0;
        for (var k = -6; k <= top; k++) {
          var mo = 0, mu = 0, mr = 0;
          us.forEach(function (u) { var m = Fit.judgeAtKey(s, u, k); mo = Math.max(mo, m.over); mu = Math.max(mu, m.under); mr = Math.max(mr, m.underRaw); });
          var t = [rk(mo, mu), 2 * mo + mu, mo, mr, Math.abs(k)], worse = false;
          for (var i = 0; i < t.length; i++) { if (t[i] !== mine[i]) { worse = t[i] < mine[i]; break; } }
          assert.ok(!worse, s.tj + ' 키 ' + k + ' 가 더 좋음');
        }
      });
    });
  });

  test('모둠: 최저음을 모르는 다른 성별의 곡은 키를 올리는 쪽도 본다', function () {
    // 여 둘이 남성 곡(최고 69): 예전에는 한 옥타브 올려 −6키(도전)였다. 이제는 +5키로 맞는다.
    var g = Fit.judgeGroup({ high: 69, gender: 'm' }, [B, B]);
    assert.deepStrictEqual([g.status, g.key, g.octave, g.mixedOctave, g.lowGuess, g.highOnly], ['shift', 5, 0, false, true, true]);
    // 남 + 여가 남성 곡: 남(같은 성별)은 최고음만 보니 키를 올릴 수 없다 → 여가 한 옥타브 올리고 −6키
    var g2 = Fit.judgeGroup({ high: 69, gender: 'm' }, [A, B]);
    assert.deepStrictEqual([g2.status, g2.key, g2.over, g2.under, g2.mixedOctave], ['challenge', -6, 1, 0, true]);
    assert.deepStrictEqual([g2.members[0].octave, g2.members[1].octave, g2.members[0].lowGuess, g2.members[1].lowGuess], [0, 1, false, true]);
    assert.strictEqual(g2.lowGuess, true);
    // 남 + 여가 여성 곡(최고 76): 여는 −2키, 남은 한 옥타브 낮춰 같은 키로 맞는다
    var g3 = Fit.judgeGroup({ high: 76, gender: 'f' }, [A, B]);
    assert.deepStrictEqual([g3.status, g3.key, g3.mixedOctave, g3.members[0].octave, g3.members[1].octave], ['shift', -2, true, -1, 0]);
    // 같은 성별끼리(남 둘 · 남성 곡)는 예전 그대로 낮추기만 한다
    var g4 = Fit.judgeGroup({ high: 69, gender: 'm' }, [A, A]);
    assert.deepStrictEqual([g4.status, g4.key, g4.lowGuess], ['shift', -2, false]);
  });

  test('judgeAtKey: 최고음만 있는 곡과 성별이 다른 곡', function () {
    var r = Fit.judgeAtKey({ high: 76, gender: 'f' }, A, 0);
    assert.strictEqual(r.octave, -1);
    assert.strictEqual(r.highOnly, true);
    assert.strictEqual(r.lowGuess, true);
    assert.strictEqual(r.status, 'ok');
    // 여 55–74 가 남성 곡(최고 69 → 최저를 50 으로 어림)을 부를 때
    var m69 = { high: 69, gender: 'm' };
    var r5 = Fit.judgeAtKey(m69, B, 5), r3 = Fit.judgeAtKey(m69, B, 3), r0 = Fit.judgeAtKey(m69, B, 0);
    assert.deepStrictEqual([r5.status, r5.octave, r5.under, r5.underRaw], ['shift', 0, 0, 0]);
    assert.deepStrictEqual([r3.status, r3.octave, r3.under, r3.underRaw], ['shift', 0, 0, 2]); // 2반음까지는 봐준다
    assert.deepStrictEqual([r0.status, r0.octave, r0.under, r0.underRaw], ['challenge', 0, 3, 5]);
    assert.strictEqual(Fit.judgeAtKey({ high: 70, gender: 'm' }, A, 0).lowGuess, false); // 같은 성별은 어림하지 않는다
    assert.strictEqual(Fit.judgeAtKey({ high: 76 }, A, 0).octave, -1); // 성별 모름 + 키로도 못 푸는 넘침 → −12 도 시도
    assert.strictEqual(Fit.judgeAtKey({ high: 70 }, A, 0).octave, 0); // 키를 낮추면 풀리니 옥타브는 그대로
    assert.strictEqual(Fit.judgeAtKey({ high: 70, gender: 'm' }, A, 0).octave, 0);
    assert.strictEqual(Fit.judgeAtKey({}, A, 0).status, 'unknown');
  });

  test('memberText: 문구 6가지', function () {
    assert.strictEqual(Fit.memberText({ status: 'ok', octave: 0, over: 0, under: 0 }), '잘 맞아요');
    assert.strictEqual(Fit.memberText({ status: 'shift', octave: -1, over: 0, under: 0 }), '한 옥타브 낮춰 부르면 맞아요');
    assert.strictEqual(Fit.memberText({ status: 'shift', octave: 1, over: 0, under: 0 }), '한 옥타브 높여 부르면 맞아요');
    assert.strictEqual(Fit.memberText({ status: 'challenge', octave: 0, over: 2, under: 0 }), '최고음이 반음 2개 높아요');
    assert.strictEqual(Fit.memberText({ status: 'challenge', octave: 0, over: 0, under: 1 }), '최저음이 반음 1개 낮아요');
    assert.strictEqual(Fit.memberText({ status: 'challenge', octave: 0, over: 0, under: 2, lowGuess: true }), '최저음이 반음 2개쯤 낮아요');
    assert.strictEqual(Fit.memberText({ status: 'hard', octave: 0, over: 3, under: 1 }), '최고음이 반음 3개 높고 최저음이 반음 1개 낮아요');
    assert.strictEqual(Fit.memberText({ status: 'challenge', octave: -1, over: 2, under: 0 }), '한 옥타브 낮춰도 최고음이 반음 2개 높아요');
    assert.strictEqual(Fit.memberText({ status: 'unknown', octave: 0, over: 0, under: 0 }), '');
  });

  // ---- Share ----
  test('Share: 왕복', function () {
    [{ low: 43, high: 67, voice: 'm', name: '민수' }, { low: 55, high: 74, voice: 'f', name: '' },
     { low: 24, high: 96, voice: 'f', name: 'a&b=c#d%e 😀' }, { low: 40, high: 40, voice: 'm', name: 'x' }].forEach(function (o) {
      var h = Share.encode(o);
      assert.ok(!/[#]/.test(h) && h.indexOf('&n=') === h.lastIndexOf('&n=') && !/\s/.test(h));
      assert.deepStrictEqual(Share.decode(h), o);
      assert.deepStrictEqual(Share.decode('#' + h), o);
    });
    assert.strictEqual(Share.encode({ low: 43, high: 67, voice: 'm' }), 'r=m43-67');
    assert.strictEqual(Share.encode({ low: 43, high: 67, voice: 'm', name: '민수' }), 'r=m43-67&n=%EB%AF%BC%EC%88%98');
    assert.strictEqual(Share.decode('r=m43-67').name, '');
  });

  test('Share: 잘못된 입력은 null', function () {
    ['', '#', 'r=m43-67x', 'r=x43-67', 'r=m23-67', 'r=m43-97', 'r=m70-60', 'r=m43.5-67', 'r=m4a-67', 'r=m-43-67', 'r=m43-', 'r=43-67',
     'n=abc', 'r=', 'r=M43-67', 'r=m43-67-1', 'zzz'].forEach(function (h) {
      assert.strictEqual(Share.decode(h), null, JSON.stringify(h));
    });
    assert.strictEqual(Share.decode(null), null);
    assert.strictEqual(Share.decode(undefined), null);
  });

  test('Share: 다른 키가 섞여도 읽고, 깨진 % 이름은 빈 이름', function () {
    var d = Share.decode('#x=1&r=f55-74&y&n=%ED%95%9C&z=2');
    assert.deepStrictEqual(d, { low: 55, high: 74, voice: 'f', name: '한' });
    assert.deepStrictEqual(Share.decode('r=m43-67&n=%E0%A4%A'), { low: 43, high: 67, voice: 'm', name: '' });
    assert.strictEqual(Share.decode('r=m43-67&n=%').name, '');
  });

  test('Share: cleanName', function () {
    assert.strictEqual(Share.cleanName('  민\n수\t\u0000 '), '민수');
    assert.strictEqual(Share.cleanName('가나다라마바사아자차카타파하가나다라마바사아자차'), '가나다라마바사아자차카타파하가나다라마바');
    assert.strictEqual(Share.cleanName('가나다라마바사아자차카타파하가나다라마바').length, 20);
    assert.strictEqual(Share.cleanName(null), '');
    assert.strictEqual(Share.cleanName(undefined), '');
    var long = Share.encode({ low: 43, high: 67, voice: 'm', name: new Array(50).join('가') });
    assert.strictEqual(Share.decode(long).name.length, 20);
    // 디코딩된 이름의 제어 문자도 지운다
    assert.strictEqual(Share.decode('r=m43-67&n=a%0Ab').name, 'ab');
  });

  test('Share: url 은 기존 # 를 갈아 끼운다', function () {
    var o = { low: 43, high: 67, voice: 'm', name: '민수' };
    assert.strictEqual(Share.url('https://x.io/app/', o), 'https://x.io/app/#' + Share.encode(o));
    assert.strictEqual(Share.url('https://x.io/app/#old=1#r=f1-2', o), 'https://x.io/app/#' + Share.encode(o));
    assert.deepStrictEqual(Share.decode(Share.url('file:///a/index.html?x=1#zz', o).split('#')[1]), o);
    // 주소에 붙어 온 ? 값(추적 값 등)은 공유 주소로 넘기지 않는다
    assert.strictEqual(Share.url('https://x.io/app/?fbclid=abc&t=1#r=f1-2', o), 'https://x.io/app/#' + Share.encode(o));
    assert.strictEqual(Share.url('file:///a/index.html?x=1#zz', o), 'file:///a/index.html#' + Share.encode(o));
  });

  // ---- Guess ----
  function fake(voice, from, to) {
    var out = [];
    for (var h = from; h <= to; h++) out.push({ tj: (voice === 'm' ? 1000 : 2000) + h, gender: voice, high: h, pop: h });
    return out;
  }
  function play(songs, voice, limit) {
    var st = Guess.create(songs, voice), asked = {}, n = 0, s;
    while ((s = Guess.next(st))) {
      assert.ok(!asked[s.tj], '같은 곡을 또 물음');
      asked[s.tj] = true;
      assert.strictEqual(s.gender, voice);
      Guess.answer(st, s.tj, s.high <= limit ? 'ok' : 'high');
      n++;
      assert.ok(n <= 6);
    }
    return { st: st, n: n };
  }

  test('Guess: 한계 67 인 남성은 6문항 안에 65~67', function () {
    var songs = fake('m', 50, 85).concat(fake('f', 50, 90));
    var r = play(songs, 'm', 67), res = Guess.result(r.st);
    assert.ok(r.n <= 6);
    assert.ok(res.high >= 65 && res.high <= 67, 'high ' + res.high);
    assert.strictEqual(res.low, res.high - 24);
    assert.strictEqual(res.answered, r.n);
    assert.deepStrictEqual(Guess.progress(r.st), { answered: r.n, max: 6 });
  });

  test('Guess: 한계가 어디든 6문항 안에 한계 −2 ~ 한계', function () {
    var songs = fake('m', 50, 85);
    for (var L = 58; L <= 76; L++) {
      var r = play(songs, 'm', L), res = Guess.result(r.st);
      assert.ok(res.high <= L && res.high >= L - 2, L + ' → ' + res.high);
    }
  });

  test("Guess: 'unknown' 만 답하면 result null, next 는 결국 null", function () {
    var st = Guess.create(fake('f', 55, 90), 'f'), s, n = 0;
    assert.strictEqual(Guess.result(st), null);
    while ((s = Guess.next(st))) { Guess.answer(st, s.tj, 'unknown'); n++; assert.ok(n < 100); }
    assert.strictEqual(Guess.result(st), null);
    assert.strictEqual(Guess.next(st), null);
    assert.deepStrictEqual(Guess.progress(st), { answered: 0, max: 6 });
  });

  test('Guess: 인기차트에 있는 곡을 먼저 묻고, 남지 않았을 때만 차트 밖 곡을 묻는다', function () {
    // 구간 가운데(66)에 딱 맞는 차트 밖 곡이 있어도, 조금 떨어진 차트 곡(63)을 먼저 묻는다
    var songs = [
      { tj: 1, gender: 'm', high: 66, pop: null }, { tj: 2, gender: 'm', high: 63, pop: 40 },
      { tj: 3, gender: 'm', high: 70, pop: null }, { tj: 4, gender: 'm', high: 60, pop: null }
    ];
    var st = Guess.create(songs, 'm');
    assert.strictEqual(Guess.next(st).tj, 2);
    Guess.answer(st, 2, 'ok');                       // 63 은 편하다 → 구간 (63, 77]
    var n = Guess.next(st);
    assert.strictEqual(n.tj, 3);                     // 차트 곡이 남지 않았으니 차트 밖 곡 중 가운데(70)에 가까운 곡
    Guess.answer(st, 3, 'high');                     // 70 은 높다 → 구간 (63, 69]
    assert.strictEqual(Guess.next(st).tj, 1);
    Guess.answer(st, 1, 'ok');
    assert.strictEqual(Guess.result(st).high, 66);
  });

  test('Guess: 실제 자료에서 모르는 노래만 답해도 14곡 모두 차트 곡을 묻는다', function () {
    global.window = global.window || {};
    require('../site/data/data.js');
    var all = global.window.KARAOKE_DATA.songs;
    ['m', 'f'].forEach(function (v) {
      var st = Guess.create(all, v), s, n = 0;
      while ((s = Guess.next(st))) { assert.ok(s.pop != null, v + ' 차트 밖 곡을 물음: ' + s.title); Guess.answer(st, s.tj, 'unknown'); n++; }
      assert.strictEqual(n, 14);
    });
  });

  test('Guess: 첫 질문은 구간 가운데, 인기 곡 우선, 다른 성별 · 최고음 없는 곡은 제외', function () {
    var songs = [
      { tj: 1, gender: 'm', high: 66, pop: 5 }, { tj: 2, gender: 'm', high: 66, pop: 2 },
      { tj: 3, gender: 'f', high: 66, pop: 1 }, { tj: 4, gender: 'm', high: null, pop: 1 }, { tj: 5, gender: null, high: 66, pop: 1 }
    ];
    var st = Guess.create(songs, 'm');
    assert.strictEqual(Guess.next(st).tj, 2); // 가운데 66, 같으면 pop 이 작은 곡
    Guess.answer(st, 2, 'unknown');
    assert.strictEqual(Guess.next(st).tj, 1);
    Guess.answer(st, 1, 'unknown');
    assert.strictEqual(Guess.next(st), null);
    assert.strictEqual(Guess.next(Guess.create(songs, 'f')).tj, 3);
  });

  test('Guess: low 계산(남 −24, 여 −19, 36 아래로 안 내려감)', function () {
    var st = Guess.create([{ tj: 1, gender: 'm', high: 60, pop: 1 }, { tj: 2, gender: 'f', high: 70, pop: 1 }, { tj: 3, gender: 'f', high: 62, pop: 1 }], 'm');
    Guess.answer(st, 1, 'ok');
    var r = Guess.result(st);
    assert.strictEqual(r.high, 60); assert.strictEqual(r.low, 36);
    var sf = Guess.create([{ tj: 2, gender: 'f', high: 70, pop: 1 }], 'f');
    Guess.answer(sf, 2, 'ok');
    assert.deepStrictEqual([Guess.result(sf).low, Guess.result(sf).high], [51, 70]);
    var sh = Guess.create([{ tj: 2, gender: 'f', high: 70, pop: 1 }], 'f');
    Guess.answer(sh, 2, 'high'); // 'ok' 가 없으면 high = hi = 69
    assert.strictEqual(Guess.result(sh).high, 69);
    assert.strictEqual(Guess.result(sh).sure, false);
    var big = Guess.create([{ tj: 9, gender: 'm', high: 77, pop: 1 }], 'm');
    Guess.answer(big, 9, 'ok');
    assert.strictEqual(Guess.result(big).sure, true); // 77 에서 lo = hi
  });

  test('Guess: 실제 자료로 한계 60~80 흉내 — 편하다고 답한 곡보다 높게 추정하지 않는다', function () {
    ['m', 'f'].forEach(function (voice) {
      for (var L = 60; L <= 80; L++) {
        var st = Guess.create(SONGS, voice), s, n = 0, maxOk = -1, minHigh = Infinity;
        while ((s = Guess.next(st))) {
          if (s.high <= L) { Guess.answer(st, s.tj, 'ok'); maxOk = Math.max(maxOk, s.high); }
          else { Guess.answer(st, s.tj, 'high'); minHigh = Math.min(minHigh, s.high); }
          n++; assert.ok(n <= 6);
        }
        var res = Guess.result(st);
        if (!res) continue;
        assert.ok(res.low >= 36 && res.low <= res.high);
        if (maxOk >= 0) assert.ok(res.high <= L, voice + ' 한계 ' + L + ' → ' + res.high);
        else assert.ok(res.high < minHigh); // 'ok' 가 없으면 힘들다고 한 곡보다는 낮게
      }
    });
  });

  test('Guess: 모르는 노래만 답해도 14곡에서 끝난다', function () {
    var G = require('../site/js/guess.js');
    var songs = [];
    for (var i = 0; i < 60; i++) songs.push({ tj: 1000 + i, title: 't' + i, artist: 'a', gender: 'm', high: 56 + (i % 21), pop: i + 1 });
    var st = G.create(songs, 'm'), n = 0, s;
    while ((s = G.next(st)) && n < 100) { G.answer(st, s.tj, 'unknown'); n++; }
    assert.strictEqual(n, 14);
    assert.strictEqual(G.result(st), null);
    assert.strictEqual(G.next(st), null);
  });
  test('Guess: 가운데 근처의 곡 중 가장 인기 있는 곡을 먼저 묻는다', function () {
    var G = require('../site/js/guess.js');
    var st = G.create([
      { tj: 1, gender: 'm', high: 66, pop: 500 },    // 구간 [55, 77] 의 가운데
      { tj: 2, gender: 'm', high: 67, pop: 3 },      // 반음 하나 옆, 훨씬 인기 있음
      { tj: 3, gender: 'm', high: 72, pop: 1 }       // 멀다
    ], 'm');
    assert.strictEqual(G.next(st).tj, 2);
  });

  test('Guess: 어림이 틀릴 수 있는 방향(maybe)', function () {
    var G = require('../site/js/guess.js');
    var songs = [];
    for (var h = 56; h <= 77; h++) songs.push({ tj: 2000 + h, gender: 'm', high: h, pop: h });
    // 전부 '높아요' → 위쪽 끝을 준 것이라 더 낮을 수 있다
    var a = G.create(songs, 'm'), s;
    while ((s = G.next(a))) G.answer(a, s.tj, 'high');
    assert.strictEqual(G.result(a).maybe, 'lower');
    assert.strictEqual(G.result(a).sure, false);
    // 한 곡만 '편해요', 나머지는 모르는 노래 → 그 위를 좁히지 못했으니 더 높을 수 있다
    var b = G.create(songs, 'm'), first = G.next(b);
    G.answer(b, first.tj, 'ok');
    while ((s = G.next(b))) G.answer(b, s.tj, 'unknown');
    assert.strictEqual(G.result(b).high, first.high);
    assert.strictEqual(G.result(b).maybe, 'higher');
    // 끝까지 좁혔으면 없음
    var c = G.create(songs, 'm');
    while ((s = G.next(c))) G.answer(c, s.tj, s.high <= 67 ? 'ok' : 'high');
    assert.strictEqual(G.result(c).high, 67);
    assert.strictEqual(G.result(c).maybe, null);
    assert.strictEqual(G.result(c).sure, true);
  });
};
