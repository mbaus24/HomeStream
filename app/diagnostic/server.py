#!/usr/bin/env python3
"""Serveur de diagnostic HomeStream.

Sert les fichiers statiques de ce dossier et collecte les rapports JSON envoyés
par le projecteur sur POST /report (écrits dans ../../docs/rapports/).

Usage :
    python3 server.py [port]      # défaut 8770
"""
import http.server
import json
import pathlib
import socketserver
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
OUT = (HERE / ".." / ".." / "docs" / "rapports").resolve()
OUT.mkdir(parents=True, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".ts": "video/mp2t"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    def do_POST(self):
        if self.path.rstrip("/") != "/report":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > 2_000_000:
            self.send_error(413)
            return
        raw = self.rfile.read(length)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        path = OUT / ("rapport-%s.json" % stamp)
        try:
            data = json.loads(raw.decode("utf-8", "replace"))
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        except ValueError:
            path = OUT / ("rapport-brut-%s.json" % stamp)
            path.write_bytes(raw)
        self.send_response(204)
        self.end_headers()
        sys.stderr.write("rapport ecrit: %s (%d octets)\n" % (path.name, length))


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("0.0.0.0", port), Handler) as httpd:
        print("HomeStream diagnostic sur http://0.0.0.0:%d/ (rapports -> %s)" % (port, OUT), flush=True)
        httpd.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
