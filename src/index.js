'use strict';

const Resolver = require('@forge/resolver');
const { storage } = require('@forge/api');
const shared = require('./actions');
const { evaluate } = require('./core/evaluate');

const resolver = new Resolver();

function panelView(state) {
  if (!state || !state.result) return { empty: true };
  const result = state.result;
  if (result.status === 'no_request' || result.status === 'no_quotes') {
    return { empty: true, message: result.detail };
  }
  return {
    empty: false,
    issueKey: state.issueKey,
    currency: result.currency,
    request: result.request,
    rows: result.rows.map((r) => ({
      vendor: r.vendor,
      rank: r.rank,
      unitPrice: r.unitPrice,
      buyQty: r.buyQty,
      landed: r.landed,
      promiseDate: r.promiseDate,
      daysLate: r.daysLate,
      overBudget: r.overBudget,
      missing: r.missing,
      flags: (r.flags || []).filter((f) => f.code !== 'missing_fields').map((f) => f.text),
      conflicts: (r.conflicts || []).map((c) => c.text)
    })),
    verdict: result.verdict,
    trap: result.trap ? result.trap.text : null
  };
}

async function readState(issueKey) {
  const request = await shared.loadRequest(issueKey);
  const quotes = await shared.loadQuotes(issueKey);
  const decisions = await shared.loadDecisions(request ? request.partNumber : null);
  return {
    issueKey,
    result: request
      ? evaluate(request, quotes, decisions)
      : { status: 'no_request', detail: 'No purchase request recorded on this issue yet.' }
  };
}

resolver.define('getPanelData', async (req) => {
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) return { empty: true, message: 'No issue key in context.' };
  return panelView(await readState(issueKey));
});

resolver.define('seedDemo', async (req) => {
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) return { empty: true, message: 'No issue key in context.' };
  const f = shared.fixtures;

  const request = Object.assign({}, f.request, {
    issueKey,
    quoteDate: new Date().toISOString().slice(0, 10)
  });
  await storage.set(shared.requestKey(issueKey), request);
  await storage.set(shared.quotesKey(issueKey), f.quotes);

  const decisionsByPart = {};
  f.pastDecisions.forEach((d) => {
    decisionsByPart[d.partNumber] = (decisionsByPart[d.partNumber] || []).concat([d]);
  });
  for (const part of Object.keys(decisionsByPart)) {
    await storage.set(shared.decisionKey(part), decisionsByPart[part]);
  }
  return panelView(await readState(issueKey));
});

resolver.define('postRecommendation', async (req) => {
  const issueKey = req.payload && req.payload.issueKey;
  if (!issueKey) return { ok: false, error: 'No issue key in context.' };
  const posted = await shared.postRecommendation({ payload: { issueKey } });
  return posted;
});

exports.handler = resolver.getDefinitions();
