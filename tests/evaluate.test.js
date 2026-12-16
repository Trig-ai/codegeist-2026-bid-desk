'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluate, addDays, daysBetween, money } = require('../src/core/evaluate');
const fixtures = require('../src/core/fixtures.json');

const demo = () => evaluate(fixtures.request, fixtures.quotes, fixtures.pastDecisions);
const row = (result, vendor) => result.rows.find((r) => r.vendor === vendor);

test('the recorded demo scenario produces the documented verdict', () => {
  const r = demo();
  assert.equal(r.status, 'budget_exception');
  assert.equal(r.verdict.vendor, 'Atlas Metal');
  assert.equal(r.verdict.landed, 9380);
  assert.match(r.verdict.headline, /\$380 over the \$9,000 budget \(4\.2%\)/);
});

test('the cheapest unit price is not the cheapest order', () => {
  const r = demo();
  assert.equal(row(r, 'Corvus').unitPrice, 3.4);
  assert.equal(row(r, 'Corvus').landed, 17950);
  assert.ok(r.trap, 'a trap note is produced');
  assert.match(r.trap.text, /Corvus has the lowest unit price \(\$3\.40\) but not the lowest order \(\$17,950\)/);
  assert.match(r.trap.text, /Atlas Metal costs \$9,380/);
});

test('MOQ sets the quantity that is actually bought', () => {
  const r = demo();
  const corvus = row(r, 'Corvus');
  assert.equal(corvus.buyQty, 5000);
  assert.equal(corvus.moqForced, true);
  assert.equal(corvus.extended, 17000);
  assert.equal(row(r, 'Atlas Metal').moqForced, false);
  assert.equal(row(r, 'Atlas Metal').buyQty, 2000);
});

test('a quote with an unstated cost is unknown, never zero', () => {
  const quotes = [{ vendor: 'Halgren', unitPrice: 3.1, moq: 2000, freight: 0, leadDays: 10, finish: 'raw' }];
  const r = evaluate(fixtures.request, quotes, []);
  const halgren = row(r, 'Halgren');
  assert.equal(halgren.landed, null);
  assert.equal(halgren.costKnown, false);
  assert.deepEqual(halgren.missing, ['tooling cost']);
  assert.equal(r.status, 'blocked');
});

test('an incomplete quote is not recommended over a complete one', () => {
  const quotes = [
    { vendor: 'Cheap', unitPrice: 3.0, moq: 2000, leadDays: 10, finish: 'anodized' },
    { vendor: 'Whole', unitPrice: 4.0, moq: 2000, tooling: 100, freight: 100, leadDays: 12, finish: 'anodized' }
  ];
  const r = evaluate(fixtures.request, quotes, []);
  assert.equal(r.verdict.vendor, 'Whole');
  assert.ok(row(r, 'Whole').rank < row(r, 'Cheap').rank);
});

test('a complete quote under budget on time is an approve verdict', () => {
  const request = Object.assign({}, fixtures.request, { budget: 10000 });
  const r = evaluate(request, fixtures.quotes, fixtures.pastDecisions);
  assert.equal(r.status, 'approve');
  assert.equal(r.verdict.vendor, 'Atlas Metal');
  assert.match(r.verdict.headline, /under budget/);
});

test('when every quote misses the date the verdict says so', () => {
  const request = Object.assign({}, fixtures.request, { requiredBy: '2026-12-25' });
  const r = evaluate(request, fixtures.quotes, []);
  assert.equal(r.status, 'schedule_conflict');
  assert.match(r.verdict.headline, /Every quote misses 2026-12-25/);
});

test('a past decline is attached to the supplier it belongs to', () => {
  const r = demo();
  const braewood = row(r, 'Braewood');
  assert.equal(braewood.conflicts.length, 1);
  assert.match(braewood.conflicts[0].text, /declined on 2026-09-14 \(PROC-097\)/);
  assert.match(braewood.conflicts[0].text, /Line stopped for two shifts/);
  assert.equal(row(r, 'Atlas Metal').conflicts.length, 0);
});

test('a proposal recorded by this app is not shown as history', () => {
  const decisions = fixtures.pastDecisions.concat([
    { partNumber: 'BR-114', vendor: 'Corvus', issueKey: 'PROC-120', date: '2026-12-01', outcome: 'proposed', reason: 'x' }
  ]);
  const r = evaluate(fixtures.request, fixtures.quotes, decisions);
  assert.equal(row(r, 'Corvus').history.length, 0);
});

test('history is keyed by part number, not by issue', () => {
  const decisions = [
    { partNumber: 'OTHER-9', vendor: 'Braewood', issueKey: 'PROC-001', date: '2026-01-01', outcome: 'declined', reason: 'y' }
  ];
  const r = evaluate(fixtures.request, fixtures.quotes, decisions);
  assert.equal(row(r, 'Braewood').conflicts.length, 0);
});

test('no request and no quotes are distinct states', () => {
  assert.equal(evaluate(null, [], []).status, 'no_request');
  assert.equal(evaluate({ quantity: 10 }, [], []).status, 'no_request');
  assert.equal(evaluate(fixtures.request, [], []).status, 'no_quotes');
});

test('a budget is optional and does not produce NaN', () => {
  const request = Object.assign({}, fixtures.request, { budget: null });
  const r = evaluate(request, fixtures.quotes, []);
  assert.equal(row(r, 'Atlas Metal').overBudget, null);
  assert.equal(r.status, 'approve');
  assert.match(r.verdict.headline, /No budget is set on this request/);
  assert.doesNotMatch(JSON.stringify(r), /NaN|Infinity/);
});

test('a zero budget is an over-budget verdict, never Infinity%', () => {
  const request = Object.assign({}, fixtures.request, { budget: 0 });
  const r = evaluate(request, fixtures.quotes, []);
  assert.equal(r.status, 'budget_exception');
  assert.match(r.verdict.headline, /over the \$0 budget\./);
  assert.doesNotMatch(JSON.stringify(r), /NaN|Infinity/);
});

test('a missing or invalid quote date is named, not printed as null', () => {
  for (const quoteDate of [undefined, 'not-a-date', '2026-13-40']) {
    const request = Object.assign({}, fixtures.request, { quoteDate });
    const r = evaluate(request, fixtures.quotes, []);
    assert.deepEqual(row(r, 'Atlas Metal').missing, ['quote date'], String(quoteDate));
    assert.match(r.verdict.headline, /no valid quote date/);
    assert.doesNotMatch(r.verdict.headline, /null|NaN|undefined/);
  }
});

test('date arithmetic is UTC and exact', () => {
  assert.equal(addDays('2026-12-20', 22), '2027-01-11');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2027-01-20', '2027-01-23'), 3);
  assert.equal(addDays(null, 3), null);
});

test('money formats whole amounts without decimals', () => {
  assert.equal(money('USD', 9380), '$9,380');
  assert.equal(money('USD', 3.9), '$3.90');
  assert.equal(money('USD', null), 'unknown');
  assert.equal(money('KRW', 1250000), '1,250,000 KRW');
});

test('the table is ordered by whether the quote can be approved', () => {
  const r = demo();
  assert.deepEqual(r.ranking, ['Atlas Metal', 'Corvus', 'Braewood']);
  assert.equal(row(r, 'Atlas Metal').rank, 1);
});

test('every row carries a label a buyer can read at a glance', () => {
  const r = demo();
  assert.equal(row(r, 'Atlas Metal').label, 'Over budget');
  assert.equal(row(r, 'Braewood').label, '3 days late');
  assert.equal(row(r, 'Corvus').label, 'Missing finish');
});
