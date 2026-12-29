"""Upgrade an existing Wenji teaching service with both accounts configured.

Offline: build with "python3 work/admin_upgrade.py pack /tmp/wenji.pyz" in the
reviewed source tree. Transfer only that file. Verify its full SHA-256 before
running "sudo /usr/bin/python3 -I -B /root/wenji.pyz upgrade-bundle SERVICE_DIGEST".
Never execute an unverified helper or archive. The reviewed-commit upgrade path
also remains available. Use 'upgrade-current COMMIT_SHA SERVICE_DIGEST' on the
existing production host. It requires the previously approved proxy and cleanup
configuration and does not modify either. No path provisions users or enables
paid models. Keep the existing state directory, including member.key, in place.
"""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
from urllib.request import HTTPRedirectHandler, build_opener
import zipfile

FILES = ('admin_service.py', 'admin_members.py', 'admin_ai.py', 'admin_metrics.py', 'admin_excel.py', 'admin_cms.py', 'admin_master.json',
         'admin_check.js', 'contract.js', 'model.js', 'list_contract.js')
APP = Path('/opt/wenjiadmin')
STATE = Path('/var/lib/wenjiadmin')
DATABASE = STATE / 'teaching.sqlite3'
BACKUPS = Path('/var/backups/wenjiadmin')
SOCKET = 'wenjilab-admin.socket'
SERVICE = 'wenjilab-admin.service'
DEFAULT_LIVE = '/srv/wenjilab/live/current/release.json'
USER = 'wenjiadmin'
INCLUDE = Path('/etc/nginx/snippets/wenji-management.conf')
CRON = Path('/etc/cron.d/wenji-metrics')
PRUNE = ['/usr/bin/python3', '-E', '-s', '-B', str(APP/'admin_metrics.py'), 'prune']
SCHEDULE = ('17 * * * * ' + USER + ' ' + ' '.join(PRUNE) + '\n').encode()

RUN_AS_ADMIN = ['runuser', '-u', USER, '--']
PYTHON = ['/usr/bin/python3', '-E', '-s', '-B', '-c']


def need(ok, message):
    if not ok:
        raise RuntimeError(message)


def capture(*args, **kwargs):
    return subprocess.check_output(args, text=True, **kwargs).strip()


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def digest(files):
    need(set(files) == set(FILES), 'Incorrect service file list')
    manifest = ''.join(hashlib.sha256(files[name]).hexdigest() + '  ' + name + '\n'
                       for name in sorted(FILES))
    return hashlib.sha256(manifest.encode('ascii')).hexdigest()


def source_files(ref, expected):
    need(re.fullmatch('[a-f0-9]{40}', ref) and re.fullmatch('[a-f0-9]{64}', expected),
         'Require full commit and reviewed digest')
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None
    def source(name):
        url = 'https://raw.githubusercontent.com/wenjilab/wenjilab.github.io/' + ref + '/work/' + name
        with build_opener(NoRedirect).open(url, timeout=25) as response:
            data = response.read(2_000_001)
        need(0 < len(data) <= 2_000_000, 'Unexpected size of ' + name)
        return name, data
    with ThreadPoolExecutor(max_workers=4) as pool:
        files = dict(pool.map(source, FILES))
    need(digest(files) == expected, 'Downloaded service files do not match reviewed digest')
    return files


def pack(path):
    helper = Path(__file__).resolve()
    files = {name:(helper.parent/name).read_bytes() for name in FILES}
    need(path.suffix=='.pyz', 'Use a new .pyz path')
    with zipfile.ZipFile(path, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as bundle:
        for name,blob in [('__main__.py',helper.read_bytes()),*files.items()]:
            info=zipfile.ZipInfo(name)
            info.compress_type=zipfile.ZIP_DEFLATED
            bundle.writestr(info,blob,compresslevel=9)
    print('Archive',hashlib.sha256(path.read_bytes()).hexdigest())
    print('Service',digest(files))


def bundle_files(path,expected):
    with zipfile.ZipFile(path) as bundle:
        need(sorted(bundle.namelist())==sorted(('__main__.py',*FILES)),'Unexpected archive entries')
        need(all(0<item.file_size<=2_000_000 for item in bundle.infolist()),
             'Unexpected archive file size')
        files={name:bundle.read(name) for name in FILES}
    need(digest(files)==expected,'Service does not match reviewed digest')
    return files


def with_client_ip(original):
    """Edit only the management proxy locations. Leave the release socket intact."""
    text=original.decode('utf-8')
    sections=re.split(r'(?m)(?=^[ \t]*location[ \t]+)',text)
    header=re.compile(r'(?im)^[ \t]*proxy_set_header[ \t]+X-Real-IP[ \t]+[^;\n]+;[ \t]*(?:#[^\n]*)?\n')
    proxy=re.compile(r'(?m)^([ \t]*)proxy_pass[ \t]+http://unix:/run/wenjilab-admin\.sock:;[ \t]*$')
    generic=0
    for idx,section in enumerate(sections):
        first=section.partition('\n')[0]
        if not re.fullmatch(r'[ \t]*location\s+(?:=|\^~)\s+/_wenji/admin/[a-zA-Z0-9_/-]*\s*\{\s*',first):
            need(not proxy.search(section),'Unexpected management proxy location')
            continue
        generic+=int('/_wenji/admin/' in first.split())
        need(len(proxy.findall(section))==1,'Expected one management socket per location')
        section=header.sub('',section)
        sections[idx]=proxy.sub(lambda m:m[1]+'proxy_set_header X-Real-IP $remote_addr;\n'+m[0],section)
    need(generic==1,'Cannot locate the management proxy')
    return ''.join(sections).encode()


def ensure_node():
    version = capture(*RUN_AS_ADMIN,'/usr/bin/node','--version')
    need(re.fullmatch(r'v\d+\.\d+\.\d+',version) and int(version.split('.')[0][1:]) >= 18,
         'Require Node.js 18 or newer at /usr/bin/node')
    print('Node.js',version,flush=True)


def preflight():
    need(os.geteuid()==0,'Run on the existing Ubuntu host as root')
    account = pwd.getpwnam(USER)
    need(account.pw_dir==str(STATE) and account.pw_shell=='/usr/sbin/nologin',
         'Unexpected service account')
    for folder,uid in [(APP,0),(STATE,account.pw_uid),(BACKUPS,0)]:
        need(folder.is_dir() and not folder.is_symlink() and folder.stat().st_uid==uid
             and not (folder.stat().st_mode & 0o022),'Unexpected path or ownership: '+str(folder))
    for name in FILES:
        target=APP/name
        need(not target.is_symlink() and (not target.exists() or
             target.is_file() and target.stat().st_uid==0), 'Unexpected target '+name)
    need(DATABASE.is_file() and not DATABASE.is_symlink()
         and DATABASE.stat().st_uid==account.pw_uid, 'Check existing database')
    need(capture('systemctl','is-active',SOCKET)=='active'
         and capture('systemctl','is-active','wenjilab-notify.socket')=='active',
         'Existing service sockets must be active')
    for config in (INCLUDE,CRON):
        need(not config.is_symlink() and (not config.exists() or
             config.is_file() and config.stat().st_uid==0 and not config.stat().st_mode&0o022),
             'Unexpected configuration path or owner: '+str(config))
    need(not CRON.exists() or CRON.read_bytes()==SCHEDULE,'Unexpected existing metrics job')
    need(capture('systemctl','is-active','nginx')=='active'
         and capture('systemctl','is-active','cron')=='active','Nginx and cron must be active')
    run('nginx','-t')
    source=(APP/'admin_service.py').read_text('utf-8')
    m=re.search(r"""(?m)^LIVE\s*=\s*Path\(['"](/srv/wenjilab/[A-Za-z0-9/_.-]+/release\.json)['"]\)\s*$""",source)
    need(m and '..' not in m[1] and Path(m[1]).is_file(),'Cannot identify existing live manifest')
    live=m[1]
    visible = all(subprocess.run([*RUN_AS_ADMIN,'test','-r',str(p)]).returncode==0
                  for p in (live,Path(live).parent/'data/index.json'))
    print('Existing live directory',Path(live).parent,
          '(readable)' if visible else '(catalog will use HTTPS loopback)',flush=True)
    return live


def replace(path,blob,mode=0o644,owner=None):
    fd,tmp=tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as stream:
            stream.write(blob)
            stream.flush()
            if owner:
                os.fchown(fd,*owner)
            os.fchmod(fd,mode)
            os.fsync(fd)
        os.replace(tmp,path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def backup(root,live,snapshot):
    root.mkdir(mode=0o700)
    shutil.copytree(APP,root/'code',symlinks=True)
    shutil.copy2(live,root/'release.json')
    for path in (INCLUDE,CRON):
        if path.exists():
            shutil.copy2(path,root/path.name)
    # Keep the exact pre-upgrade snapshot only in memory for immediate rollback.
    # Even a failed upgrade must not leave an enduring copy of visitor records.
    with closing(sqlite3.connect('file:'+str(DATABASE)+'?mode=ro',uri=True)) as source:
        source.backup(snapshot)
    with closing(sqlite3.connect(':memory:')) as clean:
        snapshot.backup(clean)
        clean.execute('PRAGMA trusted_schema=OFF')
        clean.execute('PRAGMA temp_store=MEMORY')
        clean.execute('PRAGMA secure_delete=ON')
        tables=clean.execute("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'metric_*'").fetchall()
        for (name,) in tables:
            need(re.fullmatch('metric_[a-z_]+',name),'Unexpected metrics table')
            clean.execute('DROP TABLE '+name)
        for name in ('ai_test_grants','ai_test_inputs','member_devices','member_rate','sessions'):
            clean.execute('DROP TABLE IF EXISTS '+name)
        clean.commit()
        clean.execute('VACUUM')
        with closing(sqlite3.connect(root/DATABASE.name)) as target:
            clean.backup(target)
            need(target.execute('PRAGMA quick_check').fetchone()==('ok',),'Invalid SQLite backup')
    print('Verified backup without visitor metrics',root,flush=True)


def restore(root,info,snapshot,*,current=False):
    for name in FILES:
        source=root/'code'/name
        if source.is_file():
            replace(APP/name,source.read_bytes(),stat.S_IMODE(source.stat().st_mode))
        else:
            (APP/name).unlink(missing_ok=True)
    for path in (() if current else (INCLUDE,CRON)):
        source=root/path.name
        if source.is_file():
            replace(path,source.read_bytes(),stat.S_IMODE(source.stat().st_mode))
        else:
            path.unlink(missing_ok=True)
    # No process is attached. Restore the complete in-memory backup including
    # uncheckpointed WAL pages. Historical on-disk backups exclude analytics.
    for suffix in ('-wal','-shm','-journal'):
        Path(str(DATABASE)+suffix).unlink(missing_ok=True)
    replace(DATABASE,snapshot.serialize(),stat.S_IMODE(info.st_mode),
            (info.st_uid,info.st_gid))


# The service user runs all schema initialization and validates one teaching case.
PREPARE = """
from contextlib import closing
import os
os.umask(0o077)
import admin_service as svc, admin_excel, admin_cms, admin_ai, admin_metrics, admin_members, defusedxml
if len(admin_excel.CODES)!=395 or not callable(admin_cms.handle):
    raise RuntimeError('Content service contract mismatch')
catalog=admin_cms.public()
sample={k:v for k,v in catalog['copd'].items() if k not in ('publisher','receipt')}
admin_cms.validate([sample])
print('Read active catalog and validated COPD template:',len(catalog),'cases',flush=True)
with closing(svc.store()) as db, db:
    ready={row[0] for row in db.execute('SELECT uid FROM accounts WHERE length(salt)=24 AND length(verifier)=64')}
    if not set(svc.ACCOUNTS).issubset(ready):
        raise RuntimeError('Missing existing account')
    admin_members.prepare(db)
    admin_cms.prepare(db)
    admin_ai.tables(db)
    admin_metrics.prune(db)
    if db.execute('PRAGMA quick_check').fetchone()!=('ok',):
        raise RuntimeError('Service store verification failed')
"""


def protected(db):
    accounts=db.execute('SELECT uid,salt,verifier FROM accounts ORDER BY uid').fetchall()
    need({'10000','10001'}.issubset({uid for uid,s,v in accounts if len(s)==24 and len(v)==64}),
         'No credentials changed. Existing service accounts required.')
    configured=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_settings'").fetchone()
    settings=db.execute('SELECT * FROM ai_settings WHERE id=1').fetchone() if configured else None
    return accounts,settings


def verify_members(snapshot,db):
    # Check all pre-existing profiles in bounded memory, never log personal data.
    if not snapshot.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='members'").fetchone():
        return
    sql='SELECT uid,name,alias,phone_key,salt,verifier,created_at FROM members ORDER BY uid'
    before,after=snapshot.execute(sql),db.execute(sql)
    while True:
        rows=before.fetchmany(100)
        need(rows==after.fetchmany(100),'Membership records changed during migration')
        if not rows:
            break
    seq="SELECT seq FROM sqlite_sequence WHERE name='members'"
    need(snapshot.execute(seq).fetchone()==db.execute(seq).fetchone(),'Account sequence changed')


def verify_preserved(snapshot):
    accounts,settings=protected(snapshot)
    with closing(sqlite3.connect("file:"+str(DATABASE)+"?mode=ro",uri=True)) as db:
        live,current=protected(db)
        verify_members(snapshot,db)
        need(accounts==live and current is not None and
             (settings==current if settings else current[1]==0),
             'Account or AI configuration mismatch')


def probe():
    for path,status in (('status','200'),('members/status','200'),('metrics/report','401'),('ai/status','401')):
        raw=capture('curl','-q','--silent','--show-error','--max-time','20',
                    '--noproxy','*','--resolve','wenjilab.com:443:127.0.0.1',
                    '-H','Origin: https://wenjilab.com','-H','X-Wenji: admin-v1',
                    '-H','Content-Type: application/json','--data','{}',
                    '--write-out','\n%{http_code}','https://wenjilab.com/_wenji/admin/'+path)
        body,actual=raw.rsplit('\n',1)
        need(actual==status,'Unexpected anonymous HTTP response for '+path+': '+actual)
        result=json.loads(body)
        if path=='status':
            need(result.get('active') is False and result.get('initial') is False
                 and result.get('password') is True and 'uid' not in result,'Unexpected anonymous status')
        elif path=='members/status':
            need(result=={'active':False},'Unexpected anonymous membership status')
        else:
            need(set(result)=={'error'},'Unexpected anonymous response body for '+path)
        print('Anonymous HTTPS',path,status,flush=True)


def reload_nginx():
    run('nginx','-t')
    run('systemctl','reload','nginx')
    time.sleep(1)


def upgrade(ref,expected,*,current=False):
    files=source_files(ref,expected) if ref else bundle_files(sys.argv[0],expected)
    print('Reviewed files verified',ref or 'offline',flush=True)
    live=preflight()
    if live!=DEFAULT_LIVE:
        need(DEFAULT_LIVE.encode() in files['admin_service.py'],'Unexpected LIVE configuration')
        for name in ('admin_service.py','admin_cms.py'):
            files[name]=files[name].replace(DEFAULT_LIVE.encode(),live.encode())
    ensure_node()
    need(hasattr(sqlite3.Connection,'serialize'),'Require SQLite serialization for rollback')
    with closing(sqlite3.connect("file:"+str(DATABASE)+"?mode=ro",uri=True)) as db:
        protected(db)
    original=INCLUDE.read_bytes()
    updated=with_client_ip(original)
    fd=os.open(BACKUPS,os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(fd,fcntl.LOCK_EX | fcntl.LOCK_NB)
        with closing(sqlite3.connect(':memory:')) as snapshot:
            deploy(live,files,original,updated,snapshot,current=current)
    finally:
        os.close(fd)


def deploy(live,files,original,updated,snapshot,*,current=False):
    if current:
        need(original==updated and CRON.is_file() and CRON.read_bytes()==SCHEDULE,
             'Existing proxy and cleanup schedule required. No changes made.')
    root=BACKUPS/time.strftime('%Y%m%dT%H%M%SZ-v38',time.gmtime())
    info=DATABASE.stat()
    backed_up=False
    try:
        need(original==INCLUDE.read_bytes(),'Proxy configuration changed during preparation')
        run('systemctl','stop',SOCKET,SERVICE)
        backup(root,live,snapshot)
        backed_up=True
        for name,data in files.items():
            replace(APP/name,data)
        for name in FILES:
            if name.endswith('.js'):
                run(*RUN_AS_ADMIN,'/usr/bin/node','--check',str(APP/name),timeout=8)
        run(*RUN_AS_ADMIN,*PYTHON,PREPARE,cwd=APP,stdin=subprocess.DEVNULL,timeout=28)
        run(*RUN_AS_ADMIN,*PRUNE,stdin=subprocess.DEVNULL,timeout=20)
        verify_preserved(snapshot)
        if updated!=original:
            replace(INCLUDE,updated,stat.S_IMODE(INCLUDE.stat().st_mode))
            reload_nginx()
        run('systemctl','start',SOCKET)
        probe()
        if not current and (not CRON.exists() or CRON.read_bytes()!=SCHEDULE):
            replace(CRON,SCHEDULE)
    except BaseException:
        print('Upgrade failed. Restoring previous service.',flush=True)
        try:
            if backed_up:
                run('systemctl','stop',SOCKET,SERVICE)
                restore(root,info,snapshot,current=current)
        finally:
            run('systemctl','start',SOCKET)
        if backed_up and updated!=original:
            reload_nginx()
        raise
    print('Upgrade verified. Existing credentials, AI settings and notification socket preserved.',flush=True)


if __name__=='__main__':
    if sys.argv[1:]==['digests']:
        path=Path(__file__).resolve()
        print('Helper',hashlib.sha256(path.read_bytes()).hexdigest())
        print('Service',digest({name:(path.parent/name).read_bytes() for name in FILES}))
    elif len(sys.argv)==3 and sys.argv[1]=='pack':
        pack(Path(sys.argv[2]))
    elif len(sys.argv)==4 and sys.argv[1] in ('upgrade','upgrade-current'):
        upgrade(sys.argv[2],sys.argv[3],current=sys.argv[1]=='upgrade-current')
    elif len(sys.argv)==3 and sys.argv[1]=='upgrade-bundle':
        upgrade(None,sys.argv[2])
    else:
        raise SystemExit('Usage: admin_upgrade.py digests | pack FILE.pyz | upgrade-current COMMIT_SHA SERVICE_DIGEST | upgrade COMMIT_SHA SERVICE_DIGEST | upgrade-bundle SERVICE_DIGEST')
