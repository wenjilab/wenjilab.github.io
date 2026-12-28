"""Website-port QA tests. Run without network or real credentials."""
from contextlib import closing
import secrets, time, unittest
import ai_service as fixture
from ai_service import app, ai, request

class ScopedTests(fixture.TestPilot):
    def test_fixed_batch(self):
        self.assertEqual(self.api('status')['primary'],ai.DEEP)
        self.enable()
        self.api('config',dict(self.fields,primary=ai.DEEP,daily=.01))
        key=secrets.token_hex(32)
        body=request(ai.DEEP)
        with closing(app.store()) as db,db:
            ai.register_batch(db,[dict(body,id='demo')],'QA34-1234abcd',key)
        def post(route,obj=None,code=200):
            return self.post('ai/'+route,obj,status=code,headers={'X-Wenji-Batch':key})[0]
        self.assertEqual(post('status')['primary'],ai.DEEP)
        self.assertEqual(post('status')['batch'],'QA34-1234abcd')
        post('config',self.fields,403)
        self.post('metrics/report',{},status=403,headers={'X-Wenji-Batch':key})
        self.post('ai/status',{},status=403,headers={'X-Wenji-Batch':secrets.token_hex(32)})
        post('run',dict(body,turns=[dict(body['turns'][0],a='另一份不在测试内')]),403)
        for model in (ai.DEEP,ai.FLASH,ai.PLUS):
            data=dict(body,model=model)
            job=post('run',data)
            for _ in range(300):
                result=post('result',job)
                if not result.get('pending'):break
                time.sleep(.01)
            self.assertEqual(result['model'],model)
            self.assertEqual(post('run',dict(data,requestId=secrets.token_hex(16))),job)
            self.api('result',job,404)
        self.assertEqual(self.invoke.call_count,3)
        self.assertEqual(self.api('status')['regularToday'],0)
        with closing(app.store()) as db,db:
            self.assertEqual(db.execute("SELECT count(*) FROM ai_call_meta WHERE batch=? AND sample=? AND elapsed IS NOT NULL",('QA34-1234abcd','demo')).fetchone()[0],3)
            db.execute('UPDATE ai_test_grants SET expires=0')
        post('status',{},403)
        self.assertEqual(self.invoke.call_count,3)

if __name__=='__main__':unittest.main()
