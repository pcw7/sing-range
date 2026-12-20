/* 화면. 설계서 7절. 곡 제목 · 가수는 항상 textContent 로 넣는다. */
(function () {
  var DATA = window.KARAOKE_DATA || { songs: [], chart: { genres: [], ranks: {} } };
  var SONGS = DATA.songs || [];
  var GENRES = (DATA.chart && DATA.chart.genres) || [];
  var RANKS = (DATA.chart && DATA.chart.ranks) || {};
  var BY_TJ = {};
  SONGS.forEach(function (s) { BY_TJ[s.tj] = s; });

  var PAGE = 50;
  // 노래방 곡 번호(TJ)를 화면에 보일지. 금영(KY) 기계와는 번호가 달라 헷갈려서 꺼 두었다(2026-12-20).
  // true 로 바꾸면 카드 · 부를 곡 · 곡 상세 · 크게 보기 · 번호 검색이 모두 돌아온다. 번호는 곡의 고유 키로는 계속 쓴다.
  var SHOW_NO = false;
  var BAR_LO = 36, BAR_HI = 84;
  var KEY_RANGE = 'karaoke.range.v1', KEY_FAV = 'karaoke.favs.v1', KEY_QUEUE = 'karaoke.queue.v1';
  var KEY_MYKEY = 'karaoke.keys.v1';   // 곡마다 내가 고른 키 (keys.js)
  var KEY_TIP = 'karaoke.tip.v1', KEY_PARTY = 'karaoke.party.v1', KEY_WHO = 'karaoke.who.v1', PARTY_MAX = 8;
  var PRESETS = [
    ['남 · 낮은 편', 40, 62, 'm'], ['남 · 보통', 43, 67, 'm'], ['남 · 높은 편', 45, 71, 'm'],
    ['여 · 낮은 편', 52, 69, 'f'], ['여 · 보통', 55, 74, 'f'], ['여 · 높은 편', 57, 77, 'f']
  ];
  // 추천의 세 묶음 이름. 뜻이 이름만으로 통하게 적는다(코드 · 문서의 원키 · 키 조절 · 도전과 같은 것)
  var STATUS_NAME = { ok: '원키로 맞음', shift: '키 바꾸면 맞음', challenge: '살짝 벗어남' };

  // ---------- 저장 ----------
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  var range = null;
  (function () {
    var r = load(KEY_RANGE);
    if (r && typeof r.low === 'number' && typeof r.high === 'number' && r.low <= r.high) {
      range = { low: r.low, high: r.high, voice: r.voice === 'f' ? 'f' : 'm' };
    }
  })();
  var favs = (function () { var a = load(KEY_FAV); return Array.isArray(a) ? a : []; })();
  // 부를 곡 목록 [{tj, done}] — 목록을 다루는 순수 함수는 remote.js 의 Remote._queue
  var Q = (window.Remote && window.Remote._queue) || null;
  var queue = Q ? Q.normalize(load(KEY_QUEUE)) : [];
  function inQueue(tj) { for (var i = 0; i < queue.length; i++) if (queue[i].tj === tj) return true; return false; }
  function setQueue(q) {
    queue = q; save(KEY_QUEUE, queue); updateMineTab();
    Array.prototype.forEach.call(document.querySelectorAll('.qadd'), function (b) { if (b.look) b.look(); });   // 열려 있는 곡 상세의 담기 단추도 맞춘다
  }

  // 곡마다 내가 고른 키. 혼자('나' 기준) 부를 때의 키라서 '모두' 기준에서는 쓰지 않는다
  var K = window.Keys || null;
  var myKeys = K ? K.normalize(load(KEY_MYKEY)) : {};
  function myKey(song) { return K && !groupMode() ? K.get(myKeys, song.tj) : null; }
  function setMyKey(song, key) {   // key 가 null 이면 지운다
    myKeys = key == null ? K.clear(myKeys, song.tj) : K.set(myKeys, song.tj, key);
    save(KEY_MYKEY, myKeys);
    var big = window.Remote && window.Remote.isOpen && window.Remote.isOpen();   // 크게 보기가 열려 있으면 닫을 때 다시 그린다
    if (!big && state.tab === 'fav' && state.mine === 'queue') { render({ noIntro: true }); return; }
    // 목록을 다시 그리면 펼쳐 둔 자리를 잃으므로 그 곡의 줄만 고친다
    Array.prototype.forEach.call(document.querySelectorAll('#view .mykey[data-tj="' + song.tj + '"]'), function (el) { paintMyKey(el, song); });
  }
  function paintMyKey(el, song) {
    var k = myKey(song);
    el.textContent = k == null ? '' : '내 키 ' + keyName(k);
  }
  function myKeyLine(song) {
    var el = h('div', { class: 'mykey', 'data-tj': String(song.tj) });
    paintMyKey(el, song);
    return el;
  }
  // 고른 키로 부를 때의 옥타브 (-1 · 0 · +1). 음역이나 자료가 없으면 0
  function myKeyOctave(song, key) { return range && song.high != null ? Fit.judgeAtKey(song, range, key).octave : 0; }

  var INTRO = 8;            // 목록을 새로 그릴 때 효과를 넣는 카드 수
  var GROUP_ORDER = ['ok', 'shift', 'challenge'];
  var introLeft = 0, introCards = [];
  var shownCounts = {};     // 추천 단추에 마지막으로 보인 곡 수 (같은 값이면 다시 올라가지 않는다)
  var state = {
    tab: 'rec', group: 'ok', genre: 'all', sort: 'pop',
    chartGenre: 'all', chartOnlyFit: false, query: '', mine: null, spiralMidi: null
  };
  var spiralHandle = null;   // 나선 탭의 장면 (다시 그리기 전에 정리한다)

  // ---------- 도우미 ----------
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function pct(m) { return Math.max(0, Math.min(100, (m - BAR_LO) / (BAR_HI - BAR_LO) * 100)); }
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
  function isFav(tj) { return favs.indexOf(tj) >= 0; }
  function pendingCount() { var n = 0; queue.forEach(function (e) { if (!e.done) n++; }); return n; }
  function updateMineTab() {
    var b = document.querySelector('#tabs button[data-tab="fav"]');
    if (b && Q) b.querySelector('.cnt').textContent = pendingCount() || '';
  }

  // ---------- 일행 ----------
  var HAS_GROUP = typeof Fit.judgeGroup === 'function';
  function cleanName(s) {
    if (window.Share && window.Share.cleanName) return window.Share.cleanName(s);
    return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 20);
  }
  var party = (function () {
    var a = load(KEY_PARTY), out = [];
    if (!Array.isArray(a)) return out;
    a.forEach(function (m) {
      if (out.length >= PARTY_MAX || !m || typeof m.low !== 'number' || typeof m.high !== 'number' || m.low > m.high) return;
      out.push({ id: String(m.id || ('p' + out.length)), name: cleanName(m.name), low: m.low, high: m.high, voice: m.voice === 'f' ? 'f' : 'm' });
    });
    return out;
  })();
  var who = load(KEY_WHO) === 'all' ? 'all' : 'me';
  if (!HAS_GROUP || !party.length || !range) who = 'me';
  // 지금 판정이 모둠 기준인가 ('모두' 이고 일행이 있고 내 음역이 있을 때만)
  function groupMode() { return HAS_GROUP && who === 'all' && party.length > 0 && !!range; }
  function judgeUsers() { return [range].concat(party); }
  function memberName(i) { return i === 0 ? '나' : party[i - 1].name; }
  function saveParty() { save(KEY_PARTY, party); }
  function setWho(k) {
    who = (k === 'all' && HAS_GROUP && party.length && range) ? 'all' : 'me';
    save(KEY_WHO, who); judgeCache = {};
    updateHeader(); render({ noIntro: true });
  }
  function partyChanged() {
    if (!party.length) who = 'me';
    save(KEY_WHO, who); saveParty(); judgeCache = {};
    updateHeader(); render({ noIntro: true });
  }
  function newId() { return 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  function addMember(m) {
    if (party.length >= PARTY_MAX) return false;
    party.push({ id: newId(), name: cleanName(m.name) || ('친구 ' + (party.length + 1)), low: m.low, high: m.high, voice: m.voice === 'f' ? 'f' : 'm' });
    if (range && HAS_GROUP) who = 'all';
    partyChanged();
    return true;
  }

  var judgeCache = {};
  function judgeOf(song) {
    if (!range) return null;
    var c = judgeCache[song.tj];
    if (!c) c = judgeCache[song.tj] = groupMode() ? Fit.judgeGroup(song, judgeUsers()) : Fit.judge(song, range);
    return c;
  }
  function setRange(r) {
    range = r; judgeCache = {}; save(KEY_RANGE, r);
    updateHeader(); render({ noIntro: true });
  }

  // ---------- 곡 줄 · 목록 ----------
  // 줄 오른쪽: 큰 글자는 늘 원곡의 최고음이다. 어떻게 부르면 되는지는 그 아래에 작은 글로 적는다(내 키를 정한 곡은 그 대신 내 키)
  function keyCell(song) {
    var r = judgeOf(song);
    return h('div', { class: 'key' }, [
      song.high == null ? h('b', { class: 'none', text: '아직 몰라요' }) : h('b', { style: 'color:' + FX.pitchTint(song.high) }, [h('small', { text: topName(song) + ' ' }), Notes.koShort(song.high)]),
      myKeyLine(song),
      !r ? null : r.status !== 'unknown' ? h('span', { class: 'sub ' + r.status, text: fitWord(r) }) : song.falsetto ? h('span', { class: 'sub', text: '진성은 아직 몰라요' }) : null
    ]);
  }
  function topName(song) { return song.falsetto ? '가성' : '최고'; }   // 가성: 적힌 최고음이 가성뿐인 곡
  // 어떻게 부르면 되는지 한 줄: '3키 낮추면 맞아요' · '6키 낮춰도 고음이 살짝 높아요' · '3키 낮추면 저음이 낮아요'
  // near: 곡 상세의 단추 — 벗어나는 곡도 '3키 낮추면 가장 가까워요' 로 적는다(어디가 벗어나는지는 누르면 설명이 나온다)
  function fitWord(r, near) {
    var off = r.status === 'challenge', n = Math.abs(r.key);
    if (r.status === 'hard') return '많이 벗어나요';
    var end = !off ? '맞아요' : near ? '가장 가까워요' : offWord(r);
    if (near) off = false;
    // 그렇게 옮기는 것이 도움이 되는데도 모자라면 '낮춰도 · 높여도', 옮긴 탓에 벗어나면 '낮추면 · 높이면'
    var turn = function (d) { var tho = off && (r.group || (d < 0 ? r.over : r.under) > 0); return (d < 0 ? (tho ? '낮춰도 ' : '낮추면 ') : tho ? '높여도 ' : '높이면 ') + end; };
    if (n) return (r.octave ? '한 옥타브 ' + (r.octave < 0 ? '낮추고 ' : '높이고 ') : '') + n + '키 ' + turn(r.key);
    return r.octave ? '한 옥타브 ' + turn(r.octave) : off ? '원키로는 ' + end : '원키로 맞아요';
  }
  function offWord(r) {
    if (r.group) return '살짝 벗어나는 사람이 있어요';
    return r.over && r.under ? '음이\u00a0살짝\u00a0벗어나요' : r.over ? '고음이\u00a0살짝\u00a0높아요' : '저음이\u00a0낮아요';   // 띄어 쓴 자리에서 줄이 갈리지 않게
  }
  // 가수 · 최저음(최고음은 줄 오른쪽에 크게 있다). all: 추천 무대 — 음역을 모두 적는다
  // 한 줄에 다 들어가지 않으면 음이 다음 줄로 내려간다(음 이름은 자르지 않는다)
  function subLine(song, all) {
    var t = null;
    if (all && song.high != null) t = h('span', { class: 'rng' }, [song.low != null ? Notes.koShort(song.low) + ' ~ ' + (song.falsetto ? '가성 ' : '') : topName(song) + ' ', h('b', { style: 'color:' + FX.pitchTint(song.high), text: Notes.koShort(song.high) })]);
    else if (song.low != null) t = h('span', { class: 'rng', text: '최저 ' + Notes.koShort(song.low) });
    return h('div', { class: 'subw' }, [h('div', { class: 'subl' }, [h('span', { class: 'artist', text: song.artist }), t])]);
  }
  function titleLine(song) {
    return h('div', { class: 'title' }, [song.title, h('span', { class: 'hot', 'data-hot': String(song.tj), text: isFav(song.tj) ? ' ♥' : '' })]);
  }
  // 찜은 곡 상세에만 있다. 목록에는 찜한 곡의 제목 옆에 ♥ 만 보인다
  function favButton(song) {
    var b = h('button', { type: 'button' });
    function look() {
      var on = isFav(song.tj);
      b.className = 'btn favb' + (on ? ' on' : ''); b.textContent = on ? '♥' : '♡';
      b.setAttribute('aria-label', on ? '찜에서 빼기' : '찜하기');
    }
    look();
    b.addEventListener('click', function () {
      toggleFav(song.tj); look();
      var on = isFav(song.tj);
      if (on) { var r = b.getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top + r.height / 2, { color: '#ff5c8a', count: 22 }); FX.vibrate(10); }
      if (state.tab === 'fav') { render({ noIntro: true }); return; }
      eachIn('.hot[data-hot="' + song.tj + '"]', function (el) { el.textContent = on ? ' ♥' : ''; });
    });
    return b;
  }
  function eachIn(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll('#view ' + sel), fn); }
  // 부를 곡에 담기 ＋ / 담겼으면 ✓ (다시 누르면 뺀다)
  function addButton(song) {
    if (!Q) return null;
    var b = h('button', { type: 'button', 'data-add': String(song.tj) });
    paintAdd(b, song.tj);
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleQueue(song.tj);
      var on = inQueue(song.tj);
      if (on) { var r = b.getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top + r.height / 2, { color: '#3ddc97', count: 22 }); FX.vibrate(10); }
      if (state.tab === 'fav' && state.mine === 'queue') render({ noIntro: true }); else syncAdd(song.tj);
    });
    return b;
  }
  function syncAdd(tj) { eachIn('[data-add="' + tj + '"]', function (el) { paintAdd(el, tj); }); }
  function paintAdd(b, tj) {
    var on = inQueue(tj), big = b.className.indexOf('hero-add') >= 0;
    b.className = (big ? 'hero-add' : 'addq') + (on ? ' on' : '');
    b.textContent = big ? (on ? '✓ 담았어요' : '부를 곡에 담기') : on ? '✓' : '＋';
    b.setAttribute('aria-label', on ? '부를 곡에서 빼기' : '부를 곡에 담기');
  }
  function toggleQueue(tj) { setQueue(inQueue(tj) ? Q.remove(queue, tj) : Q.add(queue, tj)); }
  function toggleFav(tj) {
    var i = favs.indexOf(tj);
    if (i >= 0) favs.splice(i, 1); else favs.push(tj);
    save(KEY_FAV, favs);
  }
  function numberRow(song) {
    if (!SHOW_NO) return null;
    return h('div', { class: 'tj' }, [h('span', { class: 'tjlab', text: 'TJ' }), FX.led(String(song.tj), { size: 20, color: song.high != null ? FX.pitchTint(song.high) : '#c9cbd6' })]);
  }
  // 앞 차트와 견준 순위 변화. move: 오른 계단 수(내렸으면 음수), null 이면 새로 들어온 곡, undefined 면 견줄 차트가 없다
  function moveTag(move) {
    if (move === undefined || move === 0) return null;
    if (move === null) return h('div', { class: 'move new', 'aria-label': '새로 들어온 곡', text: 'NEW' });
    return h('div', { class: 'move ' + (move > 0 ? 'up' : 'down'), 'aria-label': Math.abs(move) + (move > 0 ? '계단 오름' : '계단 내림'), text: (move > 0 ? '▲' : '▼') + Math.abs(move) });
  }
  function card(song, rank, move) {
    var c = h('div', { class: 'card', role: 'button', tabindex: '0', 'data-tj': String(song.tj) }, [
      rank != null ? h('div', { class: 'rank' }, [String(rank), moveTag(move)]) : null,
      window.Cover.make(song, 48),
      h('div', { class: 'info' }, [titleLine(song), subLine(song), numberRow(song)]),
      keyCell(song), addButton(song)
    ]);
    c.addEventListener('click', function () { openDetail(song, c); });
    c.addEventListener('keydown', function (e) { if (e.key === 'Enter') openDetail(song, c); });
    return c;
  }
  // items: [{song, rank} 또는 {divider: 글}] — 50줄씩 이어 그린다
  function appendList(parent, items, emptyText) {
    if (!items.length) { parent.appendChild(h('div', { class: 'empty', text: emptyText || '곡이 없어요.' })); return; }
    var shown = 0;
    var box = h('div');
    var more = h('button', { class: 'btn', type: 'button', style: 'width:100%;margin:6px 0' });
    function draw(first) {
      var end = Math.min(items.length, shown + PAGE);
      for (; shown < end; shown++) {
        if (items[shown].divider) { box.appendChild(h('div', { class: 'subhead sub', text: items[shown].divider })); continue; }
        var c = card(items[shown].song, items[shown].rank, items[shown].move);
        if (first === true && introLeft > 0) { introLeft--; introCards.push(c); }   // 처음 몇 장만 등장 효과
        box.appendChild(c);
      }
      var left = 0;
      for (var i = shown; i < items.length; i++) if (!items[i].divider) left++;
      if (!left) more.style.display = 'none';
      else more.textContent = '더 보기 (' + left + '곡 남음)';
    }
    more.addEventListener('click', function () { draw(false); });
    parent.appendChild(box); parent.appendChild(more);
    draw(true);
  }
  // 장르 탭: 옆으로 넘기는 글자 줄 + 오른쪽 끝의 단추 하나(end). 다시 그려도 넘겨 둔 자리를 지킨다
  var scrollMem = {};
  function genreBar(list, current, onPick, key, end) {
    var row = h('div', { class: 'gtabs', 'data-scroll': key });
    list.forEach(function (g) {
      row.appendChild(h('button', { class: g.key === current ? 'on' : '', type: 'button', 'aria-pressed': String(g.key === current), text: g.label, onclick: function () { onPick(g.key); } }));
    });
    row.addEventListener('scroll', function () { scrollMem[key] = row.scrollLeft; }, { passive: true });
    return h('div', { class: 'gbar' }, [row, end]);
  }
  function icon(d, size) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', d); s.appendChild(p);
    return s;
  }

  // ---------- 탭 ----------
  function viewRec(v) {
    if (!range) { viewFirst(v); return; }
    var withHigh = SONGS.filter(function (s) { return s.high != null; });
    var inGenre = withHigh.filter(function (s) { return state.genre === 'all' || (s.genres || []).indexOf(state.genre) >= 0; });
    var groups = { ok: [], shift: [], challenge: [] };
    inGenre.forEach(function (s) { var r = judgeOf(s); if (groups[r.status]) groups[r.status].push(s); });

    if (party.length) v.appendChild(whoBar());
    var hero = h('div');
    v.appendChild(hero);
    v.appendChild(groupTrack(groups));
    var whose = groupMode() ? '모두의' : '내';
    v.appendChild(h('p', { class: 'gwhy', text: { ok: '키를 바꾸지 않아도 ' + whose + ' 음역에 들어와요.', shift: '노래방 기계에서 키를 바꾸면 ' + whose + ' 음역에 들어와요.',
      challenge: '가장 잘 맞는 키로도 높거나 낮은 음이 조금 벗어나요.' }[state.group] }));
    var byPop = state.sort === 'pop', sortName = byPop ? '인기순' : '잘 맞는 순';
    var sortBtn = h('button', { class: 'gend', type: 'button', 'aria-label': '정렬: ' + sortName + '. 누르면 ' + (byPop ? '잘 맞는 순' : '인기순'),
      onclick: function () { state.sort = byPop ? 'fit' : 'pop'; render({ keepHero: true }); } }, [sortName, icon('M8 19V5M4.5 8.5 8 5l3.5 3.5M16 5v14M12.5 15.5 16 19l3.5-3.5', 15)]);
    v.appendChild(genreBar([{ key: 'all', label: '전체' }].concat(GENRES.filter(function (g) { return g.key !== 'all'; })), state.genre, function (k) { state.genre = k; render(); }, 'rec', sortBtn));

    var list = groups[state.group].slice();
    if (state.sort === 'fit') list.sort(function (a, b) { return Fit.compare(judgeOf(a), judgeOf(b)) || popCmp(a, b); });
    else list.sort(popCmp);
    // 원곡 높이 그대로 부르는 곡을 먼저, 한 옥타브 바꿔 부르는 곡(주로 다른 성별의 곡)은 그 아래에 따로 둔다
    var same = list.filter(function (s) { return judgeOf(s).octave === 0; });
    var moved = list.filter(function (s) { return judgeOf(s).octave !== 0; });
    var d = deckFor(same.length ? same : moved);
    if (d.songs.length) hero.appendChild(heroStage(d));
    var area = h('div', { class: 'list-area' });
    var toItems = state.sort === 'pop' ? chartItems : plainItems;
    appendList(area, toItems(same),
      moved.length ? '원곡 높이 그대로 맞는 곡은 아직 없어요.' : '이 묶음에 맞는 곡이 아직 없어요.');
    if (moved.length) {
      area.appendChild(h('div', { class: 'subhead', text: '한 옥타브 바꿔 부르면 되는 곡 · ' + moved.length + '곡' }));
      appendList(area, toItems(moved));
    }
    v.appendChild(area);
    v.appendChild(h('div', { class: 'note', text: '음역 자료가 있는 곡 ' + withHigh.length + '곡 / 전체 ' + SONGS.length + '곡. 이 가운데 가성 최고음만 아는 ' + withHigh.filter(function (s) { return s.falsetto; }).length + '곡은 원키로 맞을 때만 추천해요.' }));
    if (SHOW_NO) v.appendChild(h('div', { class: 'note', style: 'padding-top:0', text: '곡마다 있는 숫자는 TJ미디어 노래방 기계에 누르는 곡 번호예요.' }));
  }
  // 원키로 맞음 · 키 바꾸면 맞음 · 살짝 벗어남: 한 줄 전환 단추. 고른 자리의 바탕이 미끄러져 옮겨 간다
  var lastGroup = null;
  function groupTrack(groups) {
    var at = GROUP_ORDER.indexOf(state.group), from = lastGroup == null ? at : lastGroup;
    var thumb = h('i', { class: 'thumb', style: 'transform:translateX(' + at * 100 + '%)' });
    var row = h('div', { class: 'group-pick fits', role: 'group', 'aria-label': '어떤 곡을 볼까요' }, [thumb]);
    GROUP_ORDER.forEach(function (k, i) {
      var n = groups[k].length, small = h('small', { text: String(n) }), prev = shownCounts[k];
      if (prev !== n) { shownCounts[k] = n; FX.countUp(small, prev == null ? 0 : prev, n, { ms: 400 }); }
      row.appendChild(h('button', { class: i === at ? 'on' : '', type: 'button', 'aria-pressed': String(i === at), onclick: function () { setGroup(k); } }, [STATUS_NAME[k], small]));
    });
    if (from !== at && FX.enabled() && thumb.animate) thumb.animate([{ transform: 'translateX(' + from * 100 + '%)' }, { transform: 'translateX(' + at * 100 + '%)' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
    lastGroup = at;
    return row;
  }

  // ---------- 지금 부를 곡 (추천 맨 위 무대) ----------
  // 고른 묶음 · 장르에서 많이 부르는 곡을 한 곡씩 크게. 곡 고르기는 deck.js, 날마다 순서가 바뀐다
  var deck = null, heroMove = 0;      // heroMove: 다음에 그릴 때의 움직임(null = 없이)
  function deckFor(list) {
    if (deck && deck.cache === judgeCache && deck.group === state.group && deck.genre === state.genre) return deck;
    var t = new Date();
    deck = { cache: judgeCache, group: state.group, genre: state.genre, i: 0,
      songs: window.Deck.pick(list.slice().sort(popCmp), { day: t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate(), skip: function (s) { return inQueue(s.tj); } }) };
    return deck;
  }
  function heroWhy(r) {
    var all = r.group && r.status !== 'challenge' ? '모두 ' : '';
    return all + (r.status === 'ok' && !r.octave ? '원키로 바로 부를 수 있어요' : fitWord(r));
  }
  function heroStage(d) {
    var song = null, art = h('div', { class: 'hero-art' });
    var why = h('div', { class: 'hero-why' }), title = h('button', { class: 'hero-t', type: 'button' }), sub = h('div', { class: 'hero-sub' });
    var txt = h('div', { class: 'hero-in', 'aria-live': 'polite' }, [why, title, sub]);
    var add = h('button', { class: 'hero-add', type: 'button' });
    var next = d.songs.length > 1 ? h('button', { class: 'hero-next', type: 'button', onclick: function () { step(1); } }, ['다음 곡', icon('M9 5l7 7-7 7', 16)]) : null;
    var box = h('section', { class: 'hero', 'aria-label': '지금 부를 곡' }, [art, txt, h('div', { class: 'hero-go' }, Q ? [add, next] : [next])]);
    function show(dir) {       // dir: 1 · -1 = 넘긴 방향, 0 = 처음 나타남, null = 움직임 없이
      song = d.songs[d.i];
      var r = judgeOf(song);
      box.style.setProperty('--hue', FX.pitchColor(song.high));
      art.textContent = ''; art.appendChild(window.Cover.make(song, 150, { h: 176, rows: 24 }));
      why.className = 'hero-why ' + r.status; why.textContent = heroWhy(r);
      title.textContent = song.title;
      title.className = 'hero-t' + (song.title.length > 6 ? ' long' : '');
      sub.textContent = ''; sub.appendChild(subLine(song, true));
      add.setAttribute('data-add', String(song.tj)); paintAdd(add, song.tj);
      if (wide() && sideAuto && sideSong !== song) showSide(song);
      if (dir == null || !FX.enabled() || !txt.animate) return;
      var ease = 'cubic-bezier(.2,.7,.2,1)', on = art.querySelector('.cv-on');
      if (dir) txt.animate([{ opacity: 0, transform: 'translateX(' + dir * 36 + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: ease });
      if (on) on.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560, easing: ease });
    }
    function step(dir) {
      d.i = (d.i + dir + d.songs.length) % d.songs.length;
      show(dir);
    }
    add.addEventListener('click', function () {
      toggleQueue(song.tj); syncAdd(song.tj);
      if (inQueue(song.tj)) { var r = add.getBoundingClientRect(); FX.burst(r.left + r.width / 2, r.top + r.height / 2, { color: '#3ddc97', count: 22 }); FX.vibrate(10); }
    });
    // 옆으로 끌면 글과 그림이 손을 따라오고, 48px 넘게 끌면 곡이 바뀐다. 세로로 끌면 화면이 그대로 넘어간다(touch-action: pan-y)
    var p = null, dragged = false;
    function follow(dx) {
      txt.style.transform = dx ? 'translateX(' + dx * 0.5 + 'px)' : '';
      art.style.transform = dx ? 'translateX(' + dx * 0.2 + 'px)' : '';
      txt.style.opacity = dx ? String(1 - Math.min(0.7, Math.abs(dx) / 220)) : '';
    }
    function end(e, ok) {
      if (!p) return;
      var dx = e.clientX - p.x, moved = p.moved;
      p = null; follow(0);
      if (moved && ok && next && Math.abs(dx) >= 48) step(dx < 0 ? 1 : -1);
    }
    box.addEventListener('pointerdown', function (e) { dragged = false; p = e.button ? null : { x: e.clientX, y: e.clientY, moved: false }; });
    box.addEventListener('pointermove', function (e) {
      if (!p) return;
      var dx = e.clientX - p.x;
      if (!p.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - p.y)) {
        p.moved = dragged = true;
        try { box.setPointerCapture(e.pointerId); } catch (err) {}
      }
      if (p.moved) follow(dx);
    });
    box.addEventListener('pointerup', function (e) { end(e, true); });
    box.addEventListener('pointercancel', function (e) { end(e, false); });
    box.addEventListener('click', function (e) { if (dragged) { dragged = false; e.stopPropagation(); e.preventDefault(); } }, true);
    box.addEventListener('click', function (e) { if (!e.target.closest('.hero-go')) openDetail(song, box); });
    show(heroMove);
    return box;
  }

  // 첫 방문: 목소리를 고르면 그다음 할 일이 나타난다
  // ---------- 첫 방문 건반 ----------
  var heroPlayed = false;   // 확대 연출은 이 쪽에서 한 번만
  var KB_LO = 36, KB_HI = 84, KB_VOICE = { m: [43, 67, '남성'], f: [55, 74, '여성'] };
  function isWhite(m) { return [0, 2, 4, 5, 7, 9, 11].indexOf(m % 12) >= 0; }
  function whitesBefore(m) { var n = 0; for (var i = KB_LO; i < m; i++) if (isWhite(i)) n++; return n; }
  var KB_NW = whitesBefore(KB_HI + 1);
  // 건반 위에서 음 m 이 차지하는 가로 띠(0~1)
  function kbEdge(m, hi) {
    var i = whitesBefore(m) / KB_NW, w = 1 / KB_NW;
    if (isWhite(m)) return hi ? i + w : i;
    return hi ? i + w * 0.3 : i - w * 0.3;
  }
  function keyboardHero() {
    var inner = h('div', { class: 'kbin' });
    for (var m = KB_LO; m <= KB_HI; m++) {
      var wh = isWhite(m), i = whitesBefore(m) / KB_NW, w = 1 / KB_NW;
      inner.appendChild(h('div', { class: wh ? 'kbw' : 'kbb', style: wh ? 'left:' + i * 100 + '%;width:' + w * 100 + '%' : 'left:' + (i - w * 0.3) * 100 + '%;width:' + w * 60 + '%' }));
    }
    var voice = h('div', { class: 'kbvoice' });
    inner.appendChild(voice);
    inner.appendChild(h('div', { class: 'kbband' }));
    for (var o = 0; o <= 4; o++) {
      var lm = KB_LO + o * 12, x = whitesBefore(lm) / KB_NW * 100;
      inner.appendChild(h('span', { class: 'kbl', style: o === 4 ? 'right:0' : o === 0 ? 'left:0' : 'left:' + x + '%;transform:translateX(-50%)', text: o + '옥' }));
    }
    var view = h('div', { class: 'kbview', role: 'img', 'aria-label': '피아노 건반 그림. 사람 목소리는 건반의 가운데쯤을 써요.' }, [inner]);
    var l1 = h('div', { class: 'kbl1', text: '노래마다 높이가 달라요' });
    var l2 = h('div', { class: 'kbl2', text: '내 목소리가 편한 높이를 알면, 맞는 노래가 보여요' });
    var tag = h('div', { class: 'kbtag' });
    var hero = h('div', { class: 'kbhero' }, [view, tag, l1, l2]);
    // 사람 목소리가 쓰는 구간(0옥 미 ~ 3옥 파)으로 확대
    var z0 = kbEdge(40, false), z1 = kbEdge(77, true), zs = 1 / (z1 - z0);
    function zoom(on) {
      inner.style.width = on ? zs * 100 + '%' : '100%';
      inner.style.left = on ? -z0 * zs * 100 + '%' : '0';
    }
    var play = FX.enabled() && !heroPlayed;
    if (play) {
      heroPlayed = true;
      hero.className = 'kbhero fx';
      zoom(false);
      var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
      raf(function () { raf(function () { if (hero.className.indexOf('skip') < 0) { hero.className = 'kbhero fx go'; zoom(true); } }); });
      hero.addEventListener('click', function () { hero.className = 'kbhero fx skip go'; zoom(true); });
    } else {
      heroPlayed = true;
      hero.className = 'kbhero go';
      zoom(true);
    }
    // 고른 목소리의 흔한 음역을 건반 위에 띠로 보여 준다
    hero.setVoice = function (v) {
      var d = KB_VOICE[v];
      if (!d) { voice.style.display = 'none'; tag.textContent = ''; return; }
      var a = kbEdge(d[0], false), b = kbEdge(d[1], true);
      voice.style.cssText = 'display:block;left:' + a * 100 + '%;width:' + (b - a) * 100 + '%';
      tag.textContent = d[2] + '은 보통 이쯤이에요';
    };
    return hero;
  }
  var firstVoice = null;
  function viewFirst(v) {
    var hero = keyboardHero(), mic = canMic();
    var voiceBtns = ['m', 'f'].map(function (k) {
      var d = KB_VOICE[k];
      return h('button', { 'data-v': k, type: 'button', class: 'vbtn', onclick: function () { var was = firstVoice; firstVoice = k; syncFirst(!was); } },
        [d[2] + ' 음역', h('small', { text: '보통 ' + Notes.koShort(d[0]) + ' ~ ' + Notes.koShort(d[1]) })]);
    });
    var then = h('div', { class: 'then' }, [
      h('p', { class: 'ask', text: '이제 내 음역을 알려 주세요' }),
      mic ? h('button', { class: 'btn primary', type: 'button', text: '마이크로 내 음역 재기', onclick: function () { startMeasure(firstVoice); } }) : null,
      h('button', { class: 'btn' + (mic ? '' : ' primary'), type: 'button', text: '대략 고르기 · 직접 고르기', onclick: function () { openRangeEditor(firstVoice); } }),
      window.Guess ? h('button', { class: 'btn', type: 'button', text: '아는 노래로 알아보기', onclick: function () { openGuess(firstVoice, false); } }) : null
    ]);
    function syncFirst(appear) {
      voiceBtns.forEach(function (b) { var on = b.getAttribute('data-v') === firstVoice; b.className = 'vbtn' + (on ? ' on' : ''); b.setAttribute('aria-pressed', String(on)); });
      then.style.display = firstVoice ? '' : 'none';
      hero.setVoice(firstVoice);
      if (appear && FX.enabled() && then.animate) then.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
    v.appendChild(hero);
    v.appendChild(h('p', { class: 'ask', text: '어떤 목소리로 부르세요?' }));
    v.appendChild(h('div', { class: 'vpick' }, voiceBtns));
    v.appendChild(then);
    syncFirst(false);
  }
  // 묶음 바꾸기: dir 은 넘긴 방향(+1 이면 다음 묶음이 오른쪽에서 들어온다)
  function setGroup(k) {
    var dir = GROUP_ORDER.indexOf(k) - GROUP_ORDER.indexOf(state.group);
    state.group = k;
    render({ slide: dir > 0 ? 1 : dir < 0 ? -1 : 0 });
  }
  function swipeGroup(dir) {
    var i = GROUP_ORDER.indexOf(state.group) + dir;
    if (i >= 0 && i < GROUP_ORDER.length) setGroup(GROUP_ORDER[i]);
  }
  // 인기순: 인기차트 순서. 차트에 없는 곡(pop 없음)은 그 뒤에 제목순
  function popCmp(a, b) {
    var pa = a.pop == null ? 1e9 : a.pop, pb = b.pop == null ? 1e9 : b.pop;
    if (pa !== pb) return pa - pb;
    var ta = String(a.title || ''), tb = String(b.title || '');
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  }
  function plainItems(list) { return list.map(function (s) { return { song: s }; }); }
  // 인기순으로 늘어놓은 목록에서 차트에 없는 곡이 시작되는 자리에 한 줄을 끼운다(왜 순서가 바뀌는지 보이도록)
  function chartItems(list) {
    var items = [], cut = false;
    list.forEach(function (s, i) {
      if (!cut && s.pop == null) { cut = true; items.push({ divider: '인기차트에 없는 곡 · ' + (list.length - i) + '곡 · 제목순' }); }
      items.push({ song: s });
    });
    return items;
  }

  // ---------- 나선 탭 ----------
  function viewSpiral(v) {
    if (!window.Spiral) { v.appendChild(h('div', { class: 'empty', text: '나선을 불러오지 못했어요.' })); return; }
    v.appendChild(h('p', { class: 'help', style: 'margin-top:0', text: range ? '최고음이 같은 곡끼리 모았어요. 빛나는 곳이 내 음역이에요.' : '내 음역을 정하면 내 자리가 빛나요.' }));
    var box = h('div', { class: 'spiral-box' }), area = h('div', { class: 'spiral-list' });
    v.appendChild(box); v.appendChild(area);
    try {
      spiralHandle = window.Spiral.mount(box, {
        songs: SONGS,
        pitchOf: function (s) {
          if (s.high == null || s.falsetto) return null;   // 진성 최고음을 아는 곡만 놓는다
          return range ? s.high + 12 * Fit.judge(s, range).octave : s.high;
        },
        range: range ? { low: range.low, high: range.high } : null,
        startMidi: state.spiralMidi == null ? undefined : state.spiralMidi,
        onSelect: function (midi, songs) { state.spiralMidi = midi; drawSpiralList(area, midi, songs); }
      });
    } catch (e) {
      box.textContent = '';
      v.appendChild(h('div', { class: 'empty', text: '나선을 불러오지 못했어요.' }));
    }
  }
  function drawSpiralList(area, midi, songs) {
    area.textContent = '';
    introLeft = 0;
    area.appendChild(h('div', { class: 'sp-head' }, [
      h('b', { text: '이 음이 최고음인 곡 ' + songs.length + '곡' }),
      listenBtn(midi, '이 음 듣기', '▶ 듣기')
    ]));
    if (range && songs.some(function (s) { return Fit.judge(s, range).octave; })) area.appendChild(h('p', { class: 'help', text: '한 옥타브 바꿔 부르는 곡은 옮긴 자리에 놓았어요.' }));
    appendList(area, chartItems(songs), '이 음이 최고음인 곡이 없어요.');
  }
  function viewChart(v) {
    // 음역을 정하지 않은 채 누르면 음역 편집 창을 연다
    var only = state.chartOnlyFit && !!range;
    var onlyBtn = h('button', { class: 'gend' + (only ? ' on' : ''), type: 'button', 'aria-pressed': String(only), 'aria-label': '내 음역에 맞는 곡만 보기',
      onclick: function () { if (!range) { openRangeEditor(); return; } state.chartOnlyFit = !state.chartOnlyFit; render(); } }, ['맞는 곡만', h('i', { class: 'sw' })]);
    v.appendChild(genreBar(GENRES, state.chartGenre, function (k) { state.chartGenre = k; render(); }, 'chart', onlyBtn));
    var prev = DATA.chart && DATA.chart.prev, moves = (prev && DATA.chart.moves && DATA.chart.moves[state.chartGenre]) || null;
    if (moves) v.appendChild(h('div', { class: 'chart-prev', text: Number(prev.from.slice(5, 7)) + '월과 비교 · NEW 새 진입' }));
    var items = [];
    (RANKS[state.chartGenre] || []).forEach(function (tj, i) {
      var s = BY_TJ[tj];
      if (!s) return;
      if (only) { var r = judgeOf(s); if (r.status !== 'ok' && r.status !== 'shift') return; }
      items.push({ song: s, rank: i + 1, move: moves ? moves[i] : undefined });
    });
    appendList(v, items, only ? '이 차트에는 내 음역에 맞는 곡이 없어요.' : '차트 자료가 없어요.');
    if (DATA.chart && DATA.chart.source) v.appendChild(h('div', { class: 'note', text: DATA.chart.source + ' · ' + DATA.chart.from + ' ~ ' + DATA.chart.to }));
  }

  var SEARCH_MAX = 100, SEARCH_TOP = 30;   // SEARCH_TOP: 글자를 넣기 전에 보이는 많이 부르는 곡
  function viewSearch(v) {
    var out = h('div');
    var inp = h('input', { class: 'input', type: 'search', placeholder: SHOW_NO ? '제목 · 가수 · TJ 번호로 찾기' : '제목이나 가수로 찾기', 'aria-label': '곡 찾기', value: state.query, autocomplete: 'off' });
    function run() {
      out.textContent = '';
      var q = norm(state.query);
      if (!q) {
        out.appendChild(h('div', { class: 'subhead', text: '많이 부르는 곡' }));
        appendList(out, plainItems(SONGS.filter(function (s) { return s.pop != null; }).sort(popCmp).slice(0, SEARCH_TOP)));
        return;
      }
      var hit = SONGS.filter(function (s) { return norm(s.title).indexOf(q) >= 0 || norm(s.artist).indexOf(q) >= 0 || (SHOW_NO && String(s.tj).indexOf(q) >= 0); });
      hit.sort(popCmp);
      appendList(out, chartItems(hit.slice(0, SEARCH_MAX)), '찾는 곡이 없어요.');
      if (hit.length > SEARCH_MAX) out.appendChild(h('div', { class: 'note', text: hit.length + '곡 중 ' + SEARCH_MAX + '곡만 보여요. 가수 이름이나 제목을 더 적어 보세요.' }));
    }
    inp.addEventListener('input', function () { state.query = inp.value; introLeft = 0; run(); });
    v.appendChild(inp); v.appendChild(out);
    run();
  }

  // 둘 중 하나를 고르는 한 줄 전환 단추. items: [값, 글자, (수)]
  function pickTrack(cls, label, items, current, onPick) {
    return h('div', { class: 'group-pick two ' + cls, role: 'group', 'aria-label': label }, items.map(function (p) {
      var on = p[0] === current;
      return h('button', { class: on ? 'on' : '', type: 'button', 'data-v': p[0], 'aria-pressed': String(on), onclick: function () { onPick(p[0]); } }, [p[1], p[2] == null ? null : h('small', { text: String(p[2]) })]);
    }));
  }

  function viewFav(v) {
    if (!Q) { favList(v); return; }
    if (state.mine !== 'queue' && state.mine !== 'fav') state.mine = queue.length ? 'queue' : 'fav';
    v.appendChild(pickTrack('mine-pick', '어떤 목록을 볼까요', [['queue', '부를 곡', queue.length], ['fav', '찜', favs.length]], state.mine, function (k) {
      state.mine = k; state.qedit = false; render({ noIntro: true });
    }));
    if (state.mine === 'queue') viewQueue(v); else favList(v);
  }
  function favList(v) {
    var items = favs.map(function (tj) { return BY_TJ[tj]; }).filter(Boolean).map(function (s) { return { song: s }; });
    appendList(v, items, '찜한 곡이 없어요. 곡을 열어 ♡ 를 눌러 보세요.');
  }

  // ---------- 부를 곡 ----------
  var confirmClear = false;
  // 크게 보기에 쓰는 키: { tone 색, top 위 글, main 큰 글, sub 아래 글 }. 보일 것이 없으면 null
  function keyParts(song) {
    var oct = function (o) { return o ? '한 옥타브 ' + (o < 0 ? '아래' : '위') + '로' : ''; };
    var k = myKey(song), r = k == null ? judgeOf(song) : null;
    if (k != null) return { tone: 'mine', top: '내 키', main: keyName(k), sub: oct(myKeyOctave(song, k)) };
    if (r && r.status !== 'unknown') return { tone: r.status, top: r.status === 'hard' ? '' : '권하는 키', main: r.status === 'hard' ? '어려움' : keyName(r.key), sub: [oct(r.octave), r.status === 'challenge' ? offWord(r) : ''].filter(Boolean).join(' · ') };
    return canMyKey() ? { tone: 'none', top: '', main: '내 키 정하기', sub: '' } : null;
  }
  function canMyKey() { return !!K && !groupMode(); }
  // 크게 보기에서 키를 한 칸 옮길 때의 출발점: 내 키 → 권하는 키 → (자료가 없거나 어려운 곡은) 원키
  function singKey(song) {
    var k = myKey(song), r = k == null ? judgeOf(song) : null;
    if (k != null) return k;
    return r && (r.status === 'ok' || r.status === 'shift' || r.status === 'challenge') ? r.key : 0;
  }
  function remoteKey(song) {
    var at = singKey(song);
    return { key: keyParts(song), down: !K || at > -K.MAX, up: !K || at < K.MAX, mine: myKey(song) != null };
  }
  function remoteItem(e) {
    var s = BY_TJ[e.tj], k = remoteKey(s);
    return { tj: e.tj, title: s.title, artist: s.artist, key: k.key, down: k.down, up: k.up, mine: k.mine, color: s.high != null ? FX.pitchTint(s.high) : '#c9cbd6', done: e.done };
  }
  var detailKey = null;   // 열려 있는 곡 상세의 키 구역 { tj, follow() } — 크게 보기에서 바꾼 내 키를 단추에 옮겨 적는다
  function openRemote(entries, index) {
    if (!window.Remote || !window.Remote.open) return;
    var list = entries.filter(function (e) { return BY_TJ[e.tj]; });
    if (!list.length) return;
    window.Remote.open({
      items: list.map(remoteItem), index: index, showNo: SHOW_NO,
      art: function (tj, size, height) { return window.Cover.make(BY_TJ[tj], size, { h: height, rows: 24 }); },
      onKey: !canMyKey() ? null : function (tj, dir) {
        var s = BY_TJ[tj];
        setMyKey(s, dir === 0 ? null : K.step(singKey(s), dir));
        if (detailKey && detailKey.tj === tj) detailKey.follow();
        return remoteKey(s);
      },
      onDone: function (tj, done) { if (inQueue(tj)) setQueue(Q.setDone(queue, tj, done)); },
      onClose: function () { if (state.tab === 'fav') render({ noIntro: true }); }
    });
  }
  function viewQueue(v) {
    confirmClear = false;
    var list = queue.filter(function (e) { return BY_TJ[e.tj]; });
    if (!list.length) { state.qedit = false; v.appendChild(h('div', { class: 'empty', text: '추천이나 검색에서 ＋ 를 눌러 오늘 부를 곡을 담아 보세요.' })); return; }
    var edit = !!state.qedit, go = Q.nextIndex(list, -1);
    v.appendChild(h('div', { class: 'qbar' }, [
      edit ? h('span', { class: 'help', text: '▲ ▼ 로 순서를 바꾸고 ✕ 로 빼요.' })
        : window.Remote && window.Remote.open ? h('button', { class: 'btn primary qgo', type: 'button', text: SHOW_NO ? '번호 크게 보기' : '크게 보기', onclick: function () { openRemote(list, go < 0 ? 0 : go); } }) : h('span'),
      h('button', { class: 'gend qedit' + (edit ? ' on' : ''), type: 'button', 'aria-pressed': String(edit), text: edit ? '다 했어요' : '순서 · 빼기', onclick: function () {
        state.qedit = !edit; render({ noIntro: true });
        var b = document.querySelector('#view .qedit'); if (b) b.focus();
      } })
    ]));
    list.forEach(function (e, i) {
      var song = BY_TJ[e.tj];
      // 다시 그린 뒤에도 같은 단추에 초점을 둔다(키보드로 이어서 누를 수 있게)
      var rerender = function (q, cls) {
        setQueue(q); render({ noIntro: true });
        var b = document.querySelector('#view .qrow[data-tj="' + song.tj + '"] .' + cls);
        if (b && !b.disabled) b.focus({ preventScroll: true });
      };
      var act = function (cls, text, label, off, q) {
        return h('button', { class: 'qact ' + cls, type: 'button', 'aria-label': song.title + ' ' + label, text: text, disabled: off, onclick: function () { rerender(q(), cls); } });
      };
      var c = h('div', { class: 'card qrow' + (e.done ? ' done' : '') + (edit ? ' edit' : ''), 'data-tj': String(song.tj) }, [
        h('div', { class: 'rank', text: String(i + 1) }),
        window.Cover.make(song, 48),
        h('div', { class: 'info' }, [titleLine(song), subLine(song), numberRow(song)]),
        edit ? null : keyCell(song),
        edit ? act('qup', '▲', '위로', i === 0, function () { return Q.move(queue, e.tj, -1); }) : null,
        edit ? act('qdown', '▼', '아래로', i === list.length - 1, function () { return Q.move(queue, e.tj, 1); }) : null,
        edit ? act('qout', '✕', '빼기', false, function () { return Q.remove(queue, e.tj); })
          : h('button', { class: 'qdone' + (e.done ? ' on' : ''), type: 'button', 'aria-pressed': String(!!e.done), 'aria-label': song.title + ' 불렀어요', onclick: function () { rerender(Q.setDone(queue, e.tj, !e.done), 'qdone'); } }, [icon('M6 12.5l4 4 8-9', 20)])
      ]);
      c.addEventListener('click', function (ev) { if (!edit && !ev.target.closest('button')) openDetail(song, c); });
      v.appendChild(c);
    });
    var hasDone = list.some(function (e) { return e.done; });
    if (!edit) {
      if (!hasDone) v.appendChild(h('div', { class: 'note', text: '부른 곡은 오른쪽 ✓ 를 눌러 표시해요.' }));
      return;
    }
    var clearBtn = h('button', { class: 'btn', type: 'button', text: '부른 곡 지우기', disabled: !hasDone, onclick: function () { setQueue(Q.clearDone(queue)); render({ noIntro: true }); } });
    var allBtn = h('button', { class: 'btn', type: 'button', text: '모두 지우기' });
    allBtn.addEventListener('click', function () {
      if (!confirmClear) {
        confirmClear = true; allBtn.className = 'btn warn'; allBtn.textContent = '정말 지울까요? 한 번 더';
        return;
      }
      setQueue([]); render({ noIntro: true });
    });
    v.appendChild(h('div', { class: 'qfoot' }, [clearBtn, allBtn]));
  }

  // 자료 출처 (나무위키 글은 CC BY-NC-SA 라 출처와 이용 조건을 밝혀야 한다)
  function creditLine() {
    var c = DATA.chart || {};
    var t = '인기 순위: ' + (c.source || '') + (c.from ? ' (' + c.from + ' ~ ' + c.to + ')' : '');
    var fromWiki = SONGS.some(function (s) { return s.source && s.source.indexOf('나무위키') === 0; });
    if (fromWiki) t += ' · 음역: 나무위키 음역 목록 (CC BY-NC-SA 2.0 KR) — 아직 확인하지 않은 값이에요';
    return t;
  }
  function render(opts) {
    opts = opts || {};
    var v = document.getElementById('view');
    if (spiralHandle) { spiralHandle.destroy(); spiralHandle = null; }
    v.textContent = '';
    introCards = [];
    introLeft = (opts.noIntro || opts.slide) ? 0 : INTRO;
    heroMove = opts.noIntro || opts.keepHero ? null : opts.slide || 0;
    if (state.tab !== 'fav') state.qedit = false;
    ({ rec: viewRec, chart: viewChart, spiral: viewSpiral, search: viewSearch, fav: viewFav })[state.tab](v);
    v.appendChild(h('div', { class: 'credit', text: creditLine() }));
    eachIn('[data-scroll]', function (el) { el.scrollLeft = scrollMem[el.getAttribute('data-scroll')] || 0; });
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      var on = b.getAttribute('data-tab') === state.tab;
      b.className = on ? 'on' : ''; b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    syncSide();
    playIntro();
    if (opts.slide && FX.enabled()) {
      var la = v.querySelector('.list-area');
      if (la && la.animate) la.animate([{ transform: 'translateX(' + (opts.slide * 48) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
  }
  // 새로 그린 목록의 처음 몇 줄: 20ms 간격으로 떠오르고, 표지의 결은 낮은 음부터 위로 켜진다
  function playIntro() {
    var cards = introCards; introCards = [];
    if (!cards.length || !FX.enabled() || !cards[0].animate) return;
    cards.forEach(function (c, i) {
      var ease = 'cubic-bezier(.2,.7,.2,1)';
      c.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: i * 20, easing: ease, fill: 'backwards' });
      var on = c.querySelector('.cv-on');
      if (on) on.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 420, delay: 60 + i * 20, easing: ease, fill: 'backwards' });
    });
  }
  function updateHeader() {
    var b = document.getElementById('rangeBtn');
    var t = range ? Notes.koShort(range.low) + ' ~ ' + Notes.koShort(range.high) : '음역 정하기', all = groupMode();
    b.textContent = '';
    if (range && !all) {
      var c = [0, 1, 2, 3].map(function (i) { return FX.pitchColor(range.low + (range.high - range.low) * i / 3); });
      b.appendChild(h('i', { class: 'band', style: 'background:linear-gradient(to right,' + c.join(',') + ')' }));
    }
    b.appendChild(document.createTextNode(all ? '모두 ' + (party.length + 1) + '명 기준' : t));
    b.className = 'range-btn' + (range ? '' : ' need');
    b.setAttribute('aria-label', range ? (all ? '모두 ' + (party.length + 1) + '명 기준, ' : '') + '내 음역 ' + t + ' 고치기' : t);
    var p = document.getElementById('partyBtn');
    p.hidden = !range || !HAS_GROUP;
    p.className = 'party-btn' + (all ? ' on' : '');
    p.lastChild.textContent = party.length ? String(party.length) : '';
    p.setAttribute('aria-label', party.length ? '같이 간 사람 ' + party.length + '명' : '같이 간 사람 추가');
  }

  // ---------- 아래에서 올라오는 창 ----------
  var closeHook = null;
  // kind: 창의 모양('song' = 곡 상세 — 여백 없이 무대로 시작하고 아래에 단추가 붙어 있다)
  function openSheet(content, onClose, kind) {
    closeSheet();
    var back = h('div', { class: 'backdrop' });
    var sheet = h('div', { class: 'sheet' + (kind ? ' ' + kind : ''), role: 'dialog', 'aria-modal': 'true' });
    sheet.appendChild(h('button', { class: 'close', type: 'button', 'aria-label': '닫기', text: '✕', onclick: closeSheet }));
    sheet.appendChild(content);
    back.appendChild(sheet);
    back.addEventListener('click', function (e) { if (e.target === back) closeSheet(); });
    document.getElementById('sheetRoot').appendChild(back);
    closeHook = onClose || null;
  }
  function closeSheet() {
    var root = document.getElementById('sheetRoot');
    root.textContent = '';
    if (closeHook) { var f = closeHook; closeHook = null; f(); }
  }

  // ---------- 곡 상세 ----------
  function canMic() { return !!(window.Stage && typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  // 이 음 들어보기 단추 (소리를 낼 수 없으면 null, 음이 없으면 단추 없음)
  // midi 는 숫자이거나, 누를 때 음을 돌려주는 함수(키 바꿔 보기용)
  function listenBtn(midi, label, text) {
    var at = function () { return typeof midi === 'function' ? midi() : midi; };
    if (at() == null || !window.Sound || !window.Sound.supported()) return null;
    return h('button', { class: 'btn listen', type: 'button', 'aria-label': label, text: text || '▶ 듣기', onclick: function (e) { e.stopPropagation(); var m = at(); if (m != null) window.Sound.play(m); } });
  }
  // 그 음역일 때 묶음마다 드는 곡들의 최고음
  function stageGroups(voice) {
    return function (low, high) {
      var g = { ok: [], shift: [], challenge: [] };
      SONGS.forEach(function (s) {
        if (s.high == null) return;
        var r = Fit.judge(s, { low: low, high: high, voice: voice });
        if (g[r.status]) g[r.status].push(s.high);
      });
      return g;
    };
  }
  function measureDone(voice) {
    return function (r) {
      setRange({ low: r.low, high: r.high, voice: voice });
      state.tab = 'rec'; state.group = 'ok';
      render(); window.scrollTo(0, 0);
    };
  }
  function startMeasure(voice) {
    closeSheet();
    if (window.Stage) window.Stage.open({ groups: stageGroups(voice), onDone: measureDone(voice), onCancel: function () {} });
  }
  function noteText(m) { return m == null ? '자료 없음' : Notes.ko(m) + ' (' + Notes.sci(m) + ')'; }
  function keyName(k) { return k === 0 ? '원키' : (k > 0 ? '+' : '−') + Math.abs(k) + '키'; }
  // from: 누른 줄이나 무대(그 안의 표지가 커지며 열린다)
  function openDetail(song, from) {
    if (wide()) { sideAuto = false; showSide(song, from); return; }
    var d = detailView(song), cv = from && from.querySelector ? from.querySelector('.cv') : null;
    var rect = cv && FX.enabled() ? cv.getBoundingClientRect() : null;
    openSheet(d.el, null, 'song');
    if (rect) {       // 표지가 날아오는 동안 창은 제자리에서 밝아지기만 한다(밀려 올라오면 표지가 닿을 자리가 어긋난다)
      var back = document.querySelector('#sheetRoot .backdrop');
      back.firstChild.style.animation = 'none';
      if (back.animate) back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    }
    d.enter(rect);
  }
  // ---------- 넓은 화면: 오른쪽 칸의 곡 상세 ----------
  // 폭 960px 부터 메뉴 · 목록 · 상세가 나란히 있고, 곡을 누르면 창을 띄우는 대신 오른쪽 칸을 바꾼다(같은 detailView 를 쓴다)
  var WIDE = window.matchMedia ? window.matchMedia('(min-width: 960px) and (min-height: 480px)') : null;
  var sideSong = null, sideCache = null, sideAuto = true;    // sideAuto: 아직 곡을 고르지 않아 추천 무대의 곡을 따라간다
  function wide() { return !!(WIDE && WIDE.matches); }
  function markSide() { eachIn('.card', function (c) { c.classList.toggle('sel', wide() && !!sideSong && c.getAttribute('data-tj') === String(sideSong.tj)); }); }
  function showSide(song, from) {
    var box = document.getElementById('side');
    sideSong = song; sideCache = judgeCache; detailKey = null;
    box.textContent = ''; box.scrollTop = 0;
    if (!song) box.appendChild(h('div', { class: 'side-none', text: '곡을 누르면 여기에 자세히 보여요.' }));
    else {
      var d = detailView(song), cv = from && from.querySelector ? from.querySelector('.cv') : null;
      box.appendChild(d.el);
      d.enter(cv && FX.enabled() ? cv.getBoundingClientRect() : null);
    }
    markSide();
  }
  // 화면을 다시 그린 뒤: 음역 · 일행이 바뀌었으면 오른쪽 칸도 새 기준으로
  function syncSide() {
    var box = document.getElementById('side');
    if (!wide()) { if (box.firstChild) { box.textContent = ''; sideSong = null; detailKey = null; } return; }
    if (!box.firstChild || (sideSong && sideCache !== judgeCache)) showSide(sideSong); else markSide();
  }
  // 위아래 화살표로 목록의 곡을 옮겨 다닌다
  function sideKeys(e) {
    var dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, t = e.target;
    if (!dir || !wide() || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || document.getElementById('sheetRoot').firstChild) return;
    if ((window.Remote && window.Remote.isOpen && window.Remote.isOpen()) || (window.Stage && window.Stage.isOpen && window.Stage.isOpen())) return;
    if (t && t.closest && t.closest('.spr, #side, textarea, select')) return;
    var cards = Array.prototype.slice.call(document.querySelectorAll('#view .card')), i = -1;
    if (!cards.length) return;
    // 같은 곡이 두 번 보일 수 있으니 초점이 있는 줄을 먼저 본다
    var on = t && t.closest ? t.closest('#view .card') : null;
    i = on ? cards.indexOf(on) : cards.map(function (c) { return c.classList.contains('sel'); }).indexOf(true);
    var c = cards[i < 0 ? 0 : Math.max(0, Math.min(cards.length - 1, i + dir))];
    e.preventDefault();
    sideAuto = false; showSide(BY_TJ[c.getAttribute('data-tj')]);
    if (c.getAttribute('tabindex') != null) c.focus({ preventScroll: true });
    c.scrollIntoView({ block: 'nearest' });
  }

  // 곡 상세의 내용. 돌려주는 값: el, enter(표지의 자리) — 화면에 붙인 뒤 부른다
  // 늘 원키 · 원곡의 음으로 연다. 다른 키는 − + · 끌기 · 아래 단추로 잠깐 바꿔 보는 것이고, 다시 열면 원키다
  function detailView(song) {
    var r0 = judgeOf(song), grp = groupMode(), users = grp ? judgeUsers() : null;
    var fits = !!(range && r0 && r0.status !== 'unknown' && song.high != null);
    var key = 0, oct = 0, MAX = K ? K.MAX : 6;      // 지금 보고 있는 키와 옥타브
    var base = fits ? r0.key : 0, baseOct = !fits ? 0 : grp ? (r0.members[0] ? r0.members[0].octave : 0) : r0.octave;
    var hint = fits && r0.status !== 'hard' && !!(base || r0.octave);   // 원키 그대로가 아닌 권하는 방법이 있는가
    var turn = fits || canMyKey();       // 키를 바꿔 볼 수 있는가

    // --- 무대 ---
    var start = 0;
    var tw = window.Tower.make(song, {
      range: fits ? range : null,
      highText: fits ? '내 최고 ' + Notes.koShort(range.high) : '', lowText: fits ? '내 최저 ' + Notes.koShort(range.low) : '',
      onDrag: !turn || song.high == null ? null : function (n, phase) {
        if (phase === 'start') { start = key; if (tip) { tip.style.display = 'none'; save(KEY_TIP, 1); } return; }
        if (phase === 'end') return;
        var k = Math.max(-MAX, Math.min(MAX, start + n));
        if (k !== key) { setKey(k); FX.vibrate(5); }
      }
    });
    tw.el.appendChild(h('div', { class: 'tw-name' }, [
      h('h2', { class: song.title.length > 10 ? 'long' : '', text: song.title }), h('div', { class: 'artist', text: song.artist }),
      SHOW_NO ? h('div', { class: 'bigtj' }, [h('span', { class: 'tjlab', text: 'TJ 번호' }), FX.led(String(song.tj), { size: 28, color: '#f2f2f5' })]) : null
    ]));

    // 끌어 본 적이 없으면 한 줄로 알려 준다
    var tip = turn && song.high != null && !load(KEY_TIP) ? h('div', { class: 'tw-tip', text: '위아래로 끌면 키가 바뀌어요' }) : null;
    if (tip) tw.el.appendChild(tip);

    // --- 키 ---
    var minus = h('button', { class: 'kstep', type: 'button', 'aria-label': '키 낮추기', text: '−', onclick: function () { setKey(key - 1); } });
    var plus = h('button', { class: 'kstep', type: 'button', 'aria-label': '키 높이기', text: '+', onclick: function () { setKey(key + 1); } });
    var big = h('div', { class: 'kbig', 'aria-live': 'polite' }), led = h('div', { class: 'kled', 'aria-hidden': 'true' });
    // 권하는 방법: 누르면 그 키로 보이고, 한 번 더 누르면 원키로 돌아온다
    var sug = hint ? h('button', { class: 'btn ksug ' + r0.status, type: 'button', onclick: function () { if (atBase()) setKey(0, 0); else setKey(base, baseOct); } }) : null;
    var back = h('button', { class: 'btn kback', type: 'button', text: '원키로', onclick: function () { setKey(0, 0); } });
    var mineb = turn ? h('button', { class: 'btn kmine', type: 'button', onclick: function () { var k = myKey(song); if (k != null) setKey(k, myKeyOctave(song, k)); } }) : null;
    var keep = turn ? rememberButton(song, function () { return key; }) : null;
    var say = h('p', { class: 'ksay' }), mem = h('div');
    var tiles = h('div', { class: 'ntiles' }, [tile(song.falsetto ? '가성 최고음' : '최고음', 'high'), tile('최저음', 'low')]);

    function tile(name, which) {
      var m = song[which], val = h('b'), sub = h('small');
      var can = m != null && window.Sound && window.Sound.supported();
      var t = h(can ? 'button' : 'div', { class: 'ntile', type: can ? 'button' : null, 'data-n': which }, [h('span', null, [h('small', { text: name }), val, sub]), can ? h('i', { text: '▶' }) : null]);
      t.look = function (shift) {
        val.textContent = m == null ? '아직 몰라요' : Notes.koShort(m + shift);
        sub.textContent = m == null ? '' : Notes.sci(m + shift) + (shift ? ' · 원곡 ' + Notes.koShort(m) : '');
        if (can) t.setAttribute('aria-label', name + ' ' + Notes.koShort(m + shift) + ' 듣기');
      };
      if (can) t.addEventListener('click', function () { var at = m + shift(); if (window.Sound.play(at)) tw.ring(at, window.Sound.DEFAULT_MS); });
      return t;
    }
    function judged() { return !fits ? null : grp ? Fit.judgeGroupAtKey(song, users, key) : Fit.judgeAtKey(song, range, key); }
    // 지금 보고 있는 높이 그대로의 판정. fit.js 가 고른 옥타브와 다르면(원곡 높이로 보고 있을 때) 넘은 만큼을 그대로 센다
    function seen() {
      var j = judged();
      if (!j || grp || j.octave === oct) return j;
      var c = window.Tower._cross(song, range, shift());
      return { status: c.over || c.under || song.low == null ? 'hard' : key ? 'shift' : 'ok', octave: oct, over: c.over, under: c.under, better: j.octave - oct };
    }
    function shift() { return oct * 12 + key; }
    function atBase() { return key === base && oct === baseOct; }
    // o 를 주지 않으면 옥타브는 그대로 둔다 — 한 칸 움직였는데 그림이 한 옥타브 뛰지 않게
    function setKey(k, o) {
      key = Math.max(-MAX, Math.min(MAX, k));
      if (o != null) oct = o;
      sync();
    }
    function show(b, on) { if (b) b.style.display = on ? '' : 'none'; }
    function sync() {
      var j = seen(), sh = shift(), good = !!j && (j.status === 'ok' || j.status === 'shift'), k = myKey(song);
      var st = !j ? '' : !good ? j.status : key === 0 ? 'ok' : 'shift';
      // 원키가 맞지 않는 것은 흰 글자로 둔다(주황 · 회색은 바꿔 본 키가 맞지 않을 때)
      var color = key === 0 && !good ? '#f2f2f5' : { ok: '#3ddc97', shift: '#ffc857', challenge: '#ff8c42', hard: '#8a8d9b' }[st] || '#f2f2f5';
      tw.place(sh, !!j && !good && st !== 'unknown');
      big.textContent = keyName(key);
      led.textContent = ''; led.style.color = color;
      if (key === 0) led.appendChild(h('b', { class: 'word', text: '원키' }));
      else {
        led.appendChild(h('b', { text: key > 0 ? '+' : '−' }));
        led.appendChild(FX.led(String(Math.abs(key)), { size: 44, color: color }));
        led.appendChild(h('span', { text: '키' }));
      }
      if (oct) led.appendChild(h('small', { text: '옥타브' + (oct < 0 ? '↓' : '↑') }));
      minus.disabled = key <= -MAX; plus.disabled = key >= MAX;
      if (sug) {
        var on = atBase();
        sug.classList.toggle('on', on); sug.setAttribute('aria-pressed', String(on));
        sug.textContent = (on ? '✓ ' : '') + (grp && r0.status !== 'challenge' ? '모두 ' : '') + fitWord(r0, true);
      }
      show(back, key || oct);
      show(mineb, k != null && k !== key); if (mineb && k != null) mineb.textContent = '내 키 ' + keyName(k);
      if (keep) { keep.look(); show(keep.el, key || oct || k === key); }
      Array.prototype.forEach.call(tiles.childNodes, function (t) { t.look(sh); });
      say.className = 'ksay ' + st;
      if (!range) say.textContent = '내 음역을 정하면 이 곡이 맞는지 알려 드려요.';
      else if (!fits) say.textContent = (song.falsetto ? '가성 최고음만 알려져 있어, 진성으로 맞는지는 알 수 없어요.' : '이 곡은 음역 자료가 없어 맞는지 알 수 없어요.') + (turn ? ' 부르는 키만 기억해 둘 수 있어요.' : '');
      else if (st === 'unknown') say.textContent = '이 키로는 맞는지 알 수 없어요. 가성 최고음만 알려져 있어요.';
      else if (grp) say.textContent = good && atBase() ? groupExplain(r0) : good ? '모두에게 맞아요' : '맞지 않는 사람이 있어요';
      else if (atBase() || (!key && !oct && !hint)) say.textContent = Fit.explain(r0, song, range);
      else if (j.better && !good && !j.over && !j.under) say.textContent = '이 높이로는 ' + (j.better > 0 ? '낮은' : '높은') + ' 편이에요';
      else say.textContent = Fit.memberText(j);
      mem.textContent = '';
      if (grp && j) { var ml = memberLines(j); if (ml) mem.appendChild(ml); }
    }
    detailKey = turn ? { tj: song.tj, follow: sync } : null;

    // --- 아래에 붙어 있는 단추 ---
    var bar = h('div', { class: 'dbar' }, [favButton(song)]);
    if (Q) {
      var qb = h('button', { class: 'btn qadd', type: 'button' });
      var qlook = function () {
        var on = inQueue(song.tj);
        qb.className = 'btn qadd' + (on ? ' on' : ''); qb.textContent = on ? '✓ 담았어요' : '＋ 담기';
        qb.setAttribute('aria-label', on ? '부를 곡에서 빼기' : '부를 곡에 담기');
      };
      qb.addEventListener('click', function () {
        toggleQueue(song.tj); qlook();
        if (state.tab === 'fav' && state.mine === 'queue') render({ noIntro: true }); else syncAdd(song.tj);
      });
      qb.look = qlook; qlook();
      bar.appendChild(qb);
    }
    if (window.Remote && window.Remote.open) {
      bar.appendChild(h('button', { class: 'btn primary', type: 'button', text: SHOW_NO ? '번호 크게 보기' : '크게 보기',
        onclick: function () { openRemote([{ tj: song.tj, done: inQueue(song.tj) && queue[Q.indexOf(queue, song.tj)].done }], 0); } }));
    }

    // --- 접어 둔 것 ---
    function fold(name, kids) { return h('details', { class: 'fold' }, [h('summary', null, [name, icon('M6 9l6 6 6-6', 18)])].concat(kids)); }
    function out(url, text) { return h('a', { class: 'link', href: url, target: '_blank', rel: 'noopener', text: text }); }
    var found = [];
    if (window.Find) {
      found.push(h('div', { class: 'finders' }, [out(window.Find.kyUrl(song.title), '금영(KY)에서 찾기'), out(window.Find.tjUrl(song.tj), 'TJ에서 찾기')]));
      found.push(h('p', { class: 'help', text: '그 회사의 검색 결과가 새 창으로 열려요. 금영은 제목으로 찾으니 가수를 확인하세요.' }));
    }
    found.push(out('https://www.youtube.com/user/ziller/search?query=' + encodeURIComponent(String(song.tj)), 'TJ 노래방 영상 찾기'));
    var facts = h('p', { class: 'facts' });
    [['원곡 최고음', noteText(song.high) + (song.falsetto ? ' (가성 — 진성 최고음은 자료가 없어요)' : '')], ['원곡 최저음', noteText(song.low)], ['원곡 평균음', noteText(song.avg)],
      ['자료 상태', (song.verified ? '검증됨' : '미검증') + (song.source ? ' · 출처: ' + song.source : '') + (song.memo ? ' · ' + song.memo : '')]]
      .forEach(function (f) { facts.appendChild(h('span', null, [h('b', { text: f[0] }), f[1]])); });

    var box = h('div', { class: 'song-in' }, [
      tw.el,
      h('div', { class: 'song-body' }, [
        turn ? h('div', { class: 'kctl' }, [minus, led, big, plus]) : null,
        say, sug, mem, tiles,
        turn ? h('div', { class: 'kacts' }, [back, mineb, keep ? keep.el : null]) : null,
        range ? null : h('button', { class: 'btn', type: 'button', style: 'width:100%;margin-top:8px', text: '내 음역 정하기', onclick: function () { openRangeEditor(); } }),
        fold('노래방 번호 · 영상 찾기', found), fold('음역 자료', [facts])
      ]),
      bar
    ]);
    return { el: box, enter: function (rect) {
      sync();
      if (rect && song.high != null && FX.enabled()) window.Tower.fly(song, rect, tw.el, function () {});
    } };
  }
  // 지금 보고 있는 키(at())를 내 키로 기억하는 단추. 기억한 키와 같으면 지우는 단추가 된다
  function rememberButton(song, at) {
    if (!canMyKey()) return null;
    var b = h('button', { class: 'btn kkeep', type: 'button' });
    function look() {
      var k = myKey(song), on = k === at();
      b.className = 'btn kkeep' + (on ? ' on' : '');
      b.textContent = on ? '✓ 내 키로 기억함 · 누르면 지움' : k == null ? '이 키를 내 키로 기억' : '내 키(' + keyName(k) + ')를 ' + keyName(at()) + '로';
      b.setAttribute('aria-label', on ? '내 키로 기억함, 누르면 지웁니다' : b.textContent + (k == null ? '' : ' 바꾸기'));
    }
    b.addEventListener('click', function () { setMyKey(song, myKey(song) === at() ? null : at()); look(); });
    return { el: b, look: look };
  }

  // ---------- 음역 고르기 부품 (내 음역 편집 · 일행 추가가 같이 쓴다) ----------
  // d: {low, high, voice} 를 직접 고친다. onChange 는 값이 바뀔 때마다 부른다.
  // 돌려주는 값: voice · presets · steppers (각각 화면 조각), sync(), dirty(), setDirty(b)
  function rangePicker(d, onChange, startDirty) {
    var els = {}, dirty = !!startDirty;
    function commit() { dirty = true; onChange(); sync(); }
    function sync() {
      els.low.textContent = Notes.koShort(d.low) + ' (' + Notes.sci(d.low) + ')';
      els.high.textContent = Notes.koShort(d.high) + ' (' + Notes.sci(d.high) + ')';
      els.voiceBtns.forEach(function (b) { var on = b.getAttribute('data-v') === d.voice; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', String(on)); });
      els.presetBtns.forEach(function (b, i) { b.style.display = PRESETS[i][3] === d.voice ? '' : 'none'; b.className = 'btn' + (dirty && PRESETS[i][1] === d.low && PRESETS[i][2] === d.high && PRESETS[i][3] === d.voice ? ' on' : ''); });
    }
    function step(which, delta) {
      var v = d[which] + delta;
      if (which === 'low' && (v > d.high || v < 24)) return;
      if (which === 'high' && (v < d.low || v > 96)) return;
      d[which] = v; commit();
    }
    function stepper(which, label) {
      var val = h('div', { class: 'val' });
      els[which] = val;
      return h('div', { class: 'stepper' }, [
        h('div', { class: 'lab', text: label }),
        h('button', { class: 'kstep', type: 'button', 'aria-label': label + ' 반음 내리기', text: '−', onclick: function () { step(which, -1); } }),
        val,
        h('button', { class: 'kstep', type: 'button', 'aria-label': label + ' 반음 올리기', text: '+', onclick: function () { step(which, 1); } }),
        (window.Sound && window.Sound.supported()) ? h('button', { class: 'btn listen', type: 'button', 'aria-label': label + ' 듣기', text: '▶', onclick: function () { window.Sound.play(d[which]); } }) : null
      ]);
    }
    var voice = pickTrack('voice-pick', '목소리', [['m', '남성 음역'], ['f', '여성 음역']], d.voice, function (k) { d.voice = k; commit(); });
    els.voiceBtns = Array.prototype.slice.call(voice.childNodes);
    els.presetBtns = PRESETS.map(function (p) {
      return h('button', { type: 'button', onclick: function () { d.low = p[1]; d.high = p[2]; d.voice = p[3]; commit(); } }, [p[0].replace(/^. · /, ''), h('br'), h('small', { text: Notes.koShort(p[1]) + ' ~ ' + Notes.koShort(p[2]) })]);
    });
    return {
      voice: voice,
      presets: h('div', { class: 'grid3' }, els.presetBtns),
      steppers: h('div', null, [stepper('low', '최저음'), stepper('high', '최고음')]),
      sync: sync,
      dirty: function () { return dirty; },
      setDirty: function (b) { dirty = !!b; }
    };
  }

  // ---------- 내 음역 편집 ----------
  function openRangeEditor(firstV) {
    var fv = firstV === 'f' ? 'f' : 'm';
    var hadRange = !!range;
    var d = range ? { low: range.low, high: range.high, voice: range.voice } : (fv === 'f' ? { low: 55, high: 74, voice: 'f' } : { low: 43, high: 67, voice: 'm' });
    var pk = rangePicker(d, function () { setRange({ low: d.low, high: d.high, voice: d.voice }); }, !!range);

    var way = function (title, note, onclick) { return h('button', { class: 'btn way', type: 'button', onclick: onclick }, [title, h('small', { text: note })]); };

    var c = h('div', null, [
      h('h2', { text: '내 음역' }),
      pk.voice,
      h('h3', { text: '대략 고르기 (정확한 값은 아니에요)' }),
      pk.presets,
      h('h3', { text: '직접 고르기' }),
      pk.steppers,
      h('p', { class: 'help', text: '최고음은 겨우 내는 음이 아니라, 노래하면서 편하게 낼 수 있는 가장 높은 음이에요.' + (window.Sound && window.Sound.supported() ? ' 소리가 안 나면 휴대폰의 무음 모드를 확인해 주세요.' : '') }),
      h('h3', { text: '음역을 모르겠다면' }),
      h('div', { class: 'ways' }, [
        canMic() ? way('마이크로 재기', '"아~" 소리를 내 보세요', function () { startMeasure(d.voice); }) : null,
        window.Guess ? way('아는 노래로', '몇 곡만 답하면 돼요', function () { openGuess(d.voice, hadRange); }) : null
      ]),
      canMic() ? null : h('p', { class: 'help', text: '이 환경에서는 마이크를 쓸 수 없어요(https 주소나 localhost 에서만 켜집니다).' }),
      h('div', { class: 'setrows' }, [shareBox(d), fxToggle(), installBox()]),
      h('div', { class: 'sbar' }, [h('button', { class: 'btn primary', type: 'button', text: '완료', onclick: function () {
        if (!pk.dirty()) { pk.setDirty(true); setRange({ low: d.low, high: d.high, voice: d.voice }); }
        var fin = { low: d.low, high: d.high, voice: d.voice };
        closeSheet();
        if (!hadRange && window.Stage && window.Stage.reveal) {
          window.Stage.reveal({ low: fin.low, high: fin.high, groups: stageGroups(fin.voice), onDone: measureDone(fin.voice) });
        }
      } })])
    ]);
    openSheet(c);
    pk.sync();
  }

  // ---------- 일행 ----------
  // 추천 탭 맨 위, 일행이 있을 때만: 나 / 모두 고르기 (일행을 더하고 빼는 단추는 화면 맨 위의 사람 그림)
  function whoBar() {
    return pickTrack('who-bar', '누구에게 맞출까요', [['me', '나'], ['all', '모두 ' + (party.length + 1) + '명']], groupMode() ? 'all' : 'me', setWho);
  }
  function voiceName(v) { return v === 'f' ? '여성' : '남성'; }
  function rangeText(m) { return voiceName(m.voice) + ' · ' + Notes.koShort(m.low) + ' ~ ' + Notes.koShort(m.high); }
  // 모둠 판정의 설명 한 줄 (Fit.explain 은 한 사람 기준이라 쓰지 않는다)
  function groupExplain(r) {
    if (r.status === 'unknown') return '이 곡은 음역 자료가 없어 맞는지 알 수 없어요.';
    var n = party.length + 1;
    return '모두 ' + n + '명이 같은 키로 부른다고 보고 맞춘 값이에요.' + (r.mixedOctave ? ' 사람마다 옥타브는 따로 골라요.' : '');
  }
  // 곡 상세의 구성원별 줄
  function memberLines(r) {
    if (!r.members || typeof Fit.memberText !== 'function') return null;
    var box = h('div', { class: 'members' });
    r.members.forEach(function (m, i) {
      var t = Fit.memberText(m);
      if (!t) return;
      box.appendChild(h('div', { class: 'mrow' }, [h('b', { text: memberName(i) }), h('span', { text: t })]));
    });
    return box.childNodes.length ? box : null;
  }
  function openParty() {
    var box = h('div');
    var d = { low: 43, high: 67, voice: 'm' };
    var nameInp = null, pk = null;
    function draw() {
      box.textContent = '';
      box.appendChild(h('h2', { text: '같이 간 사람' }));
      if (!party.length) box.appendChild(h('p', { class: 'help', text: '같이 부를 사람의 음역을 넣으면, 모두가 부를 수 있는 곡과 키를 골라 드려요.' }));
      party.forEach(function (m) {
        box.appendChild(h('div', { class: 'prow' }, [
          h('div', { class: 'pinfo' }, [h('b', { text: m.name }), h('small', { text: rangeText(m) })]),
          h('button', { class: 'qact', type: 'button', 'aria-label': m.name + ' 빼기', text: '✕', onclick: function () {
            party = party.filter(function (x) { return x !== m; });
            partyChanged(); draw();
          } })
        ]));
      });
      if (party.length < PARTY_MAX) {
        d = { low: 43, high: 67, voice: 'm' };
        pk = rangePicker(d, function () {}, false);
        nameInp = h('input', { class: 'input', type: 'text', maxlength: '20', placeholder: '이름 (비워 두면 친구 ' + (party.length + 1) + ')', autocomplete: 'off' });
        box.appendChild(h('h3', { text: '추가' }));
        box.appendChild(nameInp);
        box.appendChild(pk.voice);
        box.appendChild(h('h3', { text: '대략 고르기 (정확한 값은 아니에요)' }));
        box.appendChild(pk.presets);
        box.appendChild(h('h3', { text: '직접 고르기' }));
        box.appendChild(pk.steppers);
        box.appendChild(h('button', { class: 'btn primary', type: 'button', style: 'width:100%;margin-top:10px', text: '추가', onclick: function () {
          addMember({ name: nameInp.value, low: d.low, high: d.high, voice: d.voice });
          draw();
        } }));
        pk.sync();
      } else {
        box.appendChild(h('p', { class: 'help', text: '일행은 ' + PARTY_MAX + '명까지 넣을 수 있어요.' }));
      }
      box.appendChild(h('p', { class: 'help', text: "상대가 '내 음역 공유'로 보낸 링크를 이 휴대폰에서 열면 바로 추가돼요." }));
    }
    openSheet(box);
    draw();
  }

  // ---------- 공유 ----------
  // 편집 창의 '내 음역 공유': 이름(선택)을 적고 보낸다
  function shareBox(d) {
    if (!window.Share) return null;
    var panel = h('div', { class: 'share-panel' });
    var open = false;
    var toggle = h('button', { class: 'setrow', type: 'button', 'aria-expanded': 'false', onclick: function () {
      open = !open; panel.style.display = open ? '' : 'none'; toggle.setAttribute('aria-expanded', String(open));
    } }, ['내 음역 공유', icon('M6 9.5l6 6 6-6', 18)]);
    panel.style.display = 'none';
    var nameInp = h('input', { class: 'input', type: 'text', maxlength: '20', placeholder: '내 이름 (선택, 20자까지)', autocomplete: 'off', 'aria-label': '내 이름' });
    var msg = h('p', { class: 'help' });
    var urlBox = h('input', { class: 'input', type: 'text', readonly: true, 'aria-label': '공유 주소' });
    urlBox.style.display = 'none';
    function showUrl(u) { urlBox.value = u; urlBox.style.display = ''; urlBox.focus(); urlBox.select(); }
    var send = h('button', { class: 'btn primary', type: 'button', style: 'width:100%', text: '링크 만들어 보내기', onclick: function () {
      var u = window.Share.url(location.href, { low: d.low, high: d.high, voice: d.voice, name: nameInp.value });
      urlBox.style.display = 'none';
      // 복사 → 안 되면 주소를 보여 준다 (공유 창이 없거나 실패했을 때)
      function copy() {
        var shown = function () { msg.textContent = '아래 주소를 복사해 보내 주세요.'; showUrl(u); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          var c;
          try { c = navigator.clipboard.writeText(u); } catch (e) { shown(); return; }
          c.then(function () { msg.textContent = '주소를 복사했어요'; }, shown);
        } else shown();
      }
      if (navigator.share) {
        var p;
        try { p = navigator.share({ title: '내 음역', text: '내 노래방 음역이에요', url: u }); } catch (e) { copy(); return; }
        msg.textContent = '';
        // 사용자가 공유 창을 닫은 것(AbortError)은 그대로 두고, 그 밖의 실패는 복사로 넘긴다
        if (p && p.catch) p.catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
      } else copy();
    } });
    [nameInp, send, msg, urlBox].forEach(function (e) { panel.appendChild(e); });
    return h('div', null, [toggle, panel]);
  }
  // 음역 한 줄을 보여 주는 가는 막대
  function userBar(low, high) {
    var bar = h('div', { class: 'rbar solo' });
    for (var m = BAR_LO; m <= BAR_HI; m += 12) bar.appendChild(h('div', { class: 'tick', style: 'left:' + pct(m) + '%' }));
    bar.appendChild(h('div', { class: 'user', style: 'left:' + pct(low) + '%;width:' + (pct(high) - pct(low)) + '%' }));
    return bar;
  }
  function clearHash() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  // 공유받은 음역 창 (주소의 # 가 읽힐 때)
  function openShared(info) {
    var full = party.length >= PARTY_MAX;
    var hadRange = !!range;
    var c = h('div', null, [
      h('h2', { text: '공유받은 음역' }),
      h('div', { class: 'sname', text: info.name || '이름 없음' }),
      h('div', { class: 'help', text: rangeText(info).replace(' · ', ' 음역 · ') }),
      userBar(info.low, info.high),
      h('button', { class: 'btn primary', type: 'button', style: 'width:100%;margin-top:14px', text: '일행에 추가', disabled: full, onclick: function () {
        closeSheet();
        addMember({ name: info.name, low: info.low, high: info.high, voice: info.voice });
      } }),
      full ? h('p', { class: 'help', text: '일행이 가득 찼어요. 일행 창에서 한 명을 빼면 추가할 수 있어요.' }) : null,
      h('button', { class: 'btn', type: 'button', style: 'width:100%;margin-top:8px', text: '내 음역으로 쓰기', onclick: function () {
        closeSheet();
        var fin = { low: info.low, high: info.high, voice: info.voice };
        setRange(fin);
        if (!hadRange && window.Stage && window.Stage.reveal) window.Stage.reveal({ low: fin.low, high: fin.high, groups: stageGroups(fin.voice), onDone: measureDone(fin.voice) });
      } }),
      h('button', { class: 'btn', type: 'button', style: 'width:100%;margin-top:8px', text: '닫기', onclick: closeSheet })
    ]);
    openSheet(c, clearHash);
  }
  function checkShared() {
    if (!window.Share || !location.hash) return;
    var info = window.Share.decode(location.hash);
    if (info) openShared(info);
  }

  // ---------- 아는 노래로 알아보기 ----------
  function openGuess(voice, hadRange) {
    if (!window.Guess) return;
    var G = window.Guess;
    var st = G.create(SONGS, voice);
    var box = h('div');
    function answer(song, kind) { G.answer(st, song.tj, kind); draw(); }
    function restart() { st = G.create(SONGS, voice); draw(); }
    function pick(res) {
      closeSheet();
      var fin = { low: res.low, high: res.high, voice: voice };
      setRange(fin);
      if (!hadRange && window.Stage && window.Stage.reveal) window.Stage.reveal({ low: fin.low, high: fin.high, groups: stageGroups(voice), onDone: measureDone(voice) });
    }
    function draw() {
      box.textContent = '';
      box.appendChild(h('h2', { text: '아는 노래로 알아보기' }));
      var pr = G.progress(st), song = G.next(st);
      if (song) {
        box.appendChild(h('p', { class: 'help', text: '이 노래를 원키로 편하게 부르나요?' }));
        box.appendChild(h('div', { class: 'gsong' }, [
          window.Cover.make(song, 96),
          h('div', null, [
            h('div', { class: 'qtitle', text: song.title }),
            h('div', { class: 'artist', text: song.artist }),
            h('div', { class: 'ghigh' }, ['최고음 ' + Notes.ko(song.high), listenBtn(song.high, '최고음 듣기', '▶ 듣기')])
          ])
        ]));
        box.appendChild(h('div', { class: 'gbtns' }, [
          h('button', { class: 'btn primary', type: 'button', text: '편하게 불러요', onclick: function () { answer(song, 'ok'); } }),
          h('button', { class: 'btn', type: 'button', text: '높아서 힘들어요', onclick: function () { answer(song, 'high'); } }),
          h('button', { class: 'btn', type: 'button', text: '모르는 노래예요', onclick: function () { answer(song, 'unknown'); } })
        ]));
        box.appendChild(h('div', { class: 'note', text: Math.min(pr.answered + 1, pr.max) + ' / ' + pr.max }));
        return;
      }
      var res = G.result(st);
      if (!res) {
        box.appendChild(h('p', { text: '아는 노래가 없었어요. 대략 고르기나 마이크로 정해 주세요.' }));
        box.appendChild(h('button', { class: 'btn', type: 'button', style: 'width:100%', text: '처음부터 다시', onclick: restart }));
        return;
      }
      box.appendChild(h('p', { text: '편하게 내는 가장 높은 음은 ' + Notes.ko(res.high) + '쯤이에요.' }));
      box.appendChild(h('p', { class: 'help', text: (res.maybe === 'lower' ? '편하게 부른 곡이 없어서, 실제로는 이보다 낮을 수 있어요. '
        : res.maybe === 'higher' ? '더 높은 곡은 확인하지 못해서, 실제로는 이보다 높을 수 있어요. ' : '몇 곡으로 어림한 값이에요. ')
        + '최저음은 흔한 음역 폭으로 잡았어요.' }));
      box.appendChild(h('div', { class: 'sname', text: Notes.koShort(res.low) + ' ~ ' + Notes.koShort(res.high) }));
      box.appendChild(userBar(res.low, res.high));
      box.appendChild(h('button', { class: 'btn primary', type: 'button', style: 'width:100%;margin-top:14px', text: '이 음역으로 정하기', onclick: function () { pick(res); } }));
      box.appendChild(h('button', { class: 'btn', type: 'button', style: 'width:100%;margin-top:8px', text: '처음부터 다시', onclick: restart }));
    }
    openSheet(box);
    draw();
  }

  // 화면 효과 켬/끔 (고른 적이 없으면 시스템의 '동작 줄이기' 를 따르고, 여기서 고르면 그 값이 우선한다)
  function fxToggle() {
    var b = h('button', { class: 'setrow', type: 'button', role: 'switch' }, ['화면 효과', h('i', { class: 'sw' })]);
    var note = h('p', { class: 'help' });
    function sync() {
      b.classList.toggle('on', FX.enabled()); b.setAttribute('aria-checked', String(FX.enabled()));
      note.textContent = (!FX.enabled() && FX.reducedBySystem() && !FX.userOff()) ? '기기의 동작 줄이기 설정에 맞춰 꺼 두었어요. 누르면 이 앱에서만 켤 수 있어요.' : '숫자 굴리기 · 입자 · 목록 등장 같은 움직임을 켜고 꺼요.';
    }
    b.addEventListener('click', function () { FX.setEnabled(!FX.enabled()); sync(); });
    sync();
    return h('div', null, [b, note]);
  }

  // 홈 화면에 추가 안내 (갈래 B 의 window.PWA 가 있고, 아직 앱으로 열린 게 아닐 때만)
  function installBox() {
    var P = window.PWA;
    if (!P || (P.isStandalone && P.isStandalone())) return null;
    var box = h('div', { class: 'pwa-box' });
    function sync() {
      box.textContent = '';
      if (P.canInstall && P.canInstall()) {
        box.appendChild(h('button', { class: 'setrow', type: 'button', text: '홈 화면에 앱으로 추가', onclick: function () {
          var p = P.install();
          if (p && p.then) p.then(sync, sync);
        } }));
      } else if (P.isIOS && P.isIOS()) {
        box.appendChild(h('p', { class: 'help', text: "사파리의 공유 단추에서 '홈 화면에 추가'를 누르면 앱처럼 쓸 수 있어요." }));
      }
    }
    sync();
    if (P.onChange) P.onChange(sync);
    return box;
  }

  // ---------- 시작 ----------
  function init() {
    document.getElementById('rangeBtn').addEventListener('click', function () { openRangeEditor(); });
    document.getElementById('partyBtn').addEventListener('click', openParty);
    document.addEventListener('keydown', sideKeys);
    // 창의 폭이 바뀌어 배치가 달라지면 열린 창을 닫고 다시 그린다
    var flip = function () { closeSheet(); render({ noIntro: true }); };
    if (WIDE) { if (WIDE.addEventListener) WIDE.addEventListener('change', flip); else if (WIDE.addListener) WIDE.addListener(flip); }
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); render(); window.scrollTo(0, 0); });
    });
    // 추천 목록 좌우로 쓸어 묶음 넘기기 (touchend 에서 판단, 칩 줄 위에서 시작한 것은 무시)
    var vw = document.getElementById('view'), sw = null;
    vw.addEventListener('touchstart', function (e) {
      sw = null;
      if (state.tab !== 'rec' || !range || e.touches.length !== 1 || !e.target.closest) return;
      if (!e.target.closest('.list-area') || e.target.closest('.gtabs')) return;
      sw = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    vw.addEventListener('touchend', function (e) {
      if (!sw || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - sw.x, dy = e.changedTouches[0].clientY - sw.y;
      sw = null;
      if (Math.abs(dx) >= 60 && Math.abs(dy) <= Math.abs(dx) / 2) swipeGroup(dx < 0 ? 1 : -1);
    }, { passive: true });
    vw.addEventListener('touchcancel', function () { sw = null; }, { passive: true });
    updateHeader();
    updateMineTab();
    render();
    checkShared();
    window.addEventListener('hashchange', checkShared);
  }
  init();
})();
