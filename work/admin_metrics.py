"""Page timing, login audit and opt-in assessment counts for Wenji.

The HTTP handler enforces TLS origin, JSON format and the custom header. The
reverse proxy MUST replace X-Real-IP with $remote_addr, never forward an
incoming address. Authenticated access can reference an internal account ID.
No names, URLs, phone numbers, cases, cookie values or transcripts are stored.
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
EVENT_FIELDS = {'event', 'visitor', 'session', 'route', 'seq'}
SUMMARY_FIELDS = {'id', *COUNTS}
MORE_FIELDS = {'revision', 'stage', 'test', 'general', 'unknown', 'absent'}
PAGE_SIZE = 100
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
    'CREATE INDEX IF NOT EXISTS ml_uid_at ON metric_logins(uid,at)',
    'CREATE INDEX IF NOT EXISTS ml_ip ON metric_logins(at) WHERE ip IS NOT NULL',
    # No foreign key, token or IP in common with visit rows. The deletion
    # token here is derived separately and is never sent to the dashboard.
    '''CREATE TABLE IF NOT EXISTS metric_interviews(
        item TEXT PRIMARY KEY, owner TEXT, at INTEGER, turns INTEGER,
        total INTEGER, ok INTEGER, partial INTEGER, review INTEGER, miss INTEGER)''',
    'CREATE INDEX IF NOT EXISTS mi_at ON metric_interviews(at)',
    'CREATE INDEX IF NOT EXISTS mi_owner ON metric_interviews(owner)',
    # Keep the 3.3 table layout intact. It always contains the latest counters.
    # These supplemental rows contain the first counters plus the current split.
    '''CREATE TABLE IF NOT EXISTS metric_assessments(
        item TEXT PRIMARY KEY, revision INTEGER, stage TEXT, test INTEGER,
        updated INTEGER, turns INTEGER, total INTEGER, ok INTEGER, partial INTEGER,
        review INTEGER, miss INTEGER, gtotal INTEGER, gok INTEGER, gpartial INTEGER,
        greview INTEGER, gmiss INTEGER, unknown INTEGER, absent INTEGER)''',
    'CREATE TABLE IF NOT EXISTS metric_simulations(item TEXT PRIMARY KEY)',
    'CREATE TABLE IF NOT EXISTS metric_test_visits(sid TEXT PRIMARY KEY)',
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


def cleanup(db):
    # These private tags share the retention and deletion rules of their parents.
    for table in ('metric_assessments','metric_simulations'):
        db.execute(f'DELETE FROM {table} WHERE item NOT IN (SELECT item FROM metric_interviews)')
    db.execute('DELETE FROM metric_test_visits WHERE sid NOT IN (SELECT sid FROM metric_visits)')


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
    expired = db.execute('DELETE FROM metric_visits WHERE day<?', (midnight(now)-29*DAY,)).rowcount
    expired += db.execute('DELETE FROM metric_interviews WHERE at<=?', (now-LIFETIME,)).rowcount
    if expired:
        cleanup(db)
    db.execute('DELETE FROM metric_logins WHERE at<=?', (now-LIFETIME,))
    db.execute('DELETE FROM metric_rate WHERE expires<=?', (now,))
    db.execute('DELETE FROM metric_revoked WHERE expires<=?', (now,))


# One operations-provisioned student account, outside the public allocation range.
# Membership still requires a valid session and a real row in members.
TEACHING_MEMBER = '10009'


def member(uid):
    return isinstance(uid, str) and (uid == TEACHING_MEMBER or
            bool(re.fullmatch('[1-9][0-9]{4,18}', uid) and int(uid) >= 10200))


def login(db, h, uid, method):
    """Successful sign-ins are counted independently of anonymous page activity."""
    check((uid in app.ACCOUNTS and method in ('password', 'github')) or
          (member(uid) and method == 'password'))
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
    message = '访问或问诊统计字段不合法。'
    check(isinstance(data, dict) and identifier(data.get('visitor')), 400, message)
    kind = data.get('event')
    if kind == 'forget':
        check(set(data) == {'event', 'visitor'}, 400, message)
        return
    # Automatic page timing never implies consent to share an assessment.
    basis = 'automatic' if 'automatic' in data else 'consent'
    check(kind in EVENTS and data.get(basis) is True and identifier(data.get('session'))
          and (kind != 'interview' or basis == 'consent')
          and data.get('route') in ROUTES and number(data.get('seq'), 1, 2**31-1),
          400, message)
    fields = EVENT_FIELDS | {basis}
    if kind == 'start' and 'test' in data:
        fields.add('test')
        check(type(data['test']) is bool, 400, message)
    if kind in ('beat', 'end') or 'seconds' in data:
        fields.add('seconds')
        check(number(data.get('seconds'), 0, 2**31-1), 400, message)
    if kind == 'interview':
        fields.update(('summary', 'share'))
        r = data.get('summary')
        check(data.get('share') is True and isinstance(r, dict) and set(r) in (SUMMARY_FIELDS, SUMMARY_FIELDS | MORE_FIELDS)
              and identifier(r['id']) and number(r['turns'], 1, 10000)
              and number(r['total'], 0, 2000)
              and all(number(r[k], 0, r['total']) for k in CATEGORIES)
              and sum(r[k] for k in CATEGORIES) == r['total'], 400, message)
        if 'revision' in r:
            g = r['general']
            check(type(r['test']) is bool and number(r['revision'], 1, 2**31-1)
                  and r['stage'] in ('local', 'hybrid', 'manual')
                  and (r['revision'] != 1 or r['stage'] == 'local')
                  and isinstance(g, list) and len(g)==5
                  and all(number(v, 0, r[k]) for v,k in zip(g, COUNTS[1:]))
                  and sum(g[1:]) == g[0] and number(r['unknown'], 0, r['total'])
                  and number(r['absent'], 0, r['review'])
                  and r['absent']+r['unknown'] <= r['total'], 400, message)
    check(set(data) == fields, 400, message)


def interview(db, raw, owner, item, now):
    # A token is unique to a consented assessment. Revisions do not create
    # extra visits, move the original date, or extend data retention.
    key = digest('interview:' + raw + ':' + item['id'])
    values = tuple(item[k] for k in COUNTS)
    version = item.get('revision', 1)
    if version == 1:
        new = db.execute('INSERT OR IGNORE INTO metric_interviews VALUES(?,?,?,?,?,?,?,?,?)',
                         (key, owner, now, *values)).rowcount
        if new and 'revision' in item:
            db.execute('INSERT INTO metric_assessments VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                       (key, version, 'local', item['test'], now, *values, *item['general'],
                        item['unknown'], item['absent']))
            if item['test']:
                db.execute('INSERT INTO metric_simulations VALUES(?)', (key,))
        return {'ok':True}
    previous = db.execute('''SELECT a.revision,a.turns,a.test FROM metric_assessments a
                             JOIN metric_interviews i ON i.item=a.item
                             WHERE a.item=? AND i.owner=?''', (key,owner)).fetchone()
    check(previous is not None, 409, '初评未收到或统计已过保留期限。')
    check(previous[1] == item['turns'] and previous[2] == item['test'], 400, '更新与原始问诊不符。')
    if previous[0] < version:
        db.execute('''UPDATE metric_assessments SET revision=?,stage=?,updated=?,gtotal=?,gok=?,
                      gpartial=?,greview=?,gmiss=?,unknown=?,absent=? WHERE item=?''',
                   (version,item['stage'],now,*item['general'],item['unknown'],item['absent'],key))
        db.execute('''UPDATE metric_interviews SET total=?,ok=?,partial=?,review=?,miss=?
                      WHERE item=? AND owner=?''', (*values[1:],key,owner))
    return {'ok':True}



def ingest(db, h, data, uid='', verified=False):
    """Record only allowlisted counters and the server-verified account ID."""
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
        if removed:
            cleanup(db)
        if not removed:
            # Bound unsolicited tombstones without blocking an actual erasure.
            rate(db, now, 'unused:' + (ip or 'unknown'), 240)
        db.execute('DELETE FROM metric_rate WHERE k IN (?,?)',
                   (digest('minute:' + visitor),digest('minute:assess:' + visitor)))
        db.execute('INSERT OR REPLACE INTO metric_revoked VALUES(?,?)', (revoked, now+900))
        return {'ok': True}
    if db.execute('SELECT 1 FROM metric_revoked WHERE token=?', (revoked,)).fetchone():
        return {'ok': True}
    rate(db, now, 'address:' + (ip or 'unknown'), 2400)
    if (kind=='interview' and 'revision' in data['summary']) or (kind=='start' and data.get('test')):
        # Batch assessment uploads have a different allowance than heartbeat events.
        rate(db, now, 'assess:' + visitor, 360)
    else:
        rate(db, now, visitor, 90)
    sid = digest('tab:' + data['session'] + ':' + raw)
    previous = db.execute('''SELECT day,seq,sample_at,reported,at,seconds FROM metric_visits
                     WHERE sid=? ORDER BY day DESC LIMIT 1''', (sid,)).fetchone()
    seq, route = data['seq'], data['route']
    if kind == 'interview':
        check(previous is not None, 409, '尚未收到关联访问记录。')
        return interview(db, raw, owner, data['summary'], now)
    if previous and (kind == 'start' or seq <= previous[1]):
        return {'ok': True}
    # An immediate pagehide can reach the server before the start. Count
    # one visit in either order, crediting no unverified time in that case.
    if kind == 'start' and data.get('test'):
        db.execute('INSERT OR IGNORE INTO metric_test_visits VALUES(?)',(sid,))
    if uid not in app.ACCOUNTS and not member(uid):
        uid = ''
    method = ('github' if verified and uid in app.ACCOUNTS else 'password') if uid else 'guest'
    view = int(not previous or kind in ('start', 'view'))
    sample_at, reported = (previous[2], previous[3]) if previous else (now, 0)
    # New clients explicitly report a zero baseline. Historical clients
    # without any timing sample retain the original 'unknown' duration.
    seconds = 0 if not previous and 'seconds' in data else None
    if 'seconds' in data and previous:
        elapsed = max(0, now-sample_at)
        delta = max(0, data['seconds']-reported)
        # Client and server clocks round seconds at different boundaries.
        # Recover at most one lost second without exceeding server wall time.
        if delta == elapsed + 1 and previous[0] == day:
            elapsed = min(delta, max(0, now - previous[4] - (previous[5] or 0)))
        seconds = min(delta, elapsed, MAX_HEARTBEAT)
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


def usage(db, start, summary, daily, scope='all', page=1):
    """Same metering source as model administration, independent of tracker opt-in."""
    import admin_ai as ai
    ai.tables(db)
    models = {}
    meta = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_call_meta'").fetchone()
    extend = ',b.batch,b.sample,b.elapsed' if meta else ',NULL,NULL,NULL'
    sql = 'SELECT a.opened,a.uid,a.model,a.state,a.inp,a.outp,a.charge'+extend+' FROM ai_usage a '
    if meta:
        sql += 'LEFT JOIN ai_call_meta b ON a.ticket=b.ticket '
    sql += 'WHERE a.opened>=? ORDER BY a.opened DESC,a.rowid DESC'
    calls, count = [], 0
    for at, uid, model, state, ni, no, charge, batch, sample, elapsed in db.execute(sql, (start,)):
        if scope!='all' and bool(batch)!=(scope=='test'):
            continue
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
        count += 1
        if batch:
            summary['testCalls'] += 1
        if (page-1)*PAGE_SIZE < count <= page*PAGE_SIZE:
            no_usage = pending or (failed and ni == 0)
            calls.append(dict(at=at, uid=uid, model=model, state=state, batch=batch, sample=sample, elapsed=elapsed,
                              input=None if no_usage else ni, output=None if no_usage else no,
                              cost=None if pending else charge/ai.UNIT))
    for m in models.values():
        m['cost'] /= ai.UNIT
    for row in (summary, *daily.values()):
        row['aiCost'] /= ai.UNIT
    return list(models.values()), calls


def interviews(db, start, summary, daily, scope, page):
    # No free text, no countable identity, no pseudonym is exposed to admins.
    current = dict.fromkeys(COUNTS[1:], 0)
    initial, general, other = current.copy(), current.copy(), current.copy()
    summary.update(initial=initial, general=general, other=other, updated=0,
                   testInterviews=0, segmented=0, unknown=0, absent=0)
    fields = ','.join('i.'+k for k in COUNTS)
    sql = '''SELECT i.at,''' + fields + ''',s.item IS NOT NULL,a.updated,a.stage,
             a.total,a.ok,a.partial,a.review,a.miss,a.gtotal,a.gok,a.gpartial,a.greview,a.gmiss,
             a.unknown,a.absent,a.revision
             FROM metric_interviews i LEFT JOIN metric_assessments a ON i.item=a.item
             LEFT JOIN metric_simulations s ON i.item=s.item
             WHERE i.at>=? ORDER BY i.at DESC,i.rowid DESC'''
    records = []
    for row in db.execute(sql,(start,)):
        at = row[0]
        test, updated, stage = row[7:10]
        if scope!='all' and bool(test)!=(scope=='test'):
            continue
        day = daily.get(midnight(at))
        if day is None:
            continue
        result = dict(zip(COUNTS,row[1:7]))
        for bucket in (summary,day):
            bucket['interviews'] += 1
            for k,n in result.items():
                bucket[k] += n
        summary['testInterviews'] += test
        first = dict(zip(COUNTS[1:], row[10:15])) if stage else result
        for k in initial:
            initial[k] += first[k]
        if stage:
            summary['segmented'] += 1
            summary['updated'] += int(row[22]>1)
            summary['unknown'] += row[20]
            summary['absent'] += row[21]
            for k,val in zip(COUNTS[1:], row[15:20]):
                general[k] += val
                other[k] += result[k]-val
        if (page-1)*PAGE_SIZE < summary['interviews'] <= page*PAGE_SIZE:
            entry = dict(at=at, **result)
            if stage:
                entry.update(updated=updated, stage=stage, revision=row[22], initial=first,
                             generalTotal=row[15],generalOK=row[16],unknown=row[20],absent=row[21])
            if test:
                entry['test']=True
            records.append(entry)
    return records


def report(db, uid, role, verified, data):
    check(uid in app.ACCOUNTS and role == app.ACCOUNTS[uid]['role'], 401)
    check(isinstance(data, dict) and set(data) <= {'days', 'fullIp', 'scope', 'page'}, 400, '请核对统计范围。')
    days, full = data.get('days', 7), data.get('fullIp', False)
    scope, page = data.get('scope','all'), data.get('page',1)
    check(scope in ('all','test','regular') and number(page,1,1000000),400,'请核对来源和页码。')
    check(type(days) is int and days in (1, 7, 30) and type(full) is bool, 400, '请核对统计范围。')
    check(not full or (verified is True and role == 'super'), 403, '请先用超级管理员账号通过 GitHub 验证。')
    now = int(time.time())
    start = midnight(now) - (days-1)*DAY
    prune(db, now)
    daily = {day: dict(date=date_label(day), **empty()) for day in range(start, midnight(now)+1, DAY)}
    summary = empty()
    summary['testCalls'] = 0
    segment = {'all':'','test':' AND sid IN (SELECT sid FROM metric_test_visits)',
               'regular':' AND sid NOT IN (SELECT sid FROM metric_test_visits)'}[scope]

    def visits(row, numbers):
        visitors, sessions, views, seconds, timed = numbers
        row.update(visitors=visitors, visits=sessions, views=views or 0, seconds=seconds,
                   timed=timed, avgSeconds=round(seconds/timed, 1) if timed else None)

    aggregate = '''count(DISTINCT visitor),count(DISTINCT sid),sum(views),sum(seconds),
                count(DISTINCT CASE WHEN seconds IS NOT NULL THEN sid END)
                FROM metric_visits WHERE day>=?''' + segment
    visits(summary, db.execute('SELECT '+aggregate, (start,)).fetchone())
    for day, *stats in db.execute('SELECT day,'+aggregate+' GROUP BY day', (start,)):
        if day in daily:
            visits(daily[day], stats)
    # Query one contact row per session. Only the most recent page and login
    # state are displayed; the report never exposes persistent pseudonyms.
    recents = []
    for at, last, route, views, seconds, ip, account, method, test in db.execute('''
        WITH totals AS (
            SELECT sid,min(at) AS first,max(day) AS recent,sum(views) AS pv,sum(seconds) AS duration
            FROM metric_visits WHERE day>=?''' + segment + ''' GROUP BY sid
        ) SELECT t.first,v.last,v.route,t.pv,t.duration,v.ip,v.uid,v.method,
          v.sid IN (SELECT sid FROM metric_test_visits)
          FROM totals t JOIN metric_visits v ON v.sid=t.sid AND v.day=t.recent
          ORDER BY v.at DESC,v.rowid DESC LIMIT ? OFFSET ?''', (start, PAGE_SIZE, (page-1)*PAGE_SIZE)):
        recents.append(dict(at=at, last=last, route=route, views=views, seconds=seconds,
                            ip=display_ip(ip, full), uid=account, method=method, test=bool(test)))
    for day, cnt in db.execute('''SELECT ((at+28800)/86400)*86400-28800, count(*)
            FROM metric_logins WHERE at>=? GROUP BY 1''', (start,)):
        if day in daily:
            daily[day]['logins'] = cnt
            summary['logins'] += cnt
    logins = [dict(at=at, uid=account, method=method, ip=display_ip(ip, full))
              for at, account, method, ip in db.execute('''SELECT at,uid,method,ip
              FROM metric_logins WHERE at>=? ORDER BY at DESC,rowid DESC LIMIT ? OFFSET ?''',
                      (start, PAGE_SIZE, (page-1)*PAGE_SIZE))]
    records=interviews(db,start,summary,daily,scope,page)
    models,calls=usage(db,start,summary,daily,scope,page)
    return dict(days=days, generatedAt=now, fullIp=full, summary=summary, daily=list(daily.values()),
                scope=scope, page=page, pageSize=PAGE_SIZE, visits=recents, logins=logins,
                interviews=records, models=models, calls=calls)


if __name__ == '__main__':
    import pwd
    if (sys.argv[1:] != ['prune'] or pwd.getpwuid(os.geteuid()).pw_name != 'wenjiadmin'
            or not app.STORE.is_file() or app.STORE.is_symlink()):
        raise SystemExit('Use admin_metrics.py prune as wenjiadmin on the configured host.')
    os.umask(0o077)
    with closing(sqlite3.connect(app.STORE, timeout=10)) as connection, connection:
        prune(connection)
