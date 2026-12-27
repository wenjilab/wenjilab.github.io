"""Pin recoverable source snapshots and resolve an explicit Pages restore request.

Only the current main branch runs this helper. No historical code runs in
the job that writes tags. A backup names source, not a successful deployment.
"""
import os
import re
import subprocess
from pathlib import Path

FIRST = 'a552df1321c9a11e77d571c7713355e9384c667c'  # first complete Pages source
PREFIX = 'refs/tags/backup-'
TAG = re.compile(r'backup-(?:v[0-9]+\.[0-9]+\.[0-9]+|source)-[0-9a-f]{12}')
VERSION = re.compile(r"""\bAPP_VERSION\s*=\s*['"](\d+\.\d+\.\d+)['"]""")


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def remote_tags():
    refs = git('ls-remote', '--refs', 'origin', PREFIX + '*')
    return {ref: sha for sha, ref in (line.split() for line in refs.splitlines())}


def snapshot(sha):
    # A broken intermediate commit must not prevent recovery of a good version.
    file = subprocess.run(['git', 'show', sha + ':work/contract.js'], capture_output=True)
    version = VERSION.search(file.stdout.decode('utf8', errors='replace'))
    label = 'v' + version[1] if version else 'source'
    return f'backup-{label}-{sha[:12]}'


def main():
    head = os.environ['GITHUB_SHA']
    if os.environ['GITHUB_REF'] != 'refs/heads/main' or head != git('rev-parse', 'HEAD'):
        raise SystemExit('Only main may prepare a release.')
    # A queued run, old manual rerun or a force-pushed branch must not replace production.
    if git('ls-remote', '--refs', 'origin', 'refs/heads/main').split()[0] != head:
        raise SystemExit('main has moved. Run the workflow from the latest main.')
    revisions = git('rev-list', '--first-parent', '--reverse', FIRST + '^..' + head).splitlines()
    if not revisions or revisions[0] != FIRST:
        raise SystemExit('Expected the complete published history.')
    restore = os.environ.get('RESTORE_TAG', '').strip()
    if restore and not TAG.fullmatch(restore):
        raise SystemExit('Use a complete backup tag from the repository Tags page.')
    existing = remote_tags()
    # Protect all intervening revisions even if Actions coalesced several pushes.
    expected = {}
    for sha in revisions:
        tag = snapshot(sha)
        ref = 'refs/tags/' + tag
        if ref in existing and existing[ref] != sha:
            raise SystemExit('Conflicting backup tag: ' + tag)
        expected[ref] = sha
    target = head
    if restore:
        ref = 'refs/tags/' + restore
        target = existing.get(ref)
        if not target or target != expected.get(ref) or snapshot(target) != restore:
            raise SystemExit('The requested backup was not verified against main.')
    missing = [f'{sha}:{ref}' for ref, sha in expected.items() if ref not in existing]
    if missing:
        # No force, deletion or partial update. Check the remote again before building.
        git('push', '--atomic', 'origin', *missing)
    verified = remote_tags()
    if not expected.items() <= verified.items():
        raise SystemExit('Backup verification failed. Website deployment stopped.')
    tag = snapshot(target)
    if verified.get('refs/tags/' + tag) != target:
        raise SystemExit('Source and backup do not match.')
    # A self-contained, verified Git bundle remains usable without network access.
    # Never archive a working tree, local Git configuration or runner credentials.
    folder = Path(os.environ['RUNNER_TEMP']) / 'wenji-backup'
    folder.mkdir()
    bundle = str(folder / 'wenji.bundle')
    git('fetch', '--no-tags', 'origin', PREFIX + '*:' + PREFIX + '*')
    git('bundle', 'create', bundle, 'HEAD', *expected)
    git('bundle', 'verify', bundle)
    refs = {ref: sha for sha, ref in (line.split() for line in git('bundle', 'list-heads', bundle).splitlines())}
    if refs != {'HEAD': head, **expected}:
        raise SystemExit('Incomplete Git bundle.')
    (folder / 'versions.tsv').write_text('tag\tcommit\n' + ''.join(
        f'{ref.removeprefix("refs/tags/")}\t{sha}\n' for ref, sha in expected.items()))
    with Path(os.environ['GITHUB_OUTPUT']).open('a') as out:
        print(f'source={target}', file=out)
        print(f'tag={tag}', file=out)
    url = os.environ['GITHUB_SERVER_URL'] + '/' + os.environ['GITHUB_REPOSITORY']
    with Path(os.environ['GITHUB_STEP_SUMMARY']).open('a') as summary:
        print('### 问迹源码备份\n', file=summary)
        print(f'已核实 {len(expected)} 个快照，本次新增 {len(missing)} 个。', file=summary)
        print(f'\n本次选用 [{tag}]({url}/tree/{tag}) · [下载源码]({url}/archive/refs/tags/{tag}.zip) · [查看全部备份]({url}/tags)', file=summary)
        print('\n以下是最近的源码快照。选择回退目标前，请核对相应的成功发布记录。\n', file=summary)
        for ref, sha in list(expected.items())[-10:][::-1]:
            print(f'- `{ref.removeprefix("refs/tags/")}` · [{sha[:12]}]({url}/commit/{sha})', file=summary)
    print(f'Verified {len(expected)} source snapshots. Selected {tag} ({target}).')


if __name__ == '__main__':
    main()
