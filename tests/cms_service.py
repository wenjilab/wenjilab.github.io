"""Offline tests of teaching drafts, attribution and receipt checking.

Exercise admin_service.admin so database transactions and session checks
match the installed service. Only synthetic sessions and local files are used.
"""
from contextlib import closing
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import secrets
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'work'))
import admin_service as app
import admin_cms as cms

SUPER, EDITOR = '10000', '10001'
HEADERS = {'Origin': app.DOMAIN, 'X-Wenji': 'admin-v1', 'Content-Type': 'application/json'}


def seed(key):
    return json.loads((ROOT / 'cases' / (key + '--1.0.0.json')).read_bytes())


def item(row, base='1.0.0', seq=0):
    return {'item': row, 'base': base, 'seq': seq}


def pair(row):
    # Independent serialization of the public case as the release check would see it.
    text = json.dumps(row, sort_keys=True, ensure_ascii=False, separators=(',', ':'))
    return [row['receipt'], hashlib.sha256(text.encode()).hexdigest()]


class CmsService(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        for k, v in [('ROOT', base), ('STORE', base/'test.db'), ('LIVE', base/'release.json')]:
            override = patch.object(app, k, v)
            override.start()
            self.addCleanup(override.stop)
        self.host = base/'data'
        self.host.mkdir()
        self.asthma = seed('asthma')
        self.pain = seed('acute-chest-pain')
        self.set_live(self.asthma, self.pain)
        self.r1 = dict(self.asthma, version='1.0.1', change='模拟教学修订')
        self.r2 = dict(self.pain, version='1.0.1', change='修订第二例')
        self.cookies = {}
        with closing(app.store()) as db, db:
            for actor in (SUPER, EDITOR):
                key = secrets.token_hex(32)
                self.cookies[actor] = app.COOKIE + '=' + key
                db.execute('INSERT INTO sessions VALUES(?,?,?,?,?)',
                           (app.digest(key), actor, int(time.time())+1800, 'active', None))

    def set_live(self, *cases):
        rev = secrets.token_hex(8)
        (self.host/'index.json').write_text(json.dumps({'revision': rev}))
        (self.host/('catalog.'+rev+'.json')).write_text(json.dumps({'revision': rev, 'cases': cases}))

    def call(self, action, as_user=EDITOR, **args):
        headers = dict(HEADERS, Cookie=self.cookies.get(as_user, ''))
        return app.admin('cms/'+action, headers, cms.encode(dict({'actor': as_user}, **args)).encode())[0]

    def verify(self, pairs):
        return app.admin('receipts', {}, cms.encode({'pairs': pairs}).encode())[0]

    def reject(self, code, fn, *args, **kwargs):
        with self.assertRaises(app.Reject) as raised:
            fn(*args, **kwargs)
        self.assertEqual(raised.exception.code, code, raised.exception.message)

    def test_batch_rollback_on_conflict_or_bad_format(self):
        first = item(self.r1)
        self.reject(409, self.call, 'save', batch=[first, item(self.r2, base='0.0.9')])
        self.reject(409, self.call, 'issue', reviewed=True, batch=[first, item(self.r2, seq=99)])
        self.reject(400, self.call, 'save', batch=[first, item(dict(self.r2, raw='private'))])
        self.reject(400, self.call, 'save', batch=[first, first])
        self.assertEqual(self.call('history'), [])
        self.assertEqual(self.call('drafts'), [])
        saved = self.call('save', batch=[first, item(self.r2)])
        self.assertEqual([s['item'] for s in saved], [self.r1, self.r2])
        self.assertEqual(len(self.call('drafts')), 2)
        self.assertEqual(len(self.call('history')), 4)

    def test_stale_versions_and_completion(self):
        self.reject(409, self.call, 'save', batch=[item(self.asthma)])
        self.reject(409, self.call, 'save', batch=[item(self.r1, base='')])
        draft, = self.call('save', batch=[item(self.r1)])
        self.reject(409, self.call, 'save', SUPER, batch=[item(self.r1)])
        self.reject(400, self.call, 'save', batch=[item(self.r1, seq=True)])
        newer = dict(self.r1, change='第二次编辑')
        second, = self.call('save', batch=[item(newer, seq=draft['seq'])])
        self.reject(409, self.call, 'issue', batch=[item(self.r1, seq=draft['seq'])], reviewed=True)
        issued, = self.call('issue', reviewed=True, batch=[item(newer, seq=second['seq'])])
        self.assertTrue(self.call('drafts')[0]['exported'])
        self.set_live(issued, self.pain)
        self.assertEqual(self.call('drafts'), [])
        next_row = dict(newer, version='1.0.2')
        self.reject(409, self.call, 'save', batch=[item(next_row)])
        self.call('save', SUPER, batch=[item(next_row, base='1.0.1')])
        history = self.call('history')
        self.assertEqual(history[0]['uid'], SUPER)
        self.assertEqual(history[1]['uid'], EDITOR)
        self.assertEqual(history[1]['action'], 'base')
        self.assertEqual(self.call('version', seq=history[1]['seq'])['item'], issued)
        self.assertEqual(self.call('version', seq=draft['seq'])['item'], self.r1)

    def test_no_session_actor_switch_or_false_attribution(self):
        self.reject(401, self.call, 'history', None)
        self.reject(409, self.call, 'save', actor=SUPER, batch=[item(self.r1)])
        self.reject(409, self.call, 'history', SUPER, actor=EDITOR)
        self.reject(409, self.call, 'issue', actor=SUPER, batch=[item(self.r1)], reviewed=True)
        self.reject(400, self.call, 'issue', batch=[item(self.r1)])
        self.reject(400, self.call, 'issue', batch=[item(self.r1)], reviewed=1)
        for extra in ({'publisher': SUPER}, {'receipt': 'a'*64},
                      {'publisher': EDITOR, 'receipt': 'f'*64}):
            self.reject(400, self.call, 'save', batch=[item(dict(self.r1, **extra))])
        self.assertEqual(self.call('history'), [])
        self.reject(404, self.call, 'version', seq=99)
        self.reject(400, self.call, 'version', seq=False)
        self.reject(404, self.call, 'unknown')

    def test_private_content_and_receipt_fields_never_accepted(self):
        for key in ('raw', 'manual', 'sessions', 'caseSnapshot', 'feedback'):
            self.reject(400, self.call, 'save', batch=[item(dict(self.r1, **{key: 'private'}))])
        config = {'title': '草稿', 'audience': '本科护生', 'custom': {},
                  'entries': {'A01.01': {'exam': True, 'feedback': 'private'}}}
        self.reject(400, self.call, 'issue', reviewed=True, batch=[item(dict(self.r1, config=config))])
        self.reject(400, self.call, 'save', batch=[])
        self.reject(400, self.call, 'save', batch=[item(self.r1)]*201)
        self.reject(413, self.call, 'save', batch=[item(dict(self.r1, basis='x'*1900001))])
        self.assertEqual(self.call('history'), [])

    def test_receipts_are_specific_to_issuer_and_content(self):
        issued, = self.call('issue', reviewed=True, batch=[item(self.r1)])
        second, = self.call('issue', SUPER, reviewed=True, batch=[item(self.r2)])
        self.assertEqual(issued['publisher'], EDITOR)
        self.assertEqual(second['publisher'], SUPER)
        self.assertNotEqual(issued['receipt'], second['receipt'])
        self.assertEqual(self.verify([pair(issued), pair(second)]), {'valid': True})
        for tampered in (dict(issued, publisher=SUPER), dict(issued, dx='更换病例'),
                         dict(issued, receipt=second['receipt']), dict(issued, version='4.0.0')):
            self.assertEqual(self.verify([pair(second), pair(tampered)]), {'valid': False})
        token, digest = pair(issued)
        self.assertEqual(self.verify([[token, '0'*64]]), {'valid': False})
        self.assertEqual(self.verify([['0'*64, digest]]), {'valid': False})
        for invalid in ([], [[token, 'bad']], [[None, digest]], [[token]], [pair(issued)]*501):
            self.reject(400, self.verify, invalid)
        history = self.call('history')
        self.assertEqual([r['action'] for r in history], ['issue', 'base', 'issue', 'base'])
        self.assertEqual([r['uid'] for r in history], [SUPER, SUPER, EDITOR, SUPER])
        self.assertEqual(history[2]['receipt'], issued['receipt'])
        self.assertEqual(self.call('version', seq=history[2]['seq'])['item'], issued)
        self.assertTrue(all('body' not in r and 'item' not in r for r in history))

    def test_retirement_requires_super_and_existing_case(self):
        retiring = dict(self.r1, retired=True)
        for op in ('save', 'issue'):
            self.reject(403, self.call, op, reviewed=True, batch=[item(retiring)])
            self.reject(403, self.call, op, role='super', reviewed=True, batch=[item(retiring)])
            self.reject(403, self.call, op, SUPER, reviewed=True,
                        batch=[item(dict(retiring, id='not-live'), base='')])
        self.assertEqual(self.call('history'), [])
        removal, = self.call('issue', SUPER, reviewed=True, batch=[item(retiring)])
        self.assertTrue(removal['retired'])
        self.assertEqual(removal['publisher'], SUPER)
        self.assertEqual(self.verify([pair(removal)]), {'valid': True})
        self.assertTrue(self.call('history')[0]['retired'])

    def test_new_case_draft_and_version_reader(self):
        new = deepcopy(self.r1)
        new.update(id='synthetic-item', version='1.0.0')
        saved, = self.call('save', batch=[item(new, base='')])
        self.assertEqual(saved['base'], '')
        self.assertEqual(saved['uid'], EDITOR)
        self.assertEqual(self.call('version', SUPER, seq=saved['seq']), saved)
        unsigned, = self.call('drafts')
        self.assertEqual(unsigned['item'], new)
        self.assertNotIn('receipt', unsigned['item'])
        self.assertNotIn('publisher', unsigned['item'])


if __name__ == '__main__':
    unittest.main()
