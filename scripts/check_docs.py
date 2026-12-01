"""Verify local Markdown and media-player references; do not access external URLs."""
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.targets = []

    def handle_starttag(self, _tag, attrs):
        for name, value in attrs:
            if name in {"href", "src", "poster"} and value:
                self.targets.append(value)


def main():
    names = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT).decode().split("\0")
    broken, checked = [], 0
    for name in sorted(set(names) - {""}):
        source = ROOT / name
        if not source.is_file() or source.suffix not in {".md", ".html"}:
            continue
        text = source.read_text(encoding="utf-8")
        if source.suffix == ".html":
            parser = References()
            parser.feed(text)
            targets = parser.targets
        else:
            targets = re.findall(r"\]\(([^)]+)\)", text)
        for target in targets:
            target = target.strip().strip("<>")
            parsed = urlsplit(target)
            if parsed.scheme or parsed.netloc or not parsed.path:
                continue
            checked += 1
            target_path = ROOT / unquote(parsed.path).lstrip("/") if parsed.path.startswith("/") else source.parent / unquote(parsed.path)
            if not target_path.resolve().exists():
                broken.append(f"{name}: {target}")
    print(f"Local documentation references checked: {checked}")
    for item in broken:
        print(f"BROKEN {item}")
    print("PASS" if not broken else "FAIL")
    return bool(broken)


if __name__ == "__main__":
    raise SystemExit(main())
