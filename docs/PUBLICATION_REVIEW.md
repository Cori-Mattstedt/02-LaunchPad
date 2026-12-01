# Public release privacy review

This distribution starts a fresh Git history using the approved GitHub noreply identity. It is a reviewed file snapshot of a verified private release, not a fork, mirror, or import of the private commit graph. Private pull requests, references, branches, tags, and Git objects are not included.

## Public records and redactions

The original independent audits, repair chronology, and engineering records are retained privately. Public copies preserve the technical findings, test outcomes, and demonstration evidence, with clear redaction notices. Machine-specific paths, private revision identifiers, and links to private CI/pull requests are removed. See [the redaction manifest](audits/PUBLIC_REDACTIONS.md).

The capture revision in the original browser evidence is explicitly redacted; the application fingerprint, synthetic event IDs, HTTP outcomes, timings, counts, and original WebM hash remain intact. The videos, screenshots, SRT, and WebVTT files are unchanged. Sanitizing provenance metadata does not imply that the footage was captured from a newly created publication commit.

## Data, credentials, and licensing

The application uses synthetic contacts, fictional SaaS brands, and deliberately public local demo credentials. They must not be reused for real integrations. No live API credentials, private keys, local runtime databases, raw TTS assets, or production logs are intended for publication.

The source remains MIT licensed. Narration production and Kokoro model attribution are documented in [video production notes](media/NARRATED_VIDEO.md); model weights and TTS tools are not distributed here. The application itself has no AI feature.

## Verification boundary

Public history and all Git objects are reviewed separately from the file snapshot before visibility changes. The current repository checker verifies the hashes of the **public redacted audit copies**, rather than asserting that those copies are byte-identical to their private originals. A bounded pattern scan is not a complete security audit; media also requires metadata and visual inspection.

The GitHub Pages workflow publishes an allowlisted static showcase from `main`, only by explicit manual dispatch with confirmation in a public repository. The FastAPI application, SQLite database, and local APIs are not hosted by Pages. See [the publication instructions](PAGES_PUBLICATION.md) and [public release record](PUBLIC_RELEASE.md).
