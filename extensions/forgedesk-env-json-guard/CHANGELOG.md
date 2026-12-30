# Changelog

All notable changes to **ForgeDesk Env & JSON Guard** will be documented in this file.

## [0.1.0] - 2026-12-30

### Added
- `ForgeDesk: Validate Current .env File` command with diagnostics for duplicate keys, missing `=`, invalid key names, empty values, unquoted whitespace, and sensitive secret prefixes.
- `ForgeDesk: Format & Check Current JSON` command with syntax line/column reporting, same-scope duplicate-key detection, confirmation guard before dropping duplicates, and 2-space formatting.
- `ForgeDesk: Convert Selected CSV to Markdown Table` command with RFC 4180 quoting support, delimiter detection, and pipe escaping.
- Pure zero-dependency validator module (`lib/validators.js`) and Node.js unit tests.
