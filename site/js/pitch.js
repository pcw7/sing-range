/* 마이크로 음높이 재기. 설계서 8절. */
(function () {
  var MIN_HZ = 60, MAX_HZ = 1100, MIN_RMS = 0.01;

  // 자기상관(정규화) 방식. 소리가 작거나 못 찾으면 null.
  function detect(buf, sampleRate) {
    var n = buf.length, i, lag;
    var sum = 0;
    for (i = 0; i < n; i++) sum += buf[i] * buf[i];
    if (Math.sqrt(sum / n) < MIN_RMS) return null;

    var minLag = Math.max(2, Math.floor(sampleRate / MAX_HZ));
    var maxLag = Math.min(n - 2, Math.ceil(sampleRate / MIN_HZ));
    var nsdf = new Float32Array(maxLag + 2);
    for (lag = 0; lag <= maxLag + 1 && lag < n; lag++) {
      var acf = 0, m = 0;
      for (i = 0; i + lag < n; i++) {
        acf += buf[i] * buf[i + lag];
        m += buf[i] * buf[i] + buf[i + lag] * buf[i + lag];
      }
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
    if (!peaks.length || bestVal < 0.5) return null;
    var pick = peaks[0];
    for (i = 0; i < peaks.length; i++) {
      if (nsdf[peaks[i]] >= 0.9 * bestVal) { pick = peaks[i]; break; }
    }
    // 포물선 보간
    var a = nsdf[pick - 1], b = nsdf[pick], c = nsdf[pick + 1];
    var den = a - 2 * b + c;
    var shift = den !== 0 ? 0.5 * (a - c) / den : 0;
    return sampleRate / (pick + shift);
  }

  var ctx = null, stream = null, raf = 0, running = false;

  // 마이크를 켜고 프레임마다 onPitch(hz 또는 null) 를 부른다.
  function start(opts) {
    opts = opts || {};
    var onPitch = opts.onPitch || function () {};
    var onError = opts.onError || function () {};
    stop();
    var md = typeof navigator !== 'undefined' && navigator.mediaDevices;
    if (!md || !md.getUserMedia) { onError(new Error('unsupported')); return; }
    running = true;
    md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (s) {
      if (!running) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      var AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      var src = ctx.createMediaStreamSource(s);
      var an = ctx.createAnalyser();
      an.fftSize = 4096;
      src.connect(an);
      var buf = new Float32Array(an.fftSize);
      (function loop() {
        if (!running) return;
        an.getFloatTimeDomainData(buf);
        onPitch(detect(buf, ctx.sampleRate));
        raf = requestAnimationFrame(loop);
      })();
    }).catch(function (e) { running = false; onError(e); });
  }

  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    if (ctx) { try { ctx.close(); } catch (e) {} }
    ctx = null;
  }

  var Pitch = { detect: detect, start: start, stop: stop };
  if (typeof window !== 'undefined') window.Pitch = Pitch;
  if (typeof module !== 'undefined') module.exports = Pitch;
})();
