"""Offline checks. Use the actual built-in fixture, never live credentials."""
import io
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'work'))
import admin_pilot as pilot

ai = pilot.ai


class PilotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = subprocess.check_output(['node', '-e', """
const {makeHarness,readScripts}=require('./tests/smoke.cjs');
const {run}=makeHarness();run(readScripts('offline.html'));
const samples={};
for(const name of ['full','omit','vague']){
  const {items,turns}=run('WenjiAI.copd')(name);
  samples[name]={items,turns}
}
console.log(JSON.stringify(samples))"""], cwd=ROOT)

    def setUp(self):
        base = tempfile.TemporaryDirectory()
        self.addCleanup(base.cleanup)
        self.path = Path(base.name)
        self.fixture = self.path/'cases.json'
        self.fixture.write_bytes(self.raw)
        self.access = ('host.invalid', 'fake-private-value')
        for obj, field, value in [(ai.service,'ROOT',self.path), (ai,'credential',self.access),
                                 (ai,'invoke',None)]:
            mocked = patch.object(obj, field, value) if field == 'ROOT' else patch.object(obj, field, return_value=value)
            mocked.start()
            self.addCleanup(mocked.stop)

    def call(self, *args):
        with redirect_stdout(io.StringIO()) as out, redirect_stderr(io.StringIO()):
            status = pilot.main([str(self.fixture), *args])
        text = out.getvalue()
        self.assertNotIn(self.access[1], text)
        return status, [json.loads(line) for line in text.splitlines()]

    def test_dry_run(self):
        self.assertEqual(len(self.call()[1][0]['jobs']), 3)
        jobs = self.call('--scenario','all')[1][0]['jobs']
        self.assertEqual(len(jobs), 9)
        self.assertLess(sum(j['reserve'] for j in jobs), 1)
        ai.credential.assert_not_called()
        ai.invoke.assert_not_called()

    def test_modified_fixture_never_dispatched(self):
        changed = json.loads(self.raw)
        changed['vague']['turns'][0]['a'] += '其他资料'
        self.fixture.write_text(ai.encode(changed))
        with self.assertRaises(SystemExit):
            self.call('--scenario','all','--live')
        ai.invoke.assert_not_called()

    def test_live_stub(self):
        def fake(access, wire):
            self.assertEqual(access,self.access)
            task = json.loads(json.loads(wire)['messages'][1]['content'])
            rows = [dict(id=i['id'],ask='none',state='absent',q=[],a=[],subject='unknown',
                         quote='',value='',why='') for i in task['items']]
            rows[0].update(ask='direct',state='ok',q=[2],a=[2],subject='self',quote='虚假引文',value='姓名')
            return 200,dict(usage=dict(prompt_tokens=100,completion_tokens=20),
                            choices=[dict(finish_reason='stop',message=dict(content=ai.encode(dict(items=rows))))])
        ai.invoke.side_effect = fake
        status, results = self.call('--scenario','all','--live')
        self.assertEqual((status,len(results)), (0,9))
        for result in results:
            self.assertEqual(result['items'][0]['state'],'conflict')
            self.assertGreater(result['cost'],0)
            file = self.path/result['file']
            self.assertEqual(file.stat().st_mode & 0o777,0o600)
            self.assertEqual(json.loads(file.read_text()),result)
        status, skipped = self.call('--live')
        self.assertTrue(all(r['status']=='skipped' for r in skipped))
        self.assertEqual(ai.invoke.call_count,9)

    def test_uncertain_no_replay(self):
        ai.invoke.side_effect = TimeoutError(self.access[1])
        status, results = self.call('--live')
        self.assertEqual((status,len(results),results[0]['status']), (1,1,'unconfirmed'))
        self.assertNotIn(self.access[1], (self.path/results[0]['file']).read_text())
        self.assertEqual(self.call('--live')[1][0]['status'],'skipped')
        self.assertEqual(ai.invoke.call_count,2)


if __name__ == '__main__':
    unittest.main()
