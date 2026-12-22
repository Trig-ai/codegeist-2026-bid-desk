'use strict';

// @forge/resolver is published as an ES module with a default export; under a plain
// CommonJS require it arrives wrapped, so unwrap it before constructing.
const ResolverModule = require('@forge/resolver');
const Resolver = ResolverModule.default || ResolverModule;
const shared = require('./actions');

// The issue panel's backend. Every resolver returns the whole panel view, so the UI
// never has to stitch two responses together.

const resolver = new Resolver();

// Where the money goes, as parts the UI can format with the request currency.
function breakdown(row) {
  const missing = [];
  if (row.tooling === null) missing.push('tooling');
  if (row.freight === null) missing.push('freight');
  return {
    unitPrice: row.unitPrice,
    buyQty: row.buyQty,
    tooling: row.tooling,
    freight: row.freight,
    landed: row.landed,
    missing
  };
}

function panelView(issueKey, result) {
  if (!result || result.status === 'no_request') {
    return {
      empty: true,
      setup: true,
      issueKey,
      message: 'No purchase request recorded on this issue yet.'
    };
  }
  if (result.status === 'no_quotes') {
    return {
      empty: false,
      issueKey,
      currency: (result.request && result.request.currency) || 'USD',
      request: result.request || null,
      rows: [],
      message: 'No quotes recorded. Add the first supplier quote.'
    };
  }
  return {
    empty: false,
    issueKey,
    currency: result.currency,
    request: result.request,
    // Ranked, not stored order: the panel reads top to bottom as the decision does.
    rows: result.rows
      .slice()
      .sort((a, b) => (a.rank || 99) - (b.rank || 99))
      .map((r) => ({
        vendor: r.vendor,
        rank: r.rank,
        label: r.label,
        unitPrice: r.unitPrice,
        moq: r.moq,
        buyQty: r.buyQty,
        extended: r.extended,
        tooling: r.tooling,
        freight: r.freight,
        landed: r.landed,
        promiseDate: r.promiseDate,
        daysLate: r.daysLate,
        overBudget: r.overBudget,
        missing: r.missing,
        breakdown: breakdown(r),
        // The table already shows a missed date, the overage and missing costs, so the
        // notes carry only what it cannot: the forced quantity, unstated details, history.
        notes: (r.flags || [])
          .filter((f) => !['missing_fields', 'late', 'over_budget'].includes(f.code))
          .map((f) => f.text)
          .concat(
            (r.missing || [])
              .filter((field) => !['unit price', 'tooling cost', 'freight cost', 'lead time'].includes(field))
              .map((field) => 'The quote does not state the ' + field + '.')
          )
          .concat((r.conflicts || []).map((c) => c.text)),
        // Only the decisions that are not already in notes: an approval is context,
        // a decline has just been quoted above.
        history: (r.history || [])
          .filter((h) => h.outcome !== 'declined')
          .map((h) => h.outcome.charAt(0).toUpperCase() + h.outcome.slice(1) + ' for this part on ' + h.date + '. ' + h.reason)
      })),
    verdict: result.verdict,
    trap: result.trap ? result.trap.text : null,
    blockers: result.blockers || []
  };
}

async function readState(issueKey) {
  return panelView(issueKey, await shared.evaluateIssue(issueKey));
}

resolver.define('getPanelData', async (req) => {
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) return { empty: true, setup: true, message: 'No issue key in context.' };
  return readState(issueKey);
});

resolver.define('saveRequest', async (req) => {
  const p = (req.payload && req.payload) || {};
  const saved = await shared.upsertPurchaseRequest(p);
  const view = await readState(p.issueKey);
  return Object.assign({ lastSaved: saved }, view);
});

resolver.define('addQuote', async (req) => {
  const p = (req.payload && req.payload) || {};
  const saved = await shared.addSupplierQuote(p);
  const view = await readState(p.issueKey);
  return Object.assign({ lastSaved: saved }, view);
});

resolver.define('postRecommendation', async (req) => {
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) return { posted: { ok: false, error: 'No issue key in context.' } };
  const posted = await shared.postRecommendation({ payload: { issueKey } });
  return Object.assign({ posted }, await readState(issueKey));
});

resolver.define('seedDemo', async (req) => {
  const payload = (req.payload && req.payload) || {};
  const issueKey = payload.issueKey;
  if (!issueKey) return { empty: true, setup: true, message: 'No issue key in context.' };
  await shared.seedDemo(issueKey, payload.today);
  return readState(issueKey);
});

resolver.define('clearIssue', async (req) => {
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) return { empty: true, setup: true, message: 'No issue key in context.' };
  await shared.clearIssue(issueKey);
  return readState(issueKey);
});

exports.handler = resolver.getDefinitions();
