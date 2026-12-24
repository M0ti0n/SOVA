"""A stand-in for a model with an OpenAI-compatible address: answers by the number of the drawing."""
import http.server
import json
import threading


def fake_ai(answers):
    asked = []

    class Fake(http.server.BaseHTTPRequestHandler):
        def log_message(self, *x):
            pass

        def out(self, code, o):
            b = json.dumps(o).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            self.out(200, {"data": [{"id": "small"}, {"id": "big"}]}) if self.path == "/v1/models" else self.out(404, {})

        def do_POST(self):
            r = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            asked.append(r)
            no = r["messages"][1]["content"].split("Number: ")[1].split("\n")[0]
            self.out(200, {"choices": [{"message": {"content": answers.get(no, '{"add":[],"remove":[],"reason":""}')}}]})

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fake)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"127.0.0.1:{srv.server_port}", asked
