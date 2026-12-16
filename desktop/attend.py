"""One owner launch from a sealed private package. No automated submission."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys

runtime = Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex')
digest = '3b5d27fa797887349bf144e55dfcd1529edb0aee72f073d0f0ec1afacc7a8b56'
trial = Path(__file__).resolve().parent
app = trial / 'Marlotte Development.app'
repo = trial.parent / 'marlotte'


def sha(path):
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def fresh(path):
    if path.resolve() != runtime or path.stat().st_size != 293918848 or sha(path) != digest:
        raise SystemExit('Codex changed. Leave this conversation unopened until requalified.')


def verify():
    if not __debug__ or trial.stat().st_mode & 0o077 or trial.stat().st_uid != os.getuid():
        raise SystemExit('Private directory required.')
    for name in ('window', 'consumed', 'audit', 'records'):
        if os.path.lexists(trial / name):
            raise SystemExit('This session was reserved or consumed. Do not retry.')
    if sha(trial / 'seal') != '@SEAL@':
        raise SystemExit('Package manifest changed.')
    bundle = json.loads((trial / 'seal').read_text())
    for file, expected in bundle['files'].items():
        if sha(trial / file) != expected:
            raise SystemExit('Development package or helper changed. Rebuild before use.')
    for args, expected in [(('rev-parse','HEAD'), bundle['pin']), (('status','--porcelain'),'')]:
        assert sp.check_output(['git','--no-optional-locks',*args],cwd=repo,text=True).strip()==expected
    sp.run(['/usr/bin/codesign','--verify','--deep','--strict',app],check=True)
    assert shutil.disk_usage('/private/tmp').free > 4 * 2**30
    base = Path(bundle['base'])
    assert re.fullmatch('/private/tmp/d21-[a-z0-9_-]+',str(base)) and not os.path.lexists(base)
    fresh(runtime)
    sp.run(['/usr/bin/codesign','--verify','--strict',
            '-R=anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2" and identifier "codex"',
            runtime],check=True)
    fresh(runtime)
    return base


def attend(base):
    base.mkdir(mode=0o700)
    owned = base.stat()
    root = base / 'dev'
    with (trial / 'window').open('x') as permit:
        permit.write('\n'.join([str(root / 'workers'),str(Path.home()),digest]))
        permit.flush()
        os.fsync(permit.fileno())
    print('Open Conversations and check your connection. Existing credits may be used.')
    print('Send one text question within seven minutes. Keep Terminal open until you quit.')
    binary = app / 'Contents/MacOS/Marlotte Development'
    result = sp.run([binary], cwd=base, stdin=sp.DEVNULL, stdout=sp.DEVNULL, stderr=sp.DEVNULL,
                    env=dict(HOME=str(Path.home()),TMPDIR=str(base),PATH='/usr/bin:/bin',LANG='en_US.UTF-8'))
    assert os.path.samestat(owned,base.lstat())
    if not (root / 'audit').is_file():
        raise SystemExit('No verified session receipt. Keep the private directory and do not retry.')
    shutil.copyfile(root / 'audit',trial / 'audit')
    rows = (trial / 'audit').read_text().splitlines()
    if ('guard 0 group absent' not in rows or result.returncode or
            not any(row.endswith('reclaimed=true') for row in rows) or any((root/'workers').iterdir())):
        raise SystemExit('Cleanup or exit unverified. Preserve evidence and do not retry.')
    # Keep only the local draft store and sanitized evidence. Never replay these records.
    (root / 'records').rename(trial / 'records')
    shutil.rmtree(base)
    answered = all(rows.count(r)==1 for r in ('s61 release','s61 confirmed=true','s610 acknowledged',
                    's610 completed','s61 committed','s61 answer','desktop rendered'))
    print('Answer committed and rendered.' if answered else 'No verified displayed answer. Do not retry.')
    print('Supervised shutdown verified.')


if __name__ == '__main__':
    os.umask(0o077)
    if sys.argv[1:] not in (['--check'], ['--owner']):
        raise SystemExit('Use the sealed development launcher.')
    try:
        scratch = verify()
    except Exception:
        raise SystemExit('Preflight held. Check disk space, revision, signature and package integrity.') from None
    if sys.argv[1:] == ['--owner']:
        attend(scratch)
    else:
        print('Preflight passed without launching the application or provider.')
