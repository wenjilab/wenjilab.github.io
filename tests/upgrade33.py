"""Offline upgrade simulations. No root, network, installed services or live data."""
from contextlib import closing, redirect_stdout
from importlib.util import find_spec
from io import BytesIO, StringIO
from pathlib import Path
from unittest.mock import patch
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import zipfile

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'work'))
import admin_upgrade as u
import admin_install as installer


class UpgradeTest(unittest.TestCase):
    def setUp(self):
        self.sandbox=tempfile.TemporaryDirectory()
        self.addCleanup(self.sandbox.cleanup)
        root=Path(self.sandbox.name)
        self.root=root
        mocks=patch.multiple(u,APP=root/'code',DATABASE=root/'teaching.sqlite3',
                             BACKUPS=root/'backups',INCLUDE=root/'proxy',CRON=root/'cron')
        mocks.start()
        self.addCleanup(mocks.stop)
        u.APP.mkdir()
        u.BACKUPS.mkdir()
        self.live=root/'release.json'
        self.live.write_text('{}')
        self.config=installer.nginx()[1].encode()
        self.old=self.config.replace(b'    proxy_set_header X-Real-IP $remote_addr;\n',b'')
        u.INCLUDE.write_bytes(self.old)
        self.files={n:(ROOT/'work'/n).read_bytes() for n in u.FILES}
        (u.APP/'admin_service.py').write_text('# prior service')
        with closing(sqlite3.connect(u.DATABASE)) as db, db:
            db.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE accounts(uid TEXT PRIMARY KEY,salt BLOB,verifier BLOB);
                INSERT INTO accounts VALUES('10000',zeroblob(24),zeroblob(64));
                INSERT INTO accounts VALUES('10001',zeroblob(24),zeroblob(64));
                CREATE TABLE metric_logins(at INTEGER,uid TEXT,method TEXT,ip TEXT);
                INSERT INTO metric_logins VALUES(1,'10000','password','192.0.2.88');
            ''')

    def test_bundle(self):
        self.assertEqual(u.FILES,installer.SERVICE_FILES)
        self.assertIn('admin_members.py',u.FILES)
        self.assertEqual(u.SCHEDULE,installer.SCHEDULE)
        self.assertIn(b' wenjiadmin /usr/bin/python3 -E -s -B /opt/wenjiadmin/admin_metrics.py prune\n',u.SCHEDULE)
        target=self.root/'test.pyz'
        with redirect_stdout(StringIO()):
            u.pack(target)
        expected=u.digest(self.files)
        self.assertEqual(u.bundle_files(target,expected),self.files)
        with self.assertRaises(RuntimeError):
            u.bundle_files(target,'0'*64)
        with zipfile.ZipFile(target,'a') as archive:
            self.assertEqual(archive.read('__main__.py'),Path(u.__file__).read_bytes())
            archive.writestr('unexpected','no')
        with self.assertRaises(RuntimeError):
            u.bundle_files(target,expected)

    def test_pinned_commit(self):
        ref='1'*40
        prefix='https://raw.githubusercontent.com/wenjilab/wenjilab.github.io/'+ref+'/work/'
        def source(url,timeout):
            self.assertTrue(url.startswith(prefix))
            return BytesIO(self.files[url[len(prefix):]])
        with patch.object(u,'build_opener') as opener:
            opener.return_value.open.side_effect=source
            expected=u.digest(self.files)
            self.assertEqual(u.source_files(ref,expected),self.files)
            with self.assertRaises(RuntimeError):
                u.source_files(ref,'0'*64)
            with self.assertRaises(RuntimeError):
                u.source_files('main',expected)

    def test_proxy(self):
        self.assertEqual(u.with_client_ip(self.old),self.config)
        self.assertEqual(u.with_client_ip(self.config),self.config)
        self.assertEqual(u.with_client_ip(self.config.replace(b'$remote_addr',b'$http_x_real_ip')),self.config)
        self.assertEqual(self.config.count(b'X-Real-IP $remote_addr;'),4)
        self.assertNotIn(b'X-Real-IP',self.config.split(b'location = /_wenji/admin/approve')[0])
        with self.assertRaises(RuntimeError):
            u.with_client_ip(b'location /other { return 404; }\n')

    def test_anonymous(self):
        replies=['{"active":false,"password":true,"initial":false}\n200',
                 '{"active":false}\n200',
                 '{"error":"denied"}\n401','{"error":"denied"}\n401']
        with patch.object(u,'capture',side_effect=replies) as requests:
            u.probe()
            self.assertEqual([a.args[-1].split('/admin/')[1] for a in requests.call_args_list],
                             ['status','members/status','metrics/report','ai/status'])
        for i in range(len(replies)):
            bad=replies.copy()
            bad[i]='{"active":true}\n200'
            with patch.object(u,'capture',side_effect=bad),self.assertRaises(RuntimeError):
                u.probe()

    def check_backup(self):
        folder,=list(u.BACKUPS.iterdir())
        self.assertEqual((folder/u.INCLUDE.name).read_bytes(),self.old)
        saved=folder/u.DATABASE.name
        self.assertNotIn(b'192.0.2.88',saved.read_bytes())
        with closing(sqlite3.connect(saved)) as db:
            self.assertEqual(len(u.protected(db)[0]),2)
            self.assertIsNone(db.execute("SELECT name FROM sqlite_master WHERE name LIKE 'metric_%'").fetchone())

    def fake_prepare(self,*cmd,**kwargs):
        if cmd[-1]==u.PREPARE:
            # Run migrations and validate the real COPD template in the temporary app.
            # Only the optional XML hardening dependency can be absent on a test host.
            assert (ROOT/'dist/data/index.json').exists(),'Build the catalog before running this test'
            prefix=("from pathlib import Path\nimport admin_service as svc\n"
                    f"svc.STORE=Path({str(u.DATABASE)!r})\n"
                    f"svc.LIVE=Path({str(ROOT/'dist/release.json')!r})\n")
            script=u.PREPARE if find_spec('defusedxml') else u.PREPARE.replace(', defusedxml','')
            subprocess.run([sys.executable,'-B','-c',prefix+script],cwd=u.APP,check=True,timeout=25)

    def deploy(self,failure=None):
        with patch.object(u,'run',side_effect=self.fake_prepare) as calls, \
                patch.object(u.time,'sleep'), patch.object(u,'probe',side_effect=failure), \
                closing(sqlite3.connect(':memory:')) as snapshot:
            u.deploy(str(self.live),self.files,self.old,self.config,snapshot)
            commands=[call.args for call in calls.call_args_list]
            self.assertIn((*u.RUN_AS_ADMIN,*u.PRUNE),commands)
            self.assertLess(commands.index(('nginx','-t')),commands.index(('systemctl','reload','nginx')))

    def test_install_upgrade(self):
        self.deploy()
        self.assertEqual(u.INCLUDE.read_bytes(),self.config)
        self.assertEqual(u.CRON.read_bytes(),u.SCHEDULE)
        with closing(sqlite3.connect(u.DATABASE)) as db:
            self.assertEqual(u.protected(db)[1][1],0)
        self.check_backup()

    def test_existing_no_proxy_or_schedule_changes(self):
        u.INCLUDE.write_bytes(self.config)
        u.CRON.write_bytes(u.SCHEDULE)
        watched=[u.INCLUDE,u.CRON]
        before=[p.stat().st_ino for p in watched]
        with patch.object(u,'run',side_effect=self.fake_prepare) as calls, \
                patch.object(u,'probe'),closing(sqlite3.connect(':memory:')) as snapshot:
            u.deploy(str(self.live),self.files,self.config,self.config,snapshot,current=True)
            self.assertFalse(any('nginx' in c.args for c in calls.call_args_list))
        self.assertEqual(before,[p.stat().st_ino for p in watched])
        self.assertTrue((u.APP/'admin_members.py').exists())
        with closing(sqlite3.connect(u.DATABASE)) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM members').fetchone(),(0,))

    def test_existing_rejects_proxy_or_schedule_change(self):
        with patch.object(u,'run') as run,closing(sqlite3.connect(':memory:')) as snapshot:
            with self.assertRaises(RuntimeError):
                u.deploy(str(self.live),self.files,self.old,self.config,snapshot,current=True)
            with self.assertRaises(RuntimeError):
                u.deploy(str(self.live),self.files,self.old,self.old,snapshot,current=True)
            run.assert_not_called()

    def test_backup_confidentiality_and_members(self):
        with closing(sqlite3.connect(u.DATABASE)) as db,db:
            db.executescript("""
                CREATE TABLE members(uid INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, alias TEXT,
                    phone_key BLOB, salt BLOB, verifier BLOB, created_at INTEGER);
                INSERT INTO members VALUES(10200,'示例','sample',zeroblob(32),zeroblob(24),
                    zeroblob(64),1);
                CREATE TABLE member_devices(uid INTEGER,device TEXT,expires INTEGER,PRIMARY KEY(uid,device));
                INSERT INTO member_devices VALUES(10200,'tempDevice',9999999);
                CREATE TABLE member_rate(source TEXT);
                INSERT INTO member_rate VALUES('tempRate');
                CREATE TABLE sessions(code TEXT);
                INSERT INTO sessions VALUES('temporarySession');
            """)
        saved=u.BACKUPS/'privacy-test'
        with closing(sqlite3.connect(':memory:')) as snapshot:
            u.backup(saved,self.live,snapshot)
            target=saved/u.DATABASE.name
            raw=target.read_bytes()
            for value in (b'tempDevice',b'tempRate',b'temporarySession',b'192.0.2.88'):
                self.assertNotIn(value,raw)
            with closing(sqlite3.connect(target)) as db:
                u.verify_members(snapshot,db)
                db.execute('UPDATE members SET created_at=2')
                with self.assertRaises(RuntimeError):
                    u.verify_members(snapshot,db)
                db.rollback()
                db.execute("UPDATE sqlite_sequence SET seq=seq+1 WHERE name='members'")
                with self.assertRaises(RuntimeError):
                    u.verify_members(snapshot,db)
            self.assertEqual(snapshot.execute('SELECT code FROM sessions').fetchone(),('temporarySession',))

    def test_failure_rollback(self):
        u.CRON.write_bytes(u.SCHEDULE)
        with closing(sqlite3.connect(u.DATABASE)) as db,db:
            db.executescript('''CREATE TABLE ai_settings(id INTEGER PRIMARY KEY, enabled INTEGER,
                main TEXT,secondary TEXT,review INTEGER,daily INTEGER,cap INTEGER);
                INSERT INTO ai_settings VALUES(1,1,'main','second',1,123,456);''')
            before=u.protected(db)
        with self.assertRaisesRegex(RuntimeError,'probe failure'):
            self.deploy(RuntimeError('probe failure'))
        self.assertEqual(u.INCLUDE.read_bytes(),self.old)
        self.assertEqual(u.CRON.read_bytes(),u.SCHEDULE)
        self.assertEqual((u.APP/'admin_service.py').read_text(),'# prior service')
        self.assertFalse((u.APP/'admin_metrics.py').exists())
        self.assertFalse((u.APP/'admin_members.py').exists())
        with closing(sqlite3.connect(u.DATABASE)) as db:
            self.assertEqual(u.protected(db),before)
            self.assertEqual(db.execute('SELECT ip FROM metric_logins').fetchone(),('192.0.2.88',))
        self.check_backup()


if __name__=='__main__':
    unittest.main()
