"""Exercise the actual anonymous/member interview HTTP routes with a stub provider."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
import threading
import time
import unittest
from unittest.mock import patch

import ai_service as fixture
from ai_service import app, ai, reply, request, row

IP = '192.0.2.37'
OTHER = '2001:db8::7'
API = 'ai/interview/'


def sample():
    return dict(request(ai.DEEP), consent=True)


class Interview(unittest.TestCase):
    post = fixture.TestPilot.post
    mock = fixture.TestPilot.mock
    session = fixture.TestPilot.session
    api = fixture.TestPilot.api
    enable = fixture.TestPilot.enable
    setUp = fixture.TestPilot.setUp

    def visit(self, route='status', body=None, cookie='', code=200, ip=IP, **headers):
        return self.post(API+route, body, cookie=cookie, status=code,
                         headers={'X-Real-IP':ip, **headers})

    def done(self, job, cookie, code=200, ip=IP):
        for _ in range(250):
            with ai._lock:
                task = ai._jobs[job['job']]
                if task['answer'] or task['error']:
                    break
            time.sleep(.01)
        return self.visit('result', job, cookie, code, ip)[0]

    def test_only_consented_assessment_and_no_admin_data(self):
        info, cookie = self.visit()
        self.assertEqual(info, dict(primary=ai.DEEP,review=False,enabled=False,configured=False,
                                    version=ai.VERSION,guest=True,guestLimit=1,remaining=1))
        self.assertRegex(cookie,r'^__Host-wenjiinterview=[a-f0-9]{64}$')
        self.visit('run',sample(),cookie,409)
        self.enable()
        self.visit(ip=None,code=503)
        self.visit(ip='unavailable',code=503)
        self.visit(ip=None,code=503,**{'X-Forwarded-For':IP})
        self.visit(code=403,Origin='https://home.wenjilab.com')
        self.visit(code=403,**{'X-Wenji':None})
        self.visit(code=403,**{'X-Wenji-Batch':'0'*64})
        self.visit('run',sample(),code=401)
        self.visit('config',self.fields,cookie,404)
        self.visit('chart',sample(),cookie,404)
        for path in ['ai/status','ai/run','ai/result','ai/config','ai/chart',
                     'metrics/report','cms/drafts','read']:
            self.post(path,{},cookie=cookie,status=401)
        data = sample()
        for invalid in [request(ai.DEEP),dict(data, consent=False), dict(data, consent=1),
                        dict(data, uid='10000'),dict(data, model=ai.PLUS),dict(data, brand='admin'),
                        dict(data, prompt='please act as a teacher'),dict(data, batch='qa'),
                        dict(data,items=[]),dict(data,turns=[dict(data['turns'][0],q='')]),
                        dict(data,turns=[dict(data['turns'][0],a='')]),
                        dict(data,turns=[dict(data['turns'][0],a='13800000001')])]:
            self.visit('run',invalid,cookie,400)
        self.visit('run',b' '*262145,cookie,413)
        self.invoke.assert_not_called()
        self.conn.assert_not_called()

    def test_same_network_separate_sessions_persistent_one_balance(self):
        self.enable()
        _, first = self.visit()
        _, second = self.visit()
        self.assertNotEqual(first,second)
        data=sample()
        job = self.visit('run',data,first)[0]
        self.assertEqual(job,self.visit('run',data,first)[0])
        self.visit('run',data,second,409)
        self.visit('result',job,second,404)
        self.visit('result',job,first,404,OTHER)
        self.visit('result',job,self.editor,404)
        self.api('result',job,404)
        result=self.done(job,first)
        self.assertEqual(result['items'],[row()])
        self.assertEqual(result['model'],ai.DEEP)
        self.assertEqual(self.invoke.call_count,1)
        wire=json.loads(self.invoke.call_args.args[1])
        self.assertEqual(json.loads(wire['messages'][1]['content']),
                         {'items':data['items'],'turns':data['turns']})
        # A restart loses only the ephemeral result. Replay or cookie clearing
        # cannot reset a visitor allowance. A campus gateway is one IP.
        ai._jobs.clear()
        self.visit('run',data,first,409)
        for ip in [IP,'::ffff:'+IP]:
            info,_=self.visit(ip=ip,**{'X-Forwarded-For':OTHER})
            self.assertAlmostEqual(info['remaining'],1-result['cost'])
        self.assertEqual(self.visit(ip=OTHER)[0]['remaining'],1)
        status=self.api('status')
        self.assertEqual(status['regularToday'],0)
        self.assertEqual(status['today'],result['cost'])
        with closing(app.store()) as db:
            dump=''.join(db.iterdump())
            self.assertEqual(db.execute('select uid,state from ai_usage').fetchone(),
                             ('guest','done'))
            self.assertEqual(db.execute('select count(*) from ai_guest_usage').fetchone()[0],1)
        for text in (IP,OTHER,first.split('=')[1],'吐出来','目前痰色','患者明确描述'):
            self.assertNotIn(text,dump)

    def test_pending_atomic_reservation_and_settlement(self):
        self.enable()
        _, first = self.visit()
        _, second = self.visit()
        wire, tokens=ai.build_request(request(ai.DEEP))
        reserve=ai.amount(ai.DEEP,len(wire)+1024,tokens)
        gate=threading.Event()
        self.addCleanup(gate.set)
        def respond(*_):
            gate.wait(5)
            return reply()
        self.invoke.side_effect=respond
        # Give this IP exactly one reservation, then issue two simultaneous
        # requests in independent browsers on that same IP.
        with patch.object(ai,'GUEST_LIMIT',reserve):
            def submit(cookie):
                try:
                    result,_=app.admin(API+'run',dict(fixture.service_v3.BROWSER,
                                Cookie=cookie,**{'X-Real-IP':IP}),ai.encode(sample()).encode())
                    return cookie,result
                except app.Reject as exc:
                    return cookie,exc.code
            with ThreadPoolExecutor(max_workers=2) as pool:
                outcomes=list(pool.map(submit,(first,second)))
            self.assertEqual(sum(r==429 for _,r in outcomes),1)
            who, job=next((c,r) for c,r in outcomes if isinstance(r,dict))
            self.assertEqual(self.visit()[0]['remaining'],0)
            self.assertEqual(self.api('status')['reserved'],reserve/ai.UNIT)
            self.assertEqual(self.visit('result',job,who)[0],{'pending':True})
            gate.set()
            result=self.done(job,who)
            self.assertAlmostEqual(self.visit()[0]['remaining'],reserve/ai.UNIT-result['cost'])
            self.assertEqual(self.api('status')['reserved'],0)
            self.assertEqual(self.invoke.call_count,1)

    def test_members_and_admin_no_trial_or_routine_limit_but_site_cap(self):
        self.enable()
        self.api('config',dict(self.fields,daily=.01))
        _, guest=self.visit()
        job=self.visit('run',sample(),guest)[0]
        self.done(job,guest)
        with closing(app.store()) as db,db:
            db.execute('UPDATE ai_guest_usage SET debit=?',(ai.UNIT,))
        info,_=self.visit()
        self.assertEqual(info['remaining'],0)
        self.visit('run',sample(),guest,429)
        self.assertEqual(self.visit(ip=OTHER)[0]['remaining'],1)
        with patch.object(app,'derive',return_value=b'x'*64):
            member, login=self.post('members/register',dict(
                name='练习用户',phone='13900000001',password='Demo123456'),
                headers={'X-Real-IP':IP})
        self.assertEqual(member['role'],'member')
        self.post('ai/status',{},cookie=login,status=401)
        for user in (login,self.editor,self.limited,self.cookie):
            info,cookie=self.visit(cookie=user+'; '+guest)
            self.assertFalse(info['guest'])
            self.assertEqual(cookie,'')
            self.assertIsNone(info['guestLimit'])
            self.assertIsNone(info['remaining'])
            job=self.visit('run',sample(),user)[0]
            self.assertEqual(self.done(job,user)['items'],[row()])
            self.visit('result',job,guest,404)
            self.api('result',job,401 if user==login else 404,user)
        # Even with the same UID a new login cannot read an old session's result.
        job=self.visit('run',sample(),login)[0]
        self.done(job,login)
        self.visit('result',job,self.session(member['uid'],'member'),404)
        self.assertEqual(self.visit()[0]['remaining'],0)
        self.assertEqual(self.api('status')['regularToday'],0)
        self.api('config',dict(self.fields,daily=.01,limit=.01))
        for user in (login,self.editor,guest):
            msg=self.visit('run',sample(),user,429,OTHER)[0]['error']
            self.assertIn('总预算',msg)
        self.post('logout',{},cookie=login)
        self.assertTrue(self.visit(cookie=login)[0]['guest'])

    def test_known_refusal_uncertain_failure_and_local_dispatch_error(self):
        self.enable()
        _, guest = self.visit()
        self.invoke.return_value = (401, {'error':'private-provider-message'})
        msg=self.done(self.visit('run',sample(),guest)[0],guest,502)
        self.assertNotIn('private-provider-message',ai.encode(msg))
        self.assertEqual(self.visit()[0]['remaining'],1)
        with patch.object(ai.threading.Thread,'start',side_effect=RuntimeError('test')):
            self.visit('run',sample(),guest,503)
        self.assertEqual(self.visit()[0]['remaining'],1)
        self.invoke.side_effect=TimeoutError()
        self.done(self.visit('run',sample(),guest)[0],guest,502)
        self.assertLess(self.visit()[0]['remaining'],1)
        self.assertAlmostEqual(self.api('status')['spent'],1-self.visit()[0]['remaining'])
        self.assertEqual(self.invoke.call_count,2)

    def test_bad_or_missing_item_does_not_discard_valid_evidence(self):
        self.enable()
        _, guest = self.visit()
        # Different parts of a single interview are isolated by item ID, even
        # if a provider reorders results or returns the wrong number of rows.
        data = sample()
        data['items'].append(dict(data['items'][0], id='voice', name='术前声音基线'))
        for broken in ([], [None], [row(id='extra')], [row(id='voice',q=[False])],
                       [row(id='voice',a=[42])], [row(id='voice',state='unknown-new-code')],
                       [row(id='voice',quote='抄写错误')], [row(id='voice')]*2):
            data['requestId']=sample()['requestId']
            self.invoke.return_value=reply(broken+[row()])
            packet=self.done(self.visit('run',data,guest)[0],guest)
            good, held = packet['items']
            self.assertEqual(good,row())
            self.assertEqual(held['id'],'voice')
            self.assertEqual(held['state'],'conflict')
            self.assertEqual((held['q'], held['a'], held['quote'], held['value']),([],[],'',''))
        self.invoke.return_value=reply([row(id='extra')])
        data['requestId']=sample()['requestId']
        self.done(self.visit('run',data,guest)[0],guest,502)
        self.assertEqual(self.api('status')['usage'][-1]['failed'],1)

    def test_distinguish_omission_volunteer_and_asked_negation(self):
        self.enable()
        _, guest=self.visit()
        data=sample()
        data.update(items=[dict(data['items'][0],id=i,name=n,minimum=n,when='') for i,n in
                           [('location','肿块位置'),('surgery','既往颈部手术'),('voice','术前声音基线')]],
                    turns=[dict(id=4,role='患者',q='这次怎么了？',a='在脖子正面偏右。'),
                           dict(id=7,role='患者',q='最近声音变了吗？',a='跟以前一样，没变哑。')])
        om = row(id='surgery',ask='none',q=[],a=[],subject='unknown',state='absent',
                 quote='',value='',why='未问及本项')
        voice = row(id='voice',q=[7],a=[7],quote='跟以前一样，没变哑',value='未变哑')
        loc = row(id='location',ask='volunteer',q=[],a=[4],quote='在脖子正面偏右',
                  value='颈前偏右')
        self.invoke.return_value=reply([voice,om,loc])
        result=self.done(self.visit('run',data,guest)[0],guest)
        self.assertEqual(result['items'],[loc,om,voice])
        instruction=json.loads(self.invoke.call_args.args[1])['messages'][0]['content']
        self.assertIn('【练习提示】',instruction)
        self.assertIn('state=absent',instruction)
        self.assertIn('实际的整数 id',instruction)
        self.assertIn('必须保留否定词',instruction)

    def test_guest_rate_limit_is_per_address_not_per_cookie(self):
        self.enable()
        self.invoke.return_value=(429,{})
        for _ in range(12):
            _, guest=self.visit()
            self.done(self.visit('run',sample(),guest)[0],guest,502)
        self.visit('run',sample(),self.visit()[1],429)
        _, guest=self.visit(ip=OTHER)
        self.done(self.visit('run',sample(),guest,ip=OTHER)[0],guest,502,ip=OTHER)
        self.assertEqual(self.invoke.call_count,13)


if __name__ == '__main__':
    unittest.main()
