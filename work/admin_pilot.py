"""Run the fixed synthetic COPD comparison locally as wenjiadmin.

python3 -B work/admin_pilot.py [fixture.json] [--scenario all] [--live]
Defaults to a dry run on the full script. Live runs write one private result per
wire request, independent of the website's settings, database and spending meter.
A failed or interrupted attempt stays reserved for manual billing reconciliation.
"""
import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import admin_ai as ai

# Canonical {items,turns} from WenjiAI.copd. No other content may be sent.
FIXTURES = {
    'full': '97cb443728581b9ba965b88f3135d2c313f5a374caf3d9fee014b03308db194a',
    'omit': 'f087866642d8057319aebae47da9dccd6e092731aba865410e3ace89f43eb0b3',
    'vague': 'eb866b8c292c26f1ccb06cbab725d72cb49d27741a4265355be22eadb5879b07',
}


def prepare(raw, scenario):
    source = ai.service.request_json(raw)
    jobs = []
    for name in FIXTURES if scenario == 'all' else [scenario]:
        sample = source[name]
        canonical = json.dumps(sample, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
        if hashlib.sha256(canonical.encode()).hexdigest() != FIXTURES[name]:
            raise ValueError('Unexpected fixture')
        for model in (ai.FLASH, ai.PLUS, ai.DEEP):
            data = dict(sample, model=model, requestId=FIXTURES[name][:32])
            wire, limit = ai.build_request(data)
            ceiling = ai.amount(model, len(wire) + 1024, limit)
            info = dict(scenario=name, model=model, version=ai.VERSION, reserve=ceiling/ai.UNIT)
            jobs.append((info, data, wire))
    if sum(info['reserve'] for info, _, _ in jobs) > 1:
        raise ValueError('Pilot budget exceeded')
    return jobs


def run_one(info, data, wire, access):
    # Exclusive creation before dispatch also protects concurrent invocations.
    dest = ai.service.ROOT / ('copd-' + hashlib.sha256(wire).hexdigest() + '.json')
    try:
        fd = os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return dict(info, status='skipped', file=dest.name)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        report = dict(info, file=dest.name, at=ai.instant().isoformat(), status='unconfirmed')
        start = time.monotonic()
        try:
            code, reply = ai.invoke(access, wire)
            end = ai.instant()
            report.update(http=code, status='refused' if code != 200 else 'invalid')
            if code == 200:
                usage = reply['usage']
                n, m = usage['prompt_tokens'], usage['completion_tokens']
                if not all(type(v) is int and 0 <= v <= 2_000_000 for v in (n, m)) or not n:
                    raise ValueError()
                report.update(input=n, output=m, cost=ai.amount(data['model'], n, m, end)/ai.UNIT)
                choice, = reply['choices']
                if choice['finish_reason'] != 'stop':
                    raise ValueError()
                raw = choice['message']['content'].encode()
                rows = ai.validate_result(ai.service.request_json(raw), data)
                if access[1] in ai.encode(rows) or ai.SENSITIVE.search(ai.encode(rows)):
                    raise ValueError()
                report.update(status='ok', items=rows)
        except Exception:
            pass  # Never echo upstream failures, auth headers or malformed responses.
        report['ms'] = round(1000*(time.monotonic()-start))
        f.write(ai.encode(report)+'\n')
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('file', nargs='?', default='-')
    parser.add_argument('--scenario', choices=[*FIXTURES, 'all'], default='full')
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args(argv)
    try:
        raw = sys.stdin.buffer.read(260000) if args.file == '-' else Path(args.file).read_bytes()
        jobs = prepare(raw, args.scenario)
    except Exception:
        parser.error('仅允许问迹 v3.2 内置慢阻肺模拟问答和清单，请核对文件。')
    if not args.live:
        print(ai.encode(dict(dryRun=True, jobs=[info for info, _, _ in jobs])))
        return 0
    access = ai.credential()
    if not access:
        parser.error('未找到服务账号专用的百炼密钥，未发出请求。')
    failed = False
    for job in jobs:
        report = run_one(*job, access)
        print(ai.encode(report), flush=True)
        if report['status'] != 'ok':
            failed = True
        if report.get('http') in (401, 403, 429) or report['status'] == 'unconfirmed':
            break
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
