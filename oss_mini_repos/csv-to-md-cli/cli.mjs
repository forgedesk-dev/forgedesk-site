#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '0.1.0';

const HELP_TEXT = `csv-to-md v${VERSION} — Convert CSV to a clean Markdown table (zero dependencies)

Usage:
  csv-to-md [options] [file]
  cat data.csv | csv-to-md [options]

Options:
  -a, --align <spec>      Column alignment: left, center, right (or l, c, r)
                          Comma-separated for per-column (e.g. left,center,right)
  -d, --delimiter <char>  Field delimiter override (use \\t or "tab" for TSV)
      --no-header         Treat the first row as data and generate Col 1..N headers
  -o, --output <file>     Write Markdown table to a file instead of stdout
  -h, --help              Show this help text
  -v, --version           Show version number

Web version & more free tools: https://forgedesk-7pd.pages.dev
`;

export function detectDelimiter(text) {
  const firstLine = String(text ?? '')
    .split(/\r\n|\n|\r/)
    .find((line) => line.trim() !== '') || '';
  const candidates = [',', '\t', ';'];
  let best = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i += 1) {
      const ch = firstLine[i];
      if (ch === '"') {
        if (inQuotes && firstLine[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && ch === delim) {
        count += 1;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

export function parseCsv(text, delimiter) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  if (!input.trim()) {
    return [];
  }
  const delim = delimiter || detectDelimiter(input);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (input[i + 1] === '\n') {
        i += 1;
      }
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0 || !input.endsWith('\n')) {
    row.push(field);
    rows.push(row);
  }

  while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop();
  }

  return rows;
}

export function parseAlignSpec(spec) {
  const map = {
    l: 'left',
    left: 'left',
    c: 'center',
    center: 'center',
    centre: 'center',
    r: 'right',
    right: 'right'
  };
  const parts = String(spec ?? 'left')
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new Error('Alignment specification cannot be empty.');
  }
  const resolved = parts.map((part) => {
    if (!Object.prototype.hasOwnProperty.call(map, part)) {
      throw new Error(`Invalid alignment '${part}'. Use left, center, right (or l, c, r).`);
    }
    return map[part];
  });
  return resolved.length === 1 ? resolved[0] : resolved;
}

function escapeCell(value) {
  return String(value ?? '')
    .replace(/\r\n|\n|\r/g, '<br>')
    .replace(/\|/g, '\\|')
    .trim();
}

function alignmentSeparator(align) {
  if (align === 'center') return ':---:';
  if (align === 'right') return '---:';
  return '---';
}

export function csvToMarkdown(text, options = {}) {
  const rawRows = parseCsv(text, options.delimiter);
  if (rawRows.length === 0) {
    return '';
  }

  const colCount = rawRows.reduce((max, r) => Math.max(max, r.length), 0);
  const rows = options.noHeader
    ? [Array.from({ length: colCount }, (_, i) => `Col ${i + 1}`), ...rawRows]
    : rawRows;

  const formatRow = (row) => {
    const cells = [];
    for (let c = 0; c < colCount; c += 1) {
      cells.push(escapeCell(row[c] ?? ''));
    }
    return `| ${cells.join(' | ')} |`;
  };

  const align = options.align || 'left';
  const sep = [];
  for (let c = 0; c < colCount; c += 1) {
    const colAlign = Array.isArray(align) ? (align[c] || 'left') : align;
    sep.push(alignmentSeparator(colAlign));
  }

  const lines = [formatRow(rows[0]), `| ${sep.join(' | ')} |`];
  for (let r = 1; r < rows.length; r += 1) {
    lines.push(formatRow(rows[r]));
  }
  return lines.join('\n');
}

function normalizeDelimiter(raw) {
  if (raw === '\\t' || raw.toLowerCase() === 'tab') {
    return '\t';
  }
  return raw;
}

function parseArgs(argv) {
  const opts = {
    align: 'left',
    delimiter: undefined,
    noHeader: false,
    output: null,
    inputFile: null,
    help: false,
    version: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-v' || arg === '--version') {
      opts.version = true;
    } else if (arg === '--no-header') {
      opts.noHeader = true;
    } else if (arg === '-a' || arg === '--align') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --align.');
      opts.align = parseAlignSpec(value);
    } else if (arg.startsWith('--align=')) {
      opts.align = parseAlignSpec(arg.slice(8));
    } else if (arg === '-d' || arg === '--delimiter') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --delimiter.');
      opts.delimiter = normalizeDelimiter(value);
    } else if (arg.startsWith('--delimiter=')) {
      opts.delimiter = normalizeDelimiter(arg.slice(12));
    } else if (arg === '-o' || arg === '--output') {
      const value = argv[++i];
      if (!value) throw new Error('Missing value for --output.');
      opts.output = value;
    } else if (arg.startsWith('--output=')) {
      opts.output = arg.slice(9);
    } else if (arg === '-') {
      opts.inputFile = '-';
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (opts.inputFile === null) {
      opts.inputFile = arg;
    } else {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
  }
  return opts;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function runCli(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    return 2;
  }

  if (opts.help) {
    process.stdout.write(HELP_TEXT);
    return 0;
  }
  if (opts.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  let input;
  if (opts.inputFile && opts.inputFile !== '-') {
    try {
      input = fs.readFileSync(opts.inputFile, 'utf8');
    } catch (err) {
      process.stderr.write(`Error reading '${opts.inputFile}': ${err.message}\n`);
      return 2;
    }
  } else if (!process.stdin.isTTY || opts.inputFile === '-') {
    input = await readStdin();
  } else {
    process.stderr.write('Error: Provide a CSV file path or pipe CSV data via stdin.\n');
    process.stderr.write('Run csv-to-md --help for usage.\n');
    return 2;
  }

  const markdown = csvToMarkdown(input, {
    align: opts.align,
    delimiter: opts.delimiter,
    noHeader: opts.noHeader
  });
  const outputText = markdown ? `${markdown}\n` : '';

  if (opts.output) {
    fs.writeFileSync(opts.output, outputText, 'utf8');
  } else {
    process.stdout.write(outputText);
  }
  return 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runCli().then((code) => {
    process.exitCode = code;
  });
}
