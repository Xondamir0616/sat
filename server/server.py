"""Loopback-only server for the offline SAT workspace."""
import argparse
import functools
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
import webbrowser

WEB = Path(__file__).resolve().parents[1] / 'web'

class Handler(SimpleHTTPRequestHandler):
    def allowed(self):
        port = self.server.server_port
        hosts = {f'127.0.0.1:{port}', f'localhost:{port}'}
        if self.headers.get('Host') not in hosts or self.headers.get('Sec-Fetch-Site') == 'cross-site':
            return False
        origin = self.headers.get('Origin')
        return origin is None or origin == 'http://' + self.headers['Host']

    def send_head(self):
        if not self.allowed():
            self.send_error(403)
            return
        path = unquote(urlsplit(self.path).path)
        if any(p.startswith('.') for p in path.split('/')) or '\\' in path or chr(0) in path:
            self.send_error(404)
            return
        if not Path(self.translate_path(self.path)).resolve().is_relative_to(WEB):
            self.send_error(404)
            return
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

def create(port=8767):
    return ThreadingHTTPServer(('127.0.0.1',port),functools.partial(Handler,directory=os.fspath(WEB)))

if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--port',type=int,default=8767)
    p.add_argument('--no-browser',action='store_true')
    args=p.parse_args()
    with create(args.port) as server:
        url=f'http://127.0.0.1:{server.server_port}/'
        print(url,flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        server.serve_forever()
