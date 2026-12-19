/* 마이크로 음높이 재기. 설계서 8절. 분석(analyze) · 유지 판정(createTracker) · 마이크 연결(start). */
(function () {
  var MIN_HZ = 60, MAX_HZ = 1100, MIN_RMS = 0.006, TARGET_RATE = 12000, MIN_CLARITY = 0.5, N_MAX = 1024;
  var FRAME_MS = 33;   // 분석은 초당 30회 이하

  // 정규화 자기상관(NSDF). 약 12kHz 로 솎은 뒤 계산하고, 제곱합은 누적합으로 구한다.
  // 돌려주는 값: { hz: 숫자|null, clarity: 0~1, level: 0~1 }
  function analyze(buf, sampleRate) {
    var n0 = buf.length, i, lag;
    var sum = 0;
    for (i = 0; i < n0; i++) sum += buf[i] * buf[i];
    var level = n0 ? Math.sqrt(sum / n0) : 0;
    if (level > 1) level = 1;
    if (level < MIN_RMS) return { hz: null, clarity: 0, level: level };

    // 솎은 뒤에는 가장 최근 N_MAX 표본만 본다(표본율이 낮은 마이크에서도 연산량이 늘지 않게).
    var q = Math.max(1, Math.floor(sampleRate / TARGET_RATE));
    var n = Math.min(N_MAX, Math.floor(n0 / q)), off = n0 - n * q;
    var x = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var s = 0, base = off + i * q;
      for (var k = 0; k < q; k++) s += buf[base + k];
      x[i] = s / q;
    }
    var rate = sampleRate / q;
    var cum = new Float64Array(n + 1);
    for (i = 0; i < n; i++) cum[i + 1] = cum[i] + x[i] * x[i];

    var minLag = Math.max(2, Math.floor(rate / MAX_HZ));
    var maxLag = Math.min(n - 2, Math.ceil(rate / MIN_HZ));
    if (maxLag <= minLag) return { hz: null, clarity: 0, level: level };
    var nsdf = new Float32Array(maxLag + 2);
    for (lag = 0; lag <= maxLag + 1 && lag < n; lag++) {
      var acf = 0, lim = n - lag;
      for (i = 0; i < lim; i++) acf += x[i] * x[i + lag];
      var m = cum[lim] + (cum[n] - cum[lag]);
      nsdf[lag] = m > 0 ? 2 * acf / m : 0;
    }
    // 처음 0 아래로 내려간 뒤의 봉우리들 중 가장 높은 값의 90% 를 넘는 첫 봉우리
    var start = 1;
    while (start < maxLag && nsdf[start] > 0) start++;
    var peaks = [], bestVal = 0;
    for (lag = Math.max(start, minLag); lag <= maxLag; lag++) {
      if (nsdf[lag] > nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1] && nsdf[lag] > 0) {
        peaks.push(lag);
        if (nsdf[lag] > bestVal) bestVal = nsdf[lag];
      }
    }
    if (!peaks.length || bestVal < MIN_CLARITY) return { hz: null, clarity: bestVal > 0 ? Math.min(1, bestVal) : 0, level: level };
    var pick = peaks[0];
    for (i = 0; i < peaks.length; i++) {
      if (nsdf[peaks[i]] >= 0.9 * bestVal) { pick = peaks[i]; break; }
    }
    var clarity = Math.max(0, Math.min(1, nsdf[pick]));
    if (clarity < MIN_CLARITY) return { hz: null, clarity: clarity, level: level };
    // 포물선 보간
    var a = nsdf[pick - 1], b = nsdf[pick], c = nsdf[pick + 1];
    var den = a - 2 * b + c;
    var shift = den !== 0 ? 0.5 * (a - c) / den : 0;
    return { hz: rate / (pick + shift), clarity: clarity, level: level };
  }

  function detect(buf, sampleRate) { return analyze(buf, sampleRate).hz; }

  // 음을 얼마나 오래 유지했는지 따지는 상태 기계. 시계 · 화면을 쓰지 않고 시간은 push 의 인자로만 받는다.
  function createTracker(opts) {
    opts = opts || {};
    var holdMs = opts.holdMs != null ? opts.holdMs : 500;
    var tol = opts.tolerance != null ? opts.tolerance : 0.8;
    var minClarity = opts.minClarity != null ? opts.minClarity : 0.8;
    var gapMs = opts.gapMs != null ? opts.gapMs : 150;
    var minMidi = opts.minMidi != null ? opts.minMidi : 36;
    var maxMidi = opts.maxMidi != null ? opts.maxMidi : 86;
    var seg, sm, lastUsable;
    function reset() { seg = null; sm = null; lastUsable = null; }
    reset();

    function push(t, hz, clarity) {
      var m = null;
      if (hz != null && hz > 0 && clarity >= minClarity) {
        m = 12 * (Math.log(hz / 440) / Math.LN2) + 69;
        if (!(m >= minMidi - 0.5 && m <= maxMidi + 0.5)) m = null;
      }
      var locked = null;
      if (seg && lastUsable != null && t - lastUsable > gapMs) seg = null;   // 끊김이 길면 구간 끝
      if (m != null) {
        if (seg && Math.abs(m - seg.sum / seg.n) > tol) seg = null;          // 음이 벗어나면 새 구간
        if (!seg) seg = { t0: t, sum: 0, n: 0, done: false };
        seg.sum += m; seg.n++;
        if (lastUsable == null || t - lastUsable > gapMs || sm == null) sm = m; else sm += 0.5 * (m - sm);
        lastUsable = t;
        if (!seg.done && t - seg.t0 >= holdMs) { seg.done = true; locked = Math.round(seg.sum / seg.n); }
      }
      var alive = lastUsable != null && t - lastUsable <= gapMs;
      if (!alive) sm = null;
      var progress = seg ? Math.max(0, Math.min(1, (t - seg.t0) / holdMs)) : 0;
      return {
        midi: alive ? sm : null,
        note: seg ? Math.round(seg.sum / seg.n) : null,
        progress: progress,
        locked: locked
      };
    }
    return { push: push, reset: reset };
  }

  var ctx = null, stream = null, raf = 0, running = false, token = 0;

  // 마이크를 켜고 프레임마다 onFrame({hz, clarity, level, t}) 와 onPitch(hz 또는 null) 를 부른다.
  // 사용자 동작(클릭) 안에서 불러야 한다 — AudioContext 를 여기서 바로 만든다.
  function start(opts) {
    opts = opts || {};
    var onFrame = opts.onFrame || null;
    var onPitch = opts.onPitch || null;
    var onError = opts.onError || function () {};
    stop();
    var md = typeof navigator !== 'undefined' && navigator.mediaDevices;
    var AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!md || !md.getUserMedia || !AC) { onError(new Error('unsupported')); return; }
    var my = ++token;
    running = true;
    var myCtx;
    try { myCtx = new AC(); } catch (e) { running = false; onError(e); return; }
    ctx = myCtx;
    // 울림 제거 · 잡음 억제는 길게 끄는 음을 지워 버리므로 끈다. 자동 음량 조절만 켠다(기기마다 마이크 음량 차이가 커서).
    md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }).then(function (s) {
      if (!running || my !== token) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      if (myCtx.resume) { try { myCtx.resume(); } catch (e) {} }
      var src = myCtx.createMediaStreamSource(s);
      var an = myCtx.createAnalyser();
      an.fftSize = 4096;
      src.connect(an);
      var useFloat = typeof an.getFloatTimeDomainData === 'function';
      var buf = new Float32Array(an.fftSize);
      var bytes = useFloat ? null : new Uint8Array(an.fftSize);
      var last = 0;
      (function loop() {
        if (!running || my !== token) return;
        var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (now - last >= FRAME_MS) {
          last = now;
          if (useFloat) an.getFloatTimeDomainData(buf);
          else {
            an.getByteTimeDomainData(bytes);
            for (var i = 0; i < bytes.length; i++) buf[i] = (bytes[i] - 128) / 128;
          }
          var r = analyze(buf, myCtx.sampleRate);
          if (onFrame) onFrame({ hz: r.hz, clarity: r.clarity, level: r.level, t: now });
          if (onPitch) onPitch(r.hz);
        }
        raf = requestAnimationFrame(loop);
      })();
    }).catch(function (e) { if (my === token) { stop(); onError(e); } });
  }

  function stop() {
    running = false;
    token++;
    if (raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(raf);
    raf = 0;
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    if (ctx) { try { ctx.close(); } catch (e) {} }
    ctx = null;
  }

  var Pitch = { analyze: analyze, detect: detect, createTracker: createTracker, start: start, stop: stop };
  if (typeof window !== 'undefined') window.Pitch = Pitch;
  if (typeof module !== 'undefined') module.exports = Pitch;
})();
