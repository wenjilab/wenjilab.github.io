"""Wenji administrator-only checklist interchange. No case or learner fields."""
from functools import lru_cache
import io
import json
from pathlib import Path
import re
import zipfile

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

try:
    from defusedxml.ElementTree import fromstring
except ModuleNotFoundError:
    # Offline test installations may not have the optional hardened parser.
    # Only UTF-8 without DTD, entities or XML encoding overrides enters it.
    from xml.etree.ElementTree import fromstring

SCHEMA = 'wenji-checklist/1'
MAX_FILE = 2_000_000
MAX_ITEMS = 500
MASTER = json.loads(Path(__file__).with_name('admin_master.json').read_text('utf-8'))
CODES = frozenset(e['code'] for e in MASTER['basics'])
FORMS = {e['id']: e['title'] for e in MASTER['forms']}
SOURCE = {'patient': '患者自述', 'family': '家属代述', 'document': '查体或病历资料'}
MODE = {'direct': '问到本项时', 'broad': '问到主题时', 'follow': '具体追问时',
        'opening': '开场主动说', 'family': '询问家属时', 'document': '查阅后提供'}
MODES = {'patient': ('direct', 'broad', 'follow', 'opening'),
         'family': ('family',), 'document': ('document',)}
HEAD = {'code': '条目编号', 'name': '项目名称', 'source': '资料来源', 'mode': '披露时机',
        'row': '病历栏目编号', 'ask': '建议问法或核对内容', 'minimum': '最低信息要求',
        'when': '触发追问的条件', 'cue': '泛问时提供的线索'}
META = {'name': '清单名称', 'dept': '适用专科', 'id': '清单编号', 'version': '清单版本'}
LEVELS = ('通用', '专科', '疾病')
VERSION = r'(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}'
INVALID_TEXT = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]')


class ChecklistError(ValueError):
    """A message suitable for the maintenance UI."""


def require(test, reason):
    if not test:
        raise ChecklistError(reason)


def check_text(value, title, limit, required=False):
    require(isinstance(value, str) and not INVALID_TEXT.search(value), title + '必须是有效文本。')
    if required:
        require(value.strip(), title + '不能为空。')
    require(len(value) <= limit, f'{title}不能超过 {limit} 个字符。')


def validate_list(x):
    """Shared contract for JSON requests and Excel upload. Return the original object."""
    fields = {'schema', *META, 'items'}
    require(isinstance(x, dict) and x.get('schema') == SCHEMA and
            set(x) in (fields, fields | {'level'}, fields | {'level', 'disease'}),
            '仅支持问迹标准问诊清单，请勿提交病历或评价数据。')
    check_text(x['name'], META['name'], 90, True)
    check_text(x['dept'], META['dept'], 80, True)
    if 'level' in x:
        require(x['level'] in LEVELS, '清单层级应为通用、专科或疾病。')
        require((x['level'] == '通用') == (x['dept'].strip() == '通用'),
                '通用清单的适用专科应为“通用”，专科和疾病清单请填写具体专科。')
        if x['level'] == '疾病':
            check_text(x.get('disease'), '适用疾病', 100, True)
        else:
            require('disease' not in x, '仅疾病清单需要填写适用疾病。')
    require(isinstance(x['id'], str) and re.fullmatch(r'[a-z][a-z0-9_-]{0,62}', x['id'])
            and '--' not in x['id'], '清单编号须以小写字母开头，限 63 位小写字母、数字、下划线或单个连字符。')
    require(isinstance(x['version'], str) and re.fullmatch(VERSION, x['version']),
            '清单版本须为三段数字，各段不超过 6 位，例如 1.0.0。')
    require(isinstance(x['items'], list) and 1 <= len(x['items']) <= MAX_ITEMS,
            f'每份清单需要 1 至 {MAX_ITEMS} 项。')
    seen = set()
    for index, item in enumerate(x['items'], 1):
        prefix = f'第 {index} 项的'
        require(isinstance(item, dict) and item.keys() == HEAD.keys(), prefix + '字段不完整或含多余内容。')
        code = item['code']
        require(isinstance(code, str) and (code in CODES or re.fullmatch(r'X01\.[A-Z0-9_]{1,24}', code)),
                prefix + '编号不存在。请使用母表编号，或以 X01. 开头，后接 1 至 24 个大写字母、数字或下划线。')
        require(code not in seen, prefix + '编号与前面条目重复。')
        seen.add(code)
        check_text(item['name'], prefix + HEAD['name'], 90, True)
        for key in ('ask', 'minimum', 'when', 'cue'):
            check_text(item[key], prefix + HEAD[key], 2000)
        source = item['source']
        require(isinstance(source, str) and source in SOURCE and item['mode'] in MODES[source],
                prefix + '资料来源与披露时机不匹配。')
        require(type(item['row']) is int and item['row'] in FORMS, prefix + '病历栏目编号无效。')
    return x


def _sheet(book, title, widths, frozen, color):
    sheet = book.create_sheet(title)
    sheet.freeze_panes = frozen
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    sheet.sheet_properties.tabColor = color
    sheet.sheet_view.showGridLines = False
    sheet.sheet_view.zoomScale = 90
    sheet.page_setup.orientation = 'landscape'
    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 0
    sheet.print_title_rows = '1:1'
    for number, width in enumerate(widths, 1):
        sheet.column_dimensions[get_column_letter(number)].width = width
    return sheet


@lru_cache(maxsize=12)
def _style(fg, bg, bold):
    return (Font(name='Microsoft YaHei', size=11, bold=bold, color=fg),
            PatternFill('solid', fgColor=bg),
            Alignment(vertical='center', horizontal='left', wrap_text=True, indent=1))


def _line(sheet, index, values, height=28, banner=False, label=False):
    sheet.row_dimensions[index].height = height
    for col, v in enumerate(values, 1):
        cell = sheet.cell(index, col, v)
        if isinstance(v, str):
            # Force literal Excel text even for strings beginning with = or #.
            cell.data_type = 's'
            cell.number_format = '@'
        key = col == 1 and label
        bg = '194A72' if banner else ('DDEDF5' if key else ('EFF6FA' if index % 2 else 'FAFCFE'))
        fg = 'FFFFFF' if banner else ('194A72' if key or col == 1 else '233D55')
        cell.font, cell.fill, cell.alignment = _style(fg, bg, banner or key)


def _options(sheet, col, values):
    dv = DataValidation(type='list', formula1='"' + ','.join(map(str, values)) + '"',
                        allow_blank=False, showErrorMessage=True)
    dv.errorTitle = '请核对清单'
    dv.error = '请从下拉菜单中选择一个选项。'
    sheet.add_data_validation(dv)
    dv.add(f'{col}2:{col}{MAX_ITEMS + 1}')


def to_xlsx(checklist):
    data = validate_list(checklist)
    book = Workbook()
    book.remove(book.active)
    book.properties.title = '问迹 · 问诊清单'
    book.properties.creator = '问迹 WENJI'
    fields = _sheet(book, '问诊清单', [20, 30, 21, 18, 18, 40, 42, 36, 36], 'C2', '194A72')
    settings = _sheet(book, '清单设置', [22, 68, 58], 'B2', '21688A')
    rows = _sheet(book, '病历栏目', [20, 38, 42], 'B2', '268680')
    master = _sheet(book, '条目母表', [20, 52, 23, 27], 'B2', '607D97')
    _line(fields, 1, HEAD.values(), 35, banner=True)
    for n, item in enumerate(data['items'], 2):
        values = dict(item, source=SOURCE[item['source']], mode=MODE[item['mode']])
        lines = max(len(str(s)) // 16 + str(s).count('\n') + 1 for s in values.values())
        _line(fields, n, [values[k] for k in HEAD], min(280, max(36, 17 * lines + 8)))
    _options(fields, 'C', SOURCE.values())
    _options(fields, 'D', MODE.values())
    _options(fields, 'E', FORMS)
    _line(settings, 1, ['问迹  /  WENJI', '清单设置', '填写要求'], 35, banner=True)
    hints = ['请填写清单名称，最多 90 字。', '填写适用专科或“通用”，最多 80 字。',
             '小写字母开头，限 63 位小写字母、数字、下划线或单个连字符。',
             '用三段数字区分修订版本，例如 1.0.1。']
    for n, ((key, name), hint) in enumerate(zip(META.items(), hints), 2):
        _line(settings, n, [name, data[key], hint], 42, label=True)
    _line(settings, 6, ['清单层级', data.get('level', ''), '请选择通用、专科或疾病。旧版留空时按适用专科分类。'], 42, label=True)
    _line(settings, 7, ['适用疾病', data.get('disease', ''), '仅疾病清单需填写，例如慢性阻塞性肺疾病。'], 42, label=True)
    levels = DataValidation(type='list', formula1='"' + ','.join(LEVELS) + '"',
                            allow_blank=True, showErrorMessage=True)
    settings.add_data_validation(levels)
    levels.add('B6')
    _line(settings, 9, ['使用说明', '先核对基本信息，再编辑“问诊清单”页。', '只导入问诊条目和清单设置。'], 32, banner=True)
    guide = [
        ('条目编号', '通用条目请从“条目母表”复制编号。自定义项目可使用 X01. 开头的编号，例如 X01.PAIN。', '小数点后填写 1 至 24 位大写字母、数字或下划线。同一清单内不能重复。'),
        ('项目名称', '前 5 列必填，每行一个项目。项目名称最多 90 字。', '建议问法、最低信息要求、触发条件和线索可选，每栏最多 2000 字。'),
        ('资料来源', '患者自述可选“问到本项时”“问到主题时”“具体追问时”或“开场主动说”。', '家属代述请选“询问家属时”，查体或病历资料请选“查阅后提供”。'),
        ('病历栏目编号', '对照“病历栏目”选择数字编号。', '请填写实际栏目编号，勿填工作表的行号。'),
        ('导入前检查', '保留原表名和表头，使用纯文本。不要添加公式、链接或宏。', '只填写教学要求，不含患者资料、学生答卷或成绩。每份清单最多 500 项。'),
        ('模板格式', SCHEMA, '请将文件另存为 .xlsx。')]
    for n, entry in enumerate(guide, 10):
        _line(settings, n, entry, 50, label=True)
    _line(rows, 1, ['病历栏目编号', '栏目名称', '所属章节'], 35, banner=True)
    for n, form in enumerate(MASTER['forms'], 2):
        _line(rows, n, [form['id'], form['title'], form['section']])
    _line(master, 1, ['条目编号', '项目名称', '默认资料来源', '参考病历栏目编号'], 35, banner=True)
    for n, item in enumerate(MASTER['basics'], 2):
        _line(master, n, [item['code'], item['name'], SOURCE[item['source']],
                          '、'.join(map(str, item['rows']))], 34)
    for sheet in (fields, rows, master):
        sheet.auto_filter.ref = sheet.dimensions
    out = io.BytesIO()
    book.save(out)
    require(out.tell() <= MAX_FILE, '清单过大，请分为多份再导出。')
    return out.getvalue()


# Accept only the parts needed by a simple Excel workbook. No binary, embedded,
# macro, drawing, external formula, data connection, or executable content.
PART = re.compile(r'(?:\[Content_Types\]\.xml|_rels/\.rels|docProps/(?:app|core|custom)\.xml|'
                  r'xl/(?:workbook|styles|sharedStrings|theme/theme\d+|worksheets/sheet\d+)\.xml|'
                  r'xl/(?:drawings/drawing\d+\.xml|worksheets/_rels/sheet\d+\.xml\.rels)|'
                  r'xl/_rels/workbook\.xml\.rels)')
CELL = re.compile(r'[A-I]([1-9][0-9]{0,2})')
BAD_XML = re.compile(r'<!\s*(?:DOCTYPE|ENTITY)|\0', re.I)
XML_ENCODING = re.compile(r'<\?xml[^?]*encoding\s*=\s*["\x27]([^"\x27]+)', re.I)
REFERENCE = re.compile(r"'?(?:问诊清单|清单设置|病历栏目|条目母表)'?!\$?[A-I]?\$?\d+:\$?[A-I]?\$?\d+")


def _preflight(data):
    require(isinstance(data, bytes) and len(data) <= MAX_FILE and data.startswith(b'PK\x03\x04'),
            '请上传不超过 2 MB 的标准 .xlsx 文件。')
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        parts = book.infolist()
        require(1 <= len(parts) <= 32 and len(set(book.namelist())) == len(parts) and
                sum(f.file_size for f in parts) <= 16_000_000, '工作簿结构异常或解压后过大。')
        for p in parts:
            require(p.orig_filename == p.filename and PART.fullmatch(p.filename) and
                    p.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED) and
                    not p.flag_bits & 1 and p.file_size <= 10_000_000,
                    '请使用无宏、无链接、未加密的标准清单模板。')
            raw = book.read(p)
            xml = raw.decode('utf-8-sig')
            encoding = XML_ENCODING.search(xml)
            require(not BAD_XML.search(xml) and
                    (not encoding or encoding[1].lower() == 'utf-8') and xml.count('<') < 100_000,
                    '工作簿含不支持的 XML 结构。')
            tree = fromstring(raw)
            if p.filename.startswith('xl/drawings/'):
                # LibreOffice writes empty drawing placeholders for autofilters.
                require(tree.tag.endswith('}wsDr') and not len(tree), '不支持图形或嵌入对象。')
            row = 0
            coordinates = set()
            for el in tree.iter():
                tag = el.tag.rsplit('}', 1)[-1]
                if tag == 'Relationship':
                    target = el.get('Target', '')
                    if p.filename.startswith('xl/worksheets/_rels/'):
                        require(re.fullmatch(r'\.\./drawings/drawing\d+\.xml', target),
                                '不支持外部链接或附件。')
                        target = target[3:]
                    resolved = target[1:] if target.startswith('/') else (
                        target if p.filename == '_rels/.rels' else 'xl/' + target)
                    require(el.get('TargetMode', 'Internal') == 'Internal' and
                            PART.fullmatch(resolved) and resolved in book.namelist(),
                            '不支持外部链接或附件。')
                elif tag in ('Default', 'Override'):
                    require(not re.search('macro|vba|external|oleObject', el.get('ContentType', ''), re.I),
                            '不支持宏、对象或外部数据。')
                elif tag == 'formula2':
                    require(el.text in (None, '0'), '不支持自定义校验公式。')
                elif tag in ('f', 'formula', 'hyperlink', 'externalReference', 'oleObject'):
                    raise ChecklistError('不支持公式、链接或嵌入对象。请粘贴为纯文本后重新导入。')
                elif tag == 'formula1':
                    require(re.fullmatch('"[一-鿿0-9, ]+"', el.text or ''), '不支持自定义校验公式。')
                elif tag == 'definedName':
                    require(el.get('name', '') in ('_xlnm._FilterDatabase', '_xlnm.Print_Titles') and
                            REFERENCE.fullmatch(el.text or ''), '不支持外部引用或自定义名称。')
                elif tag == 'row':
                    ident = el.get('r', '')
                    require(re.fullmatch(r'[1-9][0-9]{0,2}', ident) and row < int(ident),
                            '工作表含重复行或超出范围。')
                    row = int(ident)
                elif tag == 'c':
                    cell = el.get('r', '')
                    match = CELL.fullmatch(cell)
                    require(match and int(match[1]) == row and cell not in coordinates and
                            el.get('t') not in ('e', 'str'), '发现重复、错误或超出模板的单元格。')
                    coordinates.add(cell)


def _read(data):
    _preflight(data)
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=False, keep_links=False)
    try:
        require(len(wb.sheetnames) == 4 and set(wb.sheetnames) == {'问诊清单', '清单设置', '病历栏目', '条目母表'},
                '请保留模板的四张原始工作表。')
        for ws in wb:
            require(ws.sheet_state == 'visible', '请取消隐藏工作表后再导入。')
            ws.reset_dimensions()  # Never trust the sheet's stored dimension.
        meta = list(wb['清单设置'].iter_rows(max_col=3, max_row=15, values_only=True))
        # The original template ended at row 13. Never silently drop scope fields.
        legacy = len(meta) >= 13 and meta[6][0] == '使用说明' and meta[12][:2] == ('模板格式', SCHEMA)
        scoped = (len(meta) >= 15 and meta[5][0] == '清单层级' and meta[6][0] == '适用疾病'
                  and meta[14][:2] == ('模板格式', SCHEMA))
        require(legacy or scoped, '请保留问迹模板中的清单设置字段和格式标记。')
        result = {'schema': SCHEMA, 'items': []}
        if scoped:
            if meta[5][1] not in (None, ''):
                result['level'] = meta[5][1]
            if meta[6][1] not in (None, ''):
                require(result.get('level') == '疾病', '请先将清单层级设为疾病，再填写适用疾病。')
                result['disease'] = meta[6][1]
        for n, (key, label) in enumerate(META.items(), 1):
            require(meta[n][0] == label, f'请保留清单设置 A{n + 1} 的字段名称。')
            result[key] = meta[n][1]
        fields = wb['问诊清单'].iter_rows(max_col=len(HEAD), values_only=True)
        require(next(fields, None) == tuple(HEAD.values()), '问诊清单表头不匹配，请保留原有表头及列顺序。')
        for n, values in enumerate(fields, 2):
            if all(v is None or v == '' for v in values):
                continue
            item = dict(zip(HEAD, ('' if v is None else v for v in values)))
            for key, mapping in [('source', SOURCE), ('mode', MODE)]:
                value = item[key]
                item[key] = next((k for k, label in mapping.items() if value in (k, label)), '')
                require(item[key], f'问诊清单第 {n} 行的{HEAD[key]}无效。')
            if isinstance(item['row'], str) and re.fullmatch('[0-9]{1,2}', item['row']):
                item['row'] = int(item['row'])
            result['items'].append(item)
        return validate_list(result)
    finally:
        wb.close()


def from_xlsx(data: bytes):
    """No partial imports. Never expose internals or uploaded content in an API error."""
    try:
        return _read(data)
    except ChecklistError:
        raise
    except Exception:
        raise ChecklistError('无法读取 Excel 文件，请核对是否为完整的问迹清单模板。') from None
