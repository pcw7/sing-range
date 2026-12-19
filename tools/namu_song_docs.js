/* 나무위키 곡 문서 훑개 — 나무위키 탭 안에서 돈다(tools/namu_song_docs.py boot 가 만든 시동 쪽으로 넣는다).

   - 한 번에 한 문서만, 화면 밖의 같은 출처 iframe 으로 연다. 쪽 안의 타이머는 쓰지 않는다:
     부르는 쪽이 SR.step() 사이에 2초 넘게 쉰다(숨은 탭에서는 타이머가 묶이기 때문).
   - 곡마다 `/w/<제목>` 을 열고, 가수가 본문에 없거나 값이 안 보일 때만 그 문서에 걸린
     `제목(…)` 문서를 두 개까지 더 연다. 연 쪽의 합은 MAX_PAGES 를 넘지 않는다.
   - 그려지지 않는 쪽이 MAX_BAD 번 이어지면 막힌 것으로 보고 멈춘다(BLOCKED). 돌아가려 하지 않는다.
   - 상태와 결과는 이 탭의 sessionStorage('sr.*')에 둔다 — 쪽이 다시 실려도 이어서 한다.

   부르는 법(탭의 JS 실행) — 둘 중 하나:
     await SR.run(25000)   25초 동안 2초 넘는 간격으로 알아서 넘긴다(쪽 안 타이머를 쓴다. 타이머 사슬이
                           길어지지 않게 사이에 메시지 한 번을 끼운다)
     SR.step()             한 걸음만. 탭이 숨어 타이머가 묶일 때는 부르는 쪽이 2초씩 쉬며 이것을 부른다
     쪽이 다시 실려 SR 이 없으면: (0,eval)(sessionStorage.getItem('sr.code'))
   돌려주는 글: 'W'(아직 그리는 중) · '12/659 p15 v3'(곡 번호/전체 · 연 쪽 · 값이 보인 곡) ·
     'DONE …' · 'BLOCKED …' · 'ERR …' */
(function () {
  'use strict';
  var SS = window.sessionStorage, K = 'sr.';
  var MAX_PAGES = 880, GAP_MS = 2100, MAX_WAITS = 3, MAX_BAD = 3, MAX_CAND = 2, MAX_SNIP = 10;
  var songs = JSON.parse(SS.getItem(K + 'songs') || '[]');
  var st = JSON.parse(SS.getItem(K + 'st') || 'null') ||
    { i: 0, pages: 0, vals: 0, bad: 0, state: 'RUN', lastBad: '' };
  var cur = null;                                   // { rec, queue, frame, name, waits }

  var KW = /최고음|최저음|음역|옥타브|\d옥\s?[도레미파솔라시]/g;
  var PITCH = /\d\s*옥타브\s*[도레미파솔라시]|\d옥\s?[도레미파솔라시]|[A-G][#♯b♭]?[1-7](?![0-9A-Za-z])|(?:hihi|hi|mid ?[12]|lowlow|low) ?[A-G]/;
  var HEAD = /(?:^|\n)[ \t]*((?:\d+\.)+)[ \t]*([^\n]*?)[ \t]*\n+[ \t]*\[편집\]/g;
  var SONG_DOC = /노래|싱글|음반|앨범|곡\)/;
  var NOT_SONG = /성씨|동음이의어|영화|드라마|만화|웹툰|소설|게임|애니|기업|지명|방송|프로그램|음식|식물|동물|한자|군사|역사|법률|인물|캐릭터|유튜버|스트리머|야구|축구|정치|철도|역\)|동\)|면\)|리\)/;

  function save() { SS.setItem(K + 'st', JSON.stringify(st)); }
  function norm(s) { return String(s || '').normalize('NFKC').toLowerCase().replace(/[\s·'’`".,!?~\-_]/g, ''); }
  function flat(s) { return String(s || '').normalize('NFKC').toLowerCase().replace(/\s/g, ''); }
  function line() {
    return (st.state === 'RUN' ? '' : st.state + ' ') + st.i + '/' + songs.length +
      ' p' + st.pages + ' v' + st.vals + (st.bad ? ' bad' + st.bad : '');
  }

  function open(name) {
    if (cur.frame) cur.frame.remove();
    var f = document.createElement('iframe');         // 쪽마다 새 틀 — 앞 문서의 글이 남아 있지 않게
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1100px;height:900px;border:0;opacity:0;pointer-events:none';
    f.src = '/w/' + encodeURIComponent(name);
    document.body.appendChild(f);
    cur.frame = f; cur.name = name; cur.waits = 0;
    st.pages++; save();
  }

  function begin() {
    var s = songs[st.i];
    cur = { rec: { tj: s[0], title: s[1], artists: s[2], docs: [] }, queue: [], frame: null, name: '', waits: 0 };
    open(s[1]);
  }

  function headsOf(t) {
    var heads = [], m; HEAD.lastIndex = 0;
    while ((m = HEAD.exec(t))) heads.push({ p: m.index, num: m[1], text: m[2] });
    return heads;
  }
  function headIndex(heads, p) {
    var i = heads.length - 1;
    while (i >= 0 && heads[i].p > p) i--;
    return i;
  }
  function headText(heads, i) {                      // '리메이크 > 이창섭 > 음역' 꼴
    if (i < 0) return '';
    var out = [heads[i].text], num = heads[i].num;
    for (var j = i - 1; j >= 0 && num.split('.').length > 2; j--) {
      var parent = num.replace(/\d+\.$/, '');
      if (heads[j].num === parent) { out.unshift(heads[j].text); num = parent; }
    }
    return out.join(' > ').slice(0, 100);
  }

  /* 음역 낱말 둘레의 글귀. 창은 절을 넘지 않는다 — 리메이크 절의 값이 원곡의 값과 섞이지 않게. */
  function snippets(t) {
    var heads = headsOf(t), wins = [], m, end = -1, total = 0, last = null;
    KW.lastIndex = 0;
    while ((m = KW.exec(t))) {
      total++;
      var hi = headIndex(heads, m.index);
      var stop = Math.min(t.length, hi + 1 < heads.length ? heads[hi + 1].p : t.length);
      if (last && m.index < end && hi === last.hi) {  // 같은 절의 앞 창 안 → 창을 조금 늘린다
        if (m.index + 130 - last.s <= 520) { end = Math.min(stop, m.index + 130); last.e = end; }
        continue;
      }
      if (wins.length >= 80) continue;
      end = Math.min(stop, m.index + 130);
      last = { s: Math.max(hi >= 0 ? heads[hi].p : 0, m.index - 90), e: end, p: m.index, hi: hi };
      wins.push(last);
    }
    var all = wins.map(function (w) {
      var text = t.slice(w.s, w.e).replace(/\s+/g, ' ').trim();
      return { h: headText(heads, w.hi), t: text, v: PITCH.test(text) ? 1 : 0 };
    });
    var keep = all.filter(function (x) { return x.v; }).slice(0, MAX_SNIP);
    all.forEach(function (x) { if (!x.v && keep.length < MAX_SNIP) keep.push(x); });
    return { kw: total, sn: keep };
  }

  /* 지금 열린 틀을 읽는다. null = 아직 안 실림, {pending} = 그리는 중, {bad} = 읽을 수 없음, {doc, links} = 읽음 */
  function read(song) {
    var f = cur.frame, w, d, t, at;
    try {
      w = f.contentWindow; d = f.contentDocument;
      if (!d || !d.body || w.location.href === 'about:blank') return null;
      t = d.body.innerText || '';
      at = decodeURIComponent(w.location.pathname).replace(/^\/w\//, '');
    } catch (e) { return { bad: 'x-origin' }; }
    var missing = t.length < 2500 && t.indexOf('찾을 수 없습니다') >= 0;
    if (!missing && t.indexOf('최근 수정 시각') < 0) return { pending: true, text: t };
    var doc = { name: cur.name, at: at, len: t.length };
    if (missing) { doc.missing = 1; return { doc: doc, links: [] }; }
    var nt = norm(t);
    doc.artist = song[2].some(function (a) { return norm(a) && nt.indexOf(norm(a)) >= 0; }) ? 1 : 0;
    doc.tj = new RegExp('(^|[^0-9])' + song[0] + '([^0-9]|$)').test(t) ? 1 : 0;
    var k = t.indexOf('노래방 수록');
    if (k >= 0) doc.kara = t.slice(k + 6, k + 110).replace(/\s+/g, ' ').trim();
    var cats = t.match(/최고음이 [^\n]{1,14}인 노래/g);
    if (cats) doc.cats = cats.filter(function (c, i) { return cats.indexOf(c) === i; }).slice(0, 4);
    var s = snippets(t);
    doc.kw = s.kw; doc.sn = s.sn;
    doc.val = s.sn.some(function (x) { return x.v; }) ? 1 : 0;
    var tl = flat(song[1]), seen = {}, links = [];
    Array.prototype.forEach.call(d.querySelectorAll('a[href^="/w/"]'), function (a) {
      var name;
      try { name = decodeURIComponent(a.getAttribute('href').slice(3).split('#')[0].split('?')[0]); } catch (e) { return; }
      if (seen[name] || name === at || name === cur.name) return;
      seen[name] = 1;
      if (flat(name).indexOf(tl + '(') === 0) links.push(name);
    });
    doc.links = links.slice(0, 12);
    return { doc: doc, links: links };
  }

  /* 첫 문서를 보고 더 열 문서를 고른다(최대 MAX_CAND). */
  function plan(song, doc, links) {
    var tl = flat(song[1]), arts = song[2].map(norm).filter(Boolean);
    var withArtist = [], songDoc = [], other = [];
    links.forEach(function (name) {
      var par = norm(flat(name).slice(tl.length));
      if (arts.some(function (a) { return par.indexOf(a) >= 0; })) withArtist.push(name);
      else if (SONG_DOC.test(name)) songDoc.push(name);
      else if (!NOT_SONG.test(name)) other.push(name);
    });
    var q = withArtist.slice(0, 1);                  // 가수 이름이 든 문서는 늘 본다
    if (!(doc.artist && doc.val)) q = q.concat(songDoc);
    if (!doc.artist) q = q.concat(other);
    return q.slice(0, MAX_CAND);
  }

  function next() {
    var name = cur.queue.shift();
    if (name && st.pages < MAX_PAGES - (songs.length - st.i - 1)) { open(name); return line(); }
    SS.setItem(K + 'r.' + st.i, JSON.stringify(cur.rec));
    if (cur.rec.docs.some(function (d) { return d.val; })) st.vals++;
    if (cur.frame) cur.frame.remove();
    cur = null; st.i++;
    if (st.i >= songs.length) { st.state = 'DONE'; save(); return line(); }
    begin();
    return line();
  }

  function step() {
    try {
      if (!songs.length) return 'ERR 곡 목록이 없습니다';
      if (st.state !== 'RUN') return line();
      if (!cur) {
        if (st.i >= songs.length) { st.state = 'DONE'; save(); return line(); }
        begin();
        return line();
      }
      var song = songs[st.i], r = read(song);
      if (!r || r.pending || r.bad) {
        if (!(r && r.bad) && ++cur.waits <= MAX_WAITS) return 'W';
        st.bad++;
        st.lastBad = cur.name + ' :: ' + ((r && r.bad) || ((r && r.text) || '').replace(/\s+/g, ' ').slice(0, 240));
        cur.rec.docs.push({ name: cur.name, bad: (r && r.bad) || 'not-ready', len: r && r.text ? r.text.length : 0 });
        if (st.bad >= MAX_BAD) { st.state = 'BLOCKED'; save(); return line(); }
        return next();
      }
      st.bad = 0;
      cur.rec.docs.push(r.doc);
      if (cur.rec.docs.length === 1 && !r.doc.missing) cur.queue = plan(song, r.doc, r.links);
      else if (r.doc.artist && r.doc.val) cur.queue = [];        // 찾았다 — 남은 후보는 열지 않는다
      return next();
    } catch (e) {
      return 'ERR ' + String(e && e.message || e).slice(0, 160);
    }
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function hop() {                                    // 타이머가 아닌 일 하나 — 타이머 사슬을 끊는다
    return new Promise(function (r) {
      var c = new MessageChannel();
      c.port1.onmessage = function () { c.port1.close(); r(); };
      c.port2.postMessage(0);
    });
  }
  var running = false, lastStep = 0;
  /* budgetMs 동안 걸음을 잇는다. 걸음 사이는 언제나 GAP_MS 이상 — 여러 번 불러도 그렇다. */
  async function run(budgetMs) {
    if (running) return 'BUSY';
    running = true;
    var t0 = Date.now(), out = '';
    try {
      for (;;) {
        var wait = lastStep + GAP_MS - Date.now();
        if (wait > 0) { await sleep(wait); await hop(); }
        lastStep = Date.now();
        out = step();
        if (st.state !== 'RUN' || /^ERR/.test(out)) break;
        if (Date.now() - t0 + GAP_MS > (budgetMs || 25000)) break;
      }
    } finally { running = false; }
    return out === 'W' ? 'W ' + line() : out;
  }

  var api = {
    step: step,
    run: run,
    status: function () { return line() + (st.lastBad ? ' | ' + st.lastBad.replace(/[?&=]/g, ' ') : ''); },
    /* 막힌 까닭을 사람이 풀었을 때만 다시 돌린다. */
    resume: function () { st.state = 'RUN'; st.bad = 0; cur = null; save(); return line(); },
    /* i 번째 곡의 기록을 짧게 본다(도구 출력이 가려지지 않게 ? & = 를 지운다). */
    peek: function (i) { return String(SS.getItem(K + 'r.' + i) || 'null').replace(/[?&=]/g, ' ').slice(0, 900); },
    /* 결과를 window.name 에 담아 받는 쪽(127.0.0.1 수신기)으로 간다. */
    finish: function (url) {
      var out = { at: new Date().toISOString(), st: st, songs: [] };
      for (var i = 0; i < songs.length; i++) {
        var r = SS.getItem(K + 'r.' + i);
        if (r) out.songs.push(JSON.parse(r));
      }
      window.name = JSON.stringify(out);
      window.location.href = url;
      return 'SENT ' + out.songs.length;
    },
    clear: function () {
      Object.keys(SS).forEach(function (k) { if (k.indexOf(K) === 0) SS.removeItem(k); });
      return 'CLEARED';
    }
  };
  window.SR = api;
  return api;
})();
