#!/usr/bin/env python3
"""Zero-dependency CLI linter for .env files (CI-friendly exit codes).

Built by ForgeDesk: https://forgedesk-7pd.pages.dev
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

VERSION = "0.1.0"

KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_.-]*$")
INLINE_COMMENT_RE = re.compile(r"\s+#")

SECRET_KEY_HINT_RE = re.compile(
    r"(SECRET|TOKEN|PASSWORD|PASSWD|PWD|API_KEY|APIKEY|PRIVATE_KEY|ACCESS_KEY|CREDENTIAL)",
    re.IGNORECASE,
)

PLACEHOLDER_VALUES = {
    "changeme",
    "change_me",
    "change-me",
    "replace_me",
    "replace-me",
    "your_api_key",
    "your-api-key",
    "your_secret",
    "your-secret",
    "your_token",
    "your-token",
    "example",
    "example_secret",
    "placeholder",
    "todo",
    "tbd",
    "dummy",
    "xxx",
    "xxxx",
    "123456",
    "password",
    "secret",
}

SECRET_PREFIX_RULES: tuple[tuple[str, str], ...] = (
    ("sk_live_", "live secret key prefix (sk_live_)"),
    ("sk_test_", "test secret key prefix (sk_test_)"),
    ("pk_live_", "live publishable key prefix (pk_live_)"),
    ("sk-", "API secret prefix (sk-)"),
    ("ghp_", "GitHub token prefix (ghp_)"),
    ("gho_", "GitHub OAuth token prefix (gho_)"),
    ("ghu_", "GitHub user token prefix (ghu_)"),
    ("ghs_", "GitHub installation token prefix (ghs_)"),
    ("ghr_", "GitHub refresh token prefix (ghr_)"),
    ("github_pat_", "GitHub fine-grained PAT prefix (github_pat_)"),
    ("AKIA", "AWS access key prefix (AKIA)"),
    ("ASIA", "AWS temporary key prefix (ASIA)"),
    ("xoxb-", "Slack bot token prefix (xoxb-)"),
    ("xoxp-", "Slack user token prefix (xoxp-)"),
    ("AIza", "Google API key prefix (AIza)"),
    ("glpat-", "GitLab token prefix (glpat-)"),
)


def parse_env_text(text: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Parse .env text into (entries, syntax_issues)."""
    cleaned = text.lstrip("\ufeff")
    lines = cleaned.splitlines()
    entries: list[dict[str, Any]] = []
    issues: list[dict[str, Any]] = []

    for idx, raw_line in enumerate(lines, start=1):
        trimmed = raw_line.strip()
        if not trimmed or trimmed.startswith("#"):
            continue

        candidate = trimmed[7:].lstrip() if trimmed.startswith("export ") else trimmed
        if "=" not in candidate:
            issues.append(
                {
                    "severity": "error",
                    "code": "missing_equals",
                    "line": idx,
                    "key": None,
                    "message": f"Missing '=' assignment on line {idx}.",
                }
            )
            continue

        key, raw_value = candidate.split("=", 1)
        key = key.strip()
        raw_value = raw_value.strip()

        if not key or not KEY_RE.match(key):
            issues.append(
                {
                    "severity": "error",
                    "code": "invalid_key",
                    "line": idx,
                    "key": key,
                    "message": f"Invalid environment variable key '{key}' on line {idx}.",
                }
            )
            continue

        quoted = len(raw_value) >= 2 and raw_value[0] == raw_value[-1] and raw_value[0] in {'"', "'"}
        if quoted:
            value = raw_value[1:-1]
        else:
            match = INLINE_COMMENT_RE.search(raw_value)
            value = raw_value[: match.start()].rstrip() if match else raw_value

        entries.append(
            {
                "key": key,
                "value": value,
                "raw_value": raw_value,
                "line": idx,
                "quoted": quoted,
            }
        )

    return entries, issues


def _is_placeholder_secret(key: str, value: str) -> bool:
    low = value.strip().lower()
    if low.startswith("<") and low.endswith(">"):
        return True
    if low in PLACEHOLDER_VALUES:
        return True
    if SECRET_KEY_HINT_RE.search(key) and (
        low.startswith("your_")
        or low.startswith("your-")
        or low.startswith("replace_")
        or low.startswith("replace-")
        or "placeholder" in low
        or "changeme" in low
    ):
        return True
    return False


def lint_env_text(
    text: str,
    example_text: str | None = None,
    file_label: str = ".env",
) -> dict[str, Any]:
    """Lint a .env file's text and optionally compare keys against a .env.example."""
    entries, issues = parse_env_text(text)
    seen: dict[str, int] = {}

    for entry in entries:
        key = entry["key"]
        value = entry["value"]
        line = entry["line"]
        quoted = entry["quoted"]

        if key in seen:
            first_line = seen[key]
            issues.append(
                {
                    "severity": "error",
                    "code": "duplicate_key",
                    "line": line,
                    "key": key,
                    "message": f"Duplicate key '{key}' on line {line} (first defined on line {first_line}).",
                }
            )
        else:
            seen[key] = line

        if value.strip() == "":
            issues.append(
                {
                    "severity": "warning",
                    "code": "empty_value",
                    "line": line,
                    "key": key,
                    "message": f"Empty value for '{key}' on line {line}.",
                }
            )
            continue

        if not quoted and any(ch.isspace() for ch in value):
            issues.append(
                {
                    "severity": "warning",
                    "code": "unquoted_space",
                    "line": line,
                    "key": key,
                    "message": f"Unquoted whitespace in value for '{key}' on line {line}; wrap in quotes.",
                }
            )

        if _is_placeholder_secret(key, value):
            issues.append(
                {
                    "severity": "warning",
                    "code": "placeholder_secret",
                    "line": line,
                    "key": key,
                    "message": f"Risky placeholder value for '{key}' on line {line}.",
                }
            )

        for prefix, label in SECRET_PREFIX_RULES:
            if value.startswith(prefix):
                issues.append(
                    {
                        "severity": "warning",
                        "code": "secret_prefix",
                        "line": line,
                        "key": key,
                        "message": f"Key '{key}' on line {line} starts with a sensitive {label}.",
                    }
                )
                break

    if example_text is not None:
        example_entries, _ = parse_env_text(example_text)
        example_keys = list(dict.fromkeys(e["key"] for e in example_entries))
        actual_keys = set(seen.keys())

        for key in example_keys:
            if key not in actual_keys:
                issues.append(
                    {
                        "severity": "error",
                        "code": "missing_key",
                        "line": 0,
                        "key": key,
                        "message": f"Key '{key}' from example file is missing in '{file_label}'.",
                    }
                )

        example_key_set = set(example_keys)
        for key, line in seen.items():
            if key not in example_key_set:
                issues.append(
                    {
                        "severity": "warning",
                        "code": "extra_key",
                        "line": line,
                        "key": key,
                        "message": f"Key '{key}' on line {line} is not listed in example file.",
                    }
                )

    issues.sort(key=lambda item: (item["line"], item["code"]))
    error_count = sum(1 for item in issues if item["severity"] == "error")
    warning_count = sum(1 for item in issues if item["severity"] == "warning")

    return {
        "file": file_label,
        "valid": error_count == 0,
        "key_count": len(seen),
        "error_count": error_count,
        "warning_count": warning_count,
        "issues": issues,
    }


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="env-guard",
        description="Zero-dependency linter for .env files (by ForgeDesk: https://forgedesk-7pd.pages.dev)",
    )
    parser.add_argument(
        "files",
        nargs="*",
        default=[".env"],
        help="Path(s) to .env file(s) to check (default: .env)",
    )
    parser.add_argument(
        "-e",
        "--example",
        help="Compare keys against a reference .env.example file",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero on warnings as well as errors",
    )
    parser.add_argument(
        "--format",
        choices=("text", "json"),
        default="text",
        help="Output format (default: text)",
    )
    parser.add_argument(
        "-v",
        "--version",
        action="version",
        version=f"env-guard {VERSION}",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    example_text: str | None = None
    if args.example:
        example_path = Path(args.example)
        if not example_path.is_file():
            print(f"Error: example file not found: {args.example}", file=sys.stderr)
            return 2
        example_text = example_path.read_text(encoding="utf-8")

    results: list[dict[str, Any]] = []
    for file_arg in args.files:
        target = Path(file_arg)
        if not target.is_file():
            print(f"Error: file not found: {file_arg}", file=sys.stderr)
            return 2
        content = target.read_text(encoding="utf-8")
        results.append(lint_env_text(content, example_text=example_text, file_label=file_arg))

    total_errors = sum(r["error_count"] for r in results)
    total_warnings = sum(r["warning_count"] for r in results)

    if args.format == "json":
        payload = {
            "files": results,
            "error_count": total_errors,
            "warning_count": total_warnings,
            "ok": total_errors == 0 and (not args.strict or total_warnings == 0),
        }
        print(json.dumps(payload, indent=2))
    else:
        for res in results:
            print(
                f"{res['file']}: {res['key_count']} key(s), "
                f"{res['error_count']} error(s), {res['warning_count']} warning(s)"
            )
            for issue in res["issues"]:
                loc = f"line {issue['line']}" if issue["line"] > 0 else "missing"
                print(
                    f"  [{issue['severity'].upper()}] {loc} ({issue['code']}) {issue['message']}"
                )

    if total_errors > 0:
        return 1
    if args.strict and total_warnings > 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
