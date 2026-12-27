"""Upgrade the existing Wenji teaching service on Ubuntu.

Check the upgrade helper's SHA256 independently before running as root. Run
"digests" in the reviewed work tree, then "upgrade COMMIT DIGEST" on the host.
The private prompt expects a one-line JSON map of account IDs to base64-encoded
[salt, verifier] pairs. Do not put this input in a file, CLI or shell history.
Only an already configured admin socket and account are supported.
"""
import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import getpass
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
import warnings

FILES = ('admin_service.py', 'admin_excel.py', 'admin_cms.py', 'admin_master.json',
         'admin_check.js', 'contract.js', 'model.js', 'list_contract.js')
APP = Path('/opt/wenjiadmin')
STATE = Path('/var/lib/wenjiadmin')
DATABASE = STATE / 'teaching.sqlite3'
BACKUPS = Path('/var/backups/wenjiadmin')
SOCKET = 'wenjilab-admin.socket'
SERVICE = 'wenjilab-admin.service'
DEFAULT_LIVE = '/srv/wenjilab/live/current/release.json'
USER = 'wenjiadmin'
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


def credentials():
    # Disallow getpass fallback to echoing sensitive material in the terminal.
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        line = getpass.getpass('Paste private verifier JSON (input hidden): ')
    try:
        document = json.loads(line)
        if not isinstance(document, dict) or set(document) != {'10000','10001'}:
            raise ValueError()
        for pair in document.values():
            if not isinstance(pair,list) or len(pair)!=2:
                raise ValueError()
            for value,length in zip(pair,(24,64)):
                if not isinstance(value,str) or len(base64.b64decode(value,validate=True))!=length:
                    raise ValueError()
        if document['10000'][0] == document['10001'][0]:
            raise ValueError()
        return json.dumps(document, separators=(',',':')).encode('ascii')
    except (TypeError,ValueError):
        raise RuntimeError('Invalid verifier input. No changes to accounts.') from None


def ensure_node():
    if not os.access('/usr/bin/node',os.X_OK):
        print('Installing Ubuntu nodejs for case validation.', flush=True)
        env = dict(os.environ, DEBIAN_FRONTEND='noninteractive', NEEDRESTART_MODE='l')
        run('apt-get','-qq','update',env=env,stdin=subprocess.DEVNULL)
        # Verify the package candidate comes from the signed Ubuntu archive.
        run(*PYTHON, """
import apt
v=apt.Cache()['nodejs'].candidate
if not v or not any(o.origin=='Ubuntu' and o.trusted for o in v.origins):
    raise SystemExit('Official Ubuntu nodejs package is unavailable')
""", stdin=subprocess.DEVNULL)
        run('apt-get','-y','--no-install-recommends','install','nodejs',
            env=env,stdin=subprocess.DEVNULL)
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


def backup(root,live):
    root.mkdir(mode=0o700)
    shutil.copytree(APP,root/'code',symlinks=True)
    shutil.copy2(live,root/'release.json')
    with closing(sqlite3.connect('file:'+str(DATABASE)+'?mode=ro',uri=True)) as source, \
         closing(sqlite3.connect(root/DATABASE.name)) as target:
        source.backup(target)
        need(target.execute('PRAGMA quick_check').fetchone()==('ok',),'Invalid SQLite backup')
    print('Verified backup',root,flush=True)


def restore(root,info):
    for name in FILES:
        source=root/'code'/name
        if source.is_file():
            replace(APP/name,source.read_bytes(),stat.S_IMODE(source.stat().st_mode))
        else:
            (APP/name).unlink(missing_ok=True)
    # No process is attached. Use the complete consistent backup rather than
    # copying a database with uncheckpointed WAL pages.
    for suffix in ('-wal','-shm','-journal'):
        Path(str(DATABASE)+suffix).unlink(missing_ok=True)
    replace(DATABASE,(root/DATABASE.name).read_bytes(),stat.S_IMODE(info.st_mode),
            (info.st_uid,info.st_gid))


# Run migrations and credential setup as the restricted service user. Only
# this subprocess receives the private input over an anonymous pipe.
PREPARE = """
from base64 import b64decode
from contextlib import closing
import json,sys
import admin_service as svc, admin_excel, admin_cms, defusedxml
if len(admin_excel.CODES)!=395 or not callable(admin_cms.handle):
    raise RuntimeError('Content service contract mismatch')
catalog=admin_cms.public()
sample={k:v for k,v in catalog['copd'].items() if k not in ('publisher','receipt')}
admin_cms.validate([sample])
print('Read active catalog and validated COPD template:',len(catalog),'cases',flush=True)
values=json.load(sys.stdin)
with closing(svc.store()) as db:
    known={row[0] for row in db.execute('SELECT uid FROM accounts')}
for uid,pair in values.items():
    if uid in known:
        print('Preserved pre-existing password for',uid,flush=True)
        continue
    svc.provision_verifier(uid,b64decode(pair[0],validate=True),b64decode(pair[1],validate=True))
    print('Provisioned',uid,flush=True)
with closing(svc.store()) as db:
    ready={row[0] for row in db.execute('SELECT uid FROM accounts WHERE length(salt)=24 AND length(verifier)=64')}
    if not set(svc.ACCOUNTS).issubset(ready) or db.execute('PRAGMA quick_check').fetchone()!=('ok',):
        raise RuntimeError('Account store verification failed')
"""


def probe():
    raw=capture('curl','--silent','--show-error','--fail','--max-time','20',
                '--noproxy','*','--resolve','wenjilab.com:443:127.0.0.1',
                '-H','Origin: https://wenjilab.com','-H','X-Wenji: admin-v1',
                '-H','Content-Type: application/json','--data','{}',
                'https://wenjilab.com/_wenji/admin/status')
    result=json.loads(raw)
    need(result.get('active') is False and result.get('initial') is False
         and result.get('password') is True and 'uid' not in result,'Unexpected anonymous status')
    print('Local HTTPS status verified. No authenticated session created.',flush=True)


def upgrade(ref,expected):
    live=preflight()
    files=source_files(ref,expected)
    print('Reviewed files verified',ref,flush=True)
    if live!=DEFAULT_LIVE:
        need(DEFAULT_LIVE.encode() in files['admin_service.py'],'Unexpected LIVE configuration')
        for name in ('admin_service.py','admin_cms.py'):
            files[name]=files[name].replace(DEFAULT_LIVE.encode(),live.encode())
    ensure_node()
    payload=credentials()
    root=BACKUPS/time.strftime('%Y%m%dT%H%M%SZ-v31',time.gmtime())
    info=DATABASE.stat()
    backed_up=False
    try:
        run('systemctl','stop',SOCKET,SERVICE)
        backup(root,live)
        backed_up=True
        for name,data in files.items():
            replace(APP/name,data)
        for name in FILES:
            if name.endswith('.js'):
                run(*RUN_AS_ADMIN,'/usr/bin/node','--check',str(APP/name),timeout=8)
        run(*RUN_AS_ADMIN,*PYTHON,PREPARE,cwd=APP,input=payload,timeout=28)
        run('systemctl','start',SOCKET)
        probe()
    except BaseException:
        print('Upgrade failed. Restoring previous service.',flush=True)
        if backed_up:
            run('systemctl','stop',SOCKET,SERVICE)
            restore(root,info)
        run('systemctl','start',SOCKET)
        raise
    print('Upgrade complete. Nginx, SSH, systemd definitions and notification socket unchanged.',flush=True)


if __name__=='__main__':
    if sys.argv[1:]==['digests']:
        path=Path(__file__).resolve()
        print('Helper',hashlib.sha256(path.read_bytes()).hexdigest())
        print('Service',digest({name:(path.parent/name).read_bytes() for name in FILES}))
    elif len(sys.argv)==4 and sys.argv[1]=='upgrade':
        upgrade(sys.argv[2],sys.argv[3])
    else:
        raise SystemExit('Usage: admin_upgrade.py digests | upgrade COMMIT_SHA SERVICE_DIGEST')
