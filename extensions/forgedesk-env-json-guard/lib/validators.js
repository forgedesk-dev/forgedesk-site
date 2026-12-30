'use strict';

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

const SECRET_PREFIX_RULES = [
  { prefix: 'sk_live_', label: 'live secret key prefix (sk_live_)' },
  { prefix: 'sk_test_', label: 'test secret key prefix (sk_test_)' },
  { prefix: 'pk_live_', label: 'live publishable key prefix (pk_live_)' },
  { prefix: 'sk-', label: 'API secret prefix (sk-)' },
  { prefix: 'ghp_', label: 'GitHub token prefix (ghp_)' },
  { prefix: 'gho_', label: 'GitHub OAuth token prefix (gho_)' },
  { prefix: 'ghu_', label: 'GitHub user token prefix (ghu_)' },
  { prefix: 'ghs_', label: 'GitHub installation token prefix (ghs_)' },
  { prefix: 'ghr_', label: 'GitHub refresh token prefix (ghr_)' },
  { prefix: 'github_pat_', label: 'GitHub fine-grained PAT prefix (github_pat_)' },
  { prefix: 'AKIA', label: 'AWS access key prefix (AKIA)' },
  { prefix: 'ASIA', label: 'AWS temporary key prefix (ASIA)' },
  { prefix: 'xoxb-', label: 'Slack bot token prefix (xoxb-)' },
  { prefix: 'xoxp-', label: 'Slack user token prefix (xoxp-)' },
  { prefix: 'AIza', label: 'Google API key prefix (AIza)' },
  { prefix: 'glpat-', label: 'GitLab token prefix (glpat-)' }
];

/**
 * Validate the contents of a `.env` file.
 * Pure, zero-dependency helper suitable for both VS Code and Node.js.
 *
 * @param {string} text
 * @returns {{
 *   valid: boolean,
 *   errorCount: number,
 *   warningCount: number,
 *   keys: string[],
 *   entries: Array<{ key: string, value: string, rawValue: string, line: number, quoted: boolean }>,
 *   issues: Array<{ severity: 'error' | 'warning', code: string, line: number, column: number, key?: string, firstLine?: number, message: string }>
 * }}
 */
function validateEnvText(text) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  const lines = input.split(/\r\n|\n|\r/);
  const seenKeys = new Map();
  const entries = [];
  const issues = [];

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const withoutExport = trimmed.startsWith('export ')
      ? trimmed.slice(7).trimStart()
      : trimmed;

    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex === -1) {
      issues.push({
        severity: 'error',
        code: 'missing_equals',
        line: lineNum,
        column: 1,
        message: `Missing '=' assignment on line ${lineNum}.`
      });
      continue;
    }

    const key = withoutExport.slice(0, eqIndex).trim();
    const rawValue = withoutExport.slice(eqIndex + 1).trim();
    const keyCol = Math.max(1, rawLine.indexOf(key) + 1);

    if (!key || !KEY_PATTERN.test(key)) {
      issues.push({
        severity: 'error',
        code: 'invalid_key',
        line: lineNum,
        column: keyCol,
        key,
        message: `Invalid environment variable key '${key}' on line ${lineNum}.`
      });
      continue;
    }

    if (seenKeys.has(key)) {
      const firstLine = seenKeys.get(key);
      issues.push({
        severity: 'error',
        code: 'duplicate_key',
        line: lineNum,
        column: keyCol,
        key,
        firstLine,
        message: `Duplicate key '${key}' on line ${lineNum} (first defined on line ${firstLine}).`
      });
    } else {
      seenKeys.set(key, lineNum);
    }

    const isDoubleQuoted = rawValue.length >= 2 && rawValue.startsWith('"') && rawValue.endsWith('"');
    const isSingleQuoted = rawValue.length >= 2 && rawValue.startsWith("'") && rawValue.endsWith("'");
    const quoted = isDoubleQuoted || isSingleQuoted;

    let value = rawValue;
    if (quoted) {
      value = rawValue.slice(1, -1);
    } else {
      const inlineCommentIdx = rawValue.search(/\s+#/);
      if (inlineCommentIdx !== -1) {
        value = rawValue.slice(0, inlineCommentIdx).trimEnd();
      }
    }

    entries.push({ key, value, rawValue, line: lineNum, quoted });

    if (value.trim() === '') {
      issues.push({
        severity: 'warning',
        code: 'empty_value',
        line: lineNum,
        column: Math.max(1, rawLine.indexOf('=') + 2),
        key,
        message: `Empty value for '${key}' on line ${lineNum}.`
      });
      continue;
    }

    if (!quoted && /\s/.test(value)) {
      issues.push({
        severity: 'warning',
        code: 'unquoted_space',
        line: lineNum,
        column: Math.max(1, rawLine.indexOf('=') + 2),
        key,
        message: `Unquoted whitespace in value for '${key}' on line ${lineNum}; wrap in quotes.`
      });
    }

    for (const rule of SECRET_PREFIX_RULES) {
      if (value.startsWith(rule.prefix)) {
        issues.push({
          severity: 'warning',
          code: 'secret_prefix',
          line: lineNum,
          column: Math.max(1, rawLine.indexOf('=') + 2),
          key,
          message: `Key '${key}' on line ${lineNum} starts with a sensitive ${rule.label}. Ensure this secret is never committed.`
        });
        break;
      }
    }
  }

  const errorCount = issues.filter((item) => item.severity === 'error').length;
  const warningCount = issues.filter((item) => item.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    errorCount,
    warningCount,
    keys: Array.from(seenKeys.keys()),
    entries,
    issues
  };
}

/**
 * Convert a 0-based string offset into 1-based line and column coordinates.
 * @param {string} text
 * @param {number} offset
 * @returns {{ line: number, column: number }}
 */
function offsetToLineCol(text, offset) {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let column = 1;
  for (let i = 0; i < clamped; i += 1) {
    if (text[i] === '\n') {
      line += 1;
      column = 1;
    } else if (text[i] === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

/**
 * Parse a valid JSON text purely to locate duplicate object keys at the same scope.
 * @param {string} text
 * @returns {Array<{ key: string, line: number, column: number, firstLine: number, message: string }>}
 */
function findJsonDuplicateKeys(text) {
  const duplicates = [];
  const len = text.length;
  let pos = 0;

  function skipWs() {
    while (pos < len) {
      const ch = text[pos];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        pos += 1;
      } else {
        break;
      }
    }
  }

  function parseString() {
    const start = pos;
    if (text[pos] !== '"') {
      throw new Error(`Expected string at offset ${pos}`);
    }
    pos += 1;
    while (pos < len) {
      const ch = text[pos];
      if (ch === '\\') {
        pos += text[pos + 1] === 'u' ? 6 : 2;
        continue;
      }
      if (ch === '"') {
        pos += 1;
        return { raw: text.slice(start, pos), value: JSON.parse(text.slice(start, pos)), start };
      }
      pos += 1;
    }
    throw new Error('Unterminated string');
  }

  function parseValue() {
    skipWs();
    if (pos >= len) {
      throw new Error('Unexpected end of JSON input');
    }
    const ch = text[pos];
    if (ch === '{') {
      parseObject();
    } else if (ch === '[') {
      parseArray();
    } else if (ch === '"') {
      parseString();
    } else {
      while (pos < len && !',]} \t\n\r'.includes(text[pos])) {
        pos += 1;
      }
    }
  }

  function parseArray() {
    pos += 1; // '['
    skipWs();
    if (text[pos] === ']') {
      pos += 1;
      return;
    }
    while (pos < len) {
      parseValue();
      skipWs();
      if (text[pos] === ',') {
        pos += 1;
      } else if (text[pos] === ']') {
        pos += 1;
        return;
      } else {
        throw new Error(`Expected ',' or ']' at offset ${pos}`);
      }
    }
  }

  function parseObject() {
    pos += 1; // '{'
    skipWs();
    const keys = new Map();
    if (text[pos] === '}') {
      pos += 1;
      return;
    }
    while (pos < len) {
      skipWs();
      const keyToken = parseString();
      const coords = offsetToLineCol(text, keyToken.start);
      if (keys.has(keyToken.value)) {
        const firstLine = keys.get(keyToken.value);
        duplicates.push({
          key: keyToken.value,
          line: coords.line,
          column: coords.column,
          firstLine,
          message: `Duplicate JSON key '${keyToken.value}' on line ${coords.line} (first defined on line ${firstLine}).`
        });
      } else {
        keys.set(keyToken.value, coords.line);
      }
      skipWs();
      if (text[pos] !== ':') {
        throw new Error(`Expected ':' at offset ${pos}`);
      }
      pos += 1;
      parseValue();
      skipWs();
      if (text[pos] === ',') {
        pos += 1;
      } else if (text[pos] === '}') {
        pos += 1;
        return;
      } else {
        throw new Error(`Expected ',' or '}' at offset ${pos}`);
      }
    }
  }

  parseValue();
  return duplicates;
}

/**
 * Extract line/column from a V8 JSON.parse error message when available.
 * @param {string} text
 * @param {Error} err
 * @returns {{ line: number, column: number }}
 */
function parseJsonErrorLocation(text, err) {
  const message = String(err && err.message ? err.message : err);
  const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    return {
      line: Number.parseInt(lineColMatch[1], 10),
      column: Number.parseInt(lineColMatch[2], 10)
    };
  }
  const posMatch = message.match(/position\s+(\d+)/i);
  if (posMatch) {
    return offsetToLineCol(text, Number.parseInt(posMatch[1], 10));
  }
  return { line: 1, column: 1 };
}

/**
 * Validate JSON syntax, detect duplicate object keys, and produce pretty-printed output.
 *
 * @param {string} text
 * @param {{ indent?: number }} [options]
 * @returns {{
 *   valid: boolean,
 *   error: null | { message: string, line: number, column: number },
 *   duplicateKeys: Array<{ key: string, line: number, column: number, firstLine: number, message: string }>,
 *   issues: Array<{ severity: 'error' | 'warning', code: string, line: number, column: number, key?: string, firstLine?: number, message: string }>,
 *   formatted: string | null
 * }}
 */
function checkJsonText(text, options = {}) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  const indent = Number.isInteger(options.indent) && options.indent >= 0 ? options.indent : 2;

  let parsed;
  try {
    parsed = JSON.parse(input);
  } catch (err) {
    const loc = parseJsonErrorLocation(input, err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return {
      valid: false,
      error: { message: errorMessage, line: loc.line, column: loc.column },
      duplicateKeys: [],
      issues: [
        {
          severity: 'error',
          code: 'json_syntax_error',
          line: loc.line,
          column: loc.column,
          message: `JSON syntax error: ${errorMessage}`
        }
      ],
      formatted: null
    };
  }

  const duplicateKeys = findJsonDuplicateKeys(input);
  const issues = duplicateKeys.map((dup) => ({
    severity: 'warning',
    code: 'duplicate_key',
    line: dup.line,
    column: dup.column,
    key: dup.key,
    firstLine: dup.firstLine,
    message: dup.message
  }));

  return {
    valid: true,
    error: null,
    duplicateKeys,
    issues,
    formatted: `${JSON.stringify(parsed, null, indent)}\n`
  };
}

/**
 * Detect the most likely CSV delimiter from the first non-empty line.
 * @param {string} text
 * @returns {string}
 */
function detectDelimiter(text) {
  const firstLine = text.split(/\r\n|\n|\r/).find((line) => line.trim() !== '') || '';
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

/**
 * Parse RFC 4180 CSV text into a 2D array of strings.
 * @param {string} text
 * @param {string} [delimiter]
 * @returns {string[][]}
 */
function parseCsv(text, delimiter) {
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

  // Drop trailing blank lines (e.g. from final CRLF/LF)
  while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop();
  }

  return rows;
}

function escapeMarkdownCell(cell) {
  return String(cell ?? '')
    .replace(/\r\n|\n|\r/g, '<br>')
    .replace(/\|/g, '\\|')
    .trim();
}

function alignmentSeparator(align) {
  if (align === 'center') return ':---:';
  if (align === 'right') return '---:';
  return '---';
}

/**
 * Convert a CSV string selection into a GitHub-Flavored Markdown table.
 *
 * @param {string} text
 * @param {{ delimiter?: string, align?: 'left' | 'center' | 'right' | Array<'left' | 'center' | 'right'> }} [options]
 * @returns {string}
 */
function csvSelectionToMarkdown(text, options = {}) {
  const rows = parseCsv(text, options.delimiter);
  if (rows.length === 0) {
    return '';
  }

  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const normalizeRow = (r) => {
    const out = [];
    for (let c = 0; c < colCount; c += 1) {
      out.push(escapeMarkdownCell(r[c] ?? ''));
    }
    return `| ${out.join(' | ')} |`;
  };

  const align = options.align || 'left';
  const sepCells = [];
  for (let c = 0; c < colCount; c += 1) {
    const colAlign = Array.isArray(align) ? (align[c] || 'left') : align;
    sepCells.push(alignmentSeparator(colAlign));
  }

  const lines = [normalizeRow(rows[0]), `| ${sepCells.join(' | ')} |`];
  for (let r = 1; r < rows.length; r += 1) {
    lines.push(normalizeRow(rows[r]));
  }
  return lines.join('\n');
}

module.exports = {
  validateEnvText,
  findJsonDuplicateKeys,
  checkJsonText,
  detectDelimiter,
  parseCsv,
  csvSelectionToMarkdown
};
