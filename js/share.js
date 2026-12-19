/* 내 음역 공유 링크 (순수 함수). 주소의 # 뒤는 서버로 가지 않는다. */
(function () {
  function cleanName(s) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
    if (s.length > 20) {
      s = s.slice(0, 20);
      var c = s.charCodeAt(19);
      if (c >= 0xd800 && c <= 0xdbff) s = s.slice(0, 19); // 글자 반쪽이 남지 않게
      s = s.trim();
    }
    return s;
  }

  function encode(o) {
    var s = 'r=' + o.voice + o.low + '-' + o.high;
    var n = cleanName(o.name);
    if (n) s += '&n=' + encodeURIComponent(n);
    return s;
  }

  function decode(hash) {
    if (typeof hash !== 'string') return null;
    var h = hash.charAt(0) === '#' ? hash.slice(1) : hash;
    var r = null, n = null;
    h.split('&').forEach(function (p) {
      var i = p.indexOf('=');
      if (i < 0) return;
      var k = p.slice(0, i), v = p.slice(i + 1);
      if (k === 'r' && r === null) r = v;
      else if (k === 'n' && n === null) n = v;
    });
    if (r === null) return null;
    var m = /^([mf])(\d+)-(\d+)$/.exec(r);
    if (!m) return null;
    var low = parseInt(m[2], 10), high = parseInt(m[3], 10);
    if (!(low >= 24 && low <= high && high <= 96)) return null;
    var name = '';
    if (n !== null) {
      try { name = cleanName(decodeURIComponent(n)); } catch (e) { name = ''; }
    }
    return { low: low, high: high, voice: m[1], name: name };
  }

  function url(base, o) {
    // 주소의 ? 뒤(다른 앱이 붙인 추적 값일 수 있다)와 # 뒤는 버리고 음역만 붙인다. 이 앱은 ? 값을 쓰지 않는다.
    return String(base).split(/[?#]/)[0] + '#' + encode(o);
  }

  var Share = { encode: encode, decode: decode, url: url, cleanName: cleanName };
  if (typeof window !== 'undefined') window.Share = Share;
  if (typeof module !== 'undefined') module.exports = Share;
})();
