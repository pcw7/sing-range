// 화면 확인용 시험 값 (가짜 곡). tests/preview.html 에서만 쓴다. 실제 사이트에는 들어가지 않는다.
window.KARAOKE_DATA = {
  generatedAt: "시험용",
  chart: {
    source: "시험용", from: "-", to: "-",
    genres: [{ key: "all", label: "종합" }, { key: "kpop", label: "가요" }, { key: "ballad", label: "발라드" }],
    ranks: { all: [9001, 9002, 9003, 9004, 9005, 9006], kpop: [9002, 9001], ballad: [9003, 9004] }
  },
  songs: [
    { tj: 9001, title: "시험곡 원키", artist: "가짜가수A", genres: ["kpop"], pop: 1, gender: "m", high: 65, low: 45, avg: 55, verified: true, source: "시험", memo: null },
    { tj: 9002, title: "시험곡 키조절", artist: "가짜가수B", genres: ["kpop"], pop: 2, gender: "m", high: 69, low: 50, avg: 60, verified: false, source: null, memo: "시험용" },
    { tj: 9003, title: "시험곡 도전", artist: "가짜가수C", genres: ["ballad"], pop: 3, gender: "f", high: 74, low: 47, avg: null, verified: false, source: null, memo: null },
    { tj: 9004, title: "시험곡 최고음만", artist: "가짜가수D", genres: ["ballad"], pop: 4, gender: "m", high: 74, low: null, avg: null, verified: false, source: null, memo: null },
    { tj: 9005, title: "시험곡 어려움", artist: "가짜가수E", genres: [], pop: 5, gender: "m", high: 80, low: null, avg: null, verified: false, source: null, memo: null },
    { tj: 9006, title: "시험곡 자료없음", artist: "가짜가수F", genres: [], pop: 6, gender: null, high: null, low: null, avg: null, verified: false, source: null, memo: null }
  ]
};
