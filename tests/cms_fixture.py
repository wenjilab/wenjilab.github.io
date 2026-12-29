"""Serve local CMS regression requests over stdin/stdout. No HTTP listener."""
import base64
from contextlib import redirect_stdout
from email.parser import BytesParser
import hashlib
import io
import json
from pathlib import Path
import re
import secrets
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
DIST = PROJECT / 'dist'
sys.path.insert(0, str(PROJECT / 'work'))
import admin_service as app


def offline(event, args):
    if event in ('socket.connect', 'socket.getaddrinfo', 'urllib.Request'):
        raise RuntimeError('This is an offline fixture.')


def seed(folder, credentials):
    app.ROOT = folder / 'private'
    app.ROOT.mkdir(mode=0o700)
    app.STORE = app.ROOT / 'teaching.sqlite3'
    app.LIVE = folder / 'current' / 'release.json'
    marker = json.loads((DIST / 'data/index.json').read_bytes())
    assert re.fullmatch('[a-f0-9]{16}', marker['revision'])
    files = {}
    for name in ('data/index.json', 'data/catalog.' + marker['revision'] + '.json', 'index.html'):
        body = (DIST / name).read_bytes()
        target = app.LIVE.parent / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        files[name] = [len(body), hashlib.sha256(body).hexdigest()]
    app.LIVE.write_text(json.dumps(dict(schema=1, source='a' * 40, tag='backup-v3.1.0-' + 'a' * 12,
                                        run=10, attempt=1, files=files)), encoding='utf-8')
    assert set(credentials) == set(app.ACCOUNTS)
    for uid, password in credentials.items():
        salt = secrets.token_bytes(24)
        app.provision_verifier(uid, salt, app.derive(password, salt))
    return {'count': marker['count']}


class Client:
    """Minimal in-memory socket accepted by the production HTTP handler."""
    def __init__(self, message):
        self.request = io.BytesIO(message)
        self.response = io.BytesIO()

    def makefile(self, mode, *args):
        assert mode == 'rb'
        return self.request

    def sendall(self, chunk):
        self.response.write(chunk)


def handle(req):
    path = req['path']
    assert re.fullmatch('/_wenji/admin/[a-zA-Z0-9/_-]+', path) and not path.endswith('/approve')
    body = base64.b64decode(req['body'], validate=True)
    headers = {'Host': 'wenjilab.com', 'Content-Length': str(len(body))}
    for key in ('cookie', 'x-wenji', 'content-type', 'origin'):
        value = req['headers'].get(key)
        if value:
            assert '\r' not in value and '\n' not in value
            headers[key] = value
    start = 'POST ' + path + ' HTTP/1.0\r\n'
    block = ''.join(f'{key}: {value}\r\n' for key, value in headers.items())
    client = Client((start + block + '\r\n').encode('ascii') + body)
    app.Handler(client, ('local', 0), 'admin')
    raw, data = client.response.getvalue().split(b'\r\n\r\n', 1)
    status, header_blob = raw.split(b'\r\n', 1)
    fields = BytesParser().parsebytes(header_blob)
    assert len(data) == int(fields['Content-Length']) and 'no-store' in fields['Cache-Control']
    return {'status': int(status.split()[1]), 'body': base64.b64encode(data).decode('ascii'),
            'headers':  {name: '\n'.join(fields.get_all(name)) for name in
                        ('Content-Type', 'Set-Cookie', 'Cache-Control', 'X-Content-Type-Options') if name in fields}}


if __name__ == '__main__':
    sys.addaudithook(offline)
    with tempfile.TemporaryDirectory(prefix='wenji-cms-') as tmp:
        for line in sys.stdin:
            message = json.loads(line)
            with redirect_stdout(sys.stderr):
                reply = seed(Path(tmp), message['seed']) if 'seed' in message else handle(message)
            print(json.dumps(reply), flush=True)
