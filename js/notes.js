/* 음 이름 ↔ MIDI 번호. 한국식 옥타브 = 영문 옥타브 − 2 (C4 = 60 = 2옥타브 도). */
(function () {
  var KO = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
  var SCI = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var KO_BASE = { '도': 0, '레': 2, '미': 4, '파': 5, '솔': 7, '라': 9, '시': 11 };
  var SCI_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function koOct(m) { return Math.floor(m / 12) - 3; }
  function ko(m) { return koOct(m) + '옥타브 ' + KO[((m % 12) + 12) % 12]; }
  function koShort(m) { return koOct(m) + '옥 ' + KO[((m % 12) + 12) % 12]; }
  function sci(m) { return SCI[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }

  // 문자열 → MIDI 번호, 못 읽으면 null
  function parse(text) {
    if (text == null) return null;
    var s = String(text).trim();
    var r;
    if ((r = /^(-?\d+)\s*옥(?:타브)?\s*(도|레|미|파|솔|라|시)\s*([#♯]|b|♭)?$/.exec(s))) {
      var v = (parseInt(r[1], 10) + 3) * 12 + KO_BASE[r[2]];
      if (r[3]) v += (r[3] === '#' || r[3] === '♯') ? 1 : -1;
      return v;
    }
    if ((r = /^([A-Ga-g])\s*([#♯b♭]?)\s*(-?\d+)$/.exec(s))) {
      var m = (parseInt(r[3], 10) + 1) * 12 + SCI_BASE[r[1].toUpperCase()];
      if (r[2]) m += (r[2] === '#' || r[2] === '♯') ? 1 : -1;
      return m;
    }
    if (/^\d{1,3}$/.test(s)) {
      var n = parseInt(s, 10);
      return n <= 127 ? n : null;
    }
    return null;
  }

  function freqToMidi(hz) { return 69 + 12 * Math.log(hz / 440) / Math.LN2; }
  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  var Notes = { ko: ko, koShort: koShort, sci: sci, parse: parse, freqToMidi: freqToMidi, midiToFreq: midiToFreq };
  if (typeof window !== 'undefined') window.Notes = Notes;
  if (typeof module !== 'undefined') module.exports = Notes;
})();
