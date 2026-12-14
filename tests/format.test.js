'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Ajv = require('ajv-draft-04');
const adfSchema = require('@atlaskit/adf-schema/dist/json-schema/v1/full.json');

const { evaluate } = require('../src/core/evaluate');
const { toPlainText, toAdf, tableLines, COLUMNS } = require('../src/core/format');
const fixtures = require('../src/core/fixtures.json');

const result = () => evaluate(fixtures.request, fixtures.quotes, fixtures.pastDecisions);
const validate = new Ajv({ strict: false, allErrors: true }).compile(adfSchema);

test('the comment body is valid Atlassian Document Format', () => {
  const ok = validate(toAdf(result(), 'PROC-123'));
  assert.equal(ok, true, JSON.stringify(validate.errors));
});

test('the empty-state comment is valid ADF too', () => {
  const empty = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bid Desk: nothing recorded.' }] }] };
  assert.equal(validate(empty), true);
  assert.equal(validate(toAdf({ status: 'no_quotes', detail: 'No supplier quotes are recorded on this request.' }, 'PROC-1')), true);
});

test('the plain-text table has the same number of cells in every row', () => {
  const lines = tableLines(result());
  const widths = lines.map((line) => line.split('|').length);
  assert.equal(new Set(widths).size, 1, 'ragged table: ' + JSON.stringify(widths));
  assert.deepEqual(lines[0].split('|').filter((s) => s.trim()).map((s) => s.trim()), COLUMNS);
});

test('the ADF table has a header row plus one row per quote, all 8 cells wide', () => {
  const rows = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'tableRow') rows.push(node);
    (node.content || []).forEach(walk);
  };
  walk(toAdf(result(), 'PROC-123'));
  assert.equal(rows.length, fixtures.quotes.length + 1);
  rows.forEach((row) => assert.equal(row.content.length, COLUMNS.length));
});

test('the written comment carries the verdict, the trap and the honesty line', () => {
  const text = toPlainText(result(), 'PROC-123');
  assert.match(text, /Approve Atlas Metal at \$9,380/);
  assert.match(text, /Lowest unit price is not the lowest order/);
  assert.match(text, /Nothing has been ordered; this is a comparison, not a purchase/);
  assert.match(text, /Braewood was declined on 2026-09-14/);
});

test('no output contains undefined, NaN or [object Object]', () => {
  const text = toPlainText(result(), 'PROC-123');
  const adf = JSON.stringify(toAdf(result(), 'PROC-123'));
  for (const body of [text, adf]) {
    assert.doesNotMatch(body, /undefined|NaN|\[object Object\]/);
  }
});

test('a quote with no cost fields is written as unknown, not as zero', () => {
  const quotes = [{ vendor: 'Halgren', unitPrice: 3.1, leadDays: 10 }];
  const r = evaluate(fixtures.request, quotes, []);
  const text = toPlainText(r, 'PROC-1');
  assert.match(text, /unknown/);
  assert.doesNotMatch(text, /Halgren[^|]*\| -?\$0\b/);
});

test('a single-digit late count reads as one day, not one days', () => {
  const request = Object.assign({}, fixtures.request, { requiredBy: '2027-01-22' });
  const r = evaluate(request, fixtures.quotes, []);
  assert.match(toPlainText(r, 'PROC-1'), /1 day after the required date/);
});
