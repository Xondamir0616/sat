"""Loopback-only server for the offline SAT workspace."""
import argparse
import errno
import functools
import os
import json
import time
import threading
from bulk_api import handle as library_request
from study_tools import explain, extract_pdf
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

    def do_POST(self):
        if not self.allowed() or self.headers.get('Origin') != 'http://' + self.headers.get('Host',''):
            self.send_error(403)
            return
        if self.path.startswith("/api/library/"):
            return library_request(self)
        routes = {'/api/pdf/text': ('application/pdf', 8*1024*1024), '/api/ai/tutor': ('application/json', 48000)}
        if self.path not in routes:
            self.send_error(404)
            return
        mime,limit=routes[self.path]
        if self.headers.get_content_type()!=mime:
            self.send_error(415)
            return
        try:
            size=int(self.headers.get('Content-Length','-1'))
        except ValueError:
            size=-1
        if not 0<size<=limit:
            self.send_error(413)
            return
        with self.server.request_lock:
            now=time.monotonic()
            recent=[t for t in self.server.study_requests if now-t<60]
            if len(recent)>=12:
                self.send_error(429)
                return
            self.server.study_requests=recent+[now]
        try:
            body=self.rfile.read(size)
            result=extract_pdf(body) if mime=='application/pdf' else explain(json.loads(body))
            code=200
        except (ValueError, UnicodeError) as exc:
            code,result=400,{'error':str(exc)}
        except (RuntimeError,OSError) as exc:
            code,result=503,{'error':str(exc)}
        data=json.dumps(result).encode()
        self.send_response(code)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/api/library/"):
            if not self.allowed():
                return self.send_error(403)
            return library_request(self)
        super().do_GET()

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
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; img-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

def create(port=8767):
    server=ThreadingHTTPServer(('127.0.0.1',port),functools.partial(Handler,directory=os.fspath(WEB)))
    server.request_lock=threading.Lock()
    server.study_requests=[]
    return server

if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--port',type=int,default=8767)
    p.add_argument('--no-browser',action='store_true')
    args=p.parse_args()
    try:
        server = create(args.port)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE and getattr(exc, 'winerror', None) != 10048:
            raise
        p.exit(1, f"Порт {args.port} уже занят. Возможно, SAT Training Lab уже запущен.\n"
                  "После обновления остановите старый сервер клавишами Ctrl+C в его терминале "
                  "и запустите тренажёр снова.\n")
    with server:
        url=f'http://127.0.0.1:{server.server_port}/'
        print(url,flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
