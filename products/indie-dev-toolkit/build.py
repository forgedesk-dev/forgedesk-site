"""
ForgeDesk — Indie Dev CLI & Cheat-Sheet Toolkit (T014) Builder
Generates:
  - 4 standalone, zero-dependency Python CLI utilities in ./output/tools/
  - Realistic sample inputs in ./output/sample_data/
  - Automated unittest smoke suite ./output/smoke_test.py (executed during build!)
  - 5-page print-ready A4 PDF cheat-sheet pack (Regex, HTTP, Git, SQL, CSS)
  - 1280x720 store cover thumbnail (preview_cover.png)
  - BUYER_QUICK_START.md
  - ForgeDesk_Indie_Dev_Toolkit_v1.zip
  - ./manifest.json with SHA-256 hashes and smoke-test verification results

Run with:
    python build.py
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "output"
TOOLS_DIR = OUTPUT_DIR / "tools"
SAMPLE_DIR = OUTPUT_DIR / "sample_data"
for d in (OUTPUT_DIR, TOOLS_DIR, SAMPLE_DIR):
    d.mkdir(parents=True, exist_ok=True)

PRODUCT_NAME = "Indie Dev CLI & Cheat-Sheet Toolkit"
PRODUCT_VERSION = "v1.0"
ZIP_NAME = "ForgeDesk_Indie_Dev_Toolkit_v1.zip"
PDF_NAME = "ForgeDesk_Dev_CheatSheet_Pack.pdf"
COVER_NAME = "preview_cover.png"
QUICKSTART_NAME = "BUYER_QUICK_START.md"
SMOKE_TEST_NAME = "smoke_test.py"


# ---------------------------------------------------------------------------
# Font Helpers
# ---------------------------------------------------------------------------
def _find_font(candidates: list[str]) -> str | None:
    for d in (Path(r"C:\Windows\Fonts"), Path("/usr/share/fonts"), Path("/Library/Fonts")):
        if not d.exists():
            continue
        for name in candidates:
            p = d / name
            if p.exists():
                return str(p)
    return None


def get_pil_font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if mono:
        candidates = ["consolab.ttf", "consola.ttf", "CascadiaMono.ttf"] if bold else ["consola.ttf", "CascadiaMono.ttf"]
    elif bold:
        candidates = ["segoeuib.ttf", "arialbd.ttf", "calibrib.ttf", "DejaVuSans-Bold.ttf"]
    else:
        candidates = ["segoeui.ttf", "arial.ttf", "calibri.ttf", "DejaVuSans.ttf"]
    path = _find_font(candidates)
    return ImageFont.truetype(path, size) if path else ImageFont.load_default()


def register_pdf_fonts() -> tuple[str, str, str]:
    reg_path = _find_font(["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"])
    bold_path = _find_font(["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"])
    mono_path = _find_font(["consola.ttf", "DejaVuSansMono.ttf"])
    try:
        if reg_path and bold_path:
            pdfmetrics.registerFont(TTFont("FD-Sans", reg_path))
            pdfmetrics.registerFont(TTFont("FD-Sans-Bold", bold_path))
            mono = "Courier"
            if mono_path:
                pdfmetrics.registerFont(TTFont("FD-Mono", mono_path))
                mono = "FD-Mono"
            return "FD-Sans", "FD-Sans-Bold", mono
    except Exception:
        pass
    return "Helvetica", "Helvetica-Bold", "Courier"


# ---------------------------------------------------------------------------
# Tool 1: csv_clean_split.py
# ---------------------------------------------------------------------------
CSV_CLEAN_SPLIT_PY = '''#!/usr/bin/env python3
"""
csv_clean_split.py — Zero-dependency CSV cleaner, deduplicator, and chunk splitter.

Examples:
    python csv_clean_split.py input.csv -o cleaned.csv
    python csv_clean_split.py input.csv -o out_dir/ --split-rows 500 --dedupe-by email
    python csv_clean_split.py input.csv -o cleaned.csv --no-snake --stats
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path


def to_snake_case(header: str) -> str:
    s = header.strip().lstrip("\\ufeff")
    s = re.sub(r"[^a-zA-Z0-9]+", "_", s)
    s = re.sub(r"([a-z0-9])([A-Z])", r"\\1_\\2", s)
    s = re.sub(r"_+", "_", s).strip("_").lower()
    return s or "column"


def clean_headers(raw_headers: list[str], snake: bool = True) -> list[str]:
    seen: dict[str, int] = {}
    result: list[str] = []
    for idx, h in enumerate(raw_headers, start=1):
        base = to_snake_case(h) if snake else (h.strip().lstrip("\\ufeff") or f"column_{idx}")
        count = seen.get(base, 0)
        seen[base] = count + 1
        result.append(base if count == 0 else f"{base}_{count + 1}")
    return result


def process_csv(
    in_path: Path,
    out_path: Path,
    delimiter: str = ",",
    snake: bool = True,
    dedupe: bool = True,
    dedupe_by: str | None = None,
    split_rows: int = 0,
) -> dict:
    with in_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f, delimiter=delimiter)
        try:
            raw_header = next(reader)
        except StopIteration:
            return {"input_rows": 0, "output_rows": 0, "empty_dropped": 0, "duplicates_dropped": 0, "files": []}

        headers = clean_headers(raw_header, snake=snake)
        col_count = len(headers)

        dedupe_idx: int | None = None
        if dedupe_by:
            target = to_snake_case(dedupe_by) if snake else dedupe_by.strip()
            if target not in headers:
                raise ValueError(f"--dedupe-by column {dedupe_by!r} not found in headers: {headers}")
            dedupe_idx = headers.index(target)

        input_rows = 0
        empty_dropped = 0
        duplicates_dropped = 0
        seen_keys: set[tuple[str, ...] | str] = set()
        kept_rows: list[list[str]] = []

        for raw_row in reader:
            input_rows += 1
            cleaned = [cell.strip() for cell in raw_row]
            if len(cleaned) < col_count:
                cleaned.extend([""] * (col_count - len(cleaned)))
            elif len(cleaned) > col_count:
                cleaned = cleaned[:col_count]

            if not any(cleaned):
                empty_dropped += 1
                continue

            if dedupe or dedupe_idx is not None:
                key: tuple[str, ...] | str = cleaned[dedupe_idx].lower() if dedupe_idx is not None else tuple(cleaned)
                if key in seen_keys:
                    duplicates_dropped += 1
                    continue
                seen_keys.add(key)

            kept_rows.append(cleaned)

    written_files: list[str] = []
    if split_rows and split_rows > 0:
        out_path.mkdir(parents=True, exist_ok=True)
        total_chunks = max(1, (len(kept_rows) + split_rows - 1) // split_rows)
        stem = in_path.stem
        for i in range(total_chunks):
            chunk = kept_rows[i * split_rows : (i + 1) * split_rows]
            part_file = out_path / f"{stem}_part_{i + 1:03d}.csv"
            with part_file.open("w", encoding="utf-8", newline="") as wf:
                writer = csv.writer(wf, delimiter=delimiter)
                writer.writerow(headers)
                writer.writerows(chunk)
            written_files.append(str(part_file))
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8", newline="") as wf:
            writer = csv.writer(wf, delimiter=delimiter)
            writer.writerow(headers)
            writer.writerows(kept_rows)
        written_files.append(str(out_path))

    return {
        "headers": headers,
        "input_rows": input_rows,
        "output_rows": len(kept_rows),
        "empty_dropped": empty_dropped,
        "duplicates_dropped": duplicates_dropped,
        "files": written_files,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Clean, normalize, deduplicate, and optionally split CSV files.")
    parser.add_argument("input", type=Path, help="Input CSV file path")
    parser.add_argument("-o", "--output", type=Path, required=True, help="Output CSV path (or directory when --split-rows is used)")
    parser.add_argument("-d", "--delimiter", default=",", help="CSV delimiter (default: ',')")
    parser.add_argument("--no-snake", action="store_true", help="Keep original header casing instead of snake_case")
    parser.add_argument("--no-dedupe", action="store_true", help="Do not drop duplicate rows")
    parser.add_argument("--dedupe-by", default=None, help="Deduplicate by a single column name (case-insensitive)")
    parser.add_argument("--split-rows", type=int, default=0, help="Split output into chunk CSVs with at most N rows each")
    parser.add_argument("--stats", action="store_true", help="Print summary stats as JSON to stdout")
    args = parser.parse_args(argv)

    if not args.input.exists():
        print(f"Error: input file not found: {args.input}", file=sys.stderr)
        return 1

    try:
        stats = process_csv(
            args.input,
            args.output,
            delimiter=args.delimiter,
            snake=not args.no_snake,
            dedupe=not args.no_dedupe,
            dedupe_by=args.dedupe_by,
            split_rows=args.split_rows,
        )
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    if args.stats:
        print(json.dumps(stats, indent=2))
    else:
        print(
            f"Cleaned {stats['input_rows']} -> {stats['output_rows']} rows "
            f"(dropped {stats['empty_dropped']} empty, {stats['duplicates_dropped']} duplicates) "
            f"-> {len(stats['files'])} file(s)"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
'''


# ---------------------------------------------------------------------------
# Tool 2: json_to_ts.py
# ---------------------------------------------------------------------------
JSON_TO_TS_PY = '''#!/usr/bin/env python3
"""
json_to_ts.py — Zero-dependency JSON to TypeScript interface/type generator.

Infers nested interfaces, merges object shapes across arrays (marking optional
keys with '?'), handles unions and nullables, and outputs clean formatted TS.

Examples:
    python json_to_ts.py response.json --root-name ApiResponse
    python json_to_ts.py response.json --root-name User --readonly --type-alias -o types.ts
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ISO_DATE_RE = re.compile(r"^\\d{4}-\\d{2}-\\d{2}(?:[T ]\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})?)?$")
IDENT_RE = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]*$")


def pascal_case(name: str) -> str:
    parts = re.split(r"[^a-zA-Z0-9]+", name.strip())
    out = "".join(p[:1].upper() + p[1:] for p in parts if p)
    if not out:
        return "Item"
    if out[0].isdigit():
        out = "T" + out
    return out


def singularize(name: str) -> str:
    if name.endswith("ies") and len(name) > 4:
        return name[:-3] + "y"
    if name.endswith("s") and not name.endswith("ss") and len(name) > 2:
        return name[:-1]
    return name


def format_prop_name(key: str) -> str:
    return key if IDENT_RE.match(key) else json.dumps(key)


class TypeBuilder:
    def __init__(self, export: bool = True, readonly: bool = False, type_alias: bool = False) -> None:
        self.export = export
        self.readonly = readonly
        self.type_alias = type_alias
        self.definitions: dict[str, dict[str, tuple[str, bool, bool]]] = {}
        self.order: list[str] = []

    def _unique_name(self, desired: str) -> str:
        base = pascal_case(desired)
        if base not in self.definitions:
            return base
        idx = 2
        while f"{base}{idx}" in self.definitions:
            idx += 1
        return f"{base}{idx}"

    def infer(self, value: Any, name_hint: str) -> tuple[str, bool]:
        """Return (ts_type, is_iso_date)."""
        if value is None:
            return "null", False
        if isinstance(value, bool):
            return "boolean", False
        if isinstance(value, (int, float)):
            return "number", False
        if isinstance(value, str):
            return "string", bool(ISO_DATE_RE.match(value))
        if isinstance(value, list):
            if not value:
                return "unknown[]", False
            if all(isinstance(el, dict) for el in value):
                iface = self._build_object(value, singularize(name_hint))
                return f"{iface}[]", False
            elem_types: list[str] = []
            has_date = False
            for el in value:
                t, d = self.infer(el, singularize(name_hint))
                has_date = has_date or d
                if t not in elem_types:
                    elem_types.append(t)
            if len(elem_types) == 1:
                return f"{elem_types[0]}[]", has_date
            return f"({' | '.join(elem_types)})[]", has_date
        if isinstance(value, dict):
            return self._build_object([value], name_hint), False
        return "unknown", False

    def _build_object(self, objs: list[dict[str, Any]], name_hint: str) -> str:
        iface_name = self._unique_name(name_hint)
        self.definitions[iface_name] = {}

        key_order: list[str] = []
        key_counts: dict[str, int] = {}
        key_values: dict[str, list[Any]] = {}

        for obj in objs:
            for k, v in obj.items():
                if k not in key_counts:
                    key_order.append(k)
                    key_counts[k] = 0
                    key_values[k] = []
                key_counts[k] += 1
                key_values[k].append(v)

        total = len(objs)
        fields: dict[str, tuple[str, bool, bool]] = {}
        for k in key_order:
            optional = key_counts[k] < total
            types: list[str] = []
            is_date = False
            for v in key_values[k]:
                t, d = self.infer(v, f"{iface_name}_{k}")
                is_date = is_date or d
                if t not in types:
                    types.append(t)
            # Deduplicate nicely while keeping null last
            non_null = [t for t in types if t != "null"]
            if "null" in types:
                non_null.append("null")
            ts_type = " | ".join(non_null) if non_null else "unknown"
            fields[k] = (ts_type, optional, is_date)

        self.definitions[iface_name] = fields
        self.order.append(iface_name)
        return iface_name

    def render(self, root_data: Any, root_name: str) -> str:
        root_type, _ = self.infer(root_data, root_name)
        exp = "export " if self.export else ""
        ro = "readonly " if self.readonly else ""
        blocks: list[str] = []

        for name in self.order:
            fields = self.definitions[name]
            lines = [f"{exp}type {name} = {{" if self.type_alias else f"{exp}interface {name} {{"]
            for k, (ts_t, opt, is_date) in fields.items():
                comment = "  // ISO-8601 date string" if is_date and "string" in ts_t else ""
                q = "?" if opt else ""
                lines.append(f"  {ro}{format_prop_name(k)}{q}: {ts_t};{comment}")
            lines.append("};" if self.type_alias else "}")
            blocks.append("\\n".join(lines))

        if root_name not in self.definitions:
            blocks.append(f"{exp}type {pascal_case(root_name)} = {root_type};")

        return "\\n\\n".join(blocks) + "\\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Infer clean TypeScript interfaces/types from JSON.")
    parser.add_argument("input", nargs="?", type=Path, help="Input JSON file (omit to read stdin)")
    parser.add_argument("-o", "--output", type=Path, default=None, help="Output .ts file (default: stdout)")
    parser.add_argument("--root-name", default="Root", help="Root TypeScript interface/type name (default: Root)")
    parser.add_argument("--no-export", action="store_true", help="Omit 'export' keyword")
    parser.add_argument("--readonly", action="store_true", help="Prefix properties with 'readonly'")
    parser.add_argument("--type-alias", action="store_true", help="Emit 'type Foo = { ... };' instead of interfaces")
    args = parser.parse_args(argv)

    try:
        raw = args.input.read_text(encoding="utf-8") if args.input else sys.stdin.read()
        data = json.loads(raw)
    except Exception as exc:
        print(f"Error parsing JSON: {exc}", file=sys.stderr)
        return 1

    builder = TypeBuilder(export=not args.no_export, readonly=args.readonly, type_alias=args.type_alias)
    ts_code = builder.render(data, args.root_name)

    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(ts_code, encoding="utf-8")
        print(f"Wrote {len(builder.order)} interface(s) -> {args.output}")
    else:
        sys.stdout.write(ts_code)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
'''


# ---------------------------------------------------------------------------
# Tool 3: env_guard.py
# ---------------------------------------------------------------------------
ENV_GUARD_PY = '''#!/usr/bin/env python3
"""
env_guard.py — Zero-dependency .env parity auditor & secret-leak scanner.
Masks matched secret values in output so findings are safe to log in CI.

Examples:
    python env_guard.py --env .env --example .env.example
    python env_guard.py --scan-dir ./src --strict
    python env_guard.py --env .env --example .env.example --scan-dir . --format json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

SKIP_DIRS = {".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build", ".next", "coverage"}
SCAN_EXTS = {".py", ".js", ".ts", ".tsx", ".jsx", ".json", ".yaml", ".yml", ".toml", ".sh", ".env", ".cfg", ".ini"}
PLACEHOLDER_TOKENS = ("example", "your_", "change_me", "replace_me", "placeholder", "dummy", "xxxx", "<")

SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("AWS Access Key", re.compile(r"\\bAKIA[0-9A-Z]{16}\\b")),
    ("GitHub Token", re.compile(r"\\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\\b")),
    ("GitHub Fine-Grained PAT", re.compile(r"\\bgithub_pat_[A-Za-z0-9_]{22,}\\b")),
    ("Stripe Live Key", re.compile(r"\\b(?:sk|rk)_live_[A-Za-z0-9]{16,}\\b")),
    ("OpenAI-Style Key", re.compile(r"\\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\\b")),
    ("Slack Token", re.compile(r"\\bxox[baprs]-[A-Za-z0-9-]{16,}\\b")),
    ("Private Key Header", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----")),
]


def mask_secret(val: str) -> str:
    if len(val) <= 8:
        return "*" * len(val)
    return f"{val[:4]}{'*' * min(12, len(val) - 8)}{val[-4:]}"


def parse_env_file(path: Path) -> tuple[dict[str, str], list[dict]]:
    entries: dict[str, str] = {}
    issues: list[dict] = []
    for lineno, raw in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            issues.append({"severity": "warn", "kind": "malformed_line", "file": str(path), "line": lineno, "message": "Missing '=' separator"})
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val_stripped = val.strip()
        if key in entries:
            issues.append({"severity": "error", "kind": "duplicate_key", "file": str(path), "line": lineno, "message": f"Duplicate key: {key}"})
        entries[key] = val_stripped
        unquoted = len(val_stripped) >= 2 and val_stripped[0] == val_stripped[-1] and val_stripped[0] in ("'", '"')
        if val_stripped and not unquoted and (" " in val_stripped or "#" in val_stripped):
            issues.append({"severity": "warn", "kind": "unquoted_value", "file": str(path), "line": lineno, "message": f"Value for {key} contains spaces or '#' without quotes"})
    return entries, issues


def compare_env(env_path: Path, example_path: Path | None) -> list[dict]:
    findings: list[dict] = []
    env_map, env_issues = parse_env_file(env_path)
    findings.extend(env_issues)

    for k, v in env_map.items():
        cleaned = v.strip("\\"'")
        if cleaned == "":
            findings.append({"severity": "warn", "kind": "empty_value", "file": str(env_path), "message": f"Empty value for key: {k}"})

    if example_path and example_path.exists():
        ex_map, ex_issues = parse_env_file(example_path)
        findings.extend(ex_issues)
        for k in sorted(set(ex_map) - set(env_map)):
            findings.append({"severity": "error", "kind": "missing_key", "file": str(env_path), "message": f"Missing key required by example: {k}"})
        for k in sorted(set(env_map) - set(ex_map)):
            findings.append({"severity": "info", "kind": "extra_key", "file": str(env_path), "message": f"Key present in .env but missing in example: {k}"})
    return findings


def is_placeholder(text: str) -> bool:
    low = text.lower()
    return any(tok in low for tok in PLACEHOLDER_TOKENS)


def scan_directory(scan_dir: Path, max_bytes: int = 512_000) -> list[dict]:
    findings: list[dict] = []
    for path in sorted(scan_dir.rglob("*")):
        if not path.is_file():
            continue
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        if path.suffix.lower() not in SCAN_EXTS and not path.name.startswith(".env"):
            continue
        if path.stat().st_size > max_bytes:
            continue
        try:
            content = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue

        for lineno, line in enumerate(content.splitlines(), start=1):
            for label, regex in SECRET_PATTERNS:
                for match in regex.finditer(line):
                    token = match.group(0)
                    if is_placeholder(token) or is_placeholder(line):
                        continue
                    findings.append({
                        "severity": "error",
                        "kind": "secret_leak",
                        "rule": label,
                        "file": str(path),
                        "line": lineno,
                        "preview": mask_secret(token),
                        "message": f"Potential {label} detected ({mask_secret(token)})",
                    })
    return findings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit .env parity and scan code for leaked secrets (masked output).")
    parser.add_argument("--env", type=Path, default=None, help="Path to .env file")
    parser.add_argument("--example", type=Path, default=None, help="Path to .env.example template")
    parser.add_argument("--scan-dir", type=Path, default=None, help="Directory to scan for hardcoded secret patterns")
    parser.add_argument("--format", choices=("text", "json"), default="text", help="Output format")
    parser.add_argument("--strict", action="store_true", help="Exit with code 1 if any error/warn findings exist")
    args = parser.parse_args(argv)

    if not args.env and not args.scan_dir:
        parser.error("Provide --env and/or --scan-dir")

    findings: list[dict] = []
    if args.env:
        if not args.env.exists():
            print(f"Error: .env file not found: {args.env}", file=sys.stderr)
            return 2
        findings.extend(compare_env(args.env, args.example))

    if args.scan_dir:
        if not args.scan_dir.exists():
            print(f"Error: scan directory not found: {args.scan_dir}", file=sys.stderr)
            return 2
        findings.extend(scan_directory(args.scan_dir))

    errors = sum(1 for f in findings if f["severity"] == "error")
    warns = sum(1 for f in findings if f["severity"] == "warn")

    if args.format == "json":
        print(json.dumps({"summary": {"total": len(findings), "errors": errors, "warnings": warns}, "findings": findings}, indent=2))
    else:
        if not findings:
            print("[OK] Zero issues found.")
        else:
            for f in findings:
                loc = f"{f['file']}:{f['line']}" if "line" in f else f["file"]
                print(f"[{f['severity'].upper()}] {f['kind']}  {loc} — {f['message']}")
            print(f"Summary: {errors} error(s), {warns} warning(s), {len(findings)} total finding(s)")

    if args.strict and (errors > 0 or warns > 0):
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
'''


# ---------------------------------------------------------------------------
# Tool 4: svg_minify.py
# ---------------------------------------------------------------------------
SVG_MINIFY_PY = '''#!/usr/bin/env python3
"""
svg_minify.py — Zero-dependency deterministic SVG cleaner & minifier.
Strips comments, editor namespaces (inkscape/sodipodi/sketch), metadata,
empty groups/defs, redundant whitespace, and rounds numeric precision.

Examples:
    python svg_minify.py icon.svg -o icon.min.svg --stats
    python svg_minify.py ./icons/ -o ./icons_min/ --precision 2 --responsive
"""

from __future__ import annotations

import argparse
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

STRIP_NS_PREFIXES = (
    "http://www.inkscape.org/",
    "http://sodipodi.sourceforge.net/",
    "http://www.bohemiancoding.com/sketch",
    "http://ns.adobe.com/",
    "http://purl.org/dc/",
    "http://creativecommons.org/ns",
    "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
)

FLOAT_RE = re.compile(r"-?\\d*\\.\\d+")
WS_RE = re.compile(r"\\s+")


def _ns_of(tag: str) -> str:
    if tag.startswith("{") and "}" in tag:
        return tag[1:].split("}", 1)[0]
    return ""


def _local(tag: str) -> str:
    return tag.split("}", 1)[1] if "}" in tag else tag


def _is_stripped_ns(uri: str) -> bool:
    return any(uri.startswith(p) for p in STRIP_NS_PREFIXES)


def round_numbers(text: str, precision: int) -> str:
    def _fmt(m: re.Match[str]) -> str:
        num = float(m.group(0))
        if abs(num) < 1e-12:
            return "0"
        s = f"{num:.{precision}f}"
        if "." in s:
            s = s.rstrip("0").rstrip(".")
        return "0" if s in ("-0", "") else s

    return FLOAT_RE.sub(_fmt, text)


def _clean_elem(elem: ET.Element, keep_meta: bool, precision: int) -> None:
    # Remove unwanted attributes
    for attr in list(elem.attrib.keys()):
        ns = _ns_of(attr)
        loc = _local(attr)
        if ns and _is_stripped_ns(ns):
            del elem.attrib[attr]
            continue
        if loc in ("data-name", "xml:space") or attr.endswith("}space"):
            del elem.attrib[attr]
            continue
        val = elem.attrib[attr].strip()
        if loc in ("d", "points", "viewBox", "transform", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height"):
            val = round_numbers(WS_RE.sub(" ", val), precision)
            if loc == "d":
                val = re.sub(r"\\s*,\\s*", ",", val)
                val = re.sub(r"\\s*([MLHVCSQTAZmlhvcsqtaz])\\s*", r"\\1", val)
        elem.attrib[attr] = val

    # Clean text whitespace
    if elem.text and elem.text.strip() == "":
        elem.text = None
    if elem.tail and elem.tail.strip() == "":
        elem.tail = None

    # Recurse and prune unwanted/empty children
    drop_tags = {"metadata"}
    if not keep_meta:
        drop_tags.update({"title", "desc"})

    for child in list(elem):
        cns = _ns_of(child.tag)
        cloc = _local(child.tag)
        if (cns and _is_stripped_ns(cns)) or cloc in drop_tags:
            elem.remove(child)
            continue
        _clean_elem(child, keep_meta=keep_meta, precision=precision)
        if cloc in ("defs", "g") and len(child) == 0 and not (child.text or "").strip():
            # Keep empty <g> only if it carries a filter/id/class reference
            if cloc == "defs" or not any(k in child.attrib for k in ("id", "class")):
                elem.remove(child)


def minify_svg_text(raw: str, precision: int = 2, keep_meta: bool = False, responsive: bool = False) -> str:
    # Strip XML declaration, comments, and doctype before parsing
    cleaned_raw = re.sub(r"<!--.*?-->", "", raw, flags=re.DOTALL)
    cleaned_raw = re.sub(r"<\\?xml[^>]*\\?>", "", cleaned_raw, flags=re.IGNORECASE)
    cleaned_raw = re.sub(r"<!DOCTYPE[^>]*>", "", cleaned_raw, flags=re.IGNORECASE)

    ET.register_namespace("", "http://www.w3.org/2000/svg")
    ET.register_namespace("xlink", "http://www.w3.org/1999/xlink")
    root = ET.fromstring(cleaned_raw)

    _clean_elem(root, keep_meta=keep_meta, precision=precision)
    if responsive and "viewBox" in root.attrib:
        root.attrib.pop("width", None)
        root.attrib.pop("height", None)

    out = ET.tostring(root, encoding="unicode", xml_declaration=False)
    out = re.sub(r">\\s+<", "><", out).strip()
    return out


def process_file(in_file: Path, out_file: Path, precision: int, keep_meta: bool, responsive: bool) -> tuple[int, int]:
    raw = in_file.read_text(encoding="utf-8")
    minified = minify_svg_text(raw, precision=precision, keep_meta=keep_meta, responsive=responsive)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(minified, encoding="utf-8")
    return len(raw.encode("utf-8")), len(minified.encode("utf-8"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Clean and minify SVG files using Python stdlib only.")
    parser.add_argument("input", type=Path, help="Input SVG file or directory")
    parser.add_argument("-o", "--output", type=Path, required=True, help="Output SVG file or directory")
    parser.add_argument("--precision", type=int, default=2, help="Decimal precision for SVG coordinates (default: 2)")
    parser.add_argument("--keep-meta", action="store_true", help="Keep <title> and <desc> accessibility tags")
    parser.add_argument("--responsive", action="store_true", help="Strip fixed width/height when viewBox is present")
    parser.add_argument("--stats", action="store_true", help="Print byte savings summary")
    args = parser.parse_args(argv)

    if not args.input.exists():
        print(f"Error: input not found: {args.input}", file=sys.stderr)
        return 1

    try:
        if args.input.is_dir():
            svgs = sorted(args.input.glob("*.svg"))
            before_total = after_total = 0
            for f in svgs:
                b, a = process_file(f, args.output / f.name, args.precision, args.keep_meta, args.responsive)
                before_total += b
                after_total += a
            saved = before_total - after_total
            pct = (saved / before_total * 100.0) if before_total else 0.0
            print(f"Minified {len(svgs)} SVG(s): {before_total} -> {after_total} bytes (saved {saved} B / {pct:.1f}%)")
        else:
            b, a = process_file(args.input, args.output, args.precision, args.keep_meta, args.responsive)
            saved = b - a
            pct = (saved / b * 100.0) if b else 0.0
            if args.stats:
                print(f"{args.input.name}: {b} -> {a} bytes (saved {saved} B / {pct:.1f}%)")
            else:
                print(f"Wrote {args.output} ({a} bytes)")
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
'''


# ---------------------------------------------------------------------------
# Sample Data + Automated Smoke Test Suite
# ---------------------------------------------------------------------------
SAMPLE_CSV = """\ufeff  First Name , Last Name , Email Address , Role  
Elena , Rostova , elena@example.com , Designer
   ,   ,   ,  
Marcus,Chen,marcus@example.com,Developer
Elena,Rostova,elena@example.com,Designer
Priya , Nair , priya@example.com , PM
Tomasz,Nowak,tomasz@example.com,QA
Hannah,Brooks,hannah@example.com,Ops
"""

SAMPLE_JSON = json.dumps(
    {
        "requestId": "req_9042",
        "generatedAt": "2026-10-12T14:25:00Z",
        "total": 2,
        "users": [
            {
                "id": 101,
                "name": "Elena Rostova",
                "active": True,
                "plan": "pro",
                "tags": ["design", "billing"],
                "lastLogin": "2026-10-11T09:15:22Z",
            },
            {
                "id": 102,
                "name": "Marcus Chen",
                "active": False,
                "plan": None,
                "tags": ["dev"],
                "notes": "Paused until Q1",
            },
        ],
    },
    indent=2,
)

SAMPLE_ENV = """# Local dev environment (sample only)
APP_ENV=development
DATABASE_URL=postgres://localhost:5432/mydb
API_BASE_URL=https://api.example.com/v1
EMPTY_FLAG=
EXTRA_LOCAL_FLAG=true
"""

SAMPLE_ENV_EXAMPLE = """APP_ENV=development
DATABASE_URL=postgres://localhost:5432/mydb
API_BASE_URL=https://api.example.com/v1
STRIPE_WEBHOOK_SECRET=your_secret_here
EMPTY_FLAG=
"""

SAMPLE_LEAK_PY = '''# Deliberate FAKE test string for env_guard smoke test (NOT a real credential!)
APP_NAME = "demo"
FAKE_TOKEN = "ghp_" + "AbCdEfGhIjKlMnOpQrStUvWxYz1234"
REAL_SHAPE_FAKE = "AKIA" + "IOSFODNN7EXAMPLE"
# Construct test token split so static scanners don't trip on source file itself
'''

SAMPLE_SVG = """<?xml version="1.0" encoding="UTF-8"?>
<!-- Exported from vector editor with bloated metadata -->
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
     width="128" height="128" viewBox="0 0 128.0000 128.0000"
     inkscape:version="1.3.2" sodipodi:docname="badge.svg">
  <title>ForgeDesk Badge</title>
  <desc>Sample unoptimized SVG icon with extra precision and empty groups.</desc>
  <metadata>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/>
  </metadata>
  <defs>
  </defs>
  <g inkscape:label="Layer 1" inkscape:groupmode="layer" data-name="Background">
    <rect x="8.0000" y="8.0000" width="112.0000" height="112.0000" rx="20.0000" fill="#2563EB" />
    <path d="M 36.12345 64.98765 L 56.43219 84.11111 L 92.87654 44.00012"
          fill="none" stroke="#FFFFFF" stroke-width="10.0000" stroke-linecap="round" />
  </g>
  <g></g>
</svg>
"""

SMOKE_TEST_PY = '''#!/usr/bin/env python3
"""Automated smoke tests verifying all 4 ForgeDesk Indie Dev CLI utilities."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent
TOOLS = BASE / "tools"
SAMPLES = BASE / "sample_data"


def run_tool(script: str, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(TOOLS / script), *args],
        capture_output=True,
        text=True,
        check=False,
    )


class TestIndieDevToolkit(unittest.TestCase):
    def test_csv_clean_split_dedupe_and_chunks(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            out_dir = Path(td) / "chunks"
            res = run_tool(
                "csv_clean_split.py",
                str(SAMPLES / "messy_customers.csv"),
                "-o", str(out_dir),
                "--dedupe-by", "email_address",
                "--split-rows", "2",
                "--stats",
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            stats = json.loads(res.stdout)
            self.assertEqual(stats["headers"], ["first_name", "last_name", "email_address", "role"])
            self.assertEqual(stats["empty_dropped"], 1)
            self.assertEqual(stats["duplicates_dropped"], 1)
            self.assertEqual(stats["output_rows"], 5)
            self.assertEqual(len(stats["files"]), 3)

    def test_json_to_ts_infers_nested_optional_and_union(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            out_ts = Path(td) / "types.ts"
            res = run_tool(
                "json_to_ts.py",
                str(SAMPLES / "api_payload.json"),
                "--root-name", "ApiPayload",
                "--readonly",
                "-o", str(out_ts),
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            code = out_ts.read_text(encoding="utf-8")
            self.assertIn("export interface ApiPayload", code)
            self.assertIn("readonly notes?: string;", code)
            self.assertIn("plan: string | null;", code)
            self.assertIn("ISO-8601 date string", code)

    def test_env_guard_parity_and_masked_leak_detection(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            scan_dir = Path(td) / "src"
            scan_dir.mkdir()
            # Build synthetic key at runtime so test file stays clean
            fake_gh = "ghp_" + "A" * 24
            (scan_dir / "config.py").write_text(f'TOKEN = "{fake_gh}"\\n', encoding="utf-8")
            (scan_dir / "safe.py").write_text('TOKEN = "your_github_token_here"\\n', encoding="utf-8")

            res = run_tool(
                "env_guard.py",
                "--env", str(SAMPLES / "sample.env"),
                "--example", str(SAMPLES / "sample.env.example"),
                "--scan-dir", str(scan_dir),
                "--format", "json",
                "--strict",
            )
            self.assertEqual(res.returncode, 1)  # strict catches missing key + fake leak
            payload = json.loads(res.stdout)
            kinds = {f["kind"] for f in payload["findings"]}
            self.assertIn("missing_key", kinds)
            self.assertIn("secret_leak", kinds)
            self.assertNotIn(fake_gh, res.stdout)  # raw secret MUST be masked

    def test_svg_minify_reduces_bytes_and_preserves_valid_xml(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            out_svg = Path(td) / "badge.min.svg"
            res = run_tool(
                "svg_minify.py",
                str(SAMPLES / "icon_raw.svg"),
                "-o", str(out_svg),
                "--precision", "2",
                "--responsive",
                "--stats",
            )
            self.assertEqual(res.returncode, 0, res.stderr)
            raw_size = (SAMPLES / "icon_raw.svg").stat().st_size
            min_text = out_svg.read_text(encoding="utf-8")
            min_size = len(min_text.encode("utf-8"))
            self.assertLess(min_size, raw_size * 0.55)
            self.assertNotIn("inkscape", min_text)
            self.assertNotIn("<!--", min_text)
            self.assertNotIn('width="128"', min_text)
            self.assertIn("viewBox=", min_text)


if __name__ == "__main__":
    unittest.main(verbosity=2)
'''


# ---------------------------------------------------------------------------
# 5-Page Printable A4 PDF Cheat-Sheet Pack
# ---------------------------------------------------------------------------
def _draw_sheet_header(c: canvas.Canvas, w: float, h: float, tag: str, title: str, subtitle: str, accent: str, f_reg: str, f_bold: str) -> None:
    c.setFillColor(colors.HexColor("#0F172A"))
    c.rect(0, h - 27 * mm, w, 27 * mm, stroke=0, fill=1)
    c.setFillColor(colors.HexColor(accent))
    c.rect(0, h - 28.4 * mm, w, 1.4 * mm, stroke=0, fill=1)
    c.setFillColor(colors.HexColor(accent))
    c.setFont(f_bold, 8.2)
    c.drawString(16 * mm, h - 9.5 * mm, tag)
    c.setFillColor(colors.white)
    c.setFont(f_bold, 16)
    c.drawString(16 * mm, h - 17 * mm, title)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.setFont(f_reg, 8.8)
    c.drawString(16 * mm, h - 22.8 * mm, subtitle)


def _draw_sheet_footer(c: canvas.Canvas, w: float, page: int, total: int, f_reg: str) -> None:
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setLineWidth(0.5)
    c.line(16 * mm, 12.5 * mm, w - 16 * mm, 12.5 * mm)
    c.setFont(f_reg, 7.8)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawString(16 * mm, 8.5 * mm, "ForgeDesk  •  Indie Dev Cheat-Sheet Pack v1.0  (Print at 100% scale, A4)")
    c.drawRightString(w - 16 * mm, 8.5 * mm, f"Page {page} of {total}")


def _draw_card_table(
    c: canvas.Canvas,
    x: float,
    y_top: float,
    card_w: float,
    title: str,
    rows: list[tuple[str, str]],
    accent: str,
    f_reg: str,
    f_bold: str,
    f_mono: str,
    col_split: float = 0.44,
    row_h: float = 6.2 * mm,
) -> float:
    hdr_h = 7.5 * mm
    body_h = len(rows) * row_h + 2 * mm
    total_h = hdr_h + body_h

    c.setFillColor(colors.white)
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setLineWidth(0.6)
    c.roundRect(x, y_top - total_h, card_w, total_h, 2, stroke=1, fill=1)

    c.setFillColor(colors.HexColor("#F1F5F9"))
    c.rect(x + 0.3, y_top - hdr_h, card_w - 0.6, hdr_h - 0.3, stroke=0, fill=1)
    c.setFillColor(colors.HexColor(accent))
    c.rect(x, y_top - hdr_h, 1.8 * mm, hdr_h, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont(f_bold, 8.8)
    c.drawString(x + 3.8 * mm, y_top - 5.2 * mm, title)

    ry = y_top - hdr_h - 1 * mm
    split_x = x + card_w * col_split
    for i, (code, desc) in enumerate(rows):
        ry -= row_h
        if i % 2 == 1:
            c.setFillColor(colors.HexColor("#F8FAFC"))
            c.rect(x + 0.6, ry, card_w - 1.2, row_h, stroke=0, fill=1)
        c.setFont(f_mono, 7.2)
        c.setFillColor(colors.HexColor("#1D4ED8"))
        c.drawString(x + 3 * mm, ry + row_h * 0.33, code)
        c.setFont(f_reg, 7.5)
        c.setFillColor(colors.HexColor("#334155"))
        c.drawString(split_x, ry + row_h * 0.33, desc)
    return y_top - total_h


def build_cheatsheet_pdf(out_path: Path) -> None:
    f_reg, f_bold, f_mono = register_pdf_fonts()
    w, h = A4
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle("ForgeDesk Indie Dev Cheat-Sheet Pack")

    margin = 16 * mm
    gap = 6 * mm
    full_w = w - 2 * margin
    half_w = (full_w - gap) / 2

    # --- PAGE 1: REGEX ---
    _draw_sheet_header(c, w, h, "CHEAT SHEET 01  •  REGEX", "Regular Expressions Quick Reference", "Anchors, quantifiers, groups, lookarounds & copy-ready production patterns", "#2563EB", f_reg, f_bold)
    y_l = _draw_card_table(c, margin, h - 35 * mm, half_w, "CHARACTER CLASSES", [
        (r".", "Any char except newline (s flag: all)"),
        (r"\d / \D", "Digit [0-9] / Non-digit"),
        (r"\w / \W", "Word [a-zA-Z0-9_] / Non-word"),
        (r"\s / \S", "Whitespace / Non-whitespace"),
        (r"[abc]", "Any of a, b, or c"),
        (r"[^abc]", "Any char EXCEPT a, b, or c"),
        (r"[a-zA-Z]", "ASCII letter range"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.34)
    y_l = _draw_card_table(c, margin, y_l - 6 * mm, half_w, "ANCHORS & BOUNDARIES", [
        (r"^ / $", "Start / End of string (or line w/ m)"),
        (r"\b / \B", "Word boundary / Non-boundary"),
        (r"\A / \Z", "Strict start / end of entire string"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.34)
    _draw_card_table(c, margin, y_l - 6 * mm, half_w, "GROUPS & LOOKAROUNDS", [
        (r"(abc)", "Capturing group (backref \\1)"),
        (r"(?:abc)", "Non-capturing group"),
        (r"(?P<id>...)", "Named group (JS: (?<id>...))"),
        (r"(?=abc)", "Positive lookahead"),
        (r"(?!abc)", "Negative lookahead"),
        (r"(?<=abc)", "Positive lookbehind"),
        (r"(?<!abc)", "Negative lookbehind"),
    ], "#06B6D4", f_reg, f_bold, f_mono, 0.36)

    rx = margin + half_w + gap
    y_r = _draw_card_table(c, rx, h - 35 * mm, half_w, "QUANTIFIERS", [
        (r"* / *?", "0 or more (greedy / lazy)"),
        (r"+ / +?", "1 or more (greedy / lazy)"),
        (r"? / ??", "0 or 1 optional (greedy / lazy)"),
        (r"{n}", "Exactly n times"),
        (r"{n,}", "n or more times"),
        (r"{n,m}", "Between n and m times"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.32)
    y_r = _draw_card_table(c, rx, y_r - 6 * mm, half_w, "COMMON FLAGS", [
        (r"i", "Case-insensitive matching"),
        (r"m", "Multiline (^/$ match per line)"),
        (r"s", "Dotall (. matches newline)"),
        (r"g (JS)", "Global — find all matches"),
        (r"x (Py)", "Verbose — allow comments/spaces"),
    ], "#06B6D4", f_reg, f_bold, f_mono, 0.30)
    _draw_card_table(c, rx, y_r - 6 * mm, half_w, "GOTCHAS & TIPS", [
        (r"Escape", r"Escape . * + ? ^ $ ( ) [ ] { } | \\"),
        (r"ReDoS", "Avoid nested quantifiers like (a+)+"),
        (r"Raw str", "Always use r'...' in Python"),
        (r"Email?", "Use light check + confirmation link"),
        (r"Unicode", "Use JS /u or Py 'regex' for emoji"),
    ], "#F59E0B", f_reg, f_bold, f_mono, 0.28)

    # Full-width copy-ready patterns
    _draw_card_table(c, margin, 90 * mm, full_w, "COPY-READY PRACTICAL PATTERNS", [
        (r"^[^\s@]+@[^\s@]+\.[^\s@]+$", "Pragmatic email sanity check (always verify via email)"),
        (r"^https?://[^\s/$.?#].[^\s]*$", "HTTP/HTTPS URL quick match"),
        (r"^\d{4}-\d{2}-\d{2}$", "ISO-8601 calendar date (YYYY-MM-DD)"),
        (r"^[a-z0-9]+(?:-[a-z0-9]+)*$", "URL slug (lowercase kebab-case)"),
        (r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$", "CSS hex color (#fff or #2563EB)"),
        (r"^(?:\d{1,3}\.){3}\d{1,3}$", "IPv4 shape check (pair with range check 0-255)"),
        (r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$", "SemVer version string (e.g. 2.1.0-beta.1)"),
        (r"(?<=\b)\d{1,3}(?:,\d{3})*(?:\.\d{2})?\b", "Formatted currency/number with commas"),
        (r"\b[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\b", "UUID v1-v5 identifier"),
    ], "#10B981", f_reg, f_bold, f_mono, 0.56, row_h=6.3 * mm)

    _draw_sheet_footer(c, w, 1, 5, f_reg)
    c.showPage()

    # --- PAGE 2: HTTP STATUS CODES ---
    _draw_sheet_header(c, w, h, "CHEAT SHEET 02  •  HTTP & REST", "HTTP Status Codes & API Design Reference", "When to return each status code, idempotency matrix & caching headers", "#059669", f_reg, f_bold)
    y_h = _draw_card_table(c, margin, h - 35 * mm, full_w, "2XX SUCCESS  •  3XX REDIRECTION", [
        ("200 OK", "Standard success (GET payload, PUT/PATCH updated entity, or POST action result)"),
        ("201 Created", "Resource created — include Location header pointing to new URI"),
        ("202 Accepted", "Async job queued for processing; return job ID / polling URL"),
        ("204 No Content", "Success with empty response body (ideal for DELETE or silent updates)"),
        ("301 Moved Permanently", "Permanent redirect — clients & search engines cache new URL"),
        ("302 / 307 Redirect", "Temporary redirect (307 strictly preserves HTTP method & body)"),
        ("304 Not Modified", "Cached ETag/If-Modified-Since is still fresh — send empty body"),
    ], "#059669", f_reg, f_bold, f_mono, 0.28, row_h=6.5 * mm)

    y_h = _draw_card_table(c, margin, y_h - 6 * mm, full_w, "4XX CLIENT ERRORS", [
        ("400 Bad Request", "Malformed JSON, invalid syntax, or missing required parameter"),
        ("401 Unauthorized", "Authentication missing, invalid, or expired (needs valid login/token)"),
        ("403 Forbidden", "Authenticated, but caller lacks permission for this resource"),
        ("404 Not Found", "Resource does not exist (also used to hide existence of private IDs)"),
        ("405 Method Not Allowed", "Wrong HTTP verb — include Allow header listing supported verbs"),
        ("409 Conflict", "Duplicate unique key, stale ETag/version, or invalid state transition"),
        ("413 Payload Too Large", "Request body or file upload exceeds configured size limit"),
        ("422 Unprocessable Content", "Valid JSON syntax, but domain/field validation failed"),
        ("429 Too Many Requests", "Rate limit exceeded — include Retry-After header"),
    ], "#D97706", f_reg, f_bold, f_mono, 0.28, row_h=6.4 * mm)

    y_h = _draw_card_table(c, margin, y_h - 6 * mm, full_w, "5XX SERVER ERRORS", [
        ("500 Internal Server Error", "Unhandled exception — log trace internally, return generic safe message"),
        ("502 Bad Gateway", "Upstream service / proxy returned an invalid or empty response"),
        ("503 Service Unavailable", "Overloaded or in maintenance — pair with Retry-After when possible"),
        ("504 Gateway Timeout", "Upstream dependency timed out waiting for response"),
    ], "#E11D48", f_reg, f_bold, f_mono, 0.28, row_h=6.4 * mm)

    _draw_card_table(c, margin, y_h - 6 * mm, half_w, "HTTP VERB PROPERTIES", [
        ("GET", "Safe + Idempotent + Cacheable"),
        ("HEAD", "Safe + Idempotent (headers only)"),
        ("PUT", "Not Safe + Idempotent (replace)"),
        ("PATCH", "Not Safe + Usually non-idempotent"),
        ("POST", "Not Safe + Not Idempotent (create)"),
        ("DELETE", "Not Safe + Idempotent (remove)"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.26, row_h=6.5 * mm)

    _draw_card_table(c, rx, y_h - 6 * mm, half_w, "KEY API HEADERS", [
        ("Authorization", "Bearer <token>"),
        ("Content-Type", "application/json; charset=utf-8"),
        ("Cache-Control", "public, max-age=3600 | no-store"),
        ("ETag / If-None-Match", "Conditional caching & concurrency"),
        ("Idempotency-Key", "Safe retries on POST payments"),
        ("X-Request-Id", "Correlate logs across services"),
    ], "#06B6D4", f_reg, f_bold, f_mono, 0.44, row_h=6.5 * mm)

    _draw_sheet_footer(c, w, 2, 5, f_reg)
    c.showPage()

    # --- PAGE 3: GIT QUICK RECOVERY ---
    _draw_sheet_header(c, w, h, "CHEAT SHEET 03  •  GIT", "Git Quick Recovery & Everyday Workflows", "Fix mistakes safely with undo, restore, reflog, stash, bisect & rebase", "#7C3AED", f_reg, f_bold)
    y_g1 = _draw_card_table(c, margin, h - 35 * mm, full_w, "UNDO & FIX MISTAKES (SAFE -> CAREFUL)", [
        ("git restore <file>", "Discard unstaged working-tree edits in <file>"),
        ("git restore --staged <file>", "Unstage file from index (keep working-tree changes)"),
        ("git commit --amend --no-edit", "Add staged changes to last LOCAL commit (don't amend pushed)"),
        ("git reset --soft HEAD~1", "Undo last commit, keep changes STAGED for re-commit"),
        ("git reset --mixed HEAD~1", "Undo last commit, keep changes UNSTAGED (default reset)"),
        ("git revert <sha>", "Safe undo for SHARED branches: creates a new inverse commit"),
        ("git push --force-with-lease", "Safer force-push after rebase — refuses if remote moved"),
    ], "#7C3AED", f_reg, f_bold, f_mono, 0.40, row_h=6.9 * mm)

    y_g2 = _draw_card_table(c, margin, y_g1 - 6 * mm, full_w, "TIME MACHINE & RESCUE (REFLOG)", [
        ("git reflog", "Show history of HEAD moves — recovers 'lost' commits/resets"),
        ("git switch -c rescue <sha>", "Create a safe branch pointing to a recovered commit SHA"),
        ("git fsck --lost-found", "Locate dangling commits/blobs after accidental hard reset"),
        ("git cherry-pick <sha>", "Copy one specific commit onto your current branch"),
        ("git cherry-pick --abort", "Cancel a conflicted cherry-pick and restore clean state"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.40, row_h=6.9 * mm)

    y_g3 = _draw_card_table(c, margin, y_g2 - 6 * mm, half_w, "STASH & TEMP WORK", [
        ("git stash push -u -m 'wip'", "Stash tracked + untracked"),
        ("git stash list", "List saved stashes"),
        ("git stash pop", "Apply & remove top stash"),
        ("git stash apply stash@{1}", "Apply older stash, keep it"),
        ("git stash show -p", "Inspect diff inside stash"),
        ("git worktree add ../fix main", "Parallel checkout dir"),
    ], "#06B6D4", f_reg, f_bold, f_mono, 0.56, row_h=6.8 * mm)

    _draw_card_table(c, rx, y_g2 - 6 * mm, half_w, "DEBUG & INSPECT", [
        ("git log --oneline --graph -20", "Compact branch view"),
        ("git log -S 'fnName' -p", "Find commit adding text"),
        ("git blame -L 10,30 file", "Line-level authorship"),
        ("git diff --staged", "Review staged changes"),
        ("git bisect start / bad / good", "Binary-search a bug"),
        ("git clean -fdn", "Dry-run untracked cleanup"),
    ], "#059669", f_reg, f_bold, f_mono, 0.56, row_h=6.8 * mm)

    _draw_card_table(c, margin, y_g3 - 6 * mm, full_w, "REBASE & CONFLICT SURVIVAL RULES", [
        ("git fetch origin && git rebase origin/main", "Replay local branch cleanly on top of latest main"),
        ("git rebase -i HEAD~4", "Squash / reword / reorder last 4 local commits before PR"),
        ("git rebase --abort", "Escape hatch: restore branch exactly as it was before rebase"),
        ("git config --global rerere.enabled true", "Remember conflict resolutions automatically on future rebases"),
        ("Rule of thumb", "Never rebase/amend shared commits others pulled. Use git revert instead."),
    ], "#F59E0B", f_reg, f_bold, f_mono, 0.44, row_h=7.0 * mm)

    _draw_sheet_footer(c, w, 3, 5, f_reg)
    c.showPage()

    # --- PAGE 4: SQL ESSENTIALS ---
    _draw_sheet_header(c, w, h, "CHEAT SHEET 04  •  SQL", "SQL Essentials: Joins, CTEs & Window Functions", "Portable ANSI SQL patterns for Postgres, SQLite, MySQL 8+ & DuckDB", "#0284C7", f_reg, f_bold)
    y_s1 = _draw_card_table(c, margin, h - 35 * mm, half_w, "JOIN TYPES AT A GLANCE", [
        ("INNER JOIN", "Matching rows in BOTH tables"),
        ("LEFT JOIN", "All left rows + matching right (else NULL)"),
        ("RIGHT JOIN", "All right rows + matching left (else NULL)"),
        ("FULL OUTER JOIN", "All rows from both sides"),
        ("CROSS JOIN", "Cartesian product (A × B)"),
        ("Anti-Join", "LEFT JOIN ... WHERE r.id IS NULL"),
    ], "#0284C7", f_reg, f_bold, f_mono, 0.38, row_h=6.8 * mm)

    _draw_card_table(c, rx, h - 35 * mm, half_w, "LOGICAL EXECUTION ORDER", [
        ("1. FROM / JOIN", "Build base rowset & joins"),
        ("2. WHERE", "Filter individual rows (no agg)"),
        ("3. GROUP BY", "Collapse rows into groups"),
        ("4. HAVING", "Filter grouped aggregates"),
        ("5. SELECT / WINDOW", "Compute outputs & windows"),
        ("6. ORDER / LIMIT", "Sort & slice final output"),
    ], "#059669", f_reg, f_bold, f_mono, 0.42, row_h=6.8 * mm)

    y_s2 = _draw_card_table(c, margin, y_s1 - 6 * mm, full_w, "WINDOW FUNCTIONS (NO ROW COLLAPSING)", [
        ("ROW_NUMBER() OVER (PARTITION BY u ORDER BY dt)", "Unique sequential rank 1,2,3... per group"),
        ("RANK() / DENSE_RANK() OVER (...)", "Ties share rank; DENSE leaves no gaps"),
        ("LAG(val, 1) / LEAD(val, 1) OVER (...)", "Compare current row to previous / next row"),
        ("SUM(amt) OVER (ORDER BY dt)", "Cumulative running total"),
        ("SUM(amt) OVER (PARTITION BY org)", "Group total repeated on each row (for % share)"),
        ("COUNT(*) FILTER (WHERE status='paid')", "Conditional aggregate (Postgres / SQLite 3.30+)"),
        ("COALESCE(a, b, 0) / NULLIF(x, 0)", "Null fallback / safe division denominator"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.50, row_h=6.9 * mm)

    # Code block card: CTE example + Indexing rules
    c.setFillColor(colors.HexColor("#0F172A"))
    c.roundRect(margin, y_s2 - 58 * mm, full_w, 52 * mm, 2.5, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#38BDF8"))
    c.setFont(f_bold, 8.2)
    c.drawString(margin + 5 * mm, y_s2 - 12 * mm, "READABLE CTE PATTERN — TOP PAID CUSTOMER PER MONTH")
    sql_lines = [
        "WITH monthly_spend AS (",
        "  SELECT DATE_TRUNC('month', paid_at) AS month, customer_id, SUM(amount) AS total_usd",
        "  FROM invoices WHERE status = 'paid' GROUP BY 1, 2",
        "), ranked AS (",
        "  SELECT *, ROW_NUMBER() OVER (PARTITION BY month ORDER BY total_usd DESC) AS rn",
        "  FROM monthly_spend",
        ")",
        "SELECT month, customer_id, total_usd FROM ranked WHERE rn = 1 ORDER BY month;",
    ]
    c.setFont(f_mono, 7.6)
    c.setFillColor(colors.HexColor("#E2E8F0"))
    sy = y_s2 - 20 * mm
    for line in sql_lines:
        c.drawString(margin + 5 * mm, sy, line)
        sy -= 4.4 * mm

    _draw_card_table(c, margin, y_s2 - 64 * mm, full_w, "INDEXING & PERFORMANCE CHECKLIST", [
        ("Index WHERE / JOIN FKs", "Always index foreign keys and high-selectivity filter columns"),
        ("Left-prefix rule", "Composite index (a, b) serves WHERE a=?, or WHERE a=? AND b=?"),
        ("SARGable predicates", "Avoid wrapping indexed col in functions (use range instead of YEAR(dt))"),
        ("Keyset pagination", "Prefer WHERE id > :last_id LIMIT 50 over huge OFFSET 100000"),
        ("EXPLAIN ANALYZE", "Inspect actual row counts, Seq Scans, and buffer reads before optimizing"),
        ("Select needed columns", "Skip SELECT * on wide tables to allow index-only scans & smaller payloads"),
    ], "#F59E0B", f_reg, f_bold, f_mono, 0.30, row_h=6.6 * mm)

    _draw_sheet_footer(c, w, 4, 5, f_reg)
    c.showPage()

    # --- PAGE 5: CSS FLEXBOX / GRID / CLAMP ---
    _draw_sheet_header(c, w, h, "CHEAT SHEET 05  •  MODERN CSS", "CSS Flexbox, Grid & clamp() Fluid Layout", "Responsive layouts with fewer media queries, crisp alignment & fluid scale", "#E11D48", f_reg, f_bold)
    y_c1 = _draw_card_table(c, margin, h - 35 * mm, half_w, "FLEXBOX (1D AXIS)", [
        ("display: flex", "Enable flex formatting context"),
        ("flex-direction", "row | column | row-reverse"),
        ("justify-content", "Main axis: flex-start|center|between"),
        ("align-items", "Cross axis: stretch|center|start|end"),
        ("flex-wrap: wrap", "Allow items onto multiple lines"),
        ("gap: 1rem", "Spacing between flex children"),
        ("flex: 1 1 240px", "grow | shrink | basis shorthand"),
        ("margin-inline-start:auto", "Push last nav item to edge"),
    ], "#E11D48", f_reg, f_bold, f_mono, 0.44, row_h=6.6 * mm)

    _draw_card_table(c, rx, h - 35 * mm, half_w, "CSS GRID (2D LAYOUT)", [
        ("display: grid", "Enable 2D grid context"),
        ("grid-template-columns", "Track sizes (fr, px, minmax)"),
        ("grid-template-rows", "Row track sizing"),
        ("gap: 1.5rem 1rem", "row-gap | column-gap"),
        ("place-items: center", "Shorthand align + justify items"),
        ("grid-column: span 2", "Span across 2 columns"),
        ("grid-column: 1 / -1", "Full-bleed row across all cols"),
        ("grid-auto-flow: dense", "Pack small holes cleanly"),
    ], "#2563EB", f_reg, f_bold, f_mono, 0.44, row_h=6.6 * mm)

    # Dark code block: Copy-ready responsive recipes
    c.setFillColor(colors.HexColor("#0F172A"))
    c.roundRect(margin, y_c1 - 68 * mm, full_w, 62 * mm, 2.5, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#FB7185"))
    c.setFont(f_bold, 8.2)
    c.drawString(margin + 5 * mm, y_c1 - 12 * mm, "COPY-READY RESPONSIVE CSS RECIPES (ZERO BREAKPOINT CLUTTER)")
    css_lines = [
        "/* 1. Auto-fitting card grid (never overflows mobile) */",
        ".card-grid { display: grid; gap: 1.25rem;",
        "             grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }",
        "",
        "/* 2. Dead-simple centering (vertical + horizontal) */",
        ".center    { display: grid; place-items: center; min-height: 100svh; }",
        "",
        "/* 3. Fluid typography & spacing with clamp(min, preferred, max) */",
        "h1         { font-size: clamp(2rem, 1.25rem + 3vw, 3.75rem); line-height: 1.1; }",
        ".section   { padding-block: clamp(2.5rem, 6vw, 6rem); }",
        ".container { width: min(100% - 2rem, 72rem); margin-inline: auto; }",
    ]
    c.setFont(f_mono, 7.6)
    c.setFillColor(colors.HexColor("#E2E8F0"))
    cy = y_c1 - 20 * mm
    for line in css_lines:
        c.drawString(margin + 5 * mm, cy, line)
        cy -= 4.35 * mm

    _draw_card_table(c, margin, y_c1 - 74 * mm, half_w, "FLUID CLAMP() QUICK VALUES", [
        ("Display H1", "clamp(2.2rem, 1.4rem + 3vw, 4rem)"),
        ("Section H2", "clamp(1.6rem, 1.2rem + 1.6vw, 2.5rem)"),
        ("Body Text", "clamp(0.95rem, 0.9rem + 0.2vw, 1.05rem)"),
        ("Card Pad", "clamp(1rem, 2.5vw, 2rem)"),
        ("Section Gap", "clamp(3rem, 7vw, 6.5rem)"),
    ], "#06B6D4", f_reg, f_bold, f_mono, 0.30, row_h=6.8 * mm)

    _draw_card_table(c, rx, y_c1 - 74 * mm, half_w, "LOGICAL & MODERN UNITS", [
        ("margin-inline", "Left + right (RTL-safe)"),
        ("padding-block", "Top + bottom padding"),
        ("100svh / 100dvh", "Safe / dynamic mobile height"),
        ("aspect-ratio: 16/9", "Keep media box ratio"),
        ("ch unit (65ch)", "Ideal readable line width"),
    ], "#10B981", f_reg, f_bold, f_mono, 0.42, row_h=6.8 * mm)

    _draw_card_table(c, margin, 60 * mm, full_w, "COMMON BREAKPOINT CHECKLIST & FLEX/GRID GOTCHA", [
        ("min-width: 0", "Add to flex/grid children that contain long code/URLs or ellipsis won't truncate"),
        ("auto-fit vs auto-fill", "auto-fit collapses empty tracks (stretches cards); auto-fill keeps empty slots"),
        ("Safe starting breakpoints", "sm: 640px  •  md: 768px  •  lg: 1024px  •  xl: 1280px  •  2xl: 1536px"),
        ("Container queries", "Use @container on reusable cards so components adapt to parent width, not viewport"),
    ], "#7C3AED", f_reg, f_bold, f_mono, 0.32, row_h=7.0 * mm)

    _draw_sheet_footer(c, w, 5, 5, f_reg)
    c.save()


# ---------------------------------------------------------------------------
# Store Cover Thumbnail (1280x720)
# ---------------------------------------------------------------------------
def build_cover_png(out_path: Path) -> None:
    W, H = 1280, 720
    img = Image.new("RGB", (W, H), "#0B1220")
    draw = ImageDraw.Draw(img, "RGBA")

    for x in range(0, W, 64):
        draw.line([(x, 0), (x, H)], fill=(34, 211, 238, 16), width=1)
    for y in range(0, H, 64):
        draw.line([(0, y), (W, y)], fill=(34, 211, 238, 16), width=1)

    draw.ellipse((680, -160, 1440, 620), fill=(6, 182, 212, 46))
    draw.ellipse((-120, 440, 560, 960), fill=(37, 99, 235, 38))

    f_badge = get_pil_font(17, bold=True)
    f_title = get_pil_font(54, bold=True)
    f_sub = get_pil_font(22, bold=False)
    f_feat = get_pil_font(20, bold=False)
    f_price = get_pil_font(30, bold=True)
    f_small = get_pil_font(15, bold=True)
    f_mono = get_pil_font(15, bold=False, mono=True)
    f_mono_b = get_pil_font(15, bold=True, mono=True)

    draw.rounded_rectangle((68, 58, 355, 96), radius=19, fill=(6, 182, 212, 44), outline=(34, 211, 238, 180), width=2)
    draw.text((88, 67), "FORGEDESK  •  DEV UTILITIES", fill="#67E8F9", font=f_badge)

    draw.text((68, 128), "Indie Dev CLI &", fill="#F8FAFC", font=f_title)
    draw.text((68, 192), "Cheat-Sheet Kit", fill="#22D3EE", font=f_title)

    draw.text((68, 272), "4 zero-dependency Python CLI utilities +", fill="#CBD5E1", font=f_sub)
    draw.text((68, 304), "5-page printable A4 developer reference pack.", fill="#CBD5E1", font=f_sub)

    features = [
        "csv_clean_split.py — clean, dedupe & chunk CSVs",
        "json_to_ts.py — infer strict TypeScript interfaces",
        "env_guard.py — .env parity & masked secret scan",
        "svg_minify.py — deterministic stdlib SVG optimizer",
        "5-Page PDF: Regex, HTTP, Git, SQL & Modern CSS",
    ]
    fy = 362
    for feat in features:
        draw.ellipse((70, fy + 6, 86, fy + 22), fill="#22D3EE")
        draw.text((100, fy), feat, fill="#E2E8F0", font=f_feat)
        fy += 42

    draw.rounded_rectangle((68, 594, 240, 654), radius=12, fill="#0891B2")
    draw.text((92, 606), "$11 USD", fill="#FFFFFF", font=f_price)
    draw.text((262, 613), "Zero pip deps  •  Stdlib Python 3.9+  •  Unit-tested", fill="#94A3B8", font=f_small)

    # Right terminal window mockup
    tx1, ty1, tx2, ty2 = 708, 86, 1212, 634
    draw.rounded_rectangle((tx1 + 10, ty1 + 14, tx2 + 10, ty2 + 14), radius=18, fill=(0, 0, 0, 120))
    draw.rounded_rectangle((tx1, ty1, tx2, ty2), radius=18, fill="#0E1729", outline="#2E446E", width=2)
    draw.rounded_rectangle((tx1, ty1, tx2, ty1 + 46), radius=18, fill="#16233B")
    draw.rectangle((tx1, ty1 + 28, tx2, ty1 + 46), fill="#16233B")
    for idx, col in enumerate(["#F43F5E", "#F59E0B", "#10B981"]):
        draw.ellipse((tx1 + 18 + idx * 18, ty1 + 17, tx1 + 28 + idx * 18, ty1 + 27), fill=col)
    draw.text((tx1 + 80, ty1 + 14), "terminal  —  indie-dev-toolkit", fill="#94A3B8", font=f_mono)

    term_lines = [
        ("$ python csv_clean_split.py raw.csv --stats", "#67E8F9", True),
        ("  Cleaned 7 -> 5 rows (1 empty, 1 dup)", "#10B981", False),
        ("", "#94A3B8", False),
        ("$ python json_to_ts.py api.json -o types.ts", "#67E8F9", True),
        ("  Wrote 2 interface(s) -> types.ts", "#10B981", False),
        ("", "#94A3B8", False),
        ("$ python env_guard.py --env .env --strict", "#67E8F9", True),
        ("  [ERR] missing_key: STRIPE_WEBHOOK_SECRET", "#F43F5E", False),
        ("  [ERR] secret_leak: ghp_AAAA****AAAA", "#F59E0B", False),
        ("", "#94A3B8", False),
        ("$ python svg_minify.py icon.svg --stats", "#67E8F9", True),
        ("  icon.svg: 984 -> 312 B (saved 68.3%)", "#10B981", False),
        ("", "#94A3B8", False),
        ("$ python smoke_test.py", "#67E8F9", True),
        ("  Ran 4 tests in 0.14s  —  OK", "#A7F3D0", True),
    ]
    ly = ty1 + 66
    for txt, col, is_b in term_lines:
        if txt:
            draw.text((tx1 + 22, ly), txt, fill=col, font=f_mono_b if is_b else f_mono)
        ly += 24

    # Floating PDF badge at bottom of terminal
    draw.rounded_rectangle((tx1 + 22, ty2 - 80, tx2 - 22, ty2 - 20), radius=10, fill="#1B2A48", outline="#3B82F6", width=1)
    draw.text((tx1 + 36, ty2 - 66), "BONUS: 5-PAGE A4 PDF CHEAT-SHEET PACK", fill="#93C5FD", font=f_small)
    draw.text((tx1 + 36, ty2 - 43), "Regex  •  HTTP  •  Git Rescue  •  SQL  •  CSS Clamp", fill="#E2E8F0", font=f_small)

    img.save(out_path, "PNG", optimize=True)


QUICKSTART_CONTENT = """# ForgeDesk — Indie Dev CLI & Cheat-Sheet Toolkit (Quick Start)

Thank you for purchasing the **Indie Dev CLI & Cheat-Sheet Toolkit v1.0**!

All 4 utilities use **Python 3.9+ standard library only** — zero `pip install` required.

## Contents
- `tools/csv_clean_split.py` — Strip BOM, trim whitespace, snake_case headers, drop empties/dupes, split into N-row CSV chunks.
- `tools/json_to_ts.py` — Infer clean TypeScript interfaces/types from JSON files or stdin (merges array object shapes, flags optional keys & ISO dates).
- `tools/env_guard.py` — Compare `.env` against `.env.example` and scan code directories for hardcoded secret leaks (always masks matched values!).
- `tools/svg_minify.py` — Deterministic SVG cleaner/minifier stripping editor metadata, comments, empty groups, and rounding float precision.
- `sample_data/` — Safe example inputs you can test immediately.
- `smoke_test.py` — Automated `unittest` suite verifying all 4 CLI tools.
- `ForgeDesk_Dev_CheatSheet_Pack.pdf` — 5-page print-ready A4 desk reference (Regex, HTTP, Git, SQL, Modern CSS).

## Quick Commands
```bash
# Run the included smoke tests first
python smoke_test.py

# Clean & split a messy CSV
python tools/csv_clean_split.py sample_data/messy_customers.csv -o out_chunks/ --dedupe-by email_address --split-rows 2 --stats

# Generate TypeScript interfaces from JSON
python tools/json_to_ts.py sample_data/api_payload.json --root-name ApiPayload --readonly -o types.ts

# Check .env parity (strict mode exits 1 for CI / pre-commit hooks)
python tools/env_guard.py --env sample_data/sample.env --example sample_data/sample.env.example --strict

# Minify an SVG icon
python tools/svg_minify.py sample_data/icon_raw.svg -o icon.min.svg --precision 2 --responsive --stats
```

Each tool supports `--help` for full flag documentation.
"""


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    # 1. Write 4 standalone CLI tools
    tool_files = {
        "csv_clean_split.py": CSV_CLEAN_SPLIT_PY,
        "json_to_ts.py": JSON_TO_TS_PY,
        "env_guard.py": ENV_GUARD_PY,
        "svg_minify.py": SVG_MINIFY_PY,
    }
    for fname, code in tool_files.items():
        p = TOOLS_DIR / fname
        p.write_text(code, encoding="utf-8")

    # 2. Write sample data + smoke test
    (SAMPLE_DIR / "messy_customers.csv").write_text(SAMPLE_CSV, encoding="utf-8")
    (SAMPLE_DIR / "api_payload.json").write_text(SAMPLE_JSON, encoding="utf-8")
    (SAMPLE_DIR / "sample.env").write_text(SAMPLE_ENV, encoding="utf-8")
    (SAMPLE_DIR / "sample.env.example").write_text(SAMPLE_ENV_EXAMPLE, encoding="utf-8")
    (SAMPLE_DIR / "icon_raw.svg").write_text(SAMPLE_SVG, encoding="utf-8")

    smoke_path = OUTPUT_DIR / SMOKE_TEST_NAME
    smoke_path.write_text(SMOKE_TEST_PY, encoding="utf-8")

    # 3. Execute smoke test right now!
    res = subprocess.run([sys.executable, str(smoke_path)], capture_output=True, text=True, check=False)
    if res.returncode != 0:
        raise RuntimeError(f"Smoke tests FAILED!\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}")

    # 4. Build PDF, Cover PNG, QuickStart
    pdf_path = OUTPUT_DIR / PDF_NAME
    cover_path = OUTPUT_DIR / COVER_NAME
    qs_path = OUTPUT_DIR / QUICKSTART_NAME
    zip_path = OUTPUT_DIR / ZIP_NAME

    build_cheatsheet_pdf(pdf_path)
    build_cover_png(cover_path)
    qs_path.write_text(QUICKSTART_CONTENT, encoding="utf-8")

    # 5. Validate PDF header
    assert pdf_path.read_bytes()[:5] == b"%PDF-", "Invalid PDF header!"

    # 6. Package zip deterministically
    pack_items: list[tuple[str, Path]] = []
    for fname in sorted(tool_files.keys()):
        pack_items.append((f"tools/{fname}", TOOLS_DIR / fname))
    for p in sorted(SAMPLE_DIR.iterdir()):
        if p.is_file():
            pack_items.append((f"sample_data/{p.name}", p))
    pack_items.extend([
        (SMOKE_TEST_NAME, smoke_path),
        (PDF_NAME, pdf_path),
        (QUICKSTART_NAME, qs_path),
    ])

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, fp in pack_items:
            zi = zipfile.ZipInfo(filename=arcname, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(zi, fp.read_bytes())

    with zipfile.ZipFile(zip_path, "r") as zf:
        assert zf.testzip() is None
        zip_members = zf.namelist()

    key_files = [pdf_path, cover_path, qs_path, smoke_path, zip_path] + [TOOLS_DIR / k for k in sorted(tool_files.keys())]
    manifest = {
        "product": PRODUCT_NAME,
        "sku": "T014",
        "version": PRODUCT_VERSION,
        "price_usd": 11,
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "smoke_tests": {"passed": True, "output_tail": res.stderr.strip().splitlines()[-3:]},
        "files": [
            {"name": str(p.relative_to(OUTPUT_DIR)).replace("\\", "/"), "size_bytes": p.stat().st_size, "sha256": sha256_file(p)}
            for p in key_files
        ],
        "zip_contents": zip_members,
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[OK] Built {PRODUCT_NAME} -> {zip_path} ({zip_path.stat().st_size:,} bytes)")
    print(f"     Smoke tests PASSED | ZIP entries: {len(zip_members)}")


if __name__ == "__main__":
    main()
