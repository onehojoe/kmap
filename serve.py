# -*- coding: utf-8 -*-
"""KMAP 로컬 정적 서버. 의존성 없음.  사용: python serve.py [포트]"""
import http.server
import os
import socketserver
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8870
ROOT = os.path.dirname(os.path.abspath(__file__))


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        msg = fmt % args
        if "404" in msg:
            sys.stderr.write("MISS " + msg + chr(10))


H.extensions_map.update({".js": "application/javascript", ".json": "application/json"})

if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), H) as httpd:
        print("KMAP  http://127.0.0.1:%d/" % PORT)
        httpd.serve_forever()
