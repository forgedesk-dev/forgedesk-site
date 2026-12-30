import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  validateEnvText,
  checkJsonText,
  csvSelectionToMarkdown
} = require('../lib/validators.js');

test('validateEnvText accepts valid .env content with comments, exports, and quotes', () => {
  const input = [
    '\uFEFF# App config',
    'export APP_ENV=production',
    'APP_NAME="ForgeDesk Local"',
    "SINGLE_QUOTED='hello world'",
    'PORT=8080 # inline comment'
  ].join('\r\n');

  const result = validateEnvText(input);
  assert.equal(result.valid, true);
  assert.equal(result.errorCount, 0);
  assert.equal(result.warningCount, 0);
  assert.deepEqual(result.keys, ['APP_ENV', 'APP_NAME', 'SINGLE_QUOTED', 'PORT']);
  assert.equal(result.entries[3].value, '8080');
});

test('validateEnvText flags duplicate keys, missing equals, empty values, unquoted spaces, and secret prefixes', () => {
  const input = [
    'DB_HOST=localhost',
    'DB_HOST=replica',
    'BROKEN_LINE_NO_EQUALS',
    '123_BAD=value',
    'EMPTY_BARE=',
    'EMPTY_QUOTED=""',
    'GREETING=hello world',
    'OPENAI_KEY=sk-demo0000',
    'GH_TOKEN=ghp_demo0000',
    'AWS_ID=AKIA_DEMO_0000'
  ].join('\n');

  const result = validateEnvText(input);
  assert.equal(result.valid, false);
  const codes = result.issues.map((i) => i.code);

  assert.ok(codes.includes('duplicate_key'));
  assert.ok(codes.includes('missing_equals'));
  assert.ok(codes.includes('invalid_key'));
  assert.equal(codes.filter((c) => c === 'empty_value').length, 2);
  assert.ok(codes.includes('unquoted_space'));
  assert.equal(codes.filter((c) => c === 'secret_prefix').length, 3);

  const dup = result.issues.find((i) => i.code === 'duplicate_key');
  assert.equal(dup.line, 2);
  assert.equal(dup.firstLine, 1);
  assert.equal(dup.key, 'DB_HOST');
});

test('checkJsonText validates and pretty-prints clean JSON', () => {
  const result = checkJsonText('{"b":1,"a":[true,null,"hi"]}', { indent: 2 });
  assert.equal(result.valid, true);
  assert.equal(result.error, null);
  assert.equal(result.duplicateKeys.length, 0);
  assert.equal(
    result.formatted,
    '{\n  "b": 1,\n  "a": [\n    true,\n    null,\n    "hi"\n  ]\n}\n'
  );
});

test('checkJsonText reports syntax errors with line/column coordinates', () => {
  const broken = '{\n  "ok": 1,\n  "bad": \n}';
  const result = checkJsonText(broken);
  assert.equal(result.valid, false);
  assert.equal(result.formatted, null);
  assert.equal(result.issues[0].code, 'json_syntax_error');
  assert.ok(result.error.line >= 1);
  assert.ok(result.error.column >= 1);
});

test('checkJsonText detects duplicate keys in same scope but allows same key in siblings', () => {
  const text = [
    '{',
    '  "a": 1,',
    '  "nested": {',
    '    "id": "first",',
    '    "label": "brace } and : test",',
    '    "id": "second"',
    '  },',
    '  "items": [',
    '    { "id": 1 },',
    '    { "id": 2 }',
    '  ],',
    '  "a": 2',
    '}'
  ].join('\n');

  const result = checkJsonText(text);
  assert.equal(result.valid, true);
  assert.equal(result.duplicateKeys.length, 2);
  assert.equal(result.duplicateKeys[0].key, 'id');
  assert.equal(result.duplicateKeys[0].firstLine, 4);
  assert.equal(result.duplicateKeys[0].line, 6);
  assert.equal(result.duplicateKeys[1].key, 'a');
  assert.equal(result.duplicateKeys[1].firstLine, 2);
  assert.equal(result.duplicateKeys[1].line, 12);
});

test('csvSelectionToMarkdown converts quoted CSV with pipes, newlines, and ragged rows', () => {
  const csv = [
    'Name,Notes,Price',
    '"Widget, Pro","Fast | Reliable",19',
    '"Multi\nLine","Says ""hi"""'
  ].join('\n');

  const md = csvSelectionToMarkdown(csv, { align: ['left', 'center', 'right'] });
  assert.equal(
    md,
    [
      '| Name | Notes | Price |',
      '| --- | :---: | ---: |',
      '| Widget, Pro | Fast \\| Reliable | 19 |',
      '| Multi<br>Line | Says "hi" |  |'
    ].join('\n')
  );
});

test('csvSelectionToMarkdown handles empty input and semicolon/tab delimiters', () => {
  assert.equal(csvSelectionToMarkdown('   \n  '), '');
  assert.equal(
    csvSelectionToMarkdown('col1;col2\n1;2'),
    '| col1 | col2 |\n| --- | --- |\n| 1 | 2 |'
  );
  assert.equal(
    csvSelectionToMarkdown('col1\tcol2\nfoo\tbar', { align: 'right' }),
    '| col1 | col2 |\n| ---: | ---: |\n| foo | bar |'
  );
});
