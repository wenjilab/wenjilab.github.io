"""Ordinary teaching accounts. No membership in the administrator ACL.

A successful registration or sign-in grants the browser a separate HttpOnly
recovery credential. Matching the supplied phone alone is never sufficient.
No raw phone numbers, passwords, cookies or verification codes are retained.
Back up member.key separately with the DB, under the service account.
"""
from contextlib import closing
import time
import hashlib
import hmac
import http.cookies
import os
from pathlib import Path
import re
import secrets
import stat
import unicodedata

import admin_metrics as metrics
import admin_service as app
from admin_service import Reject, check


FIRST = 10200
TEACHING_ID = int(metrics.TEACHING_MEMBER)
DEVICE = '__Host-wenjidevice'
DEVICE_TTL = 90 * 86400
NUM = re.compile(r'[1-9][0-9]{4,17}')
LOGIN_ERROR = '登录失败，请核对账号、用户名和密码。'
RECOVERY_ERROR = '无法核验，请核对注册手机号并使用近 90 天内注册或登录过该账号的原浏览器。'
TEMP_ERROR = '账号服务暂时不可用，请稍后再试。'
LIMIT_ERROR = '操作过于频繁，请稍后再试。'
# The nullable alias preserves accounts created without a name before 3.8.1.
SCHEMA = (
    f"""CREATE TABLE IF NOT EXISTS members(
         uid INTEGER PRIMARY KEY AUTOINCREMENT CHECK(uid={TEACHING_ID} OR uid>={FIRST}),
         name TEXT NOT NULL, alias TEXT UNIQUE, phone_key TEXT NOT NULL,
         salt BLOB NOT NULL,
         verifier BLOB NOT NULL, created_at INTEGER NOT NULL)""",
    '''CREATE TABLE IF NOT EXISTS member_devices(
         uid INTEGER NOT NULL, device TEXT NOT NULL, expires INTEGER NOT NULL,
         PRIMARY KEY(uid,device))''',
    'CREATE INDEX IF NOT EXISTS member_device_lookup ON member_devices(device,expires)',
    'CREATE INDEX IF NOT EXISTS member_device_expiry ON member_devices(expires)',
    'CREATE TABLE IF NOT EXISTS member_rate(k TEXT PRIMARY KEY, n INTEGER, expires INTEGER)',
    'CREATE INDEX IF NOT EXISTS member_expiry ON member_rate(expires)',
)


def private_file(name, maximum):
    path = Path(app.STORE).parent / name
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
        meta = os.fstat(f.fileno())
        check(stat.S_ISREG(meta.st_mode) and meta.st_uid == os.geteuid() and
              not meta.st_mode & 0o077 and 0 < meta.st_size <= maximum, 503, TEMP_ERROR)
        return f.read(maximum + 1)


def prepare(db):
    # The service has already acquired SQLite's write lock for the request.
    # Avoid executescript; it commits an in-flight transaction.
    for statement in SCHEMA:
        db.execute(statement)
    if db.execute('SELECT 1 FROM members LIMIT 1').fetchone():
        key(create=False)


def key(create):
    try:
        value = private_file('member.key', 32)
    except FileNotFoundError:
        check(create, 503, TEMP_ERROR)
        path = Path(app.STORE).parent / 'member.key'
        with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'wb') as f:
            value = secrets.token_bytes(32)
            f.write(value)
            f.flush()
            os.fsync(f.fileno())
    check(len(value) == 32, 503, TEMP_ERROR)
    return value


def tag(secret, *parts):
    return hmac.new(secret, '\0'.join(parts).encode(), hashlib.sha256).hexdigest()


def normalized(value):
    check(isinstance(value, str) and len(value) <= 128 and
          not re.search(r'[\ud800-\udfff]', value), 400, '账号格式不正确。')
    return unicodedata.normalize('NFKC', value).strip()


def administrator(value):
    ident = normalized(value).casefold()
    for uid, admin in app.ACCOUNTS.items():
        if ident in (uid, admin['name'].casefold()):
            return uid
    return None


def new_name(value):
    name = normalized(value)
    check(name, 400, '请填写用户名。')
    check(re.fullmatch(r'[\u3400-\u9fffA-Za-z0-9_.-]{1,24}', name) and
          re.search(r'[\u3400-\u9fffA-Za-z]', name), 400,
          '用户名最多 24 个字符，限中英文、数字、点、下划线和短横线，至少包含一个汉字或字母。')
    check(not administrator(name) and name.casefold() not in ('admin','administrator','root','超级管理员'),
          409, '此用户名不可用，请换一个。')
    return name


def mobile(value):
    check(isinstance(value, str) and re.fullmatch(r'1[3-9][0-9]{9}', value),
          400, '请填写 11 位中国大陆手机号。')
    return value


def password(value):
    check(isinstance(value, str) and 9 <= len(value) <= 128 and
          re.search('[0-9]', value) and re.search('[a-zA-Z]', value)
          and not re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', value),
          400, '密码须为 9 至 128 个字符，至少包含一个数字和一个英文字母。')
    return value


def throttle(db, now, bucket, maximum, duration):
    # Commit only on rejection. Call before changing credentials or sessions.
    token = hashlib.sha256(bucket.encode()).hexdigest()
    db.execute('''INSERT INTO member_rate VALUES(?,1,?)
                  ON CONFLICT(k) DO UPDATE SET n=n+1''', (token, now+duration))
    if db.execute('SELECT n FROM member_rate WHERE k=?', (token,)).fetchone()[0] > maximum:
        db.commit()
        raise Reject(429, LIMIT_ERROR)
    return token


def lookup(db, label):
    value = normalized(label)
    if not value:
        return None
    query = 'uid=?' if NUM.fullmatch(value) else 'alias=?'
    return db.execute('SELECT uid,name,salt,verifier FROM members WHERE '+query,
                      (value.casefold(),)).fetchone()


def profile(db, now, uid, state):
    if state == 'member' and metrics.member(uid):
        row = db.execute('SELECT name FROM members WHERE uid=?', (uid,)).fetchone()
        if not row:
            return {'active': False}
        name, role = row[0], 'member'
    elif state in ('active', 'verified') and uid in app.ACCOUNTS:
        name, role = app.ACCOUNTS[uid]['name'], app.ACCOUNTS[uid]['role']
    else:
        return {'active': False}
    start = metrics.midnight(now)
    metrics.prune(db, now)
    count = db.execute('SELECT count(*) FROM metric_logins WHERE uid=? AND at>=? AND at<?',
                       (uid, start, start+86400)).fetchone()[0]
    return dict(active=True, role=role, uid=uid, name=name, todayLogins=count, verified=state=='verified')


def device_hash(headers):
    jar = http.cookies.SimpleCookie()
    try:
        jar.load(headers.get('Cookie',''))
    except http.cookies.CookieError:
        return ''
    value = jar[DEVICE].value if DEVICE in jar else ''
    return app.digest(value) if re.fullmatch('[a-f0-9]{64}', value) else ''


def trust(db, h, now, account):
    # Never accept a client-chosen device identifier. Rotation preserves only
    # still-valid bindings of this browser to other users, not their expiry.
    previous = device_hash(h)
    raw = secrets.token_hex(32)
    token = app.digest(raw)
    if previous:
        db.execute('UPDATE member_devices SET device=? WHERE device=? AND expires>?',
                   (token,previous,now))
    db.execute('INSERT OR REPLACE INTO member_devices VALUES(?,?,?)',
               (account,token,now+DEVICE_TTL))
    return f'{DEVICE}={raw}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age={DEVICE_TTL}'


def dispatch(db, h, now, begin, path, data, uid, state):
    prepare(db)
    if path == 'status':
        return profile(db, now, uid, state), None
    check(path in ('login','register','reset'), 404, '未找到操作。')
    db.execute('DELETE FROM member_rate WHERE expires<=?', (now,))
    db.execute('DELETE FROM member_devices WHERE expires<=?', (now,))
    source = metrics.address(h) or 'unavailable'
    throttle(db, now, 'ip:'+path+':'+source, 120 if path == 'login' else 80, 60)

    def success(account):
        value = str(account)
        metrics.login(db, h, value, 'password')
        cookies = (begin(value, 'member', app.TTL), trust(db,h,now,account))
        return profile(db, now, value, 'member'), cookies

    if path == 'login':
        row = lookup(db, data.get('uid'))
        supplied = data.get('password')
        account = str(row[0]) if row else normalized(data.get('uid')).casefold()
        marker = throttle(db, now, 'login:'+account, 6, 900)
        valid = isinstance(supplied, str) and 1 <= len(supplied) <= 128 and not re.search(r'[\ud800-\udfff]', supplied)
        computed = app.derive(supplied if valid else 'invalid', row[2] if row else bytes(24))
        if not (valid and row and hmac.compare_digest(computed, row[3])):
            db.commit()
            raise Reject(401, LOGIN_ERROR)
        db.execute('DELETE FROM member_rate WHERE k=?', (marker,))
        return success(row[0])

    number = mobile(data.get('phone'))
    value = password(data.get('password'))
    if path == 'register':
        name = new_name(data.get('name', ''))
        if lookup(db, name):
            db.commit()
            raise Reject(409, '该用户名已被使用，请换一个。')
        mobile_digest = tag(key(create=True), 'mobile', number)
        salt = secrets.token_bytes(24)
        verifier = app.derive(value, salt)
        # The enclosing service transaction acquires a write lock before
        # lookup. SQLite AUTOINCREMENT never recycles released identifiers.
        assigned = db.execute('''INSERT INTO members(uid,name,alias,phone_key,salt,verifier,created_at)
                            VALUES(CASE WHEN COALESCE((
                                 SELECT seq FROM sqlite_sequence WHERE name='members'),0) < ? THEN ? END,
                                 ?,?,?,?,?,?)''',
                         (FIRST,FIRST,name,name.casefold(),mobile_digest,salt,verifier,now)).lastrowid
        return success(assigned)

    # A number is only a matching value, never proof of possession. Restrict
    # the query to valid devices before resolving a number or account name.
    device = device_hash(h)
    marker = throttle(db, now, 'reset:'+(device or 'untrusted:'+source), 5, 900)
    registered = db.execute('SELECT 1 FROM member_devices WHERE device=? AND expires>?',
                            (device,now)).fetchone()
    if not registered:
        db.commit()
        raise Reject(400, RECOVERY_ERROR)
    mobile_digest = tag(key(create=False), 'mobile', number)
    params = [device, now, mobile_digest]
    clause = ''
    specified = normalized(data.get('uid',''))
    if specified:
        clause = ' AND m.uid=?' if NUM.fullmatch(specified) else ' AND m.alias=?'
        params.append(specified.casefold())
    matches = db.execute('''SELECT m.uid FROM member_devices d JOIN members m ON m.uid=d.uid
                            WHERE d.device=? AND d.expires>? AND m.phone_key=?''' + clause +
                         ' LIMIT 2', params).fetchall()
    if not matches:
        db.commit()
        raise Reject(400, RECOVERY_ERROR)
    if len(matches)>1:
        db.commit()
        raise Reject(409,'此设备上有多个账号使用该手机号，请补充账号或用户名。')
    account = str(matches[0][0])
    salt = secrets.token_bytes(24)
    verifier = app.derive(value, salt)
    db.execute('UPDATE members SET salt=?,verifier=? WHERE uid=?', (salt,verifier,account))
    db.execute('DELETE FROM sessions WHERE uid=?', (account,))
    db.execute('DELETE FROM member_devices WHERE uid=?', (account,))
    db.execute('DELETE FROM member_rate WHERE k IN (?,?)',
               (marker, hashlib.sha256(('login:'+account).encode()).hexdigest()))
    return {'reset': True}, None


def provision_teaching_member(name, salt, verifier):
    """Operator-only, one-time installation. Never exposed as a web route.

    Preserve the existing account rows, their device bindings and the high
    water mark even if the last account had been removed. No phone is bound.
    """
    name = new_name(name)
    check(isinstance(salt, bytes) and len(salt) == 24 and
          isinstance(verifier, bytes) and len(verifier) == 64, 400)
    ident = str(TEACHING_ID)
    check(ident not in app.ACCOUNTS and metrics.member(ident), 409)
    with closing(app.store()) as db, db:
        db.execute('BEGIN IMMEDIATE')
        prepare(db)
        check(not lookup(db, ident) and not lookup(db, name) and
              not db.execute('SELECT 1 FROM accounts WHERE uid=?', (ident,)).fetchone(),
              409, 'Reserved number or account name is already in use')
        # Only convert the exact original schema. Unknown custom indexes,
        # triggers or constraints must be reviewed rather than discarded.
        schema = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='members'").fetchone()[0]
        expected = SCHEMA[0].replace('IF NOT EXISTS ', '')
        old = expected.replace(f'uid={TEACHING_ID} OR ', '')
        normalize = lambda x: ''.join(x.split()).casefold()
        if normalize(schema) != normalize(expected):
            check(normalize(schema) == normalize(old) and not db.execute(
                "SELECT 1 FROM sqlite_master WHERE tbl_name='members' AND type!='table' AND sql IS NOT NULL"
            ).fetchone(), 409, 'Unexpected member schema')
            seq = db.execute("SELECT seq FROM sqlite_sequence WHERE name='members'").fetchone()
            columns = 'uid,name,alias,phone_key,salt,verifier,created_at'
            db.execute(expected.replace('members(', 'members_stage('))
            db.execute(f'INSERT INTO members_stage({columns}) SELECT {columns} FROM members')
            check(not db.execute(f'SELECT {columns} FROM members EXCEPT SELECT {columns} FROM members_stage LIMIT 1').fetchone(), 500)
            db.execute('DROP TABLE members')
            db.execute('ALTER TABLE members_stage RENAME TO members')
            if seq:
                db.execute("UPDATE sqlite_sequence SET seq=max(seq,?) WHERE name='members'", seq)
        key(create=True)
        # An empty key cannot match the non-empty HMAC generated for recovery.
        db.execute('INSERT INTO members(uid,name,alias,phone_key,salt,verifier,created_at) VALUES(?,?,?,?,?,?,?)',
                   (TEACHING_ID, name, name.casefold(), '', salt, verifier, int(time.time())))
        db.execute('DELETE FROM sessions WHERE uid=?', (ident,))
        db.execute('DELETE FROM member_devices WHERE uid=?', (TEACHING_ID,))
        check(db.execute('PRAGMA quick_check').fetchone() == ('ok',), 500)
