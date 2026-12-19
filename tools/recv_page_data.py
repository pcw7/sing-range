"""브라우저에 열린 쪽에서 뽑은 표를 디스크(db/raw/)로 받는 임시 수신기. 127.0.0.1 에서만 듣는다.

쓰는 법:
    python tools/recv_page_data.py            # 30분 뒤 스스로 꺼진다
    브라우저 쪽에서: window.name = JSON 문자열; location.href = 'http://127.0.0.1:8765/grab?name=<파일이름>'
    끄기: http://127.0.0.1:8765/quit

쪽 내용을 대화(모델)를 거치지 않고 바로 파일로 옮기려고 만든 것이다.
"""
import http.server
import json
import pathlib
import re
import threading
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "db" / "raw"
PORT = 8765

PAGE = """<!doctype html><meta charset="utf-8"><title>WAIT</title><body>받는 중…<script>
(async () => {
  const name = new URLSearchParams(location.search).get('name') || 'page';
  const data = window.name || decodeURIComponent(location.hash.slice(1));
  window.name = '';
  if (!data) { document.title = 'EMPTY'; document.body.textContent = '받은 내용이 없습니다'; return; }
  const r = await fetch('/save?name=' + encodeURIComponent(name), {method: 'POST', body: data});
  document.title = 'SAVED ' + await r.text();
  document.body.textContent = document.title;
})();
</script>""".encode("utf-8")


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, code, body, ctype="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/grab":
            self._send(200, PAGE, "text/html; charset=utf-8")
        elif path == "/quit":
            self._send(200, b"bye")
            threading.Thread(target=self.server.shutdown, daemon=True).start()
        else:
            self._send(404, b"")

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path != "/save":
            return self._send(404, b"")
        raw_name = urllib.parse.parse_qs(u.query).get("name", ["page"])[0]
        name = re.sub(r"[^a-z0-9_]", "", raw_name.lower()) or "page"
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            doc = json.loads(body)
        except ValueError:
            return self._send(400, b"not json")
        if isinstance(doc, dict) and isinstance(doc.get("tables"), list):
            # 쪽에 섞여 있는 광고 표는 저장하지 않는다(지역 맞춤 광고라 보는 사람의 지역이 드러난다).
            # '가수' 머리줄이 있는 목록 표만 남기고, 쓰지 않는 링크 목록도 버린다.
            doc["tables"] = [t for t in doc["tables"] if any("가수" in r for r in t.get("rows", [])[:3])]
            doc.pop("links", None)
            body = json.dumps(doc, ensure_ascii=False).encode("utf-8")
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"{name}.json").write_bytes(body)
        self._send(200, f"{name} {len(body)}".encode())


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    timer = threading.Timer(30 * 60, server.shutdown)
    timer.daemon = True                     # /quit 로 끄면 프로세스도 바로 끝나게
    timer.start()
    server.serve_forever()


if __name__ == "__main__":
    main()
