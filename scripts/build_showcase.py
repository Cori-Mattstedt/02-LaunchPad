"""Stage only reviewed static showcase assets; never build or expose the application."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parent.parent
MEDIA = (
    'demo-narrated.mp4', 'demo-narrated-captioned.mp4', 'demo-captions.srt',
    'demo-captions.vtt', 'demo.webm', 'demo-poster.png', 'overview.png', 'connections.png',
    'mapping.png', 'duplicate.png', 'failure.png', 'recovery.png', 'reset.png',
    'cursor-proof.png', 'evidence.json', 'narrated-evidence.json',
    'NARRATION.md', 'NARRATED_VIDEO.md', 'watch.html',
)
FILES = ('index.html', 'showcase.css', *(f'media/{name}' for name in MEDIA))


def build(destination: Path) -> dict:
    destination = destination.resolve()
    artifacts = (ROOT / 'artifacts').resolve()
    if not destination.is_relative_to(artifacts) or destination == artifacts:
        raise ValueError('Showcase output must be a new directory under artifacts/')
    if destination.exists():
        raise FileExistsError('Use a new output directory; existing artifacts are preserved')
    manifest = {}
    for name in FILES:
        source = ROOT / 'docs' / name
        if source.is_symlink() or not source.is_file():
            raise ValueError(f'Missing or non-regular showcase asset: {name}')
        size = source.stat().st_size
        if size > 8 * 1024 * 1024:
            raise ValueError(f'Showcase asset exceeds the reviewed 8 MiB budget: {name}')
        if source.read_bytes()[:80].startswith(b'version https://git-lfs.github.com/spec/'):
            raise ValueError(f'Showcase requires actual media bytes, not an LFS pointer: {name}')
        manifest[name] = {'bytes': size, 'sha256': hashlib.sha256(source.read_bytes()).hexdigest()}
    if sum(item['bytes'] for item in manifest.values()) > 25 * 1024 * 1024:
        raise ValueError('Static showcase exceeds its 25 MiB budget')
    evidence = json.loads((ROOT / 'docs/media/narrated-evidence.json').read_text(encoding='utf-8'))
    for name, expected in evidence['outputs'].items():
        if manifest[f'media/{name}'] != expected:
            raise ValueError(f'Narrated media differs from verified evidence: {name}')
    original = manifest['media/demo.webm']['sha256']
    if original != evidence['source_video_sha256']:
        raise ValueError('Original WebM differs from the narrated source evidence')
    destination.mkdir(parents=True)
    for name in FILES:
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / 'docs' / name, target)
    (destination / '.nojekyll').touch()
    return {'files': manifest, 'total_bytes': sum(item['bytes'] for item in manifest.values())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = build(args.output)
    print(json.dumps({'files': len(result['files']) + 1, 'total_bytes': result['total_bytes'], 'output': str(args.output)}, indent=2))
