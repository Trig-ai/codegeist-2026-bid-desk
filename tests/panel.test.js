'use strict';

// The panel view is what the UI renders, so its shape is checked here: ranked order,
// no duplicated lines, and the numbers the video and the submission quote.

const test = require('node:test');
const assert = require('node:assert/strict');

const actions = require('../src/actions');
const definitions = require('../src/index.js').handler;

function setup() {
  const map = new Map();
  const posted = [];
  actions.configure({
    storage: {
      get: async (k) => (map.has(k) ? map.get(k) : null),
      set: async (k, v) => {
        map.set(k, v);
      },
      delete: async (k) => {
        map.delete(k);
      }
    },
    commenter: {
      postComment: async (issueKey, adf) => {
        posted.push({ issueKey, adf });
        return { ok: true, id: '1', status: 201 };
      }
    }
  });
  return {
    posted,
    call: (functionKey, payload) => definitions({ call: { functionKey, payload }, context: {} }, {})
  };
}

test('the panel asks for a purchase request before it asks for quotes', async () => {
  const { call } = setup();
  const view = await call('getPanelData', { issueKey: 'PROC-1' });
  assert.equal(view.empty, true);
  assert.equal(view.setup, true);
  assert.match(view.message, /No purchase request/);
});

test('rows come back in rank order, not storage order', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const view = await call('getPanelData', { issueKey: 'PROC-1' });
  assert.deepEqual(
    view.rows.map((r) => r.vendor),
    ['Atlas Metal', 'Corvus', 'Braewood']
  );
  assert.deepEqual(view.rows.map((r) => r.rank), [1, 2, 3]);
});

test('the panel carries the verdict, the breakdown and the trap', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const view = await call('getPanelData', { issueKey: 'PROC-1' });
  assert.equal(view.verdict.vendor, 'Atlas Metal');
  assert.match(view.verdict.headline, /\$380 over the \$9,000 budget/);
  const atlas = view.rows[0];
  assert.deepEqual(atlas.breakdown, {
    unitPrice: 3.9,
    buyQty: 2000,
    tooling: 1200,
    freight: 380,
    landed: 9380,
    missing: []
  });
  assert.match(view.trap, /lowest unit price \(\$3\.40\) but not the lowest order \(\$17,950\)/);
});

test('a line is not printed twice: the late note is on the Arrives line only', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const view = await call('getPanelData', { issueKey: 'PROC-1' });
  const braewood = view.rows.find((r) => r.vendor === 'Braewood');
  assert.equal(braewood.daysLate, 3);
  assert.ok(
    !braewood.notes.some((note) => /^Arrives/.test(note)),
    'the arrival is already a field, not a note: ' + JSON.stringify(braewood.notes)
  );
  // The decline is in notes once, and it is not repeated in history.
  const declineMentions = braewood.notes.concat(braewood.history).filter((line) => /declined/.test(line));
  assert.equal(declineMentions.length, 1);
});

test('an approval from an earlier request is shown as context', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const view = await call('getPanelData', { issueKey: 'PROC-1' });
  const atlas = view.rows.find((r) => r.vendor === 'Atlas Metal');
  assert.equal(atlas.history.length, 1);
  assert.match(atlas.history[0], /^Approved for this part on 2026-10-02\. /);
});

test('posting returns what appeared on the issue', async () => {
  const { call, posted } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const view = await call('postRecommendation', { issueKey: 'PROC-1' });
  assert.equal(view.posted.ok, true);
  assert.equal(view.posted.recorded, 'BR-114');
  assert.equal(posted.length, 1);
  assert.equal(posted[0].adf.type, 'doc');
  assert.ok(Array.isArray(view.rows) && view.rows.length === 3, 'the panel refreshes after posting');
});

test('a quote added from the panel changes the verdict, not just the table', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const before = await call('getPanelData', { issueKey: 'PROC-1' });
  assert.equal(before.verdict.status, 'budget_exception');

  // A complete quote that meets the date and the budget wins outright.
  const after = await call('addQuote', {
    issueKey: 'PROC-1',
    vendor: 'Danube Works',
    unitPrice: 4.1,
    moq: 2000,
    tooling: 200,
    freight: 150,
    leadDays: 20,
    finish: 'anodized'
  });
  assert.equal(after.lastSaved.ok, true);
  assert.equal(after.rows.length, 4);
  assert.equal(after.verdict.vendor, 'Danube Works');
  assert.equal(after.verdict.status, 'approve');
});

test('a quote missing a cost is ranked last and named', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  const view = await call('addQuote', {
    issueKey: 'PROC-1',
    vendor: 'Halgren',
    unitPrice: 3.1,
    moq: 2000,
    leadDays: 10,
    finish: 'raw'
  });
  const halgren = view.rows.find((r) => r.vendor === 'Halgren');
  assert.equal(halgren.rank, 4);
  assert.equal(halgren.landed, null);
  assert.equal(halgren.label, 'Unpriced');
  assert.deepEqual(halgren.breakdown.missing, ['tooling', 'freight']);
});

test('the panel knows sample data from a request somebody typed in', async () => {
  const { call } = setup();
  await call('seedDemo', { issueKey: 'PROC-1', today: '2026-12-15' });
  assert.equal((await call('getPanelData', { issueKey: 'PROC-1' })).request.sample, true);
  await call('saveRequest', { issueKey: 'PROC-1', partNumber: 'BR-114', quantity: '2000', requiredBy: '2027-01-15' });
  assert.equal((await call('getPanelData', { issueKey: 'PROC-1' })).request.sample, false);
});

test('notes add to the table instead of repeating it', async () => {
  const { createHost } = require('../tools/host.cjs');
  const host = createHost();
  await host.seed('PROC-123', '2026-12-22');
  await host.invoke('addQuote', { issueKey: 'PROC-123', vendor: 'Halgren', unitPrice: '4.10', tooling: '0', leadDays: '20' });
  const { rows } = await host.invoke('getPanelData', { issueKey: 'PROC-123' });
  const notes = Object.fromEntries(rows.map((r) => [r.vendor, r.notes.concat(r.history).join(' ')]));

  assert.doesNotMatch(Object.values(notes).join(' '), /over the budget|days late|freight/);
  assert.match(notes.Corvus, /5,000 units instead of 2,000/);
  assert.match(notes.Corvus, /does not state the finish/);
  assert.match(notes.Halgren, /does not state the finish/);
  assert.match(notes['Atlas Metal'], /^Approved for this part on 2026-10-02\. /);
  assert.match(notes.Braewood, /declined on 2026-09-14/);
});

test('the panel puts every supplier in one table with total, arrival and status', async () => {
  const { createHost } = require('../tools/host.cjs');
  const { renderPanel } = require('../tools/render-panel.cjs');
  const { paint } = require('../tools/ui-paint.cjs');
  const host = createHost();
  await host.seed('PROC-123', '2026-12-22');
  const docs = await renderPanel(host);
  const html = paint(docs[docs.length - 1]);
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  assert.match(text, /Supplier What the order costs Total Arrives Status/);
  assert.match(text, /Atlas Metal \$3\.90 × 2,000 \+ \$1,200 tooling \+ \$380 freight \$9,380 13 Jan 2027, 9 days early Over budget/);
  assert.match(text, /Corvus \$3\.40 × 5,000 .* \$17,950 .* \$8,950 over/);
  assert.doesNotMatch(html, /data-unknown/, 'the local painter must know every component the panel uses');
});
