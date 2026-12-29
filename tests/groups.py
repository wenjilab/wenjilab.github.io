"""Exercise both management roles and the real GitHub release validator offline."""
import io
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

import cms_service as fx
import check_release_credits as credits

sys.path.insert(0,str(fx.ROOT))
import build

G1={'category':'护理实训','section':'基础问诊'}
G2={'category':'外科','section':'骨科'}

class Groups(fx.CmsService):
    def group(self, key, dest=G1):
        return dict(id=key,catalogGroup=dest)

    def test_rename_move_and_release(self):
        new=dict(self.asthma,id='student-case')
        draft=self.call('save',batch=[fx.item(new,base='')])[0]
        snapshot=self.call('groups')['snapshot']
        saved=self.call('regroup',snapshot=snapshot,changes=[
            self.group(self.asthma['id']),self.group(new['id'])])
        old,added=saved
        self.assertEqual(old['item'],dict(self.asthma,version='1.0.1',catalogGroup=G1))
        self.assertEqual(added['item'],dict(new,catalogGroup=G1))
        self.assertEqual(self.call('version',seq=draft['seq'])['item'],new)
        self.assertEqual(fx.cms.public()[self.asthma['id']],self.asthma)
        self.assertEqual(self.call('history')[0]['catalogGroup'],G1)
        self.reject(409,self.call,'regroup',fx.SUPER,snapshot=snapshot,
                    changes=[self.group(self.asthma['id'],G2)])
        snapshot=self.call('groups',fx.SUPER)['snapshot']
        renamed=dict(G1,category='内科实训')
        again=self.call('regroup',fx.SUPER,snapshot=snapshot,changes=[
            self.group(self.asthma['id'],renamed),self.group(new['id'],renamed)])
        self.assertTrue(all(r['uid']==fx.SUPER and r['item']['catalogGroup']==renamed for r in again))
        self.assertEqual(self.call('version',seq=added['seq'])['item'],added['item'])
        batch=[fx.item(r['item'],base=r['base'],seq=r['seq']) for r in again]
        signed=self.call('issue',reviewed=True,batch=batch)
        self.assertTrue(all(r['publisher']==fx.EDITOR for r in signed))
        # The exact CI verification code should accept the signature, and
        # reject even a group-only alteration. No requests leave this process.
        class Reply(io.BytesIO):
            url='https://wenjilab.com/_wenji/admin/receipts'
        def offline(request,timeout):
            pairs=json.loads(request.data)['pairs']
            return Reply(json.dumps(self.verify(pairs)).encode())
        with tempfile.TemporaryDirectory() as temp:
            p=Path(temp)
            (p/'tests').mkdir()
            shutil.copy(fx.ROOT/'tests/original_cases.json',p/'tests')
            shutil.copytree(fx.ROOT/'cases',p/'cases')
            for f in (p/'cases').glob('*.json'):
                if f.name not in json.loads((p/'tests/original_cases.json').read_bytes()):
                    f.unlink()
            # Use the two-case fixture for version selection.
            (p/'preview').mkdir()
            out=p/'cases'/'teaching-groups.bundle.json'
            out.write_text(json.dumps(signed))
            shutil.copy(out,p/'preview')
            shutil.copy(p/'cases'/'asthma--1.0.0.json',p/'preview')
            selected=build.read_cases(p/'preview')
            self.assertEqual(sorted(d['id'] for d in selected),sorted([self.asthma['id'],new['id']]))
            self.assertTrue(all(d['catalogGroup']==renamed for d in selected))
            with patch.object(credits,'__file__',str(p/'tests/check_release_credits.py')),patch.object(credits,'urlopen',offline):
                credits.verify()
                out.write_text(json.dumps([dict(signed[0],catalogGroup=G2),signed[1]]))
                with self.assertRaises(ValueError): credits.verify()
        self.set_live(*signed)
        self.assertEqual(self.call('drafts'),[])
        move=self.call('regroup',snapshot=self.call('groups')['snapshot'],
                       changes=[self.group(new['id'],G2)])[0]
        self.assertEqual(move['item'],dict(new,version='1.0.1',catalogGroup=G2))
        self.assertEqual(move['item']['dept'],new['dept'])
        self.assertEqual(self.verify([fx.pair(r) for r in signed]),{'valid':True})

    def test_guard_and_batch_atomicity(self):
        self.reject(401,self.call,'groups',None)
        self.reject(401,self.call,'regroup',None)
        snapshot=self.call('groups')['snapshot']
        self.reject(409,self.call,'regroup',actor=fx.SUPER,snapshot=snapshot,changes=[self.group('asthma')])
        for bad in [{'id':'missing','catalogGroup':G1},self.group('asthma'),self.group('acute-chest-pain',{}),
                    self.group('acute-chest-pain',dict(G1,section='全部')),
                    self.group('acute-chest-pain',dict(G1,category=' ')),
                    self.group('acute-chest-pain',dict(G1,extra='x')),
                    self.group('acute-chest-pain',dict(G1,category='a'*33)),
                    dict(self.group('acute-chest-pain'),dept='更换原始专科')]:
            self.reject(400,self.call,'regroup',snapshot=snapshot,changes=[self.group('asthma'),bad])
        self.assertEqual(self.call('history'),[])
        self.assertEqual(self.call('groups')['snapshot'],snapshot)
        self.set_live(dict(self.asthma,version='1.0.3'),self.pain)
        self.reject(409,self.call,'regroup',snapshot=snapshot,changes=[self.group('asthma')])
        self.assertEqual(self.call('drafts'),[])


if __name__=='__main__':
    suite=unittest.TestSuite(Groups(n) for n in ('test_rename_move_and_release','test_guard_and_batch_atomicity'))
    if not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful():sys.exit(1)
