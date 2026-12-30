"""Build both a static, read-only catalog site and a single local snapshot."""
import hashlib
import base64
from urllib.parse import quote
import json
from pathlib import Path
import re
import subprocess

BASE = Path(__file__).resolve().parent
WORK = BASE / 'work'
OUT = BASE / 'dist'
MODULES = ('model', 'list_contract', 'contract', 'ingest', 'search', 'engine', 'profile', 'encounter', 'practice', 'clinical_rules', 'clinical_general', 'clinical_med', 'clinical_surg', 'analysis', 'core', 'scan', 'specialties',
           'charts', 'editor', 'screen', 'flow', 'feedback', 'interact', 'library', 'local', 'recent', 'welcome', 'teaching', 'routes', 'versions', 'match', 'chart_import', 'paper', 'lists', 'ai_evidence', 'hybrid', 'ai_admin', 'groups', 'admin', 'metrics', 'scenario', 'members', 'actions')
def read(name):
    return (WORK / name).read_text(encoding='utf-8')

def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')).replace(
        '<',r'\u003c').replace('\u2028',r'\u2028').replace('\u2029',r'\u2029')

def unique_keys(pairs):
    result = {}
    for key,value in pairs:
        if key in result:
            raise ValueError('重复 JSON 字段 '+key)
        result[key] = value
    return result

def read_cases(folder):
    choices = {}
    seen = set()
    all_rows = []
    for path in sorted(folder.iterdir()):
        if path.name in {'.gitkeep','.DS_Store'}: continue
        if path.is_symlink() or not path.is_file() or not path.name.endswith('.json'):
            raise ValueError(f'{path.name}: cases 目录只允许标准病例 JSON')
        if path.stat().st_size>2_000_000:
            raise ValueError(f'{path.name}: 病例文件过大')
        payload=json.loads(path.read_text(encoding='utf-8-sig'),object_pairs_hook=unique_keys)
        bundle=path.name.endswith('.bundle.json')
        if bundle:
            if not re.fullmatch(r'[a-z0-9][a-z0-9-]*\.bundle\.json',path.name):
                raise ValueError(f'{path.name}: 病例包名只允许小写字母、数字和连字符')
            if not isinstance(payload,list) or not payload:
                raise ValueError(f'{path.name}: 病例包须为非空 JSON 数组')
        for obj in (payload if bundle else [payload]):
            if not isinstance(obj,dict) or obj.get('schema')!='aisp-case/1':
                raise ValueError(f'{path.name}: 请勿上传个人方案或问诊记录')
            key,version=obj.get('id'),obj.get('version')
            if not isinstance(key,str) or not isinstance(version,str) or not re.fullmatch('[a-z][a-z0-9_-]{0,62}',key) or not re.fullmatch(r'[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}',version):
                raise ValueError(f'{path.name}: 病例编号或版本无效')
            if not bundle and path.name!=f'{key}--{version}.json':
                raise ValueError(f'{path.name}: 文件名必须为 {key}--{version}.json')
            ver=tuple(map(int,version.split('.')))
            if (key,ver) in seen: raise ValueError(f'{key}: 重复版本')
            seen.add((key,ver))
            if key in choices and choices[key][1].get('kind')!=obj.get('kind'):
                raise ValueError(f'{key}: 同一病例不能改用不同的清单类型')
            if key not in choices or ver>choices[key][0]:
                choices[key]=(ver,obj)
            all_rows.append(obj)
    if not all_rows: raise ValueError('病例库为空。')
    # One contract for browser imports, CI and local builds. JSON is data only.
    script="const LIBRARY_SEED={cases:[all[0]]};\n"+read('model.js')+'\n'+read('list_contract.js')+'\n'+read('contract.js')+"""
for (const row of all) {
 try{validateCase(row)}catch(e){console.error(caseFileName(row)+' '+e.message);fail()}
}
"""
    # Use stdin to avoid Windows command line length limits.
    verify_call="const fs=require('fs'),vm=require('vm'),s=JSON.parse(fs.readFileSync(0,'utf8'));vm.runInNewContext(s.check,{all:s.rows,URL,console,fail:()=>{process.exitCode=1}})"
    subprocess.run(['node','-e',verify_call],input=encode(dict(check=script,rows=all_rows)).encode(),check=True)
    active=[i[1] for i in choices.values() if not i[1].get('retired')]
    if not active: raise ValueError('无法将整个病例库下架。')
    return sorted(active,key=lambda v:(v['sort'],v['id']))

def brand_image(mark,compact=False):
    # Compose one image link, reusing the same symbol as the welcome page.
    icon=mark.replace('<svg ', '<svg width="44" height="44" y="1" ',1)
    wordmark=('<text x="53" y="34" font-size="31" font-weight="700" fill="#133957">问迹</text>' if compact else
        '<text x="55" y="23" font-size="23" font-weight="700" letter-spacing="1.4" fill="#133957">问迹</text>'
        '<text x="112" y="21" font-family="Arial,sans-serif" font-size="12" letter-spacing="1.1" font-weight="700" fill="#325975">WENJI</text>'
        '<text x="56" y="42" font-size="12" letter-spacing=".6" fill="#495f73">护理问诊教学与评价</text>')
    svg=(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {117 if compact else 173} 46" '
         f'font-family="PingFang SC,Microsoft YaHei,Noto Sans CJK SC,sans-serif">{icon}{wordmark}</svg>')
    return encode('data:image/svg+xml;base64,'+base64.b64encode(svg.encode()).decode('ascii'))

def build():
    rows=read_cases(BASE/'cases')
    rev=hashlib.sha256(encode(rows).encode()).hexdigest()[:16]
    seed={'schema':'aisp-library/1','revision':rev,'cases':rows}
    marker={'schema':'aisp-index/1','revision':rev,'count':len(rows)}
    pages=read('pages.js')+'\n'
    view_call="const src=require('fs').readFileSync(0,'utf8');process.stdout.write(JSON.stringify(require('vm').runInNewContext(src+'[...pageViews().keys()]')))"
    slugs=json.loads(subprocess.run(['node','-e',view_call],input=pages.encode(),stdout=subprocess.PIPE,check=True).stdout)
    if '' not in slugs or any(s and not re.fullmatch(r'[a-z]+(?:/[a-z]+)*',s) for s in slugs):
        raise ValueError('网页路径无效')
    paths={Path(s)/'index.html' for s in slugs}
    script='\n'.join(read(n+'.js') for n in MODULES)
    # The reviewed teaching material belongs to the application. Do not
    # change the original signed patient files or any archived case.
    encounters=json.loads(read('encounters.json'), object_pairs_hook=unique_keys)
    for key, story in encounters.items():
        if not isinstance(story.get('vitals'),list) or len(story['vitals'])!=6 or not all(
                isinstance(story.get(k),str) and story[k].strip()
                for k in ('version','dx','time','onset','impact','history','observe','exam','concern','priority','check','url')):
            raise ValueError(f'{key} 教学资料不完整')
    script=script.replace('/*ENCOUNTER_DATA*/',encode(encounters))
    mark=read('mark.svg').strip()
    script=script.replace('/*WELCOME_ART*/',encode(read('welcome.svg'))).replace('/*BRAND_MARK*/',encode(mark))
    script=script.replace('/*BRAND_IMAGE*/',brand_image(mark)).replace('/*BRAND_COMPACT*/',brand_image(mark,True))
    styles='\n'.join(read(n+'.css') for n in ('style','unified','medical','library','local','welcome','profile','academy','reading','authoring','outcomes','classroom','clinical','versions','workspace','chart_import','paper','eval_polish','checklist_polish','admin','lists','hybrid','metrics','groups','scenario','members'))
    # Inline the site illustration for both offline use and the no-external-requests policy.
    campus=base64.b64encode((WORK/'campus.webp').read_bytes()).decode('ascii')
    styles=':root{--campus:url("data:image/webp;base64,'+campus+'")}\n'+styles
    page=read('ui.html').replace('/*CSS*/',styles).replace('/*MARK_URI*/',quote(mark))
    offline=page.replace('/*JS*/',pages+'const getPublished=null;\nconst LIBRARY_SEED='+encode(seed)+';\n'+script)
    # One shared, inline SVG. Normalize its two stroke lengths for the entrance.
    intro=read('intro.html').replace('/*INTRO_MARK*/',mark.replace('<path ', '<path pathLength="1" '))
    web=page.replace('</style>',read('intro.css')+'</style>').replace('<body>', '<body class="is-opening">'+intro)
    # Start the intro before the rest of the document arrives. Use the exact
    # public release snapshot for first paint; check the live marker in parallel.
    boot=pages+read('online.js')+'\n</script>'
    snapshot='<script type="application/json" id="releaseCatalog">'+encode(seed)+'</script>'
    app="<script>\n'use strict';\nfunction startWorkspace(LIBRARY_SEED,fromRelease){\n"+script
    app+='\nif(fromRelease)checkCatalog();\n}\nstartCatalog();'
    online=web.replace("connect-src 'none'","connect-src 'self'").replace('/*JS*/',boot+snapshot+app)
    for html,count in ((online,3),(offline,1)):
        assert html.lower().count('</script>')==count and 'legacyReport' not in html
    # Only the publication files are allowed in dist. Never publish an unrelated local directory.
    data=OUT/'data'
    folders={Path('data')} | {folder for path in paths for folder in path.parents}
    for f in OUT.rglob('*'):
        rel=f.relative_to(OUT)
        if f.is_symlink() or not (rel in folders if f.is_dir() else rel in paths or rel==Path('.nojekyll') or f.parent==data):
            raise ValueError('发现额外发布文件 '+str(rel))
    data.mkdir(exist_ok=True,parents=True)
    for f in data.iterdir():
        if not re.fullmatch(r'(index|catalog\.[0-9a-f]{16})\.json',f.name):raise ValueError('额外文件 '+f.name)
        if f.name.startswith('catalog.') and f.name!='catalog.'+rev+'.json': f.unlink()
    (data/('catalog.'+rev+'.json')).write_bytes(encode(seed).encode())
    (data/'index.json').write_bytes(encode(marker).encode())
    # Real directory indexes let Pages serve every route without a 404 fallback.
    content=online.encode()
    for path in sorted(paths):
        (OUT/path).parent.mkdir(exist_ok=True,parents=True)
        (OUT/path).write_bytes(content)
    (OUT/'.nojekyll').write_bytes(b'')
    (BASE/'offline.html').write_bytes(offline.encode())
    print('catalog:',rev,len(rows),'cases,',len({r['dept'] for r in rows}),'departments')
if __name__=='__main__':
    build()
