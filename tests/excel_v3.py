"""Local Excel interchange tests. Run from repository root, python3 tests/excel_v3.py."""
import io
from pathlib import Path
import sys
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'work'))
from openpyxl import load_workbook

from admin_excel import MAX_FILE, SCHEMA, from_xlsx, to_xlsx, validate_list

ITEM = dict(code='A01.01', name='姓名', row=2, mode='direct', source='patient',
            ask='=1+1', minimum='“请问怎么称呼您？”\n请保留原话。', when='', cue='#N/A')
LIST = dict(schema=SCHEMA, name='问迹 · 测试清单', dept='通用', id='check-test', version='1.0.0',
            items=[ITEM, dict(ITEM, code='X01.TEST', name='核对记录', mode='document',
                              source='document', row=58, ask='@自定义', cue='  '),
                   dict(ITEM, code='A01.02', name='基本信息', mode='family',
                        source='family', row=6, ask='-2+2', cue='𠮷 / 💬')])


class ExcelTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = to_xlsx(LIST)

    def test_round_trip(self):
        self.assertEqual(from_xlsx(self.data), LIST)
        self.assertEqual(from_xlsx(to_xlsx(from_xlsx(self.data))), LIST)
        wb = load_workbook(io.BytesIO(self.data))
        ws = wb['问诊清单']
        self.assertEqual(ws['F2'].data_type, 's')
        self.assertEqual(ws['I2'].data_type, 's')
        self.assertEqual(ws.freeze_panes, 'C2')
        self.assertEqual(ws.auto_filter.ref, 'A1:I4')
        self.assertEqual(len(ws.data_validations.dataValidation), 3)
        self.assertEqual(wb['病历栏目'].max_row, 54)
        self.assertEqual(wb['条目母表'].max_row, 396)
        self.assertFalse(any(c.data_type == 'f' for sh in wb for row in sh for c in row))

    def test_normal_edits(self):
        wb = load_workbook(io.BytesIO(self.data))
        ws = wb['问诊清单']
        ws['B2'] = '患者姓名'
        wb['清单设置']['B5'] = '1.0.1'
        ws.append(['X01.PAIN', '疼痛', '患者自述', '具体追问时', '32', '疼痛的程度如何？'])
        file = io.BytesIO()
        wb.save(file)
        parsed = from_xlsx(file.getvalue())
        self.assertEqual(parsed['items'][0]['name'], '患者姓名')
        self.assertEqual(parsed['items'][-1]['mode'], 'follow')
        self.assertEqual(parsed['items'][-1]['row'], 32)
        self.assertEqual(parsed['version'], '1.0.1')

    def test_scopes_and_legacy(self):
        for case in (dict(level='通用'), dict(level='专科', dept='呼吸内科'),
                     dict(level='疾病', dept='呼吸内科', disease='慢性阻塞性肺疾病')):
            checklist = dict(LIST, **case)
            self.assertEqual(from_xlsx(to_xlsx(checklist)), checklist)
        wb = load_workbook(io.BytesIO(self.data))
        settings = wb['清单设置']
        self.assertEqual(settings['A6'].value, '清单层级')
        self.assertEqual(settings['A7'].value, '适用疾病')
        settings['B6'] = '疾病'
        settings['B3'] = '呼吸内科'
        file = io.BytesIO()
        wb.save(file)
        self.assertRaises(ValueError, from_xlsx, file.getvalue())
        settings['B7'] = '慢阻肺'
        file = io.BytesIO()
        wb.save(file)
        self.assertEqual(from_xlsx(file.getvalue()), dict(LIST, level='疾病', dept='呼吸内科', disease='慢阻肺'))
        settings.delete_rows(6, 2)
        file = io.BytesIO()
        wb.save(file)
        self.assertEqual(from_xlsx(file.getvalue()), dict(LIST, dept='呼吸内科'))

    def test_fail_closed(self):
        for location, replacement in [('A2', 'A01.02'), ('B2', None), ('A2', 'A10.97'),
                                      ('F3', '=1+1'), ('C2', '家属代述'), ('D2', '自定义'),
                                      ('E2', 18), ('A1', '姓名'), ('J2', '不可导入')]:
            with self.subTest(location=location, replacement=replacement):
                wb = load_workbook(io.BytesIO(self.data))
                wb['问诊清单'][location] = replacement
                out = io.BytesIO()
                wb.save(out)
                self.assertRaises(ValueError, from_xlsx, out.getvalue())

    def test_bounds(self):
        items = [dict(ITEM, code=f'X01.CASE_{n}') for n in range(500)]
        data = dict(LIST, items=items)
        self.assertEqual(from_xlsx(to_xlsx(data)), data)
        self.assertRaises(ValueError, validate_list, dict(data, items=items + [ITEM]))

    def test_contract(self):
        for change in [dict(items=[]), dict(id='test--id'), dict(id='A123'), dict(id='🤔'),
                       dict(name=''), dict(version='1.2'), dict(version='1.002.0'),
                       dict(dept='宏' * 81), dict(sessions=[]), dict(schema='aisp-case/1'),
                       dict(level='专科'), dict(level='通用', dept='内科'), dict(level='科室'),
                       dict(level='疾病', dept='内科', disease=''), dict(disease='咳嗽'),
                       dict(level='通用', disease='咳嗽'), dict(level='疾病', dept='内科', disease='甲'*101)]:
            self.assertRaises(ValueError, validate_list, dict(LIST, **change))
        for change in [dict(code='X01.a'), dict(code='X01.'), dict(row=True), dict(row=18),
                       dict(source='unknown'), dict(mode='closed'), dict(source='family'),
                       dict(name=''), dict(ask='微' * 2001), dict(when='\x00'), dict(value='个人信息')]:
            self.assertRaises(ValueError, validate_list, dict(LIST, items=[dict(ITEM, **change)]))

    def test_malformed(self):
        for data in [self.data[:50], b'PK\x03\x04', b'word', self.data + bytes(MAX_FILE)]:
            self.assertRaises(ValueError, from_xlsx, data)
        with zipfile.ZipFile(io.BytesIO(self.data)) as z:
            original = {k: z.read(k) for k in z.namelist()}
        sheet = 'xl/worksheets/sheet1.xml'
        for path, content in [('xl/vbaProject.bin', b'MZ'), ('xl/externalLinks/externalLink1.xml', b'x'),
                              ('xl/sharedStrings.xml', b' ' * 16_000_001),
                              ('xl/workbook.xml', b'<!DOCTYPE x [<!ENTITY x "a">]><foo>&x;</foo>'),
                              ('_rels/.rels', original['_rels/.rels'].replace(b'<Relationship ', b'<Relationship TargetMode="External" ')),
                              (sheet, original[sheet].replace(b'r="A2"', b'r="A999999"')),
                              (sheet, original[sheet].replace(b'r="B2"', b'r="A2"'))]:
            with self.subTest(path=path):
                buf = io.BytesIO()
                with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
                    for name, raw in {**original, path: content}.items():
                        z.writestr(name, raw)
                self.assertRaises(ValueError, from_xlsx, buf.getvalue())


if __name__ == '__main__':
    unittest.main()
