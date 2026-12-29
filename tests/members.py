"""Offline account and trusted-device tests. No network or real users."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from email.parser import BytesParser
import hashlib
import json
from pathlib import Path
import secrets
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from service_v3 import FakeClient
import admin_service as app
import admin_members as members
import admin_metrics as metrics


PHONE = '13900000000'
PASSWORD = 'nurse1234'
NEW = 'changed91'
HEADERS = {'Origin':app.DOMAIN, 'Content-Type':'application/json', 'X-Wenji':'admin-v1',
           'X-Real-IP':'192.0.2.1'}


def jar(cookies):
    return '; '.join(s.split(';')[0] for s in cookies)


class Accounts(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.now = metrics.midnight(1800000000)+86400-10
        clock = SimpleNamespace(time=lambda: self.now)
        self.real = app.derive
        # Keep multi-client regression tests lightweight. test_http uses
        # the full production password verifier with its actual parameters.
        def small(value,salt):
            return hashlib.scrypt(value.encode(),salt=salt,n=2**10,r=8,p=1,dklen=64)
        for p in [patch.object(app,'ROOT',self.root),patch.object(app,'STORE',self.root/'sample.db'),
                  patch.object(app,'time',clock),patch.object(metrics,'time',clock),
                  patch.object(app,'derive',small)]:
            p.start()
            self.addCleanup(p.stop)

    def call(self,path,body=None,cookie='',code=200,headers=None):
        h = dict(HEADERS, Cookie=cookie)
        if headers:
            h.update(headers)
        raw = json.dumps(body or {}, ensure_ascii=False).encode()
        try:
            out = app.admin(path, h, raw)
        except app.Reject as e:
            self.assertEqual(e.code,code,(path,e.message))
            return e.message
        self.assertEqual(code,200,path)
        return out

    def register(self,name='',cookie='',phone=PHONE,password=PASSWORD,code=200):
        return self.call('members/register',dict(name=name,phone=phone,password=password),cookie,code)

    def status(self,cookie=''):
        return self.call('members/status',cookie=cookie)[0]

    def login(self,label,cookie='',password=PASSWORD,code=200):
        return self.call('members/login',dict(uid=label,password=password),cookie,code)

    def reset(self,cookie,phone=PHONE,password=NEW,code=200,**more):
        return self.call('members/reset',dict(phone=phone,password=password,**more),cookie,code)

    def test_http(self):
        # Real request handler, complete cookie headers, full KDF.
        payload = json.dumps(dict(name='测试',phone=PHONE,password=PASSWORD)).encode()
        headers = dict(HEADERS,Host='wenjilab.com')
        wire = ('POST /_wenji/admin/members/register HTTP/1.0\r\n'+
                ''.join(k+': '+v+'\r\n' for k,v in headers.items())+
                f'Content-Length: {len(payload)}\r\n\r\n').encode()+payload
        c = FakeClient(wire)
        with patch.object(app,'derive',self.real):
            app.Handler(c,('local',0),'admin')
        header, data = c.result.getvalue().split(b'\r\n\r\n',1)
        self.assertIn(b'200 OK',header)
        fields = BytesParser().parsebytes(header.split(b'\r\n',1)[1])
        self.assertIn('no-store',fields['Cache-Control'])
        cookies = fields.get_all('Set-Cookie')
        self.assertEqual(len(cookies),2)
        for prefix,line in zip((app.COOKIE,members.DEVICE),cookies):
            self.assertTrue(line.startswith(prefix+'='))
            for flag in ('Secure','HttpOnly','SameSite=Strict','Path=/'):
                self.assertIn(flag,line)
        self.assertEqual(self.status(jar(cookies)),json.loads(data))
        self.assertNotIn(PHONE,data.decode())
        self.assertNotIn(PASSWORD,data.decode())
        self.assertEqual((self.root/'member.key').stat().st_mode & 0o777,0o600)
        stored = app.STORE.read_bytes()
        for sensitive in [PHONE,PASSWORD,*[x.split('=',1)[1].split(';')[0] for x in cookies]]:
            self.assertNotIn(sensitive.encode(),stored)

    def test_roles_sessions_days(self):
        self.assertEqual(self.status(),{'active':False})
        info,cookies = self.register('沈林')
        self.assertEqual(info,dict(active=True,uid='10200',name='沈林',role='member',
                                    verified=False,todayLogins=1))
        c = jar(cookies)
        self.assertEqual(self.status(c),info)
        self.assertFalse(self.call('status',cookie=c)[0]['active'])
        for path in ['cms/draft','ai/status','metrics/report','password','read','save','history']:
            self.call(path,dict(uid='10000',role='super'),c,401)
        info,cookies = self.login('沈林',c)
        self.assertFalse(self.status(c)['active'])
        c = jar(cookies)
        self.assertEqual(info['todayLogins'],2)
        self.assertEqual(self.status(c),info)
        self.now+=10
        self.assertEqual(self.status(c)['todayLogins'],0)
        info,cookies = self.login('10200',c)
        self.assertEqual(info['todayLogins'],1)
        self.assertEqual(info['name'],'沈林')
        self.now+=app.TTL
        self.assertFalse(self.status(jar(cookies))['active'])

    def test_administrator(self):
        salt = secrets.token_bytes(24)
        app.provision_verifier('10001',salt,app.derive(PASSWORD,salt))
        info,cookie = self.login('ｈＦ')
        self.assertEqual(info['role'],'editor')
        self.assertEqual(info['todayLogins'],1)
        self.assertEqual(info,self.status(jar((cookie,))))
        self.assertTrue(self.call('status',cookie=jar((cookie,)))[0]['active'])
        self.assertIsInstance(self.call('read',cookie=jar((cookie,)))[0],list)
        _,cookie = self.call('login',dict(uid='10001',password=PASSWORD))
        self.assertEqual(self.status(jar((cookie,)))['todayLogins'],2)
        _,member = self.register()
        self.reset(jar(member),uid='10001',code=400)
        self.assertTrue(self.status(jar((cookie,)))['active'])

    def test_credentials(self):
        for name in ['HF','ｈＦ','管理员','root','ＡＤＭＩＮ','超级管理员']:
            self.register(name=name,code=409)
        for name in ['123456','汉'*25,'<script>','a/b','Ａ 你好','🇨🇳']:
            self.register(name=name,code=400)
        for password in ['a1234567','123456789','abcdefghi','汉字123456789','x1'+'z'*127]:
            self.register(password=password,code=400)
        for phone in ['12345678901','+86'+PHONE,'1390000000','',None]:
            self.register(phone=phone,code=400)
        first,_ = self.register('护士Amy')
        self.register('护士ａｍｙ',code=409)
        self.assertEqual(self.login('护士amy')[0]['uid'],first['uid'])
        self.assertEqual(self.register('')[0]['uid'],'10201')
        self.assertEqual(self.register('')[0]['uid'],'10202')
        self.call('members/register',{'uid':'10000','role':'super','phone':PHONE,
                  'password':PASSWORD,'active':True,'name':'自定义'})
        self.assertEqual(self.login('自定义')[0]['role'],'member')
        self.call('members/login',headers={'Origin':'https://home.wenjilab.com'},code=403)
        self.call('members/register',headers={'X-Wenji':'missing'},code=403)
        self.call('members/register',dict(name='x'*2048),code=413)

    def test_recovery(self):
        info,a = self.register('教研1')
        _,b = self.login('10200')
        self.assertNotEqual(a[1],b[1])
        self.assertEqual(self.reset('',code=400),self.reset(jar(a),phone='13900000001',code=400))
        self.reset(jar(a[:1]),code=400)   # session without the device
        self.reset(jar(a),uid='10000',code=400)
        self.call('logout',cookie=jar(a))
        self.assertFalse(self.status(jar(a))['active'])
        self.assertTrue(self.status(jar(b))['active'])
        self.assertEqual(self.reset(jar(a[1:]))[0],{'reset':True})
        self.assertFalse(self.status(jar(b))['active'])
        self.reset(jar(b),code=400)
        self.reset(jar(a),code=400)
        self.login('教研1',code=401)
        info,c = self.login('教研1',jar(a),NEW)
        self.assertEqual(info['todayLogins'],3)
        self.reset(jar(a),code=400)  # new login does not revive a stale key
        self.now+=members.DEVICE_TTL
        self.reset(jar(c),code=400)

    def test_shared_number(self):
        _,a = self.register('第一人')
        _,b = self.register('第二人',cookie=jar(a))
        self.reset(jar(a),code=400)
        self.reset(jar(b),code=409)
        self.reset(jar(b),uid='第一人')
        self.login('第一人',code=401)
        self.login('第二人')
        self.login('第一人',password=NEW)
        self.assertEqual(self.status(jar(b))['uid'],'10201')
        self.reset(jar(b))
        self.login('第二人',password=NEW)
        _,other = self.register('第三人')
        self.reset(jar(other),uid='10200',code=400)
        self.assertTrue(self.status(jar(other))['active'])

    def test_limits(self):
        _,cookies = self.register('教学班')
        for n in range(6):
            self.login('10200' if n%2 else '教学班',password='wrong',code=401)
        self.login('教学班',code=429)
        for _ in range(5):
            self.reset(jar(cookies),phone='13800000000',code=400)
        self.reset(jar(cookies),code=429)
        self.now+=900
        self.reset(jar(cookies))
        self.login('10200',password=NEW)

    def test_parallel(self):
        with ThreadPoolExecutor(max_workers=6) as pool:
            users = list(pool.map(lambda n:self.register('新生'+str(n)), range(15)))
        self.assertEqual(sorted(int(x['uid']) for x,c in users),list(range(10200,10215)))
        self.assertTrue(all(x['todayLogins']==1 for x,c in users))
        with closing(app.store()) as db, db:
            self.assertEqual(db.execute('PRAGMA quick_check').fetchone(),('ok',))
            self.assertEqual(db.execute("SELECT COUNT(*) FROM member_devices").fetchone(),(15,))
            db.execute("DELETE FROM members WHERE uid=10214")
        self.assertEqual(self.register('新生末号')[0]['uid'],'10215')

    def test_no_secret_rotation_if_lost(self):
        self.register('新生')
        key = self.root/'member.key'
        key.chmod(0o644)
        self.call('members/status',code=503)
        key.unlink()
        self.call('members/status',code=503)
        self.assertFalse(key.exists())


if __name__ == '__main__':
    unittest.main()
