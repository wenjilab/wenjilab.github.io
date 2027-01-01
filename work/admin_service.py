"""Wenji management plane. Only two systemd-provided Unix sockets are supported."""
import hashlib
import hmac
import http.cookies
import io
import json
import os
import re
import secrets
import socket
import sqlite3
import subprocess
import sys
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.request import urlopen
import jwt
from jwt.algorithms import RSAAlgorithm

DOMAIN = 'https://wenjilab.com'
OWNER = 'HF0520'
REPO = 'wenjilab/wenjilab.github.io'
REF = 'refs/heads/main'
PROVIDER = 'https://token.actions.githubusercontent.com'
COOKIE = '__Host-wenjiadmin'
ROOT = Path('/var/lib/wenjiadmin')
LIVE = Path('/srv/wenjilab/live/current/release.json')
STORE = ROOT/'teaching.sqlite3'
TTL = 8 * 3600
ACCOUNTS = {
    '10000': {'name': '管理员', 'role': 'super'},
    '10001': {'name': 'HF', 'role': 'editor'},
}
LOGIN_LIMIT = 5
LOGIN_WINDOW = 15 * 60
MAX = 2000000
CHECK = '/_wenji/release'
API = '/_wenji/admin/'
class Reject(Exception):
    def __init__(self, code=403, message='无法验证身份，请重新登录。'):
        self.code, self.message = code, message

def check(ok, code=403, message='无法验证身份，请重新登录。'):
    if not ok:
        raise Reject(code,message)

def identity(token, audience, admin=False):
    check(token.startswith('Bearer ') and 100 < len(token) < 15000)
    raw = token[7:]
    try:
        header = jwt.get_unverified_header(raw)
        check(header.get('alg') == 'RS256' and bool(header.get('kid')))
        # Only the fixed GitHub issuer may supply a verification key.
        with urlopen(PROVIDER + '/.well-known/jwks', timeout=8) as stream:
            keys = json.loads(stream.read(262144))['keys']
        key = next(k for k in keys if k.get('kid') == header['kid'] and k['kty']=='RSA')
        claims = jwt.decode(raw, RSAAlgorithm.from_jwk(json.dumps(key)), algorithms=['RS256'],
                            issuer=PROVIDER, audience=audience, leeway=8,
                            options={'require':['iat','exp','nbf','run_id','run_attempt','jti']})
        check(claims['iss']==PROVIDER and claims['aud']==audience and
              claims.get('repository')==REPO and claims.get('ref')==REF and
              claims.get('workflow_ref')==f'{REPO}/.github/workflows/pages.yml@{REF}' and
              claims.get('event_name') in ('push','workflow_dispatch') and
              abs(int(claims['iat'])-time.time())<=180 and
              int(claims['run_id'])>0 and int(claims['run_attempt'])>0)
        if admin:
            check(claims['event_name']=='workflow_dispatch' and claims.get('actor')==OWNER)
        return claims
    except (jwt.PyJWTError,ValueError,TypeError,KeyError,StopIteration):
        raise Reject()

def sync(token):
    c=identity(token,DOMAIN+CHECK)
    run,attempt=int(c['run_id']),int(c['run_attempt'])
    def matches(doc):
        return (isinstance(doc,dict) and doc.get('schema')==1 and isinstance(doc.get('source'),str)
                and re.fullmatch('[a-f0-9]{40}',doc['source']) and isinstance(doc.get('tag'),str) and doc['tag']
                and isinstance(doc.get('files'),dict) and 'index.html' in doc['files']
                and type(doc.get('run')) is int and doc['run']==run and type(doc.get('attempt')) is int
                and 0<doc['attempt']<=attempt) and (
            c['event_name']=='workflow_dispatch' or c.get('sha')==doc.get('source'))
    with urlopen('https://home.wenjilab.com/release.json?run='+str(run)+'&now='+str(time.time_ns()),timeout=12) as r:
        target=json.loads(r.read(262144))
    check(matches(target),409,'等待发布清单更新。')
    # Replay of a valid notification is idempotent. Never execute caller-supplied input.
    if not LIVE.is_file() or json.loads(LIVE.read_bytes())!=target:
        subprocess.run(['/usr/local/sbin/wenjilab-sync','sync'],timeout=120,check=True,stdin=subprocess.DEVNULL)
    check(json.loads(LIVE.read_bytes())==target,409,'两站版本仍不一致。')
    print('Verified Pages release',run,attempt,flush=True)
    return {'run':run}

def digest(s):
    return hashlib.sha256(s.encode('ascii')).hexdigest()

def derive(password,salt):
    # Login can verify a previously provisioned password. Web changes have a
    # separate minimum-length check and always require the owner's approval.
    check(isinstance(password,str) and 1<=len(password)<=128,400,'密码格式无效。')
    return hashlib.scrypt(password.encode(),salt=salt,n=2**17,r=8,p=1,
                          maxmem=192*1024**2,dklen=64)

def provision_verifier(uid,salt_bytes,verifier_bytes):
    """Offline installation only. Never accept verifier material over HTTP."""
    check(isinstance(uid,str) and uid in ACCOUNTS and
          isinstance(salt_bytes,bytes) and len(salt_bytes)==24 and
          isinstance(verifier_bytes,bytes) and len(verifier_bytes)==64,400,
          '账号或密码验证数据无效。')
    with closing(store()) as db, db:
        changed=db.execute('INSERT OR IGNORE INTO accounts VALUES(?,?,?)',
                           (uid,salt_bytes,verifier_bytes))
        check(changed.rowcount==1,409,'此账号已设置密码，不能重复初始化。')
        db.execute('DELETE FROM sessions WHERE uid=?',(uid,))
        db.execute('DELETE FROM login_failures WHERE uid=?',(uid,))

def store():
    db=sqlite3.connect(STORE,timeout=5)
    db.executescript('''
    CREATE TABLE IF NOT EXISTS accounts(uid TEXT PRIMARY KEY, salt BLOB NOT NULL,
      verifier BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, uid TEXT NOT NULL,
      expires INTEGER NOT NULL, state TEXT NOT NULL, code TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS login_failures(uid TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL, since INTEGER NOT NULL, blocked_until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lists(id TEXT,version TEXT,body TEXT,at INTEGER, archived INTEGER DEFAULT 0,
      PRIMARY KEY(id,version));
    CREATE INDEX IF NOT EXISTS lists_current ON lists(id,archived);
    ''')
    # Carry forward the original owner's password exactly once. Pre-upgrade
    # sessions have no account binding and cannot authorize any request.
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='login'").fetchone():
        with db:
            db.execute("""INSERT OR IGNORE INTO accounts(uid,salt,verifier)
                          SELECT '10000',salt,verifier FROM login WHERE id=1""")
            db.execute('DROP TABLE IF EXISTS access')
            db.execute('DROP TABLE login')
    return db

def unique(items):
    x=dict(items)
    if len(x)!=len(items):
        raise ValueError('重复的数据字段。')
    return x

def request_json(data):
    obj=json.loads(data.decode('utf-8'),object_pairs_hook=unique)
    if not isinstance(obj,dict):
        raise ValueError('需要 JSON 对象。')
    return obj

def cookie_value(headers,name=COOKIE):
    jar=http.cookies.SimpleCookie()
    jar.load(headers.get('Cookie',''))
    value=jar[name].value if name in jar else ''
    return value if re.fullmatch(r'[a-f0-9]{64}',value) else ''

def version(v):
    return tuple(map(int,v.split('.')))

def admin(path,h,raw):
    from admin_excel import validate_list, to_xlsx, from_xlsx
    import admin_metrics
    now=int(time.time())
    sid=digest(cookie_value(h))
    with closing(store()) as db, db:
        db.execute('DELETE FROM sessions WHERE expires<=?',(now,))
        def begin(uid,state,ttl,code=None):
            key=secrets.token_hex(32)
            db.execute('DELETE FROM sessions WHERE id=?',(sid,))
            db.execute('INSERT INTO sessions VALUES(?,?,?,?,?)',(digest(key),uid,now+ttl,state,code))
            return f'{COOKIE}={key}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age={ttl}'
        if path=='receipts':
            from admin_cms import verify_receipts
            return verify_receipts(db,request_json(raw)),None
        if path=='approve':
            code=request_json(raw).get('challenge')
            check(isinstance(code,str) and re.fullmatch('[a-f0-9]{32}',code))
            identity(h.get('Authorization',''),DOMAIN+API+'approve/'+code,True)
            changed=db.execute("UPDATE sessions SET state='approved',code=NULL WHERE code=? AND state='pending' AND expires>?",(code,int(time.time())))
            check(changed.rowcount==1,409,'验证已失效。')
            return {'approved':True},None
        check(h.get('Origin')==DOMAIN and h.get('X-Wenji')=='admin-v1')
        check(h.get('Content-Type','').split(';')[0]==('application/octet-stream' if path=='excel-in' else 'application/json'),415)
        if path.startswith('metrics/'):
            check(len(raw)<=1024,413)
        if path.startswith('members/'):
            check(len(raw)<=2048,413)
        if path.startswith('ai/interview/'):
            check(len(raw)<=256*1024,413,'问诊数据过大，请分开提交。')
        data={} if path=='excel-in' else request_json(raw)
        if h.get('X-Wenji-Batch') is not None:
            check(path in ('ai/status','ai/run','ai/result'),403)
            from admin_ai import batch_request
            return batch_request(db,h.get('X-Wenji-Batch'),path[3:],data),None
        entry=db.execute('SELECT state,uid FROM sessions WHERE id=?',(sid,)).fetchone()
        state,uid=entry if entry else ('','')
        if path.startswith('ai/interview/'):
            # This restricted facade never grants access to management,
            # model configuration, chart matching or other sessions' jobs.
            from admin_ai import interview
            return interview(db,h,state,uid,sid,path[len('ai/interview/'):],data)
        # Member sessions share a cookie slot, never a role or credential
        # table with the two fixed administrators. Password and GitHub admin
        # authentication use their original controls and audit log.
        member_login=False
        if path.startswith('members/'):
            import admin_members
            admin_id=admin_members.administrator(data.get('uid')) if path=='members/login' else None
            if admin_id:
                member_login=True
                path='login'
                data['uid']=admin_id
            else:
                return admin_members.dispatch(db,h,now,begin,path[8:],data,uid,state)
        if path=='metrics/ingest':
            logged=uid if state in ('active','verified') and uid in ACCOUNTS else ''
            if state=='member' and re.fullmatch(r'[1-9][0-9]{4,17}',uid) and int(uid)>=10200:
                logged=uid
            return admin_metrics.ingest(db,h,data,logged,state=='verified'),None
        def profile(verified=False,password=True):
            return dict(active=True,verified=verified,password=password,uid=uid,
                        initial=False,setup=False,**ACCOUNTS[uid])
        guest=dict(active=False,verified=False,password=True,initial=False,setup=False)
        if path=='status':
            if uid not in ACCOUNTS or state not in ('active','verified','approved'):
                return guest,None
            has_password=db.execute('SELECT 1 FROM accounts WHERE uid=?',(uid,)).fetchone() is not None
            if state=='approved':
                admin_metrics.login(db,h,uid,'github')
                return profile(True,has_password),begin(uid,'verified',TTL)
            return profile(state=='verified',has_password),None
        if path=='challenge':
            uid=data.get('uid')
            check(isinstance(uid,str) and uid in ACCOUNTS,400,'请填写有效的管理账号。')
            code=secrets.token_hex(16)
            return {'challenge':code,'uid':uid},begin(uid,'pending',600,code)
        if path=='login':
            uid=data.get('uid')
            password=data.get('password')
            failed='登录失败，请核对账号和密码。'
            limited='该账号连续登录失败，请在 15 分钟后重试，或通过 GitHub 验证。'
            check(isinstance(uid,str) and uid in ACCOUNTS,401,failed)
            attempts,since,blocked=db.execute(
                'SELECT attempts,since,blocked_until FROM login_failures WHERE uid=?',
                (uid,)).fetchone() or (0,now,0)
            check(blocked<=now,429,limited)
            if now-since>=LOGIN_WINDOW:
                attempts,since=0,now
            user=db.execute('SELECT salt,verifier FROM accounts WHERE uid=?',(uid,)).fetchone()
            if not (isinstance(password,str) and 1<=len(password)<=128 and
                    not re.search(r'[\ud800-\udfff]',password) and user and
                    hmac.compare_digest(derive(password,user[0]),user[1])):
                attempts+=1
                blocked=now+LOGIN_WINDOW if attempts>=LOGIN_LIMIT else 0
                db.execute('INSERT OR REPLACE INTO login_failures VALUES(?,?,?,?)',
                           (uid,attempts,since,blocked))
                # Reject raises an exception. Preserve failed attempts across
                # requests, IP changes and service restarts.
                db.commit()
                raise Reject(429,limited) if blocked else Reject(401,failed)
            db.execute('DELETE FROM login_failures WHERE uid=?',(uid,))
            admin_metrics.login(db,h,uid,'password')
            if member_login:
                return admin_members.profile(db,now,uid,'active'),begin(uid,'active',TTL)
            return profile(),begin(uid,'active',TTL)
        if path=='logout':
            db.execute('DELETE FROM sessions WHERE id=?',(sid,))
            return guest,f'{COOKIE}=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'
        check(state in ('active','verified') and uid in ACCOUNTS,401)
        user_role=ACCOUNTS[uid]['role']
        if path=='metrics/report':
            return admin_metrics.report(db,uid,user_role,state=='verified',data),None
        if path=='password':
            check(state=='verified' and set(data)=={'password'})
            password=data['password']
            check(isinstance(password,str) and 12<=len(password)<=128 and
                  password.strip() and not re.search(r'[\ud800-\udfff]',password),
                  400,'管理密码须为 12 至 128 个字符。')
            salt=secrets.token_bytes(24)
            verifier=derive(password,salt)
            db.execute('INSERT OR REPLACE INTO accounts VALUES(?,?,?)',(uid,salt,verifier))
            db.execute('DELETE FROM sessions WHERE uid=?',(uid,))
            db.execute('DELETE FROM login_failures WHERE uid=?',(uid,))
            return profile(),begin(uid,'active',TTL)
        if path.startswith('ai/'):
            from admin_ai import handle
            return handle(db,uid,user_role,state=='verified',sid,path[3:],data),None
        if path.startswith('cms/'):
            from admin_cms import handle
            return handle(db,uid,user_role,path[4:],data),None
        if path=='read':
            return [json.loads(row[0]) for row in db.execute('SELECT body FROM lists WHERE archived=0 ORDER BY at DESC,id')],None
        if path=='history':
            return [{'id':i,'version':v,'at':a,'archived':bool(t),'name':json.loads(b)['name']} for i,v,a,t,b in db.execute('SELECT id,version,at,archived,body FROM lists ORDER BY rowid DESC LIMIT 500')],None
        if path=='get':
            record=db.execute('SELECT body FROM lists WHERE id=? AND version=?',(str(data.get('id')),str(data.get('version')))).fetchone()
            check(record,404,'没有找到对应版本。')
            return json.loads(record[0]),None
        if path=='save':
            value=validate_list(data)
            i,v=value['id'],value['version']
            old=[version(r[0]) for r in db.execute('SELECT version FROM lists WHERE id=?',(i,))]
            check(not old or version(v)>max(old),409,'该版本已存在，请刷新后使用更高的版本号。')
            db.execute('UPDATE lists SET archived=1 WHERE id=?',(i,))
            db.execute('INSERT INTO lists(id,version,body,at) VALUES(?,?,?,?)',(i,v,json.dumps(value,ensure_ascii=False),now))
            return value,None
        if path=='remove':
            check(user_role=='super',403,'只有超级管理员可以归档清单。')
            change=db.execute('UPDATE lists SET archived=1 WHERE id=? AND version=? AND archived=0',(str(data.get('id')),str(data.get('version'))))
            check(change.rowcount==1,409,'该清单已更新或归档，请刷新。')
            return {'archived':True},None
        if path=='excel-out':
            return to_xlsx(validate_list(data)),None
        if path=='excel-in':
            return validate_list(from_xlsx(raw)),None
        raise Reject(404,'未找到操作。')

class Handler(BaseHTTPRequestHandler):
    def address_string(self):return 'local'
    def log_message(self,*args):pass
    def reply(self,code,out,cookie=None):
        binary=isinstance(out,bytes)
        body=out if binary else json.dumps(out,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Cache-Control','private, no-store')
        self.send_header('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' if binary else 'application/json;charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('X-Content-Type-Options','nosniff')
        if cookie:
            for line in (cookie if isinstance(cookie,tuple) else (cookie,)):
                self.send_header('Set-Cookie',line)
        self.end_headers()
        self.wfile.write(body)
    def do_POST(self):
        try:
            check(self.headers.get('Host')=='wenjilab.com')
            n=int(self.headers.get('Content-Length','0'))
            check(0<=n<=MAX and 'Transfer-Encoding' not in self.headers,413,'文件超过 2 MB。')
            if self.server=='sync':
                check(self.path==CHECK and n==0,404)
                result,cookie=sync(self.headers.get('Authorization','')),None
            else:
                check(self.path.startswith(API) and 0<n,404)
                if self.path.startswith(API+'metrics/'):
                    check(n<=1024,413)
                if self.path.startswith(API+'members/'):
                    check(n<=2048,413)
                if self.path.startswith(API+'ai/interview/'):
                    check(n<=256*1024,413,'问诊数据过大，请分开提交。')
                result,cookie=admin(self.path[len(API):],self.headers,self.rfile.read(n))
            self.reply(200,result,cookie)
        except Reject as e:self.reply(e.code,{'error':e.message})
        except (ValueError,UnicodeError,RecursionError) as e:self.reply(400,{'error':str(e)[:180] if type(e) is ValueError or type(e).__name__=="ChecklistError" else '无效的数据格式。'})
        except Exception as e:
            print('Request failed',type(e).__name__,flush=True)
            self.reply(503,{'error':'服务暂时不可用，请稍后重试。'})

def run(mode):
    assert mode in ('admin','sync') and os.environ.get('LISTEN_FDS')=='1'
    os.umask(0o077)
    sock=socket.socket(fileno=3)
    sock.settimeout(90)
    while True:
        pilot=sys.modules.get('admin_ai') if mode=='admin' else None
        if pilot:pilot.expire()
        try:conn,_=sock.accept()
        except socket.timeout:
            if pilot and pilot.expire():continue
            return
        with conn:
            conn.settimeout(15)
            try:Handler(conn,('local',0),mode)
            except OSError:pass

if __name__=='__main__':
    # A service started by filename must share its Reject class with admin_cms.
    sys.modules['admin_service']=sys.modules[__name__]
    run(sys.argv[1])

