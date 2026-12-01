"""Read-only review of reachable Git history; reports locations, never private values."""
import io
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent.parent
SECRET_PATTERNS = [
    re.compile(rb'\b(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}'),
    re.compile(rb'\bAKIA[0-9A-Z]{16}\b'),
    re.compile(rb'\bsk-(?:proj-)?[A-Za-z0-9_-]{30,}'),
    re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    re.compile(rb'https?://[^\s/<>:]+:[^\s/<>@]+@[^\s/<>]+'),
]
EMAIL = re.compile(rb'[A-Za-z0-9_.+%-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}')
MACHINE_PATH = re.compile(rb'(?:[A-Za-z]:[\\/](?:Users|AI-Portfolio)[\\/]|/(?:Users|home)/[^/\s]+/)')
PRIVATE_EXTENSIONS = {'.db', '.sqlite', '.sqlite3', '.pem', '.key', '.pfx', '.p12'}


def git(*args, data=None):
    return subprocess.check_output(['git', *args], cwd=ROOT, input=data)


def review():
    objects = {}
    for line in git('rev-list', '--objects', '--all').decode().splitlines():
        oid, _, name = line.partition(' ')
        objects[oid] = name
    checked = git('cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)', data=('\n'.join(objects)+'\n').encode()).decode().splitlines()
    blobs = [(oid, int(size), objects[oid]) for oid, kind, size in (line.split() for line in checked) if kind == 'blob']
    selected = [(oid, size, name) for oid, size, name in blobs if size <= 2*1024*1024 and Path(name).suffix.lower() not in {'.png','.jpg','.jpeg','.webm','.mp4','.woff','.woff2'}]
    stream = io.BytesIO(git('cat-file', '--batch', data=('\n'.join(oid for oid, _, _ in selected)+'\n').encode()))
    findings = {'possible_secrets': [], 'private_runtime_paths': [], 'personal_email_content': [], 'machine_path_content': []}
    for oid, _, name in blobs:
        file = Path(name)
        if file.suffix.lower() in PRIVATE_EXTENSIONS or file.name.startswith('.env') and file.name != '.env.example':
            findings['private_runtime_paths'].append({'blob':oid[:12],'path':name})
    for oid, size, name in selected:
        header = stream.readline().decode().split()
        assert header[0] == oid and int(header[2]) == size
        content = stream.read(size); assert stream.read(1) == b'\n'
        location = {'blob':oid[:12], 'path':name}
        if any(pattern.search(content) for pattern in SECRET_PATTERNS): findings['possible_secrets'].append(location)
        personal = []
        for address in EMAIL.findall(content):
            domain = address.decode().rsplit('@',1)[1].lower()
            if domain.endswith('.example') or domain in {'example.com','example.org','example.net','users.noreply.github.com'}:
                continue
            personal.append(address)
        if personal: findings['personal_email_content'].append({**location,'matches':len(set(personal))})
        if MACHINE_PATH.search(content): findings['machine_path_content'].append(location)
    commits = []
    for row in git('log','--all','--format=%H%x09%ae%x09%ce').decode().splitlines():
        oid, author, committer = row.split('\t')
        if not author.endswith('@users.noreply.github.com') or not committer.endswith('@users.noreply.github.com'):
            commits.append(oid[:7])
    current = []
    names = git('ls-files','--cached','--others','--exclude-standard','-z').decode().split('\0')
    for name in sorted(set(names)-{''}):
        file = ROOT/name
        if file.is_file(): current.append({'path':name,'bytes':file.stat().st_size})
    result = {'reachable_commits':int(git('rev-list','--all','--count')),'unique_reachable_blobs':len(blobs),'historical_text_blobs_scanned':len(selected),'historical_commits_with_non_noreply_author_or_committer':commits,'history_findings':findings,'current_unignored_files':len(current),'largest_current_files':sorted(current,key=lambda f:f['bytes'],reverse=True)[:8],'limits':'Pattern-based scan of reachable history, all refs; text blobs up to 2 MiB. Binary media requires separate metadata/visual review. No matched email, secret, or machine-path values are printed.'}
    return result


if __name__ == '__main__':
    result = review()
    output = ROOT/'artifacts/publication/history-review.json'
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(result,indent=2))
    raise SystemExit(bool(result['history_findings']['possible_secrets'] or result['history_findings']['private_runtime_paths']))
