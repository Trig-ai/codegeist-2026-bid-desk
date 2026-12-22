'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createHandlers } = require('../src/actions');
const fixtures = require('../src/core/fixtures.json');

function memoryStorage() {
  const map = new Map();
  return {
    map,
    get: async (key) => (map.has(key) ? map.get(key) : null),
    set: async (key, value) => {
      map.set(key, value);
    },
    delete: async (key) => {
      map.delete(key);
    }
  };
}

function harness() {
  const storage = memoryStorage();
  const posted = [];
  const handlers = createHandlers({
    storage,
    commenter: {
      postComment: async (issueKey, adf) => {
        posted.push({ issueKey, adf });
        return { ok: true, id: '10001', status: 201 };
      }
    }
  });
  return { handlers, storage, posted };
}

const request = {
  issueKey: 'PROC-123',
  partNumber: 'BR-114',
  partName: 'Bracket, anodized',
  quantity: 2000,
  budget: 9000,
  currency: 'USD',
  requiredBy: '2027-01-20'
};

test('a purchase request is stored per issue', async () => {
  const { handlers, storage } = harness();
  const saved = await handlers.upsertPurchaseRequest(request);
  assert.equal(saved.ok, true);
  assert.equal((await storage.get('request:PROC-123')).partNumber, 'BR-114');
  const read = await handlers.getPurchaseRequest({ payload: { issueKey: 'PROC-123' } });
  assert.equal(read.found, true);
  assert.equal(read.quoteCount, 0);
});

test('a budget that cannot be read is refused, not stored as "no budget"', async () => {
  const { handlers, storage } = harness();
  for (const budget of ['$9,000', '9,000', -1]) {
    const saved = await handlers.upsertPurchaseRequest({ ...request, budget });
    assert.equal(saved.ok, false, String(budget));
    assert.match(saved.error, /^budget /);
  }
  assert.equal(await storage.get('request:PROC-123'), null);
  const none = await handlers.upsertPurchaseRequest({ ...request, budget: '' });
  assert.equal(none.request.budget, null);
});

test('a request without a quantity or a required-by date is refused', async () => {
  const { handlers } = harness();
  assert.equal((await handlers.upsertPurchaseRequest({ issueKey: 'PROC-1', requiredBy: '2027-01-20' })).ok, false);
  assert.equal((await handlers.upsertPurchaseRequest({ issueKey: 'PROC-1', quantity: 10 })).ok, false);
  const badDate = await handlers.upsertPurchaseRequest({ issueKey: 'PROC-1', quantity: 10, requiredBy: '20 Jan' });
  assert.equal(badDate.ok, false);
  assert.match(badDate.error, /YYYY-MM-DD/);
});

test('a quote for a different supplier adds, the same supplier replaces', async () => {
  const { handlers } = harness();
  await handlers.upsertPurchaseRequest(request);
  await handlers.addSupplierQuote({ issueKey: 'PROC-123', vendor: 'Atlas Metal', unitPrice: 3.9 });
  await handlers.addSupplierQuote({ issueKey: 'PROC-123', vendor: 'atlas metal', unitPrice: 4.1 });
  const listed = await handlers.listSupplierQuotes({ payload: { issueKey: 'PROC-123' } });
  assert.equal(listed.quotes.length, 1);
  assert.equal(listed.quotes[0].unitPrice, 4.1);
  assert.equal(listed.quotes[0].vendor, 'atlas metal');
});

test('an impossible calendar date and a fractional quantity are refused', async () => {
  const { handlers } = harness();
  const badRequired = await handlers.upsertPurchaseRequest({ issueKey: 'PROC-1', quantity: 10, requiredBy: '2026-13-45' });
  assert.equal(badRequired.ok, false);
  assert.match(badRequired.error, /YYYY-MM-DD/);
  const badQuoteDate = await handlers.upsertPurchaseRequest({ issueKey: 'PROC-1', quantity: 10, requiredBy: '2027-01-20', quoteDate: '2026-02-30' });
  assert.equal(badQuoteDate.ok, false);
  assert.match(badQuoteDate.error, /quoteDate/);
  const fractional = await handlers.upsertPurchaseRequest({ issueKey: 'PROC-1', quantity: 10.5, requiredBy: '2027-01-20' });
  assert.equal(fractional.ok, false);
  assert.match(fractional.error, /whole number/);
});

test('a negative cost or lead time is refused instead of stored', async () => {
  const { handlers } = harness();
  await handlers.upsertPurchaseRequest(request);
  const res = await handlers.addSupplierQuote({ issueKey: 'PROC-123', vendor: 'Atlas Metal', unitPrice: -3.9 });
  assert.equal(res.ok, false);
  assert.match(res.error, /unitPrice cannot be negative/);
  const late = await handlers.addSupplierQuote({ issueKey: 'PROC-123', vendor: 'Atlas Metal', unitPrice: 3.9, leadDays: -2 });
  assert.equal(late.ok, false);
  assert.match(late.error, /leadDays cannot be negative/);
});

test('a quote cannot be recorded without a unit price', async () => {
  const { handlers } = harness();
  await handlers.upsertPurchaseRequest(request);
  const res = await handlers.addSupplierQuote({ issueKey: 'PROC-123', vendor: 'Atlas Metal' });
  assert.equal(res.ok, false);
  assert.match(res.error, /Do not estimate it/);
});

test('a non-numeric cost is refused instead of stored as NaN', async () => {
  const { handlers } = harness();
  await handlers.upsertPurchaseRequest(request);
  const res = await handlers.addSupplierQuote({ issueKey: 'PROC-123', vendor: 'Atlas Metal', unitPrice: 3.9, tooling: 'about 1200' });
  assert.equal(res.ok, false);
  assert.match(res.error, /tooling must be a number/);
});

test('a quote on an issue with no request is refused', async () => {
  const { handlers } = harness();
  const res = await handlers.addSupplierQuote({ issueKey: 'PROC-999', vendor: 'Atlas Metal', unitPrice: 3.9 });
  assert.equal(res.ok, false);
  assert.match(res.error, /No purchase request/);
});

test('evaluate-quotes returns the verdict, the ranking and the written comparison', async () => {
  const { handlers } = harness();
  await handlers.seedDemo('PROC-123', '2026-12-20');
  const res = await handlers.evaluateQuotes({ payload: { issueKey: 'PROC-123' } });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'budget_exception');
  assert.equal(res.verdict.vendor, 'Atlas Metal');
  assert.deepEqual(res.ranking, ['Atlas Metal', 'Corvus', 'Braewood']);
  assert.match(res.plainText, /Bid Desk comparison/);
  assert.equal(res.rows.length, 3);
});

test('posting writes one ADF comment and records the decision against the part', async () => {
  const { handlers, posted, storage } = harness();
  await handlers.seedDemo('PROC-123', '2026-12-20');
  const res = await handlers.postRecommendation({ payload: { issueKey: 'PROC-123' } });
  assert.equal(res.ok, true);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].issueKey, 'PROC-123');
  assert.equal(posted[0].adf.type, 'doc');
  const decisions = await storage.get('decision:BR-114');
  assert.equal(decisions.length, 3, 'two seeded past decisions plus the one just made');
  assert.equal(decisions[2].vendor, 'Atlas Metal');
  assert.equal(decisions[2].outcome, 'proposed');
});

test('a rejected Jira comment is reported, not swallowed', async () => {
  const storage = memoryStorage();
  const handlers = createHandlers({
    storage,
    commenter: { postComment: async () => ({ ok: false, status: 403, detail: { errorMessages: ['no permission'] } }) }
  });
  await handlers.seedDemo('PROC-123', '2026-12-20');
  const res = await handlers.postRecommendation({ payload: { issueKey: 'PROC-123' } });
  assert.equal(res.ok, false);
  assert.equal(res.status, 403);
});

test('posting on an issue with nothing recorded explains why it did nothing', async () => {
  const { handlers, posted } = harness();
  const res = await handlers.postRecommendation({ payload: { issueKey: 'PROC-404' } });
  assert.equal(res.ok, false);
  assert.equal(posted.length, 0);
});

test('the sample request keeps the documented story on any day it is loaded', async () => {
  const { handlers } = harness();
  for (const today of ['2026-12-15', '2027-02-01', '2027-06-30']) {
    const issueKey = 'PROC-' + today;
    await handlers.seedDemo(issueKey, today);
    const res = await handlers.evaluateQuotes({ payload: { issueKey } });
    assert.equal(res.status, 'budget_exception', today);
    assert.equal(res.verdict.vendor, 'Atlas Metal', today);
    assert.equal(res.verdict.landed, 9380, today);
    const braewood = res.rows.find((r) => r.vendor === 'Braewood');
    assert.equal(braewood.daysLate, 3, today);
    const stored = await handlers.getPurchaseRequest({ payload: { issueKey } });
    assert.equal(stored.request.requiredBy, addDaysISO(today, 31), today);
  }
});

function addDaysISO(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  return new Date(d.getTime() + days * 86400000).toISOString().slice(0, 10);
}

test('clearing an issue removes the request and the quotes but keeps part history', async () => {
  const { handlers, storage } = harness();
  await handlers.seedDemo('PROC-123', '2026-12-20');
  await handlers.clearIssue('PROC-123');
  assert.equal(await storage.get('request:PROC-123'), null);
  assert.equal(await storage.get('quotes:PROC-123'), null);
  assert.equal((await storage.get('decision:BR-114')).length, 2);
});

test('the fixture file matches the numbers the documents quote', () => {
  assert.equal(fixtures.request.quantity, 2000);
  assert.equal(fixtures.request.budget, 9000);
  assert.equal(fixtures.quotes.length, 3);
  assert.equal(fixtures.pastDecisions.filter((d) => d.outcome === 'declined').length, 1);
});
