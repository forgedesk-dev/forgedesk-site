import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csvToMarkdown, parseAlignSpec } from './cli.mjs';

const CLI_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cli.mjs');

test('parseAlignSpec parses single, list, and shorthand alignments', () => {
  assert.equal(parseAlignSpec('center'), 'center');
  assert.equal(parseAlignSpec('r'), 'right');
  assert.deepEqual(parseAlignSpec('l, center, right'), ['left', 'center', 'right']);
  assert.throws(() => parseAlignSpec('diagonal'), /Invalid alignment/);
});

test('csvToMarkdown supports quoting, pipes, newlines, and per-column alignment', () => {
  const csv = 'Item,Note,Qty\n"Nut, M4","Steel | Zinc",25\n"Box\nSmall","Says ""ok"""\n';
  const actual = csvToMarkdown(csv, { align: ['left', 'center', 'right'] });
  const expected = [
    '| Item | Note | Qty |',
    '| --- | :---: | ---: |',
    '| Nut, M4 | Steel \\| Zinc | 25 |',
    '| Box<br>Small | Says "ok" |  |'
  ].join('\n');
  assert.equal(actual, expected);
});

test('csvToMarkdown supports noHeader mode and explicit delimiter', () => {
  const md = csvToMarkdown('a;b\nc;d', { delimiter: ';', noHeader: true, align: 'center' });
  assert.equal(
    md,
    [
      '| Col 1 | Col 2 |',
      '| :---: | :---: |',
      '| a | b |',
      '| c | d |'
    ].join('\n')
  );
});

test('CLI converts stdin with alignment flags', () => {
  const proc = spawnSync(process.execPath, [CLI_PATH, '--align', 'l,r'], {
    input: 'Name,Price\nTea,4\nCoffee,6\n',
    encoding: 'utf8'
  });
  assert.equal(proc.status, 0);
  assert.equal(
    proc.stdout,
    '| Name | Price |\n| --- | ---: |\n| Tea | 4 |\n| Coffee | 6 |\n'
  );
});

test('CLI reads file input and writes to output file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-to-md-'));
  try {
    const inFile = path.join(tmpDir, 'input.tsv');
    const outFile = path.join(tmpDir, 'output.md');
    fs.writeFileSync(inFile, 'Key\tValue\nenv\tprod\n', 'utf8');

    const proc = spawnSync(
      process.execPath,
      [CLI_PATH, '--delimiter', 'tab', '-a', 'c', '-o', outFile, inFile],
      { encoding: 'utf8' }
    );
    assert.equal(proc.status, 0);
    assert.equal(
      fs.readFileSync(outFile, 'utf8'),
      '| Key | Value |\n| :---: | :---: |\n| env | prod |\n'
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CLI handles --help, --version, and invalid flags cleanly', () => {
  const helpProc = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' });
  assert.equal(helpProc.status, 0);
  assert.match(helpProc.stdout, /forgedesk-7pd\.pages\.dev/);

  const verProc = spawnSync(process.execPath, [CLI_PATH, '--version'], { encoding: 'utf8' });
  assert.equal(verProc.status, 0);
  assert.equal(verProc.stdout.trim(), '0.1.0');

  const badProc = spawnSync(process.execPath, [CLI_PATH, '--align', 'invalid'], {
    input: 'a,b\n1,2\n',
    encoding: 'utf8'
  });
  assert.equal(badProc.status, 2);
  assert.match(badProc.stderr, /Invalid alignment/);
});
