"""Opt-in counters, minimal login audit and teaching-service usage for Wenji.

The HTTP handler enforces TLS origin, JSON format and the custom header. The
reverse proxy MUST replace X-Real-IP with $remote_addr, never forward an
incoming address. Visitor identifiers are random client secrets. No URL, case,
student identifier, text, diagnosis, cookie or question content is recorded.
All timestamps come from the server. Functions run in the caller's transaction.
"""
import datetime as dt
from ipaddress import ip_address
import os
import re
import sqlite3
import sys
import time
from contextlib import closing

import admin_service as app
from admin_service import check, digest


DAY = 86400
LOCAL = 8 * 3600
IP_LIFETIME = 7 * DAY
LIFETIME = 30 * DAY
MAX_HEARTBEAT = 35
ROUTES = ('home', 'cases', 'evaluate', 'admin', 'other')
CATEGORIES = ('ok', 'partial', 'review', 'miss')
COUNTS = ('turns', 'total', *CATEGORIES)
EVENTS = ('start', 'view', 'beat', 'end', 'interview')
EVENT_FIELDS = {'event', 'visitor', 'session', 'route', 'consent', 'seq'}
SUMMARY_FIELDS = {'id', *COUNTS}
VALID_ID = re.compile('[0-9a-f]{32}')
SQL = (
    # A session can cover multiple Beijing calendar dates. Keep daily subtotals
    # while using distinct session/visitor counts for an entire period.
    '''CREATE TABLE IF NOT EXISTS metric_visits(
        sid TEXT, day INTEGER, visitor TEXT, at INTEGER, last INTEGER,
        route TEXT, views INTEGER, seconds INTEGER, seq INTEGER,
        sample_at INTEGER, reported INTEGER, uid TEXT, method TEXT, ip TEXT,
        PRIMARY KEY(sid,day))''',
    'CREATE INDEX IF NOT EXISTS mv_day ON metric_visits(day)',
    'CREATE INDEX IF NOT EXISTS mv_at ON metric_visits(at) WHERE ip IS NOT NULL',
    'CREATE INDEX IF NOT EXISTS mv_owner ON metric_visits(visitor)',
    'CREATE TABLE IF NOT EXISTS metric_logins(at INTEGER,uid TEXT,method TEXT,ip TEXT)',
    'CREATE INDEX IF NOT EXISTS ml_at ON metric_logins(at)',
    'CREATE INDEX IF NOT EXISTS ml_ip ON metric_logins(at) WHERE ip IS NOT NULL',
    # No foreign key, token or IP in common with visit rows. The deletion
    # token here is derived separately and is never sent to the dashboard.
    '''CREATE TABLE IF NOT EXISTS metric_interviews(
        item TEXT PRIMARY KEY, owner TEXT, at INTEGER, turns INTEGER,
        total INTEGER, ok INTEGER, partial INTEGER, review INTEGER, miss INTEGER)''',
    'CREATE INDEX IF NOT EXISTS mi_at ON metric_interviews(at)',
    'CREATE INDEX IF NOT EXISTS mi_owner ON metric_interviews(owner)',
    # Short-lived tombstones prevent in-flight requests undoing a withdrawal.
    'CREATE TABLE IF NOT EXISTS metric_revoked(token TEXT PRIMARY KEY, expires INTEGER)',
    'CREATE INDEX IF NOT EXISTS mr_at ON metric_revoked(expires)',
    'CREATE TABLE IF NOT EXISTS metric_rate(k TEXT PRIMARY KEY, expires INTEGER, n INTEGER)',
    'CREATE INDEX IF NOT EXISTS mv_expiry ON metric_rate(expires)',
)


def midnight(now):
    return (now + LOCAL) // DAY * DAY - LOCAL


def date_label(stamp):
    return dt.datetime.fromtimestamp(stamp + LOCAL, dt.timezone.utc).date().isoformat()


def address(headers):
    if hasattr(headers, 'get_all') and len(headers.get_all('X-Real-IP', [])) != 1:
        return None
    raw = headers.get('X-Real-IP', '')
    if not isinstance(raw, str) or len(raw) > 45 or '%' in raw:
        return None
    try:
        addr = ip_address(raw)
        return str(getattr(addr, 'ipv4_mapped', None) or addr)
    except ValueError:
        return None


def display_ip(raw, full):
    if not raw or full:
        return raw
    parsed = ip_address(raw)
    if parsed.version == 4:
        return raw.rsplit('.', 1)[0] + '.*'
    return ':'.join(parsed.exploded.split(':')[:3]) + ':*'


def prune(db, now=None):
    """Also callable by an independent maintenance job when the site is idle."""
    if now is None:
        now = int(time.time())
    # executescript() would incorrectly commit the outer session transaction.
    for stmt in SQL:
        db.execute(stmt)
    for table in ('metric_visits', 'metric_logins'):
        db.execute(f'UPDATE {table} SET ip=NULL WHERE ip IS NOT NULL AND at<=?',
                   (now-IP_LIFETIME,))
    db.execute('DELETE FROM metric_visits WHERE day<?', (midnight(now)-29*DAY,))
    db.execute('DELETE FROM metric_interviews WHERE at<=?', (now-LIFETIME,))
    db.execute('DELETE FROM metric_logins WHERE at<=?', (now-LIFETIME,))
    db.execute('DELETE FROM metric_rate WHERE expires<=?', (now,))
    db.execute('DELETE FROM metric_revoked WHERE expires<=?', (now,))


def login(db, h, uid, method):
    """Successful administrator login audit only, not a volunteer visit."""
    check(uid in app.ACCOUNTS and method in ('password', 'github'))
    now = int(time.time())
    prune(db, now)
    db.execute('INSERT INTO metric_logins VALUES(?,?,?,?)', (now, uid, method, address(h)))


def rate(db, now, key, limit):
    # Independently bound browser and source rates. Use a generous source
    # allowance for classes with many browsers behind one campus gateway.
    value = digest('minute:' + key)
    db.execute('''INSERT INTO metric_rate VALUES(?,?,1)
              ON CONFLICT(k) DO UPDATE SET n=n+1''', (value, now+60))
    check(db.execute('SELECT n FROM metric_rate WHERE k=?', (value,)).fetchone()[0] <= limit,
          429, '统计较频繁，请稍后再试。')


def identifier(value):
    return isinstance(value, str) and VALID_ID.fullmatch(value)


def number(value, minimum, maximum):
    return type(value) is int and minimum <= value <= maximum


def validate(data):
    message = '仅接受已同意的匿名统计字段。'
    check(isinstance(data, dict) and identifier(data.get('visitor')), 400, message)
    kind = data.get('event')
    if kind == 'forget':
        check(set(data) == {'event', 'visitor'}, 400, message)
        return
    check(kind in EVENTS and data.get('consent') is True and identifier(data.get('session'))
          and data.get('route') in ROUTES and number(data.get('seq'), 1, 2**31-1),
          400, message)
    fields = EVENT_FIELDS.copy()
    if kind in ('beat', 'end') or 'seconds' in data:
        fields.add('seconds')
        check(number(data.get('seconds'), 0, 2**31-1), 400, message)
    if kind == 'interview':
        fields.update(('summary', 'share'))
        r = data.get('summary')
        check(data.get('share') is True and isinstance(r, dict) and set(r) == SUMMARY_FIELDS
              and identifier(r['id']) and number(r['turns'], 1, 10000)
              and number(r['total'], 0, 2000)
              and all(number(r[k], 0, r['total']) for k in CATEGORIES)
              and sum(r[k] for k in CATEGORIES) == r['total'], 400, message)
    check(set(data) == fields, 400, message)


def ingest(db, h, data, uid='', verified=False):
    """Record counters only. Sessions are unrelated to login cookies."""
    check(h.get('Origin') == app.DOMAIN and h.get('X-Wenji') == 'admin-v1')
    validate(data)
    now = int(time.time())
    day = midnight(now)
    raw, kind = data['visitor'], data['event']
    visitor = digest('visit:' + raw)
    owner = digest('erase:' + raw)
    revoked = digest('revoked:' + raw)
    ip = address(h)
    prune(db, now)
    if kind == 'forget':
        removed = db.execute('DELETE FROM metric_visits WHERE visitor=?', (visitor,)).rowcount
        removed += db.execute('DELETE FROM metric_interviews WHERE owner=?', (owner,)).rowcount
        if not removed:
            # Bound unsolicited tombstones without blocking an actual erasure.
            rate(db, now, 'unused:' + (ip or 'unknown'), 240)
        db.execute('DELETE FROM metric_rate WHERE k=?', (digest('minute:' + visitor),))
        db.execute('INSERT OR REPLACE INTO metric_revoked VALUES(?,?)', (revoked, now+900))
        return {'ok': True}
    if db.execute('SELECT 1 FROM metric_revoked WHERE token=?', (revoked,)).fetchone():
        return {'ok': True}
    rate(db, now, 'address:' + (ip or 'unknown'), 2400)
    rate(db, now, visitor, 90)
    sid = digest('tab:' + data['session'] + ':' + raw)
    previous = db.execute('''SELECT day,seq,sample_at,reported FROM metric_visits
                     WHERE sid=? ORDER BY day DESC LIMIT 1''', (sid,)).fetchone()
    seq, route = data['seq'], data['route']
    if kind == 'interview':
        check(previous is not None, 409, '缺少已同意的访问记录。')
        # Hash a fresh random per-assessment ID, never a case or transcript ID.
        # A delayed packet, redraw or retry cannot inflate the count.
        item = data['summary']
        key = digest('interview:' + raw + ':' + item['id'])
        db.execute('INSERT OR IGNORE INTO metric_interviews VALUES(?,?,?,?,?,?,?,?,?)',
                   (key, owner, now, *(item[k] for k in COUNTS)))
        return {'ok': True}
    if previous and (kind == 'start' or seq <= previous[1]):
        return {'ok': True}
    if not previous and kind not in ('start', 'view'):
        return {'ok': True}
    if uid not in app.ACCOUNTS:
        uid = ''
    method = ('github' if verified else 'password') if uid else 'guest'
    view = int(kind in ('start', 'view'))
    sample_at, reported = (previous[2], previous[3]) if previous else (now, 0)
    seconds = None
    # Only elapsed time between timed samples can count. New tab loads and
    # silent disconnects have unknown duration until a timed sample arrives.
    if 'seconds' in data and previous:
        elapsed = max(0, now-sample_at)
        seconds = min(max(0, data['seconds']-reported), elapsed, MAX_HEARTBEAT)
        sample_at, reported = now, max(data['seconds'], reported)
        if previous[0] < day:
            before = max(seconds-(now-day), 0)
            if before and previous[0] == day-DAY:
                db.execute('''UPDATE metric_visits SET seconds=coalesce(seconds,0)+?
                              WHERE sid=? AND day=?''', (before, sid, day-DAY))
            seconds -= before
    if not previous or previous[0] != day:
        db.execute('INSERT INTO metric_visits VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                   (sid, day, visitor, now, now, route, view, seconds, seq, sample_at,
                    reported, uid, method, ip))
    else:
        db.execute('''UPDATE metric_visits SET last=?,route=?,views=views+?,
                      seconds=CASE WHEN ? IS NULL THEN seconds ELSE coalesce(seconds,0)+? END,
                      seq=?,sample_at=?,reported=?,uid=?,method=? WHERE sid=? AND day=?''',
                   (now, route, view, seconds, seconds, seq, sample_at, reported, uid, method,
                    sid, day))
    return {'ok': True}


def empty():
    return dict(visitors=0, visits=0, views=0, seconds=None, avgSeconds=None, timed=0,
                logins=0, interviews=0, turns=0, total=0, ok=0, partial=0, review=0, miss=0,
                aiCalls=0, aiFailed=0, aiPending=0, aiCost=0, aiInput=0, aiOutput=0)


def usage(db, start, summary, daily):
    """Same metering source as model administration, independent of tracker opt-in."""
    import admin_ai as ai
    ai.tables(db)
    models = {}
    sql = '''SELECT opened,uid,model,state,inp,outp,charge
             FROM ai_usage WHERE opened>=? ORDER BY opened DESC,rowid DESC'''
    calls = []
    for at, uid, model, state, ni, no, charge in db.execute(sql, (start,)):
        d = daily.get(midnight(at))
        if d is None:
            continue
        pending, failed = state == 'pending', state == 'failed'
        m = models.setdefault(model, dict(model=model, calls=0, failed=0, pending=0,
                                          input=0, output=0, cost=0))
        if pending:
            m['pending'] += 1
            d['aiPending'] += 1
            summary['aiPending'] += 1
        else:
            m['calls'] += 1
            m['failed'] += int(failed)
            m['input'] += ni
            m['output'] += no
            m['cost'] += charge
            for row in (summary, d):
                row['aiCalls'] += 1
                row['aiFailed'] += int(failed)
                row['aiInput'] += ni
                row['aiOutput'] += no
                row['aiCost'] += charge
        if len(calls) < 100:
            no_usage = pending or (failed and ni == 0)
            calls.append(dict(at=at, uid=uid, model=model, state=state,
                              input=None if no_usage else ni, output=None if no_usage else no,
                              cost=None if pending else charge/ai.UNIT))
    for m in models.values():
        m['cost'] /= ai.UNIT
    for row in (summary, *daily.values()):
        row['aiCost'] /= ai.UNIT
    return list(models.values()), calls


def report(db, uid, role, verified, data):
    check(uid in app.ACCOUNTS and role == app.ACCOUNTS[uid]['role'], 401)
    check(isinstance(data, dict) and set(data) <= {'days', 'fullIp'}, 400, '请核对统计范围。')
    days, full = data.get('days', 7), data.get('fullIp', False)
    check(type(days) is int and days in (1, 7, 30) and type(full) is bool, 400, '请核对统计范围。')
    check(not full or (verified is True and role == 'super'), 403, '请先用超级管理员账号通过 GitHub 验证。')
    now = int(time.time())
    start = midnight(now) - (days-1)*DAY
    prune(db, now)
    daily = {day: dict(date=date_label(day), **empty()) for day in range(start, midnight(now)+1, DAY)}
    summary = empty()

    def visits(row, numbers):
        visitors, sessions, views, seconds, timed = numbers
        row.update(visitors=visitors, visits=sessions, views=views or 0, seconds=seconds,
                   timed=timed, avgSeconds=round(seconds/timed, 1) if timed else None)

    aggregate = '''count(DISTINCT visitor),count(DISTINCT sid),sum(views),sum(seconds),
                count(DISTINCT CASE WHEN seconds IS NOT NULL THEN sid END)
                FROM metric_visits WHERE day>=?'''
    visits(summary, db.execute('SELECT '+aggregate, (start,)).fetchone())
    for day, *stats in db.execute('SELECT day,'+aggregate+' GROUP BY day', (start,)):
        if day in daily:
            visits(daily[day], stats)
    # Query one contact row per session. Only the most recent page and login
    # state are displayed; the report never exposes persistent pseudonyms.
    recents = []
    for at, last, route, views, seconds, ip, account, method in db.execute('''
        WITH totals AS (
            SELECT sid,min(at) AS first,max(day) AS recent,sum(views) AS pv,sum(seconds) AS duration
            FROM metric_visits WHERE day>=? GROUP BY sid
        ) SELECT t.first,v.last,v.route,t.pv,t.duration,v.ip,v.uid,v.method
          FROM totals t JOIN metric_visits v ON v.sid=t.sid AND v.day=t.recent
          ORDER BY v.last DESC,v.rowid DESC LIMIT 100''', (start,)):
        recents.append(dict(at=at, last=last, route=route, views=views, seconds=seconds,
                            ip=display_ip(ip, full), uid=account, method=method))
    for day, cnt in db.execute('''SELECT ((at+28800)/86400)*86400-28800, count(*)
            FROM metric_logins WHERE at>=? GROUP BY 1''', (start,)):
        if day in daily:
            daily[day]['logins'] = cnt
            summary['logins'] += cnt
    logins = [dict(at=at, uid=account, method=method, ip=display_ip(ip, full))
              for at, account, method, ip in db.execute('''SELECT at,uid,method,ip
              FROM metric_logins WHERE at>=? ORDER BY at DESC,rowid DESC LIMIT 100''', (start,))]
    for day, cnt, *counts in db.execute('''SELECT ((at+28800)/86400)*86400-28800,
            count(*),sum(turns),sum(total),sum(ok),sum(partial),sum(review),sum(miss)
            FROM metric_interviews WHERE at>=? GROUP BY 1''', (start,)):
        if day in daily:
            daily[day]['interviews'] = cnt
            summary['interviews'] += cnt
            for key, n in zip(COUNTS, counts):
                daily[day][key] = n
                summary[key] += n
    interviews = [dict(at=row[0], **dict(zip(COUNTS, row[1:])))
                  for row in db.execute('''SELECT at,turns,total,ok,partial,review,miss
                    FROM metric_interviews WHERE at>=? ORDER BY at DESC,rowid DESC LIMIT 100''',
                                        (start,))]
    models, calls = usage(db, start, summary, daily)
    return dict(days=days, generatedAt=now, fullIp=full, summary=summary, daily=list(daily.values()),
                visits=recents, logins=logins, interviews=interviews, models=models, calls=calls)


if __name__ == '__main__':
    import pwd
    if (sys.argv[1:] != ['prune'] or pwd.getpwuid(os.geteuid()).pw_name != 'wenjiadmin'
            or not app.STORE.is_file() or app.STORE.is_symlink()):
        raise SystemExit('Use admin_metrics.py prune as wenjiadmin on the configured host.')
    os.umask(0o077)
    with closing(sqlite3.connect(app.STORE, timeout=10)) as connection, connection:
        prune(connection)
