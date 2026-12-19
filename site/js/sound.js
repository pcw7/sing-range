/* 음 들려주기. 휴대폰 스피커는 낮은 기본음을 못 내므로 배음이 섞인 음색으로 낸다. */
(function () {
  var DEFAULT_MS = 1200, VOLUME = 0.2, ATTACK = 0.02, RELEASE = 0.15, HARMONICS = 10;
  var ctx = null, cur = null, wave = null;

  function AC() { return typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); }
  function supported() { return !!AC(); }
  function freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  // 낮은 음은 작게 들리므로 2옥 도(60) 아래로 한 옥타브마다 음량을 60% 씩 더한다(최대 2.2배)
  function volumeFor(midi) { return VOLUME * Math.min(2.2, 1 + Math.max(0, 60 - midi) / 12 * 0.6); }

  function stop() {
    if (!cur) return;
    var c = cur; cur = null;
    try { if (c.timer) clearTimeout(c.timer); } catch (e) {}
    try {
      var t = ctx.currentTime;
      c.gain.gain.cancelScheduledValues(t);
      c.gain.gain.setValueAtTime(c.gain.gain.value, t);
      c.gain.gain.linearRampToValueAtTime(0, t + 0.03);
      c.osc.stop(t + 0.04);
    } catch (e) {}
  }

  // 클릭 처리 안에서 부른다. 소리를 시작했으면 true.
  function play(midi, opts) {
    try {
      var Ctor = AC();
      if (!Ctor || typeof midi !== 'number' || !isFinite(midi)) return false;
      var ms = (opts && opts.ms) || DEFAULT_MS;
      stop();
      if (!ctx) ctx = new Ctor();
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      if (!wave) {
        var real = new Float32Array(HARMONICS + 1), imag = new Float32Array(HARMONICS + 1);
        for (var k = 1; k <= HARMONICS; k++) imag[k] = 1 / k;   // 배음을 넉넉히(휴대폰 스피커는 300Hz 아래를 거의 못 낸다)
        wave = ctx.createPeriodicWave(real, imag);
      }
      var osc = ctx.createOscillator();
      osc.setPeriodicWave(wave);
      osc.frequency.value = freq(midi);
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 3000;
      var gain = ctx.createGain();
      var t0 = ctx.currentTime, dur = ms / 1000;
      var vol = volumeFor(midi);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + ATTACK);
      gain.gain.setValueAtTime(vol, t0 + Math.max(ATTACK, dur - RELEASE));
      gain.gain.linearRampToValueAtTime(0, t0 + dur);
      osc.connect(lp); lp.connect(gain); gain.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.05);
      var me = { osc: osc, gain: gain, timer: null };
      me.timer = setTimeout(function () { if (cur === me) cur = null; }, ms + 100);
      cur = me;
      return true;
    } catch (e) { return false; }
  }

  var Sound = { supported: supported, play: play, stop: stop, freq: freq, volumeFor: volumeFor, DEFAULT_MS: DEFAULT_MS };
  if (typeof window !== 'undefined') window.Sound = Sound;
  if (typeof module !== 'undefined') module.exports = Sound;
})();
