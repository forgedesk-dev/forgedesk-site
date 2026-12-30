# csv-to-md-cli

Zero-dependency Node.js CLI that converts CSV files or stdin streams into clean GitHub-Flavored Markdown tables with column alignment options.

Prefer a browser UI with zero install? Check out the **[ForgeDesk utility hub](https://forgedesk-7pd.pages.dev)** for fast, private client-side web tools and browser CSV workflows (no uploads, no login).

## Features

- Zero runtime dependencies (pure Node.js >= 18)
- Reads from a file path or `stdin`
- Full RFC 4180 quoting (commas, escaped `""`, embedded newlines)
- Auto-detects `,`, `\t` (TSV), or `;` delimiters
- Escapes pipe characters (`|`) as `\|` and collapses newlines to `<br>`
- Per-column alignment (`left`, `center`, `right`, or shorthand `l,c,r`)
- Optional `--no-header` mode and `-o` file output

## Usage

```bash
# Convert a CSV file
node cli.mjs data.csv

# Pipe from stdin with per-column alignment
printf "Name,Role,Score\nAlice,Eng,98\nBob,Ops,95\n" | node cli.mjs --align left,center,right

# Shorthand alignment and file output
node cli.mjs --align l,c,r -o table.md data.csv

# TSV input without a header row
node cli.mjs --delimiter tab --no-header rows.tsv
```

## Options

| Flag | Description |
| --- | --- |
| `-a, --align <spec>` | `left`, `center`, `right` (`l`, `c`, `r`), or comma-separated per column |
| `-d, --delimiter <char>` | Delimiter override (supports `\t` or `tab`) |
| `--no-header` | Synthesize `Col 1`, `Col 2`, ... headers and treat row 1 as data |
| `-o, --output <file>` | Write output Markdown to a file |
| `-h, --help` | Print help text |
| `-v, --version` | Print version |

## Tests

```bash
npm test
```

## Built With ForgeDesk

Part of the free open-source developer toolkit maintained by **[ForgeDesk](https://forgedesk-7pd.pages.dev)** — explore the ForgeDesk hub and web CSV / dev utilities running 100% locally in your browser.

## License

MIT — Copyright (c) 2026 ForgeDesk
