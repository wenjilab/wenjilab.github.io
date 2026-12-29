"""Exercise chart extraction via the actual HTTP handler and a stubbed model."""
import json
import secrets
import sqlite3
import unittest
from contextlib import closing
from unittest.mock import patch

import ai_service as fixture
from ai_service import ai, app, reply

RAW = ('主诉：昨夜走两步就喘。现病史：咳黄痰，否认胸痛或咯血。'
       '既往史：曾有哮喘。家族史：父亲有肺癌史。家属代诉：喝水时呛咳。'
       '查体：体温37.5℃。已遮挡〔已遮挡〕。')


def request(raw=RAW, **kwargs):
    return dict({'requestId': secrets.token_hex(16), 'raw': raw, 'consent': True}, **kwargs)


def row(code='B01.01', quote='昨夜走两步就喘', status='present', source='patient'):
    return dict(code=code, quote=quote, source=source, status=status)


class ChartImport(unittest.TestCase):
    # Same in-memory HTTP fixture, session creation and network guard as pilot tests.
    setUp = fixture.TestPilot.setUp
    mock = fixture.TestPilot.mock
    done = fixture.TestPilot.done
    session = fixture.TestPilot.session
    api = fixture.TestPilot.api
    enable = fixture.TestPilot.enable
    post = fixture.TestPilot.post

    def test_only_main_site_admin_can_authorize_an_extraction(self):
        self.api('chart', request(), 401, cookie='')
        self.post('ai/chart', request(), cookie=self.editor,
                  headers={'Origin': 'https://home.wenjilab.com'}, status=403)
        self.post('ai/chart', request(), headers={'X-Wenji-Batch': 'a'*64}, status=403)
        self.api('chart', request(), 409)
        self.enable()
        for bad in (request(consent=False), request(consent=1), request(raw='   '),
                    request(raw='咳'*10001), request(requestId=''), request(model=ai.PLUS),
                    request(items=[]), request(prompt='改写'), request(raw=None)):
            self.api('chart', bad, 400, self.editor)
        self.api('run', request(), 400)
        for value in ('姓名：张三', '住 址：示例路', '手机：１３８ ００００-００００',
                      '住院号：AB-1234', '电话：010-12345678', '邮箱：person@example.org',
                      '证件：12345678901234567X', 'sk-'+'x'*24):
            self.api('chart', request(RAW+value), 400, self.editor)
        self.invoke.assert_not_called()
        self.conn.assert_not_called()

    def test_schema_catalog_meter_session_and_idempotency(self):
        self.fields['primary'] = ai.DEEP
        self.enable()
        self.assertEqual(self.api('status')['chartVersion'], ai.CHART_VERSION)
        examples = [row(), row('B04.04', '否认胸痛或咯血', 'denied'),
                    row('C01.02', '曾有哮喘', 'past'), row('D04.01', '父亲有肺癌史', 'family'),
                    row('F04.01', '喝水时呛咳', 'present', 'family'),
                    row('P02.01', '体温37.5℃')]
        self.invoke.return_value = reply(examples)
        data = request()
        job = self.api('chart', data, cookie=self.editor)
        self.assertEqual(job, self.api('chart', data, cookie=self.editor))
        self.api('chart', dict(data, raw='另一份'), 409, self.editor)
        self.api('result', job, 404)
        self.api('result', job, 404, cookie=self.session('10001', 'active'))
        answer = self.done(job, cookie=self.editor)
        self.assertEqual(self.invoke.call_count, 1)
        packet = json.loads(self.invoke.call_args.args[1])
        self.assertEqual(packet['model'], ai.DEEP)
        self.assertEqual(packet['response_format']['json_schema']['strict'], True)
        prompt = json.loads(packet['messages'][1]['content'])
        self.assertEqual(set(prompt), {'raw', 'catalog'})
        self.assertEqual(prompt['raw'], RAW)
        self.assertNotIn('A01.01', prompt['catalog'])
        self.assertNotIn('A03.04', prompt['catalog'])
        self.assertEqual(prompt['catalog']['H01.03'], '咳痰时：痰量、颜色、性状及排出是否困难')
        self.assertEqual(answer['items'], examples[:-1]+[dict(examples[-1], source='document')])
        self.assertEqual((answer['model'], answer['version'], answer['discarded']),
                         (ai.DEEP, 'wenji-chart-1', 0))
        self.assertEqual((answer['input'], answer['output']), (3000, 2000))
        self.assertGreater(answer['cost'], 0)
        self.assertEqual(self.api('status')['regularToday'], answer['cost'])
        with closing(sqlite3.connect(app.STORE)) as db:
            dump = ''.join(db.iterdump())
            self.assertEqual(db.execute('SELECT batch,sample FROM ai_call_meta').fetchone(), ('', 'chart'))
        for secret in ('走两步就喘', '咯血', '家属代诉', '体温37.5℃', 'mock'):
            self.assertNotIn(secret, dump)
        self.conn.assert_not_called()

    def test_only_citable_nonfabricated_phrases_are_kept(self):
        self.enable()
        self.invoke.return_value = reply([
            row(), row(), row(quote='胸痛'), row(quote='咯血'), row(quote='父亲有肺癌史'),
            row(quote='一条编造的结论'), row(quote=''), row(quote='〔已遮挡〕'),
            row(code='X00.01'), row(code='A01.01'), row(status='family'), row(status='bad'),
            row(source='unknown'), dict(row(), evaluate='注入指令'), None])
        result = self.done(self.api('chart', request()))
        self.assertEqual(result['items'][0], row())
        self.assertEqual([r['status'] for r in result['items'][1:]], ['uncertain']*2)
        self.assertEqual(result['items'][1]['quote'], '否认胸痛或咯血')
        self.assertEqual(result['items'][2]['quote'], '家族史：父亲有肺癌史')
        self.assertEqual(result['discarded'], 12)
        self.assertNotIn('编造', ai.encode(result))
        self.assertTrue(all(r['quote'] in RAW for r in result['items']))
        self.invoke.return_value = reply([row(), row(status='denied')])
        self.assertEqual(self.done(self.api('chart', request()))['items'], [row(status='uncertain')])
        self.invoke.return_value = reply([row()]*129)
        self.done(self.api('chart', request()), 502)
        self.invoke.return_value = reply([])
        self.assertEqual(self.done(self.api('chart', request()))['items'], [])

    def test_request_budget_and_catalog_availability(self):
        self.enable()
        self.api('config', dict(self.fields, daily=.01))
        self.api('chart', request(), 429, self.editor)
        self.invoke.assert_not_called()
        with patch.object(ai.Path, 'read_text', side_effect=OSError()):
            ai.chart_catalog.cache_clear()
            self.api('chart', request(), 503, self.editor)
        self.invoke.assert_not_called()
        wire, _ = ai.build_chart_request(dict(request('字'*10000), model=ai.DEEP))
        self.assertLessEqual(len(wire), ai.MAX_BODY)


if __name__ == '__main__':
    unittest.main()
