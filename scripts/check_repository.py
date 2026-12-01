"""Bounded local publication check. Never prints matched secret values or emails."""
import hashlib
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parent.parent
AUDIT = "docs/audits/2026-11-30_LaunchPad_Claude_PreFix_Audit.md"
AUDIT_LF_SHA256 = "12c40510b5ebf1dce991b061ad86f35bd6ba7ccecf736ecbfa673789bcb511d1"
POST_AUDIT = "docs/audits/POST_FIX_AUDIT.md"
POST_AUDIT_SHA256 = "82bc6d0ba6465bdf5d2f19f4965c9c73d2171643f926b2ec52ce8aaa1238be32"
PATTERNS = [re.compile(r"\b(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}"),
            re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
            re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{30,}"),
            re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")]


def audit_matches(data: bytes, expected_lf_hash: str) -> bool:
    """Permit Git's CRLF/LF checkout conversion, not content edits; never write files."""
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest() == expected_lf_hash


def main():
    candidates = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=ROOT).decode().split("\0")
    findings = []
    for name in set(candidates) - {""}:
        path = ROOT / name
        if not path.is_file():
            continue
        if path.suffix.lower() in {".db", ".sqlite", ".sqlite3", ".pem", ".key"} or path.name.startswith(".env") and path.name != ".env.example":
            findings.append({"path": name, "issue": "private runtime or credential file is not ignored"})
        if path.suffix.lower() in {".jpg", ".png", ".bundle", ".webm", ".mp4"}:
            continue
        content = path.read_text(encoding="utf-8", errors="replace")
        if any(pattern.search(content) for pattern in PATTERNS):
            findings.append({"path": name, "issue": "possible non-demo secret; review locally"})
    authors = subprocess.check_output(["git", "log", "--format=%ae"], cwd=ROOT, text=True).splitlines()
    personal_commits = sum(not address.endswith("@users.noreply.github.com") for address in authors)
    result = {"possible_secret_or_private_file_findings": findings,
              "license_present": (ROOT / "LICENSE").is_file(),
              "public_pre_fix_audit_matches_release": audit_matches((ROOT / AUDIT).read_bytes(), AUDIT_LF_SHA256),
              "public_post_fix_audit_matches_release": audit_matches((ROOT / POST_AUDIT).read_bytes(), POST_AUDIT_SHA256),
              "audit_comparison": "Integrity of explicitly labeled public redacted copies after CRLF/LF normalization; private originals are retained separately",
              "historical_commits_with_non_noreply_email": personal_commits,
              "limits": "Pattern check of current tracked and unignored files only; not a full secret-history scan. Remote visibility and CI status are not checked."}
    print(json.dumps(result, indent=2))
    return 1 if findings or not result["public_pre_fix_audit_matches_release"] or not result["public_post_fix_audit_matches_release"] or not result["license_present"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
