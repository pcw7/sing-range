/* 곡마다 내가 고른 키 { 곡 번호: 반음 수(-6 ~ +6) } 를 다루는 순수 함수. 규칙은 docs/SPEC.md 14절.
   브라우저에서는 window.Keys, Node 에서는 module.exports. 원래 값은 고치지 않고 새 값을 돌려준다. */
(function () {
  var MAX = 6;
  function valid(k) { return typeof k === 'number' && k % 1 === 0 && k >= -MAX && k <= MAX; }
  function has(map, tj) { return Object.prototype.hasOwnProperty.call(map, String(tj)); }
  function normalize(o) {   // 저장된 값을 믿지 않고 걸러 낸다
    var out = {};
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    Object.keys(o).forEach(function (t) { if (/^[0-9]+$/.test(t) && valid(o[t])) out[t] = o[t]; });
    return out;
  }
  // 기억한 키. 없으면 null (0 은 '원키로 부른다'는 뜻이라 없음과 다르다)
  function get(map, tj) { return has(map, tj) ? map[String(tj)] : null; }
  function set(map, tj, key) {
    var r = normalize(map);
    if (valid(key)) r[String(tj)] = key;
    return r;
  }
  function clear(map, tj) {
    var r = normalize(map);
    delete r[String(tj)];
    return r;
  }
  // 한 칸 옮긴 키. 끝(-6 · +6)에서는 그대로
  function step(key, dir) { return Math.max(-MAX, Math.min(MAX, key + (dir < 0 ? -1 : 1))); }
  var Keys = { MAX: MAX, normalize: normalize, get: get, set: set, clear: clear, step: step };
  if (typeof window !== 'undefined') window.Keys = Keys;
  if (typeof module !== 'undefined') module.exports = Keys;
})();
