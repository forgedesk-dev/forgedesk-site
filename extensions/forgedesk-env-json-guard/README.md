# ForgeDesk Env & JSON Guard

A free, lightweight, zero-dependency VS Code extension that catches common `.env` and JSON bugs locally and converts selected CSV snippets straight into Markdown tables.

No telemetry, no external runtime packages, no cloud uploads — everything runs locally in VS Code.

Built by **[ForgeDesk](https://forgedesk-7pd.pages.dev)** — fast, private browser utilities for everyday dev & ops workflows.

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`):

1. **`ForgeDesk: Validate Current .env File`** (`forgedeskEnvJsonGuard.validateEnv`)
   - Flags duplicate keys with first-definition line references
   - Flags missing `=` assignments and invalid key names
   - Warns on empty values and unquoted whitespace
   - Warns on common secret-key prefixes (`sk-`, `sk_live_`, `ghp_`, `github_pat_`, `AKIA`, `ASIA`, `xoxb-`, `AIza`, `glpat-`, etc.)
   - Populates the VS Code Problems panel and Output channel

2. **`ForgeDesk: Format & Check Current JSON`** (`forgedeskEnvJsonGuard.formatAndCheckJson`)
   - Validates JSON syntax with exact line/column diagnostics
   - Scans the JSON structure for **duplicate keys** inside the same object scope (which `JSON.parse` alone silently overwrites!)
   - Prompts before formatting if duplicate keys would be collapsed
   - Pretty-prints clean JSON with 2-space indentation

3. **`ForgeDesk: Convert Selected CSV to Markdown Table`** (`forgedeskEnvJsonGuard.csvToMarkdown`)
   - Converts the active editor selection into a GitHub-Flavored Markdown table
   - Handles quoted fields, escaped quotes (`""`), embedded newlines, pipe escaping (`|`), and ragged rows
   - Auto-detects comma, tab, or semicolon delimiters

## Running Unit Tests

The core validators live in `lib/validators.js` with zero dependencies:

```bash
npm test
```

## More Free Utilities

Explore fast, zero-login browser tools at **[forgedesk.pages.dev](https://forgedesk-7pd.pages.dev)**.

## License

MIT — Copyright (c) 2026 ForgeDesk
