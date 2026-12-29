"""First installation on an Ubuntu mirror. Use admin_upgrade.py on existing services.

Run as root after inspecting the existing site. Requires the full commit and
an authenticated (locally verified) digest table in SERVICE_FILES order.
"""
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

SERVICE_FILES = ('admin_service.py', 'admin_members.py', 'admin_ai.py', 'admin_metrics.py', 'admin_excel.py', 'admin_cms.py', 'admin_master.json',
                 'admin_check.js', 'contract.js', 'model.js', 'list_contract.js')
CRON = Path('/etc/cron.d/wenji-metrics')
PRUNE = ['/usr/bin/python3','-E','-s','-B','/opt/wenjiadmin/admin_metrics.py','prune']
SCHEDULE = ('17 * * * * wenjiadmin ' + ' '.join(PRUNE) + '\n').encode()
UNITS = Path('/etc/systemd/system')
APP = Path('/opt/wenjiadmin')
BACKUPS = Path('/var/backups/wenjiadmin')
STATE = Path('/var/lib/wenjiadmin')
LIMITS = Path('/etc/nginx/conf.d/wenji-management.conf')
INCLUDE = Path('/etc/nginx/snippets/wenji-management.conf')
INCLUDE_LINE='    include /etc/nginx/snippets/wenji-management.conf;'
SUITES=('wenjilab-admin','wenjilab-notify')

def call(*argv,**opts):
    subprocess.run(argv,check=True,**opts)

def capture(*argv):
    return subprocess.check_output(argv,text=True).strip()

def needed(test,reason):
    if not test:
        raise RuntimeError(reason)

def unit(name,user,mode,access):
    sock=f"""[Unit]
Description=Wenji {mode} local socket
[Socket]
ListenStream=/run/{name}.sock
SocketUser=www-data
SocketMode=0600
RemoveOnStop=true
Backlog=24
[Install]
WantedBy=sockets.target
"""
    service=f"""[Unit]
Description=Wenji {mode} service
After=network-online.target
[Service]
Type=simple
User={user}
Group={user}
WorkingDirectory=/opt/wenjiadmin
ExecStart=/usr/bin/python3 -E -s -B /opt/wenjiadmin/admin_service.py {mode}
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectHome=true
ProtectSystem=strict
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
CapabilityBoundingSet=
ReadWritePaths={access}
MemoryMax=640M
TasksMax=20
UMask={'0077' if mode=='admin' else '0022'}
TimeoutStopSec=155
"""
    return sock,service

def nginx():
    zones="""limit_req_zone $binary_remote_addr zone=wenji_login:1m rate=5r/m;
limit_req_zone $binary_remote_addr zone=wenji_ui:1m rate=6r/s;
limit_req_zone $binary_remote_addr zone=wenji_gh:1m rate=12r/m;
"""
    locations=[]
    for path,zone,backend,burst,seconds in [
            ('= /_wenji/release','gh','notify',5,155),
            ('= /_wenji/admin/approve','gh','admin',5,32),
            ('= /_wenji/admin/login','login','admin',4,32),
            ('= /_wenji/admin/challenge','login','admin',4,32),
            ('^~ /_wenji/admin/','ui','admin',12,32)]:
        address="    proxy_set_header X-Real-IP $remote_addr;\n" if backend=="admin" else ""
        locations.append(f"""location {path} {{
    if ($host != wenjilab.com) {{ return 404; }}
    if ($request_method != POST) {{ return 405; }}
    limit_req zone=wenji_{zone} burst={burst} nodelay;
    limit_req_status 429;
    client_max_body_size 2m;
    client_body_timeout 15s;
{address}    proxy_pass http://unix:/run/wenjilab-{backend}.sock:;
    proxy_set_header Host wenjilab.com;
    proxy_set_header Connection close;
    proxy_connect_timeout 4s;
    proxy_read_timeout {seconds}s;
    proxy_cache off;
    proxy_redirect off;
    access_log off;
}}
""")
    return zones,''.join(locations)

def locate():
    matches=[]
    for base in ('sites-enabled','conf.d'):
        for f in Path('/etc/nginx',base).iterdir():
            if not f.is_file() or (base=='conf.d' and f.suffix!='.conf'):
                continue
            data=f.read_text()
            for part in re.finditer(r'(?ms)^[ \t]*server\s*\{.*?(?=^[ \t]*server\s*\{|\Z)',data):
                block=part[0]
                line=re.search(r'(?m)^[ \t]*server_name[ \t]+([^;\n]+);',block)
                if not line or 'wenjilab.com' not in line[1].split():continue
                if not re.search(r'(?m)^\s*listen\s+[^;]*\b443\b[^;]*ssl\b',block):continue
                if re.search(r'(?m)^\s*return\s+30[18]\s+https://wenjilab\.com',block):continue
                matches.append((f.resolve(),data,part.start()+line.end()))
    needed(len(matches)==1,'Cannot uniquely locate the wenjilab.com TLS virtual host')
    site,data,pos=matches[0]
    needed('/etc/nginx' in str(site.parents[1]),'Check site symlink')
    if INCLUDE_LINE.strip() not in data:
        data=data[:pos]+'\n'+INCLUDE_LINE+data[pos:]
    return site,data

def fetch(ref,digests):
    files={}
    for name,sha in zip(SERVICE_FILES,digests,strict=True):
        url=f'https://raw.githubusercontent.com/wenjilab/wenjilab.github.io/{ref}/work/{name}'
        with urlopen(url,timeout=25) as r:body=r.read(500000)
        needed(hashlib.sha256(body).hexdigest()==sha,'Source digest changed: '+name)
        files[APP/name]=body
    return files

def replace(path,body):
    path.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as t:
        t.write(body if isinstance(body,bytes) else body.encode())
        os.fchmod(t.fileno(),0o644)
    os.replace(t.name,path)

def probe(path,data,expect):
    out=capture('curl','-sS','--max-time','20','--resolve','wenjilab.com:443:127.0.0.1',
        '-w','\n%{http_code}','-H','Origin: https://wenjilab.com','-H','X-Wenji: admin-v1',
        '-H','Content-Type: application/json','--data',data,'https://wenjilab.com/_wenji/'+path)
    text,status=out.rsplit('\n',1)
    needed(status==str(expect),path+' returned '+status)
    if path=='admin/status':needed(json.loads(text)['active'] is False,'Anonymous login')
    print(path,status,flush=True)

def install(ref,digests,live):
    needed(os.geteuid()==0 and re.fullmatch('[a-f0-9]{40}',ref),'Require root and full Git revision')
    needed(not (STATE/'teaching.sqlite3').exists() and not (APP/'admin_service.py').exists()
           and not CRON.exists(),'Use admin_upgrade.py for existing installations')
    needed(len(digests)==len(SERVICE_FILES) and all(re.fullmatch('[a-f0-9]{64}',s) for s in digests),
           'Supply a reviewed digest for every service file')
    needed(capture('systemctl','is-active','cron')=='active','Inactive cron service')
    needed(Path('/usr/local/sbin/wenjilab-sync').is_file(),'Check existing synchronization script')
    access=capture('systemctl','show','wenjilab-sync.service','-p','ReadWritePaths','--value')
    needed(access and all(re.fullmatch(r'/(?:srv|var/(?:lib|backups|cache|log|www)|run)/wenji[a-zA-Z0-9_./-]*',s) and '..' not in s for s in access.split()),'Check existing mirror write paths: '+access)
    site,config=locate()
    needed(re.fullmatch(r'/srv/wenjilab/[A-Za-z0-9/_.-]+/release\.json',live) and '..' not in live and Path(live).is_file(),'Check active release file')
    files=fetch(ref,digests)
    if live!='/srv/wenjilab/live/current/release.json':
        files[APP/'admin_service.py']=files[APP/'admin_service.py'].replace(b'/srv/wenjilab/live/current/release.json',live.encode())
    files[LIMITS],files[INCLUDE]=nginx()
    files[site]=config
    files[CRON]=SCHEDULE
    for name,user,mode,w in [(SUITES[0],'wenjiadmin','admin',str(STATE)),(SUITES[1],'wenjisync','sync',access)]:
        files[UNITS/(name+'.socket')],files[UNITS/(name+'.service')]=unit(name,user,mode,w)
    needed(not APP.is_symlink() and not STATE.is_symlink(),'Check install location')
    for p in files:
        needed(not p.is_symlink(),'Unexpected link '+str(p))
    backup=BACKUPS/time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())
    backup.mkdir(mode=0o700,parents=True)
    print('Backup',backup,flush=True)
    copies={}
    for p in files:
        if p.is_file():
            dst=backup/str(p).lstrip('/')
            dst.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(p,dst)
            copies[p]=dst
    shutil.copy2(live,backup/'release.json')
    call('nginx','-t')
    needed(capture('systemctl','is-active','nginx')=='active','Nginx inactive')
    env=dict(os.environ,DEBIAN_FRONTEND='noninteractive',NEEDRESTART_MODE='l')
    libs=['nodejs','python3-openpyxl','python3-defusedxml','python3-jwt','python3-cryptography']
    if any(subprocess.run(['dpkg','-s',p],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode for p in libs):
        call('apt-get','-qq','update',env=env)
        call('apt-get','-y','--no-install-recommends','install',*libs,env=env)
    try:
        account=pwd.getpwnam('wenjiadmin')
        needed(account.pw_shell=='/usr/sbin/nologin' and account.pw_dir==str(STATE),'Existing user differs')
    except KeyError:
        call('useradd','--system','--no-create-home','--home-dir',str(STATE),'--shell','/usr/sbin/nologin','--user-group','wenjiadmin')
    call('install','-d','-m','0700','-o','wenjiadmin','-g','wenjiadmin',str(STATE))
    call('install','-d','-m','0755','-o','root','-g','root',str(APP))
    sockets=[v+'.socket' for v in SUITES]
    def stop():
        subprocess.run(['systemctl','stop',*sockets,*[v+'.service' for v in SUITES]],check=False)
    try:
        if any(UNITS/x in copies for x in sockets):stop()
        for f,body in files.items():
            if f!=CRON:replace(f,body)
        call('runuser','-u','wenjiadmin','--','/usr/bin/python3','-E','-B','-s','-c',
             '''import os
os.umask(0o077)
from contextlib import closing
import admin_excel, admin_service, admin_ai, admin_metrics, admin_cms, admin_members, defusedxml
assert len(admin_excel.CODES)==395
with closing(admin_service.store()) as db, db:
    admin_members.prepare(db)
    admin_cms.prepare(db)
    admin_ai.tables(db)
    admin_metrics.prune(db)
''',cwd=APP)
        call('runuser','-u','wenjiadmin','--',*PRUNE)
        call('nginx','-t')
        call('systemctl','daemon-reload')
        call('systemctl','enable','--now',*sockets)
        call('systemctl','reload','nginx')
        time.sleep(1)
        probe('admin/status','{}',200)
        probe('admin/members/status','{}',200)
        probe('admin/read','{}',401)
        probe('admin/metrics/report','{}',401)
        probe('admin/ai/status','{}',401)
        probe('release','',403)
        replace(CRON,SCHEDULE)
        print('Management ready. Existing sync timer unchanged.',flush=True)
    except BaseException:
        print('Reverting configuration',flush=True)
        stop()
        for f in files:
            if f in copies:shutil.copy2(copies[f],f)
            else:f.unlink(missing_ok=True)
        for x in sockets:
            if UNITS/x not in copies:
                link=UNITS/'sockets.target.wants'/x
                if link.is_symlink() and link.resolve()==UNITS/x:link.unlink()
        call('systemctl','daemon-reload')
        for x in sockets:
            if UNITS/x in copies:call('systemctl','start',x)
        call('nginx','-t')
        call('systemctl','reload','nginx')
        raise

if __name__=='__main__':
    end=2+len(SERVICE_FILES)
    if len(sys.argv) not in (end,end+1):
        raise SystemExit('Usage: admin_install.py COMMIT_SHA DIGEST... [LIVE_MANIFEST]')
    install(sys.argv[1],sys.argv[2:end],sys.argv[end] if len(sys.argv)>end else '/srv/wenjilab/live/current/release.json')
