"""Private, append-only teaching drafts. This module has no Git credentials.
Only the operator can move a downloaded teaching case into the public repository.
"""
import hashlib
import json
from pathlib import Path
import re
import secrets
import subprocess
import time

import admin_service as app
from admin_service import check, Reject, version

HERE=Path(__file__).resolve().parent
TABLES=(
    """CREATE TABLE IF NOT EXISTS changes(
        seq INTEGER PRIMARY KEY, id TEXT NOT NULL, v TEXT NOT NULL, action TEXT NOT NULL,
        by_uid TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL,
        receipt TEXT UNIQUE, checksum TEXT, base TEXT)""",
    "CREATE INDEX IF NOT EXISTS by_case ON changes(id,seq)",
    "CREATE INDEX IF NOT EXISTS by_operation ON changes(action,seq)"
)

def prepare(db):
    for stmt in TABLES:
        db.execute(stmt)

def encode(item):
    return json.dumps(item,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False)

def checksum(item):
    return hashlib.sha256(encode(item).encode()).hexdigest()

def verify_receipts(db,data):
    # No case material, user details or draft identifiers are returned by this endpoint.
    pairs=data.get('pairs')
    check(isinstance(pairs,list) and 0<len(pairs)<=500 and all(
        isinstance(p,list) and len(p)==2 and all(isinstance(x,str) and re.fullmatch('[a-f0-9]{64}',x) for x in p)
        for p in pairs),400,'署名校验格式错误。')
    prepare(db)
    return {'valid':all(db.execute('SELECT 1 FROM changes WHERE receipt=? AND checksum=? AND action="issue"',p).fetchone() for p in pairs)}

def read_public(directory,filename):
    try:
        return json.loads((directory/filename).read_bytes())
    except PermissionError:
        # Do not expand filesystem access to the web root.
        import http.client, socket
        class LocalHTTPS(http.client.HTTPSConnection):
            def connect(self):
                raw=socket.create_connection(('127.0.0.1',443),timeout=4)
                self.sock=self._context.wrap_socket(raw,server_hostname=self.host)
        client=LocalHTTPS("wenjilab.com",timeout=4)
        try:
            client.request("GET","/data/"+filename)
            resp=client.getresponse()
            check(resp.status==200,503,'共享目录暂不可用。')
            return json.loads(resp.read(20_000_000))
        finally:client.close()

def public():
    directory=app.LIVE.parent/'data'
    pointer=read_public(directory,'index.json')['revision']
    check(isinstance(pointer,str) and re.fullmatch('[0-9a-f]{16}',pointer),503,'共享目录不可用。')
    doc=read_public(directory,'catalog.'+pointer+'.json')
    check(doc['revision']==pointer,503,'共享目录正在更新。')
    return {x['id']:x for x in doc['cases']}

def validate(rows):
    check(isinstance(rows,list) and 0<len(rows)<=200 and all(isinstance(r,dict) for r in rows),400,'请选择 1 至 200 份病例。')
    check(all('publisher' not in r and 'receipt' not in r for r in rows),400,'发布者只能由服务器填写。')
    raw=encode(rows).encode()
    check(len(raw)<=1900000,413,'批次过大，请分批操作。')
    test=subprocess.run(['node','--max-old-space-size=192',str(HERE/'admin_check.js')],
        input=raw,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=8)
    check(test.returncode==0,400,'病例格式未通过检查。'+test.stderr.decode('utf8','replace')[:150])

def add(db,row,op,uid,base='',receipt=None):
    return db.execute('INSERT INTO changes(id,v,action,by_uid,at,body,receipt,checksum,base) VALUES(?,?,?,?,?,?,?,?,?)',
        (row['id'],row['version'],op,uid,int(time.time()),encode(row),receipt,checksum(row),base)).lastrowid

def view(db,seq):
    check(type(seq) is int and 0<seq<2**63,400,'请选择有效版本。')
    r=db.execute('SELECT body,seq,by_uid,at,action,base FROM changes WHERE seq=?',(seq,)).fetchone()
    check(r,404,'找不到这个版本。')
    return dict(item=json.loads(r[0]),seq=r[1],uid=r[2],at=r[3],action=r[4],base=r[5])

def latest(db,key):
    return db.execute("SELECT COALESCE(MAX(seq),0) FROM changes WHERE id=? AND action='draft'",(key,)).fetchone()[0]

def drafts(db,live):
    out=[]
    for seq,key,v in db.execute("SELECT MAX(seq),id,v FROM changes WHERE action='draft' GROUP BY id ORDER BY 1 DESC"):
        current=live.get(key)
        if not current or version(current['version'])<version(v):
            item=view(db,seq)
            issued=db.execute("SELECT seq,body FROM changes WHERE id=? AND action='issue' AND seq>? ORDER BY seq DESC LIMIT 1",(key,seq)).fetchone()
            if issued:
                stamped=json.loads(issued[1])
                item['exported']=item['item']=={k:v for k,v in stamped.items() if k not in ('receipt','publisher')}
                if not current and stamped.get('retired'):continue
            out.append(item)
    return out

def handle(db,uid,role,action,data):
    prepare(db)
    check(data.get('actor')==uid,409,'登录账号已变化，请刷新管理页。')
    if action=='version':
        return view(db,data.get('seq'))
    if action=='history':
        out=[]
        for seq,key,v,op,author,at,b in db.execute('SELECT seq,id,v,action,by_uid,at,body FROM changes ORDER BY seq DESC LIMIT 500'):
            row=json.loads(b)
            out.append(dict(seq=seq,id=key,version=v,action=op,uid=author,at=at,dx=row['dx'],
                receipt=row.get('receipt'),retired=bool(row.get('retired')),
                lists=[dict(id=l['id'],name=l['name'],version=l['version']) for l in row.get('config',{}).get('lists',[])]))
        return out
    live=public()
    if action=='drafts':return drafts(db,live)
    if action=='rollback':
        check(role=='super',403,'仅超级管理员可以还原病例。')
        old=view(db,data.get('from'))['item']
        rows=data.get('batch')
        check(isinstance(rows,list) and len(rows)==1 and isinstance(rows[0],dict)
              and isinstance(rows[0].get('item'),dict),400,'每次仅允许还原一个病例。')
        strip=lambda x:{k:v for k,v in x.items() if k not in ('publisher','receipt','version','change','retired')}
        check(strip(rows[0]['item'])==strip(old) and not old.get('retired'),400,'请从历史版本重新打开。')
        action='save'
    check(action in ('save','issue'),404,'未找到操作。')
    batch=data.get('batch')
    check(isinstance(batch,list) and all(isinstance(v,dict) for v in batch),400,'需要标准病例。')
    rows=[v.get('item') for v in batch]
    validate(rows)
    out=[]
    for req,row in zip(batch,rows):
        key=row['id']
        existing=live.get(key)
        ver=existing['version'] if existing else ''
        check(ver==req.get('base'),409,'线上病例已变更，请重新打开最新版。')
        check(not existing or (version(row['version'])>version(ver) and row['kind']==existing['kind']),409,'版本须高于当前版本，且清单类型保持一致。')
        check(not row.get('retired') or (role=='super' and existing and key!='copd'),403,'只有超级管理员可下架现有病例。')
        last=latest(db,key)
        expected=req.get('seq')
        check(type(expected) is int and expected>=0,400,'请指定草稿修订号。')
        if last and not expected:
            prev=view(db,last)['item']
            if existing and version(prev['version'])<=version(ver):last=0
        check(last==expected,409,'已有其他草稿或新修订，请从云端草稿重新打开。')
        if existing and not db.execute("SELECT 1 FROM changes WHERE id=? AND v=? AND action='base'",(key,ver)).fetchone():
            add(db,existing,'base',existing.get('publisher','10000'))
        if action=='save':
            out.append(view(db,add(db,row,'draft',uid,ver)))
        else:
            check(data.get('reviewed') is True,400,'请先完成发布核对。')
            receipt=secrets.token_hex(32)
            signed=dict(row,publisher=uid,receipt=receipt)
            add(db,signed,'issue',uid,ver,receipt)
            out.append(signed)
    return out
