"""Offline Wenji management-plane regression tests.

Run with python3 tests/service_v3.py. Requests traverse the real HTTP handler
in memory. The only files written are in each test's private temporary folder.
No network, cloud account, system service or deployment is used.
"""
import io
import json
import secrets
import sqlite3
import sys
import tempfile
import time
import unittest
from contextlib import closing
from email.parser import BytesParser
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'work'))
import admin_service as app

ITEM = dict(code='X01.DEMO', name='教学练习', ask='请核对记录。', minimum='核对后记录。',
            source='document', mode='document', row=58, when='', cue='')
SAMPLE = dict(schema='wenji-checklist/1', id='qa', name='清单回归测试', dept='通用',
              version='1.0.2', items=[ITEM])
SHA = '1' * 40
ARCHIVE = '2' * 40
RUN = 321
MANIFEST = dict(schema=1, source=SHA, tag='backup-v3.0.0-' + SHA[:12],
                run=RUN, attempt=1, files={p: [40, 'a' * 64] for p in (
                    'index.html', 'cases/index.html', 'evaluate/index.html', 'data/index.json')})
BROWSER = {'Origin': app.DOMAIN, 'X-Wenji': 'admin-v1', 'Content-Type': 'application/json'}
AUDIENCE = app.DOMAIN + app.CHECK


def compact(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':')).encode()


class FakeClient:
    def __init__(self, wire):
        self.requests = io.BytesIO(wire)
        self.result = io.BytesIO()

    def makefile(self, mode, *args):
        assert mode == 'rb'
        return self.requests

    def sendall(self, chunk):
        self.result.write(chunk)


class Service(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.jwk = json.loads(RSAAlgorithm.to_jwk(cls.key.public_key()))
        cls.jwk.update(kid='temporary-key', alg='RS256', use='sig')

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        for k, v in [('ROOT', base), ('STORE', base / 'sample.db'), ('LIVE', base / 'release.json')]:
            self.enter(patch.object(app, k, v))
        self.target = dict(MANIFEST)
        self.fetch = self.enter(patch.object(app, 'urlopen', side_effect=self.mock_source))
        self.deploy = self.enter(patch.object(app.subprocess, 'run', side_effect=self.mock_deploy))

    def enter(self, patcher):
        value = patcher.start()
        self.addCleanup(patcher.stop)
        return value

    def mock_source(self, url, *, timeout):
        if url == app.PROVIDER + '/.well-known/jwks':
            return io.BytesIO(compact({'keys': [self.jwk]}))
        parsed = urlsplit(url)
        self.assertEqual((parsed.scheme, parsed.netloc, parsed.path),
                         ('https', 'home.wenjilab.com', '/release.json'))
        self.assertEqual(parse_qs(parsed.query)['run'], [str(RUN)])
        return io.BytesIO(compact(self.target))

    def mock_deploy(self, command, **kwargs):
        self.assertEqual(command, ['/usr/local/sbin/wenjilab-sync', 'sync'])
        self.assertTrue(kwargs.get('check'))
        self.assertFalse(kwargs.get('shell'))
        app.LIVE.write_bytes(compact(self.target))

    def signed(self, audience=AUDIENCE, *, omit=(), key=None, kid='temporary-key',
               event='push', **changes):
        now = int(time.time())
        fields = dict(iss=app.PROVIDER, aud=audience, repository=app.REPO, ref=app.REF,
                      workflow_ref=f'{app.REPO}/.github/workflows/pages.yml@{app.REF}',
                      event_name=event, actor=app.OWNER, run_id=str(RUN), run_attempt='1',
                      sha=SHA, jti=secrets.token_hex(12), iat=now, nbf=now - 5, exp=now + 240)
        fields.update(changes)
        for name in omit:
            del fields[name]
        return 'Bearer ' + jwt.encode(fields, key or self.key, algorithm='RS256', headers={'kid': kid})

    def post(self, route, body=None, *, cookie='', auth='', status=200, headers=None,
             service='admin', path=None):
        payload = body if isinstance(body, bytes) else compact({} if body is None else body)
        h = {'Host': 'wenjilab.com', 'Content-Length': str(len(payload))}
        if service == 'admin' and route != 'approve':
            h.update(BROWSER)
            if route == 'excel-in':
                h['Content-Type'] = 'application/octet-stream'
        if auth:
            h['Authorization'] = auth
        if cookie:
            h['Cookie'] = cookie
        h.update(headers or {})
        request = 'POST ' + (path or app.API + route) + ' HTTP/1.0\r\n'
        request += ''.join(f'{key}: {val}\r\n' for key, val in h.items() if val is not None)
        client = FakeClient((request + '\r\n').encode('ascii') + payload)
        app.Handler(client, ('local', 0), service)
        first, rest = client.result.getvalue().split(b'\r\n', 1)
        head, raw = rest.split(b'\r\n\r\n', 1)
        fields = BytesParser().parsebytes(head)
        self.assertEqual(int(first.split()[1]), status, (route, raw[:150]))
        self.assertIn('no-store', fields['Cache-Control'])
        self.assertEqual(fields['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(len(raw), int(fields['Content-Length']))
        token = fields.get('Set-Cookie', '')
        if token:
            for required in ('Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/'):
                self.assertIn(required, token)
            self.assertNotIn('Domain=', token)
        if fields.get_content_type() == 'application/json':
            result = json.loads(raw)
        else:
            self.assertEqual(fields.get_content_type(),
                             'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
            result = raw
        if status >= 400:
            self.assertIn('error', result)
            self.assertEqual(token, '')
        return result, token.partition(';')[0]

    def challenge(self, uid='10000'):
        claim, pending = self.post('challenge', {'uid':uid})
        self.assertEqual(claim['uid'],uid)
        self.assertRegex(claim['challenge'], r'^[a-f0-9]{32}$')
        self.assertRegex(pending, r'^__Host-wenjiadmin=[a-f0-9]{64}$')
        return claim, pending, app.DOMAIN + app.API + 'approve/' + claim['challenge']

    def verified(self, uid='10000'):
        claim, pending, audience = self.challenge(uid)
        self.post('read', cookie=pending, status=401)
        proof = self.signed(audience, event='workflow_dispatch')
        self.assertTrue(self.post('approve', {'challenge':claim['challenge']}, auth=proof)[0]['approved'])
        self.post('approve', claim, auth=proof, status=409)
        status, browser = self.post('status', cookie=pending)
        self.assertTrue(status['active'] and status['verified'])
        self.assertEqual(status['uid'], uid)
        self.assertEqual(status['role'], app.ACCOUNTS[uid]['role'])
        self.assertNotEqual(pending, browser)
        self.post('read', cookie=pending, status=401)
        return browser

    def expire(self):
        with closing(sqlite3.connect(app.STORE)) as db, db:
            db.execute('UPDATE sessions SET expires=?', (int(time.time()) - 1,))

    def test_http_boundaries(self):
        for changed in [{'Host': 'wrong.example'}, {'Origin': None}, {'Origin': 'https://home.wenjilab.com'},
                        {'Origin': 'null'}, {'X-Wenji': None}]:
            self.post('challenge', headers=changed, status=403)
        self.post('challenge', headers={'Content-Type': 'text/plain'}, status=415)
        self.post('challenge', headers={'Transfer-Encoding': 'chunked'}, status=413)
        self.post('challenge', headers={'Content-Length': str(app.MAX + 1)}, status=413)
        self.post('challenge', path=app.CHECK, status=404)
        self.post('challenge', service='sync', body=b'', status=404)
        self.post('status', b'{"x":1,"x":2}', status=400)
        self.post('status', b'[]', status=400)
        for route in ('read', 'save', 'get', 'history', 'remove', 'password', 'excel-in', 'excel-out', 'cms/save'):
            self.post(route, SAMPLE, cookie=app.COOKIE + '=' + 'a' * 64, status=401)
        self.post('approve', {'challenge': 'invalid'}, status=403)
        self.assertFalse(self.post('status')[0]['active'])
        self.fetch.assert_not_called()
        self.deploy.assert_not_called()

    def test_admin_approval_scope(self):
        claim, pending, audience = self.challenge()
        for token in [self.signed(audience), self.signed(audience, event='workflow_dispatch', actor='someone'),
                      self.signed(event='workflow_dispatch'), self.signed(audience + '1', event='workflow_dispatch')]:
            self.post('approve', claim, auth=token, status=403)
        self.assertFalse(self.post('status', cookie=pending)[0]['active'])
        self.expire()
        self.post('approve', claim, auth=self.signed(audience, event='workflow_dispatch'), status=409)
        active = self.verified()
        self.assertEqual(self.post('read', cookie=active)[0], [])
        self.expire()
        self.post('read', cookie=active, status=401)
        self.deploy.assert_not_called()

    def test_password_rotation_and_logout(self):
        session, other = self.verified(), self.verified()
        self.post('password', {'password': 'short'}, cookie=session, status=400)
        password = {'password': secrets.token_hex(20)}
        info, logged = self.post('password', password, cookie=session)
        self.assertTrue(info['active'])
        self.assertNotEqual(session, logged)
        self.post('password', password, cookie=logged, status=403)
        for old in (session, other):
            self.post('read', cookie=old, status=401)
        self.post('login', {'uid':'10000','password': secrets.token_hex(19)}, status=401)
        info, new = self.post('login', dict(password,uid='10000'))
        self.assertTrue(info['active'])
        self.assertEqual(self.post('read', cookie=new)[0], [])
        self.assertFalse(self.post('status', cookie=new)[0]['verified'])
        self.assertFalse(self.post('logout', cookie=new)[0]['active'])
        self.post('read', cookie=new, status=401)
        with closing(sqlite3.connect(app.STORE)) as db:
            self.assertNotIn(password['password'].encode(), db.execute('SELECT verifier FROM accounts').fetchone()[0])
            self.assertEqual(db.execute('SELECT id FROM sessions').fetchall(), [(app.digest(app.cookie_value({'Cookie': logged})),)])

    def provision(self, uid):
        value=secrets.token_hex(4)
        salt=secrets.token_bytes(24)
        app.provision_verifier(uid,salt,app.derive(value,salt))
        return dict(uid=uid,password=value)

    def test_account_roles_and_permissions(self):
        owner=self.provision('10000')
        editor=self.provision('10001')
        with self.assertRaises(app.Reject) as duplicate:
            self.provision('10000')
        self.assertEqual(duplicate.exception.code,409)
        with self.assertRaises(app.Reject):
            app.provision_verifier('99999',secrets.token_bytes(24),secrets.token_bytes(64))
        self.post('login',dict(owner,uid='10001'),status=401)
        self.post('login',dict(editor,uid='10000'),status=401)
        self.post('login',dict(owner,uid=None),status=401)
        self.post('login',{'password':owner['password']},status=401)
        self.post('challenge',{'uid':[]},status=400)
        self.post('challenge',{'uid':'99999'},status=400)
        admin,ac=self.post('login',owner)
        staff,sc=self.post('login',dict(editor,role='super',name='管理员'))
        for result,uid,name,role in [(admin,'10000','管理员','super'),(staff,'10001','HF','editor')]:
            self.assertEqual(result,dict(active=True,verified=False,password=True,initial=False,
                                         setup=False,uid=uid,name=name,role=role))
        self.assertEqual(self.post('status',owner,cookie=sc)[0],staff)
        self.assertEqual(self.post('save',SAMPLE,cookie=sc)[0],SAMPLE)
        self.post('remove',dict(SAMPLE,uid='10000',role='super'),cookie=sc,status=403)
        self.post('password',{'password':secrets.token_hex(20)},cookie=sc,status=403)
        self.assertEqual(self.post('read',cookie=ac)[0],[SAMPLE])
        self.assertTrue(self.post('remove',SAMPLE,cookie=ac)[0]['archived'])
        self.assertEqual(self.post('read',cookie=sc)[0],[])
        self.post('provision_verifier',{},cookie=ac,status=404)
        # Authenticated CMS code receives only the server's bound identity.
        from types import SimpleNamespace
        seen=[]
        def handle(db,uid,role,path,data):
            seen.append((uid,role,path))
            return {'ok':True}
        with patch.dict(sys.modules,{'admin_cms':SimpleNamespace(handle=handle)}):
            self.post('cms/draft',{'uid':'10000','role':'super'},cookie=sc)
            self.post('cms/draft',{},cookie=ac)
        self.assertEqual(seen,[('10001','editor','draft'),('10000','super','draft')])
        self.post('logout',cookie=ac)
        self.assertFalse(self.post('status',cookie=ac)[0]['active'])
        self.assertEqual(self.post('status',cookie=sc)[0],staff)
        self.expire()
        self.post('read',cookie=sc,status=401)

    def test_recovery_bound_to_browser_and_account(self):
        owner=self.provision('10000')
        editor=self.provision('10001')
        _,ac=self.post('login',owner)
        _,sc=self.post('login',editor)
        claim,pending,audience=self.challenge('10001')
        proof=self.signed(audience,event='workflow_dispatch')
        self.post('approve',dict(claim,uid='10000'),auth=proof)
        self.assertFalse(self.post('status',claim)[0]['active'])
        self.post('read',cookie=pending,status=401)
        info,session=self.post('status',{'uid':'10000'},cookie=pending)
        self.assertEqual((info['uid'],info['role']),('10001','editor'))
        self.assertTrue(info['verified'])
        self.post('read',cookie=pending,status=401)
        replacement=secrets.token_hex(18)
        self.post('password',dict(password=replacement,uid='10000'),cookie=session,status=403)
        self.post('password',dict(password=replacement),cookie=session)
        self.post('read',cookie=sc,status=401)
        self.assertEqual(self.post('status',cookie=ac)[0]['uid'],'10000')
        self.post('login',editor,status=401)
        self.assertEqual(self.post('login',dict(editor,password=replacement))[0]['name'],'HF')

    def test_account_rate_limit(self):
        owner=self.provision('10000')
        editor=self.provision('10001')
        for attempt in range(app.LOGIN_LIMIT):
            self.post('login',dict(owner,password=''),status=429 if attempt+1==app.LOGIN_LIMIT else 401)
        self.post('login',owner,status=429)
        self.assertEqual(self.post('login',editor)[0]['uid'],'10001')
        with patch.object(app.time,'time',return_value=time.time()+app.LOGIN_WINDOW+1):
            self.assertTrue(self.post('login',owner)[0]['active'])
        with closing(sqlite3.connect(app.STORE)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM login_failures').fetchone()[0],0)

    def test_v3_migration_preserves_credentials_and_lists(self):
        value=secrets.token_hex(20)
        salt=secrets.token_bytes(24)
        old_cookie=app.COOKIE+'='+secrets.token_hex(32)
        with closing(sqlite3.connect(app.STORE)) as db, db:
            db.executescript("""
                CREATE TABLE login(id INTEGER PRIMARY KEY CHECK(id=1), salt BLOB, verifier BLOB);
                CREATE TABLE access(id TEXT PRIMARY KEY, expires INTEGER, state TEXT, code TEXT UNIQUE);
                CREATE TABLE lists(id TEXT,version TEXT,body TEXT,at INTEGER,archived INTEGER DEFAULT 0,
                     PRIMARY KEY(id,version));
            """)
            db.execute('INSERT INTO login VALUES(1,?,?)',(salt,app.derive(value,salt)))
            db.execute("INSERT INTO access VALUES(?,?,'verified',NULL)",
                       (app.digest(app.cookie_value({'Cookie':old_cookie})),int(time.time())+900))
            db.execute('INSERT INTO lists VALUES(?,?,?,?,0)',
                       (SAMPLE['id'],SAMPLE['version'],json.dumps(SAMPLE),int(time.time())))
        self.assertFalse(self.post('status',cookie=old_cookie)[0]['active'])
        self.post('read',cookie=old_cookie,status=401)
        self.post('login',dict(uid='10001',password=value),status=401)
        result,cookie=self.post('login',dict(uid='10000',password=value))
        self.assertEqual(result['role'],'super')
        self.assertEqual(self.post('read',cookie=cookie)[0],[SAMPLE])

    def test_versioned_library(self):
        browser = self.verified()
        def call(route, obj=None, status=200):
            return self.post(route, obj, cookie=browser, status=status)[0]
        call('save', dict(SAMPLE, sessions=[]), 400)
        self.assertEqual(call('read'), [])
        self.assertEqual(call('save', SAMPLE), SAMPLE)
        new = dict(SAMPLE, version='1.0.10', name='第二版')
        self.assertEqual(call('save', new), new)
        for bad in ('1.0.9', '1.0.10', '1.0.2'):
            call('save', dict(new, version=bad), 409)
        self.assertEqual(call('read'), [new])
        self.assertEqual(call('get', dict(id='qa', version='1.0.2')), SAMPLE)
        call('get', dict(id='qa', version='1.0.3'), 404)
        call('remove', SAMPLE, 409)
        self.assertEqual([(r['version'], r['archived']) for r in call('history')],
                         [('1.0.10', False), ('1.0.2', True)])
        self.assertTrue(call('remove', new)['archived'])
        self.assertEqual(call('read'), [])
        self.assertEqual(call('get', new), new)
        call('save', new, 409)
        revived = dict(new, version='1.0.11')
        call('save', revived)
        self.assertEqual(call('read'), [revived])

    def test_excel_over_authenticated_http(self):
        active = self.verified()
        file, _ = self.post('excel-out', SAMPLE, cookie=active)
        self.assertTrue(file.startswith(b'PK\x03\x04'))
        self.assertEqual(self.post('excel-in', file, cookie=active)[0], SAMPLE)
        self.post('excel-in', b'invalid', cookie=active, status=400)
        self.post('excel-in', file, cookie=active, headers={'Content-Type': 'application/json'}, status=415)
        detail, _ = self.post('excel-out', dict(SAMPLE, items=[]), cookie=active, status=400)
        self.assertIn('500', detail['error'])
        self.assertEqual(self.post('read', cookie=active)[0], [])  # preview only

    def notify(self, auth, status=200):
        return self.post('', b'', path=app.CHECK, auth=auth, status=status, service='sync')[0]

    def test_scoped_signature(self):
        now = int(time.time())
        for auth in ('', 'Bearer ' + 'x' * 180, self.signed(key=self.other), self.signed(kid='unknown')):
            self.notify(auth, 403)
        for changes in [
            {'event': 'pull_request'}, {'ref': 'refs/heads/feature'}, {'repository': 'other/repo'},
            {'workflow_ref': f'{app.REPO}/.github/workflows/test.yml@{app.REF}'},
            {'iss': 'https://invalid.example'}, {'aud': 'https://home.wenjilab.com'},
            {'aud': [AUDIENCE, 'https://other.example']}, {'iat': now - 210},
            {'nbf': now + 90}, {'exp': now - 90}, {'omit': ('jti',)},
            {'omit': ('iat',)}, {'omit': ('exp',)}, {'omit': ('nbf',)},
            {'run_id': '0'}, {'run_attempt': '0'}, {'run_attempt': 'x'},
        ]:
            with self.subTest(changes=changes):
                self.notify(self.signed(**changes), 403)
        self.assertTrue(all(c.args[0] == app.PROVIDER + '/.well-known/jwks' for c in self.fetch.call_args_list))
        self.deploy.assert_not_called()
        self.assertFalse(app.LIVE.exists())

    def test_idempotent_sync(self):
        token = self.signed()
        self.assertEqual(self.notify(token), {'run': RUN})
        self.assertEqual(self.notify(token), {'run': RUN})
        self.assertEqual(self.notify(self.signed(run_attempt='2')), {'run': RUN})
        self.assertEqual(self.deploy.call_count, 1)
        self.assertEqual(json.loads(app.LIVE.read_bytes()), MANIFEST)
        self.target = dict(MANIFEST, attempt=2)
        self.notify(token, 409)
        self.notify(self.signed(run_attempt='2'))
        self.assertEqual(self.deploy.call_count, 2)

    def test_malformed_release_never_starts_deployment(self):
        token = self.signed(event='workflow_dispatch')
        for target in ([], dict(MANIFEST, schema=2), dict(MANIFEST, tag=''),
                       dict(MANIFEST, files={}), dict(MANIFEST, files=['index.html']),
                       dict(MANIFEST, files={'info.html': [5, 'c' * 64]}),
                       dict(MANIFEST, source='not-a-sha'), dict(MANIFEST, run=str(RUN)),
                       dict(MANIFEST, attempt=True), dict(MANIFEST, attempt='1')):
            self.target = target
            self.notify(token, 409)
        self.assertFalse(app.LIVE.exists())
        self.deploy.assert_not_called()

    def test_release_guard_and_rollback(self):
        token = self.signed()
        for target in (dict(MANIFEST, source=ARCHIVE), dict(MANIFEST, run=RUN+1),
                       dict(MANIFEST, attempt=2), dict(MANIFEST, attempt=0)):
            self.target = target
            self.notify(token, 409)
        self.deploy.assert_not_called()
        self.target = dict(MANIFEST, source=ARCHIVE, tag='backup-v2.11.1-' + ARCHIVE[:12])
        self.notify(self.signed(event='workflow_dispatch'))
        self.assertEqual(json.loads(app.LIVE.read_bytes()), self.target)
        # Identical run and source values do not prove that every file matches.
        changed_file = dict(self.target['files'])
        changed_file['index.html'] = [40, 'b' * 64]
        app.LIVE.write_bytes(compact(dict(self.target, files=changed_file)))
        self.deploy.side_effect = lambda *args, **kwargs: None
        self.notify(self.signed(event='workflow_dispatch'), 409)
        self.assertEqual(self.deploy.call_count, 2)


if __name__ == '__main__':
    import os
    if os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_REPOSITORY')==app.REPO:
        from check_release_credits import verify
        verify()
    unittest.main()
