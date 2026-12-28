"""Offline HTTP tests for the three-model pilot. No secrets or provider calls."""
import datetime as dt
import json
import os
import secrets
import sqlite3
import sys
import tempfile
import threading
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import service_v3
import admin_service as app
import admin_ai as ai


def request(model=ai.FLASH):
    return dict(requestId=secrets.token_hex(16), model=model,
                items=[dict(id='color',name='目前痰色',source='patient',minimum='颜色',when='有痰')],
                turns=[dict(id=1,q='现在的痰是什么颜色？',a='这几天吐出来的都是黄的。',role='患者')])


def row(**changes):
    example = dict(id='color', ask='direct', q=[1], a=[1], subject='self', state='ok',
                   quote='这几天吐出来的都是黄的', value='黄色', why='患者明确描述')
    example.update(changes)
    return example


def reply(rows=None, reason='stop'):
    text = ai.encode(dict(items=rows if rows is not None else [row()]))
    return 200, dict(usage=dict(prompt_tokens=3000, completion_tokens=2000),
                     choices=[dict(finish_reason=reason, message=dict(content=text))])


class TestPilot(unittest.TestCase):
    post = service_v3.Service.post

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.mock(app, 'ROOT', self.base)
        self.mock(app, 'STORE', self.base/'pilot.db')
        self.addCleanup(ai._jobs.clear)
        # No test in this file can establish a real connection.
        self.conn = self.mock(ai.http.client, 'HTTPSConnection')
        self.cookie = self.session('10000', 'verified')
        self.limited = self.session('10000', 'active')
        self.editor = self.session('10001', 'active')
        self.fields = dict(primary=ai.FLASH,secondary=ai.PLUS,daily=2,limit=50,review=False,enabled=True)

    def mock(self, target, name, *args, **kwargs):
        mock = patch.object(target, name, *args, **kwargs)
        value = mock.start()
        self.addCleanup(mock.stop)
        return value

    def session(self, uid, state):
        value = secrets.token_hex(32)
        with closing(app.store()) as db, db:
            db.execute('INSERT INTO sessions VALUES(?,?,?,?,NULL)',
                       (app.digest(value),uid,int(time.time())+900,state))
        return app.COOKIE+'='+value

    def api(self, name, data=None, code=200, cookie=None):
        return self.post('ai/'+name, data, cookie=self.cookie if cookie is None else cookie, status=code)[0]

    def enable(self):
        self.mock(ai, 'credential', return_value=('stub.invalid', 'mock'))
        self.invoke = self.mock(ai, 'invoke', return_value=reply())
        return self.api('config', self.fields)

    def done(self, job, code=200, cookie=None):
        # Poll only until the local worker has completed. No simulated wait in app.
        for _ in range(250):
            with ai._lock:
                entry = ai._jobs[job['job']]
                if entry['answer'] is not None or entry['error']:
                    break
            time.sleep(0.01)
        return self.api('result', job, code=code, cookie=cookie)

    def test_default_closed_and_owner_only(self):
        self.api('status',cookie='',code=401)
        self.api('run',request(),cookie='',code=401)
        self.api('config',self.fields,cookie='',code=401)
        self.post('ai/status',cookie=self.cookie,headers={'Origin':'https://home.wenjilab.com'},status=403)
        off = self.api('status',cookie=self.editor)
        self.assertFalse(off['configured'] or off['enabled'])
        self.assertEqual((off['daily'],off['limit'],off['spent'],off['reserved']), (2,50,0,0))
        self.api('run', request(), 409)
        self.api('config', self.fields, 409)
        self.api('config', self.fields, 403, self.editor)
        self.api('config', self.fields, 403, self.limited)
        self.api('config', self.fields, 403, self.session('10001', 'verified'))
        self.assertTrue(self.enable()['enabled'])
        for change in (dict(daily=4),dict(review=True),dict(primary=ai.DEEP)):
            self.api('config', dict(self.fields,**change),403,self.limited)
        for change in (dict(limit=51),dict(daily=0.012),dict(daily=False),dict(daily=3,limit=2),
                       dict(daily=float('nan')),dict(primary='foreign'),dict(primary=ai.PLUS),
                       dict(endpoint='other'),dict(key='other')):
            self.api('config', dict(self.fields,**change),400)
        self.api('config',dict(self.fields,enabled=False,daily=1),cookie=self.limited)
        self.api('run',request(),409,self.editor)
        self.invoke.assert_not_called()

    def test_transport_config_and_no_redirect(self):
        self.assertIsNone(ai.credential())
        key = self.base/'bailian.key'
        key.symlink_to(self.base/'missing')
        self.assertIsNone(ai.credential())
        if hasattr(os, 'memfd_create'):
            # Synthetic input lives only in an anonymous memory descriptor.
            fd = os.memfd_create('test')
            self.addCleanup(os.close,fd)
            os.fchmod(fd,0o600)
            def fake(content):
                os.ftruncate(fd,0)
                os.lseek(fd,0,0)
                os.write(fd,content.encode())
                os.lseek(fd,0,0)
                with patch.object(ai.os,'open',return_value=os.dup(fd)), patch.object(
                        ai.os,'fstat',return_value=type('Stat',(),dict(
                        st_uid=os.geteuid(),st_mode=os.fstat(fd).st_mode,st_nlink=1,
                        st_size=len(content)))):
                    return ai.credential()
            sample = 'sk-'+'x'*22
            self.assertEqual(fake(sample)[0],'dashscope.aliyuncs.com')
            self.assertIsNone(fake('sk-sp-'+'t'*22))
            self.assertEqual(fake(sample+'\nllm-test12\n')[0],'llm-test12.cn-beijing.maas.aliyuncs.com')
            self.assertEqual(fake(sample+'\nws-projecttest00001\n')[0],
                             'ws-projecttest00001.cn-beijing.maas.aliyuncs.com')
            for invalid in ('ws-abc.example.org','ws-a/xyz','ws-admin:443','ws-abc-','llm-a.invalid'):
                self.assertIsNone(fake(sample+'\n'+invalid))
            os.fchmod(fd,0o640)
            self.assertIsNone(fake(sample))
        response = self.conn.return_value.getresponse.return_value.__enter__.return_value
        response.status = 302
        self.assertEqual(ai.invoke(('stub.invalid','mock'),b'{}'),(302,None))
        self.conn.assert_called_once()
        self.conn.return_value.request.assert_called_once()
        self.conn.return_value.close.assert_called_once()
        response.read.assert_not_called()

    def test_input_rejection(self):
        self.enable()
        src = request()
        for bad in [dict(src,requestId=''),dict(src,key='none'),dict(src,model='else'),
                    dict(src,items=[]),dict(src,items=src['items']*2),dict(src,turns=src['turns']*2),
                    dict(src,items=[dict(src['items'][0],source='document')]),
                    dict(src,items=[dict(src['items'][0],answer='forbidden')]),
                    dict(src,turns=[dict(src['turns'][0],a='person@example.org')]),
                    dict(src,turns=[dict(src['turns'][0],a='13800000001')]),
                    dict(src,turns=[dict(src['turns'][0],role='护生')])]:
            self.api('run',bad,400)
        self.api('run',dict(src,turns=[dict(src['turns'][0],id=i+1,a='话'*3000) for i in range(10)]),413)
        self.invoke.assert_not_called()

    def test_three_models_and_evidence_isolation(self):
        self.enable()
        # Aggregate usage is visible, ephemeral results are bound to a single login.
        for model in ai.TARIFF:
            data=request(model)
            job=self.api('run', data, cookie=self.editor)
            self.assertEqual(job,self.api('run', data, cookie=self.editor))
            self.api('result',job,404)
            self.api('result',job,404,self.session('10001','active'))
            self.api('run',dict(data,turns=[dict(data['turns'][0],a='其他')]),409,self.editor)
            result=self.done(job,cookie=self.editor)
            self.assertEqual(result['items'],[row()])
            self.assertEqual(result['model'],model)
            self.assertEqual((result['input'],result['output']),(3000,2000))
            self.assertIn(result['cost'],{ai.FLASH:[0.0078],ai.PLUS:[0.022],ai.DEEP:[0.011,0.022]}[model])
            wire=json.loads(self.invoke.call_args.args[1])
            self.assertFalse(wire['enable_thinking'] or wire['stream'])
            self.assertTrue(wire['response_format']['json_schema']['strict'])
            self.assertEqual(json.loads(wire['messages'][1]['content']),dict(items=data['items'],turns=data['turns']))
        self.assertEqual(self.invoke.call_count,3)
        info=self.api('status')
        self.assertEqual(info['reserved'],0)
        self.assertEqual(sum(x['calls'] for x in info['usage']),3)
        self.assertAlmostEqual(sum(x['cost'] for x in info['usage']),info['spent'])
        self.assertEqual(info['today'],info['spent'])
        self.assertNotIn('mock',ai.encode(info))
        with closing(sqlite3.connect(app.STORE)) as db:
            dump=''.join(db.iterdump())
        for text in ['吐出来','患者明确描述','目前痰色','mock']:
            self.assertNotIn(text,dump)
        with ai._lock:
            ai._jobs[job['job']]['expires']=0
        self.api('result',job,404,self.editor)
        self.api('run',data,409,self.editor)

    def test_unsupported_or_wrong_subject_is_quarantined(self):
        for corrupt in [dict(quote='这不是原话'),dict(ask='direct',q=[]),dict(a=[2]),
                        dict(subject='other'),dict(a=[]),dict(ask='none',q=[])]:
            clean=ai.validate_result(dict(items=[row(**corrupt)]),request())[0]
            self.assertEqual((clean['state'],clean['value'],clean['quote']),('conflict','',''))
        d=request()
        d['turns'][0]['role']='家属'
        self.assertEqual(ai.validate_result(dict(items=[row()]),d)[0]['state'],'conflict')
        d['items'][0]['source']='family'
        self.assertEqual(ai.validate_result(dict(items=[row()]),d)[0]['state'],'ok')

    def test_provider_errors_no_disclosure_and_no_retries(self):
        self.enable()
        for bad in [reply([]),reply([row(id='wrong')]),reply([row(q=[True])]),
                    reply(reason='length'),(401,{'error':'test-sensitive-error'}),
                    (200,{'usage':{}}),(500,None)]:
            self.invoke.return_value=bad
            response=self.done(self.api('run',request()),502)
            self.assertNotIn('test-sensitive-error',ai.encode(response))
        self.invoke.side_effect=TimeoutError('test-sensitive-error')
        self.assertNotIn('test-sensitive-error',ai.encode(self.done(self.api('run',request()),502)))
        self.assertEqual(self.invoke.call_count,8)
        info=self.api('status')
        self.assertEqual(info['usage'][0]['failed'],8)
        self.assertEqual(info['reserved'],0)
        self.assertGreater(info['spent'],4*0.0078)

    def test_pending_budget_and_concurrency(self):
        self.enable()
        gate=threading.Event()
        self.addCleanup(gate.set)
        def wait_reply(*_):
            gate.wait(4)
            return reply()
        self.invoke.side_effect=wait_reply
        wire, max_tokens=ai.build_request(request())
        held=ai.amount(ai.FLASH,len(wire)+1024,max_tokens)/ai.UNIT
        self.api('config',dict(self.fields,daily=round(held+0.005,2)))
        first=self.api('run',request())
        self.assertEqual(self.api('result',first),{'pending':True})
        self.assertEqual(self.api('status')['reserved'],held)
        self.api('run',request(),429,self.editor)
        self.api('config', self.fields)
        second=self.api('run',request())
        third=self.api('run',request())
        self.api('run',request(),429)
        fourth=self.api('run',request(),cookie=self.editor)
        self.api('run',request(),429,self.editor)
        gate.set()
        for job in (first,second,third):
            self.done(job)
        self.done(fourth,cookie=self.editor)
        self.api('config',dict(self.fields,daily=0.03,limit=0.03))
        self.api('run',request(),429)
        self.assertEqual(self.invoke.call_count,4)

    def test_beijing_tariffs(self):
        monday=dt.datetime(2026,12,28,10,tzinfo=ai.BEIJING)
        for moment,cost in [(monday,0.022),(monday.replace(hour=12),0.011),
                            (monday.replace(hour=15),0.022),(monday.replace(day=27),0.011)]:
            self.assertEqual(ai.amount(ai.DEEP,3000,2000,moment)/ai.UNIT,cost)

    def test_interrupted_call_is_never_replayed_or_refunded(self):
        self.enable()
        data=request()
        ticket=app.digest('10000:'+data['requestId'])
        yesterday=(ai.instant().date()-dt.timedelta(days=1)).isoformat()
        with closing(app.store()) as db, db:
            db.execute("INSERT INTO ai_usage VALUES(?,?,?,?,?,'pending',0,0,?)",
                       (ticket,'10000',ai.FLASH,int(time.time())-86400,yesterday,ai.UNIT//10))
        info=self.api('status')
        self.assertEqual((info['reserved'],info['spent'],info['today']),(0,0.1,0))
        self.assertEqual(info['usage'][0]['failed'],1)
        self.api('result',{'job':ticket},404)
        self.api('run',data,409)
        self.api('config',dict(self.fields,limit=0.1,daily=0.1))
        self.api('run',request(),429)
        self.invoke.assert_not_called()

    def test_per_account_and_shared_rate_limits(self):
        self.enable()
        def fill(uid,n):
            with closing(app.store()) as db, db:
                db.executemany("INSERT INTO ai_usage VALUES(?,?,?,?,?,'failed',0,0,0)",
                               [(secrets.token_hex(32),uid,ai.PLUS,int(time.time()),
                                 ai.instant().date().isoformat()) for _ in range(n)])
        fill('10000',12)
        self.api('run',request(),429)
        fill('10001',8)
        self.api('run',request(),429,self.editor)
        self.invoke.assert_not_called()


if __name__=='__main__':
    unittest.main()
