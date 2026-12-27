"""The pre-CMS teaching bank is immutable. Authenticate every subsequent case
by a server-issued receipt before publication, without sending patient data."""
import json
import hashlib
from pathlib import Path
from urllib.request import Request, urlopen

def verify():
    root=Path(__file__).resolve().parent
    originals=json.loads((root/'original_cases.json').read_text())
    cases=root.parent/'cases'
    for name,sha in originals.items():
        if hashlib.sha256((cases/name).read_bytes()).hexdigest()!=sha:
            raise ValueError('请保留原始病例，另存带署名的修订版本。')
    pairs=[]
    for path in sorted(cases.glob('*.json')):
        if path.name in originals:continue
        items=json.loads(path.read_text(encoding='utf-8-sig'))
        for case in (items if isinstance(items,list) else [items]):
            if not case.get('receipt') or not case.get('publisher'):
                raise ValueError(path.name+' 缺少发布署名，请从管理端下载署名版。')
            body=json.dumps(case,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False)
            pairs.append([case['receipt'],hashlib.sha256(body.encode()).hexdigest()])
    for i in range(0,len(pairs),500):
        url='https://wenjilab.com/_wenji/admin/receipts'
        request=Request(url,data=json.dumps({'pairs':pairs[i:i+500]}).encode(),
                        headers={'Content-Type':'application/json'})
        with urlopen(request,timeout=15) as response:
            if response.url!=url or json.load(response).get('valid') is not True:
                raise ValueError('病例署名不匹配，请重新下载署名文件。')
    print('Verified case credits:',len(originals),'original files and',len(pairs),'signed cases')
if __name__=='__main__':verify()
