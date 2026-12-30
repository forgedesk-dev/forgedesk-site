# env-guard-cli

Zero-dependency Python CLI linter for `.env` files with CI-friendly exit codes.

Catches duplicate keys, unquoted spaces, empty values, mismatched keys vs `.env.example`, risky placeholder secrets, and common credential prefixes — using only the Python standard library.

Built by **[ForgeDesk](https://forgedesk-7pd.pages.dev)** — fast, private browser utilities for everyday dev & ops work.

## Usage

```bash
# Lint .env in the current directory
python env_guard.py .env

# Compare against .env.example and fail CI on warnings too
python env_guard.py .env --example .env.example --strict

# Machine-readable JSON report
python env_guard.py .env --format json
```

## Rules

| Code | Severity | Meaning |
| --- | --- | --- |
| `missing_equals` | error | Non-comment line is missing `=` |
| `invalid_key` | error | Variable name does not match `[A-Za-z_][A-Za-z0-9_.-]*` |
| `duplicate_key` | error | Same variable defined more than once |
| `missing_key` | error | Key exists in `--example` file but is missing in target `.env` |
| `extra_key` | warning | Key exists in target `.env` but not in `--example` file |
| `empty_value` | warning | Value is empty or blank |
| `unquoted_space` | warning | Unquoted value contains whitespace |
| `placeholder_secret` | warning | Risky placeholder value (e.g., `changeme`, `your_api_key`, `<token>`) |
| `secret_prefix` | warning | Value begins with a known token/key prefix (`sk-`, `ghp_`, `AKIA`, etc.) |

## Exit Codes

- `0` — Clean (or warnings only without `--strict`)
- `1` — Errors found (or warnings when `--strict` is passed)
- `2` — Missing file or invalid CLI arguments

## GitHub Actions Example

```yaml
- name: Lint .env contract
  run: python env_guard.py .env.production --example .env.example --strict
```

## Running Tests

```bash
python test_env_guard.py
```

## More Free Tools

Visit **[forgedesk.pages.dev](https://forgedesk-7pd.pages.dev)** for fast, zero-login browser utilities (everything runs locally in your browser).

## License

MIT — Copyright (c) 2026 ForgeDesk
