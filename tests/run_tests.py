from pathlib import Path
import http.client
import os
import io
import json
from unittest.mock import patch, MagicMock
import subprocess
import sys
import threading
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'server'))
from server import create

class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server=create(0)
        cls.thread=threading.Thread(target=cls.server.serve_forever)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()

    def request(self,path,headers=None):
        c=http.client.HTTPConnection('127.0.0.1',self.server.server_port)
        c.request('GET',path,headers=headers or {})
        r=c.getresponse()
        result=r.status,r.read(),r.getheader('Content-Security-Policy')
        c.close()
        return result

    def test_second_launch_reports_busy_port(self):
        port = self.server.server_port
        result = subprocess.run(
            [sys.executable, str(ROOT/'server/server.py'), '--no-browser', '--port', str(port)],
            capture_output=True, timeout=5, encoding='utf-8',
            env={**os.environ, 'PYTHONIOENCODING': 'utf-8'},
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(f'Порт {port} уже занят', result.stderr)
        self.assertNotIn('Traceback', result.stderr)
        self.assertEqual(self.request('/')[0], 200)

    def test_app(self):
        status,page,csp=self.request('/')
        self.assertEqual(status,200)
        self.assertIn(b'SAT Training Lab',page)
        self.assertIn("script-src 'self'",csp)

    def test_boundary(self):
        for path in ['/../.env','/%2e%2e/server/server.py','/data/']:
            self.assertEqual(self.request(path)[0],404)
        for headers in [{'Host':'untrusted.invalid'},{'Origin':'https://untrusted.invalid'},{'Sec-Fetch-Site':'cross-site'}]:
            self.assertEqual(self.request('/',headers)[0],403)

    def test_local_tutor(self):
        from study_tools import explain
        payload={'question':'What is 2 + 2?', 'options':'', 'key':'4','rationale':'Two pairs make four.', 'language':'en'}
        fake=MagicMock()
        fake.open.return_value.__enter__.return_value=io.BytesIO(b'{"message":{"content":"Two pairs total four."}}')
        with patch.dict(os.environ,{'SAT_OLLAMA_MODEL':'test-model'}),patch('study_tools.build_opener',return_value=fake):
            self.assertEqual(explain(payload)['explanation'],'Two pairs total four.')
            req=fake.open.call_args.args[0]
            self.assertEqual(req.full_url,'http://127.0.0.1:11434/api/chat')
            self.assertEqual(json.loads(req.data)['model'],'test-model')
        with patch.dict(os.environ,{'SAT_OLLAMA_MODEL':''}),self.assertRaises(RuntimeError):
            explain(payload)
        with self.assertRaises(ValueError):
            explain({'language':'xx'})

    def test_post_boundary(self):
        port=self.server.server_port
        for origin,status in [('https://example.com',403),(f'http://127.0.0.1:{port}',400)]:
            c=http.client.HTTPConnection('127.0.0.1',port)
            c.request('POST','/api/pdf/text',body=b'plain text',headers={'Content-Type':'application/pdf','Origin':origin})
            response=c.getresponse()
            self.assertEqual(response.status,status)
            response.read()
            c.close()

if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(ServerTests)
    from bulk_tests import BulkTests
    suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(BulkTests))
    if not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful():
        sys.exit(1)
    tests=sorted((ROOT/'tests/frontend').glob('*.test.js'))
    sys.exit(subprocess.call(['node','--test',*map(str,tests)],cwd=ROOT))
