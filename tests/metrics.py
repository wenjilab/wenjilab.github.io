"""Wenji analytics regression tests. Uses only synthetic events and temporary SQLite."""
from contextlib import closing
import datetime as dt
import json
from pathlib import Path
import secrets
import sqlite3
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import service_v3
import admin_service as app
import admin_ai as ai
import admin_metrics as metrics


V = '1234abcd' * 4
S = '5678abcd' * 4
NOW = int(dt.datetime.fromisoformat('2026-12-28T16:00:00+08:00').timestamp())
SUMMARY = dict(id='bcd01234'*4, turns=42, total=26, ok=24, partial=1, review=1, miss=0)
HEAD = dict(service_v3.BROWSER, **{'X-Real-IP':'192.0.2.45'})


def event(kind='start', seq=1, **fields):
    row = dict(visitor=V, session=S, route='home', event=kind, seq=seq, consent=True)
    if kind == 'interview':
        row.update(share=True, summary=SUMMARY.copy())
    row.update(fields)
    return row


def clock(monkey, test):
    monkey.start()
    test.addCleanup(monkey.stop)


class Metrics(unittest.TestCase):
    def setUp(self):
        self.now = NOW
        clock(patch.object(metrics, 'time', SimpleNamespace(time=lambda: self.now)), self)
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        with self.db:
            metrics.prune(self.db)

    def send(self, *args, h=HEAD, uid='', verified=False, **kwargs):
        with self.db:
            return metrics.ingest(self.db, h, event(*args, **kwargs), uid, verified)

    def read(self, days=7, *, uid='10000', role='super', verified=False, fullIp=False):
        with self.db:
            return metrics.report(self.db, uid, role, verified, dict(days=days, fullIp=fullIp))

    def test_defaults_and_time(self):
        report = self.read()
        self.assertEqual(len(report['daily']), 7)
        self.assertEqual(report['daily'][-1]['date'], '2026-12-28')
        self.assertIsNone(report['summary']['avgSeconds'])
        self.assertEqual(report['summary']['visits'], 0)
        self.assertEqual(report['visits'], [])
        self.send()
        self.send()
        self.assertIsNone(self.read()['visits'][0]['seconds'])
        self.now += 20
        self.send('beat', 2, seconds=19)
        self.send('beat', 2, seconds=39)
        self.now += 5
        self.send('view', 3, route='evaluate')
        self.send('view', 3, route='evaluate')
        self.now += 10
        self.send('beat', 4, seconds=1000, route='evaluate')
        self.now += 300
        self.send('end', 5, seconds=1300, route='evaluate')
        self.send('view', 1)
        self.send(session='1'*32)
        rep = self.read()
        summ = rep['summary']
        self.assertEqual((summ['visitors'], summ['visits'], summ['views']), (1,2,3))
        self.assertEqual(summ['seconds'], 19+15+metrics.MAX_HEARTBEAT)
        self.assertEqual(summ['avgSeconds'], summ['seconds'])
        self.assertEqual(summ['timed'], 1)
        self.assertEqual(rep['visits'][1]['route'], 'evaluate')
        self.assertEqual(rep['visits'][1]['method'], 'guest')
        self.assertEqual(rep['visits'][1]['seconds'], summ['seconds'])
        self.assertNotIn(V, json.dumps(rep))
        self.assertNotIn(S, json.dumps(rep))
        self.send('end', 2, session='1'*32, seconds=0)
        self.assertEqual(self.read()['summary']['avgSeconds'], summ['seconds']/2)

    def test_automatic_start_exit_and_identity(self):
        def send(kind, seq, seconds, uid='', **kw):
            data = event(kind, seq, automatic=True, seconds=seconds, **kw)
            del data['consent']
            with self.db:
                return metrics.ingest(self.db, HEAD, data, uid)
        send('start', 1, 0)
        send('start', 1, 0)
        r = self.read(verified=True, fullIp=True)
        self.assertEqual((r['summary']['visits'], r['summary']['views'], r['summary']['seconds']), (1,1,0))
        self.assertEqual(r['visits'][0]['ip'], HEAD['X-Real-IP'])
        self.assertEqual(r['visits'][0]['method'], 'guest')
        with self.assertRaises(app.Reject):
            send('interview', 2, 1)
        with self.assertRaises(app.Reject):
            self.send('start', 1, automatic=True)
        with self.assertRaises(app.Reject):
            send('beat', 2, 1, username='PRIVATE')
        self.now+=3
        send('beat', 2, 2)
        self.now+=12
        send('beat', 3, 15, '10200')
        send('beat', 2, 2)
        r = self.read()
        self.assertEqual((r['summary']['visitors'],r['summary']['seconds']), (1,15))
        self.assertEqual((r['visits'][0]['uid'],r['visits'][0]['method']), ('10200','password'))
        self.now+=5
        send('end', 4, 20, '10200')
        send('end', 4, 20, '10200')
        r = self.read()
        self.assertEqual((r['summary']['visits'],r['summary']['seconds']), (1,20))
        # Background time is not included on resume.
        self.now+=500
        send('beat', 5, 30)
        self.assertEqual(self.read()['summary']['seconds'],30)
        # Immediate navigation can deliver an end before the start.
        send('end', 2, 0, session='d'*32)
        send('start', 1, 0, session='d'*32)
        self.assertEqual(self.read()['summary']['views'],2)
        self.assertEqual(self.read()['summary']['visits'],2)
        self.assertEqual(self.read()['summary']['seconds'],30)
        self.assertEqual(self.read()['summary']['interviews'],0)
        self.assertNotIn('PRIVATE',''.join(self.db.iterdump()))

    def test_member_login_limits_and_pages(self):
        for i in range(114):
            self.now+=1
            uid = str(10200+i)
            self.send(uid=uid, visitor=f'{i:032x}',session=f'{i:032x}')
            with self.db:
                metrics.login(self.db, HEAD, uid, 'password')
        with self.assertRaises(app.Reject):
            metrics.login(self.db, HEAD, '10199', 'password')
        with self.assertRaises(app.Reject):
            metrics.login(self.db, HEAD, '10200', 'github')
        with self.assertRaises(app.Reject):
            metrics.report(self.db, '10200','member',False,{})
        a = self.read(verified=True,fullIp=True)
        b = metrics.report(self.db,'10000','super',False,dict(page=2))
        self.assertEqual(a['summary'],b['summary'])
        for k in ['visits','logins']:
            self.assertEqual(len(a[k]),100)
            self.assertEqual(len(b[k]),14)
            self.assertEqual([row['uid'] for row in a[k]+b[k]],list(map(str, range(10313,10199,-1))))
            self.assertEqual(a[k][0]['ip'],HEAD['X-Real-IP'])
            self.assertEqual(b[k][0]['ip'],'192.0.2.*')
        self.now+=metrics.IP_LIFETIME
        c = self.read(verified=True,fullIp=True)
        for k in ['visits','logins']:
            self.assertFalse(any(r['ip'] for r in c[k]))

    def test_calendar_boundary(self):
        self.now = metrics.midnight(NOW) - 8
        self.send()
        self.now += 20
        self.send('beat', 2, seconds=20)
        report = self.read()
        self.assertEqual(report['summary']['visits'], 1)
        self.assertEqual(report['summary']['visitors'], 1)
        self.assertEqual(report['visits'][0]['seconds'], 20)
        self.assertEqual([row['seconds'] for row in report['daily'][-2:]], [8, 12])
        self.assertEqual(self.read(1)['summary']['seconds'], 12)
        self.assertEqual(self.read(1)['summary']['views'], 0)
        self.assertEqual(self.read(30)['summary']['views'], 1)
        self.assertEqual(len(self.read(30)['daily']), 30)

    def test_permission_and_addresses(self):
        self.send()
        self.send(session='3'*32, uid='10001', h={**HEAD,'X-Real-IP':'2001:db8:11::4'})
        self.send(session='4'*32, h={**HEAD,'X-Real-IP':'bad', 'X-Forwarded-For':'198.51.100.8'})
        self.send(session='5'*32, uid='10000', verified=True, h={**HEAD,'X-Real-IP':'::ffff:203.0.113.8'})
        with self.db:
            metrics.login(self.db, HEAD, '10001', 'password')
            metrics.login(self.db, HEAD, '10000', 'github')
        policy = self.read(uid='10001',role='editor')
        self.assertEqual([r['method'] for r in policy['visits']], ['github','guest','password','guest'])
        self.assertEqual([r['ip'] for r in policy['visits']], ['203.0.113.*',None,'2001:0db8:0011:*','192.0.2.*'])
        self.assertEqual([r['method'] for r in policy['logins']], ['github','password'])
        self.assertEqual(policy['summary']['logins'], 2)
        self.assertNotIn(HEAD['X-Real-IP'], json.dumps(policy))
        self.assertNotIn(HEAD['X-Real-IP'], json.dumps(self.read(verified=True)))
        privileged = self.read(verified=True, fullIp=True)
        self.assertEqual(privileged['logins'][0]['ip'], '192.0.2.45')
        self.assertEqual(privileged['visits'][2]['ip'], '2001:db8:11::4')
        for opts in (dict(fullIp=True), dict(fullIp=True,uid='10001',role='editor',verified=True),
                     dict(uid='10001',role='super'),dict(uid=''),dict(days=True),dict(days=2),
                     dict(fullIp=1,verified=True)):
            with self.subTest(opts=opts), self.assertRaises(app.Reject):
                self.read(**opts)

    def test_data_minimization(self):
        for opts in (dict(route='/admin?trace=123'),dict(h={}),dict(h={**HEAD,'Origin':'https://home.wenjilab.com'}),
                     dict(consent=1),dict(consent=False),dict(visitor='student'),dict(seq=False),
                     dict(session=None), dict(kind='beat',seconds=-1),dict(kind='end',seconds='10'),
                     dict(kind='interview',share=False),dict(kind='interview',summary=dict(SUMMARY,ok=100)),
                     dict(kind='interview',summary=dict(SUMMARY,id='bad')),dict(kind='interview',summary=dict(SUMMARY,turns=0)),
                     dict(kind='interview',summary=dict(SUMMARY,patient='PRIVATE')),
                     dict(kind='interview',summary=dict(SUMMARY,turns=True)),dict(ip='PRIVATE'),
                     dict(kind='interview',summary=dict(SUMMARY,miss=1)),dict(freeText='PRIVATE'),dict(kind='fake')):
            with self.subTest(opts=opts), self.assertRaises(app.Reject):
                self.send(**opts)
        self.assertEqual(self.read()['summary']['visits'], 0)
        self.assertNotIn('PRIVATE', ''.join(self.db.iterdump()))

    def test_interviews_dedup_and_withdrawal(self):
        with self.assertRaises(app.Reject):
            self.send('interview')
        self.send()
        self.send('interview', 2)
        self.send('interview', 3)
        self.send('interview', 4, summary=dict(SUMMARY,id='9'*32))
        self.send(visitor='7'*32)
        self.send('interview', 2, visitor='7'*32)
        rep = self.read()
        self.assertEqual(rep['summary']['interviews'], 3)
        self.assertEqual(rep['summary']['turns'], 126)
        self.assertEqual(rep['summary']['total'], 78)
        self.assertEqual(rep['summary']['ok'], 72)
        self.assertEqual(set(rep['interviews'][0]), {'turns','at','total','ok','partial','review','miss'})
        for key in (V, S, SUMMARY['id']):
            self.assertNotIn(key, ''.join(self.db.iterdump()))
        with self.db:
            metrics.login(self.db, HEAD, '10000', 'password')
            metrics.ingest(self.db, HEAD, dict(event='forget',visitor=V))
        self.send()
        self.send('interview', 5)
        rep = self.read()
        self.assertEqual(rep['summary']['visits'], 1)
        self.assertEqual(rep['summary']['interviews'], 1)
        self.assertEqual(rep['summary']['logins'], 1)

    def test_expiration_and_rate(self):
        self.send()
        self.send('interview', 2)
        with self.db:
            metrics.login(self.db, HEAD, '10000', 'password')
        for _ in range(88):
            self.send()
        with self.assertRaises(app.Reject) as ctx:
            self.send()
        self.assertEqual(ctx.exception.code, 429)
        self.now += 60
        self.send()
        self.now = NOW + metrics.IP_LIFETIME
        rep = self.read(30, fullIp=True, verified=True)
        self.assertIsNone(rep['visits'][0]['ip'])
        self.assertIsNone(rep['logins'][0]['ip'])
        self.assertNotIn(HEAD['X-Real-IP'], ''.join(self.db.iterdump()))
        self.now = NOW + metrics.LIFETIME
        with self.db:
            metrics.prune(self.db)
        for tab in ['visits','logins','interviews','rate','revoked']:
            self.assertEqual(self.db.execute('SELECT count(*) FROM metric_'+tab).fetchone()[0], 0)

    def test_usage_and_pending(self):
        with self.db:
            ai.tables(self.db)
            for i,(state,ni,no,cost) in enumerate([('done',1800,450,125000),('failed',0,0,22000),('pending',0,0,35000)]):
                self.db.execute('INSERT INTO ai_usage VALUES (?,?,?,?,?,?,?,?,?)',
                                ('ticket-'+str(i),'10000',ai.FLASH,NOW,'2026-12-28',state,ni,no,cost))
        with patch.object(ai,'time',SimpleNamespace(time=lambda:NOW+5)):
            rep = self.read()
        self.assertEqual(rep['summary']['aiCalls'], 2)
        self.assertEqual(rep['summary']['aiFailed'], 1)
        self.assertEqual(rep['summary']['aiPending'], 1)
        self.assertEqual(rep['summary']['aiCost'], 147000/ai.UNIT)
        self.assertEqual(rep['summary']['aiInput'], 1800)
        self.assertEqual(rep['summary']['aiOutput'], 450)
        self.assertEqual(rep['calls'][0]['cost'], None)
        self.assertEqual(rep['calls'][1]['input'], None)
        self.assertEqual(rep['models'][0]['pending'], 1)
        self.assertEqual(rep['models'][0]['calls'], 2)
        self.assertNotIn('ticket-', json.dumps(rep))

    def test_interview_revisions_and_privacy(self):
        self.send(test=True)
        start = dict(SUMMARY, revision=1, stage='local', test=True,
                     general=[11, 11, 0, 0, 0], unknown=1, absent=1)
        model = dict(start, revision=2, stage='hybrid', ok=25, review=0, absent=0)
        manual = dict(model, revision=3, stage='manual', ok=24, miss=1)
        for invalid in [model, dict(start, notes='PRIVATE'), dict(start, stage='manual'),
                        dict(start, general=[12, 11, 0, 0, 0]), dict(start, absent=2),
                        dict(start, test='true'), dict(start, revision=0)]:
            with self.subTest(invalid=invalid), self.assertRaises(app.Reject):
                self.send('interview', 2, summary=invalid)
        self.send('interview', 2, summary=start)
        self.assertEqual(self.read()['summary']['absent'], 1)
        for invalid in (dict(model, test=False), dict(model, turns=43)):
            with self.assertRaises(app.Reject):
                self.send('interview', 3, summary=invalid)
        self.now += 60
        self.send('interview', 3, summary=model)
        after_model = self.read()['summary']
        self.assertEqual((after_model['ok'], after_model['unknown'], after_model['absent']), (25, 1, 0))
        self.now += 60
        self.send('interview', 4, summary=manual)
        self.now += 60
        self.send('interview', 5, summary=start)
        self.send('interview', 6, summary=model)
        report = metrics.report(self.db, '10000', 'super', True, dict(scope='test'))
        s, (r,) = report['summary'], report['interviews']
        self.assertEqual((s['interviews'], s['updated'], s['segmented'], s['visits']), (1, 1, 1, 1))
        self.assertEqual((r['at'], r['updated'], r['stage'], r['revision']), (NOW, NOW+120, 'manual', 3))
        self.assertEqual(s['initial'], r['initial'])
        for key in metrics.COUNTS[1:]:
            self.assertEqual(s['initial'][key], start[key])
            self.assertEqual(s[key], manual[key])
            self.assertEqual(s['general'][key]+s['other'][key], s[key])
        self.assertEqual(s['general']['total'], 11)
        self.assertEqual(s['other']['miss'], 1)
        self.assertNotIn('PRIVATE', ''.join(self.db.iterdump()))
        with self.db:
            metrics.ingest(self.db, HEAD, dict(event='forget', visitor=V))
        for name in ['interviews', 'assessments', 'simulations', 'test_visits']:
            self.assertEqual(self.db.execute('SELECT count(*) FROM metric_'+name).fetchone()[0], 0)

    def test_batch_and_usage_pagination(self):
        self.send(test=True)
        for i in range(135):
            row = dict(SUMMARY, id=f'{i:032x}', revision=1, stage='local', test=True,
                       general=[11, 11, 0, 0, 0], unknown=1, absent=1)
            self.send('interview', 2+i*2, summary=row)
            self.send('interview', 3+i*2, summary=dict(row, revision=2, stage='hybrid'))
        self.send(session='1'*32)
        self.send('interview', 2, session='1'*32)
        with self.db:
            ai.tables(self.db)
            for i in range(136):
                ticket = 'ticket-'+str(i)
                self.db.execute('INSERT INTO ai_usage VALUES (?,?,?,?,?,?,?,?,?)',
                                (ticket, 'qa' if i else '10000', ai.DEEP, NOW, '2026-12-28',
                                 'done', 1800, 450, 125000))
                if i:
                    self.db.execute('INSERT INTO ai_call_meta VALUES(?,?,?,?)',
                                    (ticket, 'QA34abcdefgh', f'N{i:03d}', 1000+i))
        def view(scope, page=1):
            return metrics.report(self.db, '10000', 'super', True, dict(scope=scope, page=page))
        p1, p2, normal = view('test'), view('test', 2), view('regular')
        self.assertEqual(p1['summary'], p2['summary'])
        for k in ('interviews', 'calls'):
            self.assertEqual((len(p1[k]), len(p2[k]), len(normal[k])), (100, 35, 1))
        for k in ('aiCalls', 'interviews'):
            self.assertEqual((p1['summary'][k], normal['summary'][k], self.read()['summary'][k]),
                             (135, 1, 136))
        self.assertEqual((p1['summary']['visits'], normal['summary']['visits']), (1, 1))
        self.assertEqual((p1['summary']['testCalls'], p1['summary']['updated']), (135, 135))
        self.assertEqual(p1['calls'][0]['elapsed'], 1135)
        self.assertEqual(p2['calls'][-1]['sample'], 'N001')
        self.assertIsNone(normal['calls'][0]['batch'])
        for bad in [dict(scope='private'), dict(scope='test', page=True), dict(scope='test', page=0)]:
            with self.assertRaises(app.Reject):
                view(**bad)
        for private in ['ticket-', V, S, SUMMARY['id']]:
            self.assertNotIn(private, json.dumps([p1, p2, normal]))

    def test_atomic_rollback(self):
        with self.assertRaises(RuntimeError):
            with self.db:
                self.db.execute('CREATE TABLE test_tx(test INTEGER)')
                self.db.execute('INSERT INTO test_tx VALUES(1)')
                metrics.login(self.db, HEAD, '10000', 'password')
                metrics.ingest(self.db, HEAD, event())
                raise RuntimeError
        self.assertEqual(self.db.execute('SELECT count(*) FROM test_tx').fetchone()[0],0)
        self.assertFalse(self.read()['visits'])
        self.assertFalse(self.read()['logins'])


class MetricsHttp(unittest.TestCase):
    post = service_v3.Service.post
    provision = service_v3.Service.provision

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        clock(patch.object(app, 'ROOT', base), self)
        clock(patch.object(app, 'STORE', base/'metrics.db'), self)
        clock(patch.object(app, 'urlopen', side_effect=AssertionError('offline fixture only')), self)

    def approved(self, uid):
        # Simulate the stored state after an OIDC response, then exercise the
        # real one-use session rotation in the frontend status endpoint.
        token = secrets.token_hex(32)
        with closing(app.store()) as db, db:
            db.execute('INSERT INTO sessions VALUES(?,?,?,?,NULL)',
                       (app.digest(token),uid,int(time.time())+900,'approved'))
        old = app.COOKIE + '=' + token
        self.post('metrics/report',cookie=old,status=401)
        account, current = self.post('status',cookie=old,headers=HEAD)
        self.assertTrue(account['verified'])
        self.assertTrue(self.post('status',cookie=current)[0]['verified'])
        self.assertFalse(self.post('status',cookie=old)[0]['active'])
        return current

    def test_visitor_and_report(self):
        self.post('metrics/report',status=401)
        self.post('metrics/ingest',event(),headers={'Origin':None},status=403)
        self.post('metrics/ingest',event(),headers={'X-Wenji':None},status=403)
        self.post('metrics/ingest',event(),headers={'Origin':'https://home.wenjilab.com'},status=403)
        self.post('metrics/ingest',event(consent=False),status=400)
        self.post('metrics/ingest',event(freeText='x'*2048),status=413)
        self.post('metrics/ingest',event('interview',2),status=409)
        result,cookie = self.post('metrics/ingest',event(),headers=HEAD)
        self.assertTrue(result['ok'])
        self.assertEqual(cookie,'')
        self.post('metrics/ingest',event('interview',2,share=False),status=400)
        self.post('metrics/ingest',event('interview',2))
        self.post('metrics/ingest',event('interview',2))
        editor = self.approved('10001')
        report = self.post('metrics/report',cookie=editor)[0]
        self.assertEqual(report['summary']['interviews'],1)
        self.assertEqual(report['summary']['views'],1)
        self.assertEqual(report['visits'][0]['ip'],'192.0.2.*')
        self.assertEqual(report['visits'][0]['method'],'guest')
        self.assertNotIn('ip', report['interviews'][0])
        self.assertNotIn('uid', report['interviews'][0])
        self.post('metrics/report',{'fullIp':True},cookie=editor,status=403)
        self.post('metrics/ingest',dict(event='forget',visitor=V))
        self.post('metrics/ingest',event('interview',3))
        self.post('metrics/ingest',event())
        after = self.post('metrics/report',cookie=editor)[0]
        self.assertFalse(after['visits'])
        self.assertFalse(after['interviews'])
        self.assertEqual(after['summary']['logins'],1)

    def test_login_method_and_ip(self):
        owner = self.provision('10000')
        self.post('login',dict(owner,password='invalid'),headers=HEAD,status=401)
        _,password_login = self.post('login',owner,headers=HEAD)
        self.post('metrics/report',{'fullIp':True},cookie=password_login,status=403)
        self.post('metrics/ingest',event(),headers=HEAD,cookie=password_login)
        self.post('logout',cookie=password_login)
        self.post('metrics/report',cookie=password_login,status=401)
        gh = self.approved('10000')
        self.post('metrics/ingest',event(session='3'*32),headers=HEAD,cookie=gh)
        report = self.post('metrics/report',cookie=gh)[0]
        self.assertFalse(report['fullIp'])
        self.assertNotIn('192.0.2.45',json.dumps(report))
        visible = self.post('metrics/report',{'fullIp':True},cookie=gh)[0]
        self.assertEqual(visible['summary']['logins'],2)
        for key in ['logins','visits']:
            self.assertEqual([d['method'] for d in visible[key]], ['github','password'])
            self.assertEqual([d['ip'] for d in visible[key]], ['192.0.2.45','192.0.2.45'])
        self.assertNotIn(owner['password'],json.dumps(visible))


if __name__ == '__main__':
    unittest.main()
