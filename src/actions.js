'use strict';

const { storage, api, route } = require('@forge/api');
const { evaluate } = require('./core/evaluate');
const { toAdf, toPlainText } = require('./core/format');
const fixtures = require('./core/fixtures.json');

const requestKey = (issueKey) => 'request:' + issueKey;
const quotesKey = (issueKey) => 'quotes:' + issueKey;
const decisionKey = (partNumber) => 'decision:' + partNumber;

// Action functions are called with { payload } by Rovo/MCP; keep the shape tolerant
// so the same handlers work when invoked from the UI resolver code during testing.
function readPayload(req) {
  if (!req) return {};
  return req.payload && typeof req.payload === 'object' ? req.payload : req;
}

async function loadRequest(issueKey) {
  return (await storage.get(requestKey(issueKey))) || null;
}

async function loadQuotes(issueKey) {
  return (await storage.get(quotesKey(issueKey))) || [];
}

async function loadDecisions(partNumber) {
  if (!partNumber) return [];
  return (await storage.get(decisionKey(partNumber))) || [];
}

async function evaluateIssue(issueKey) {
  const request = await loadRequest(issueKey);
  if (!request) {
    return { status: 'no_request', detail: 'No purchase request recorded on ' + issueKey + '.' };
  }
  const quotes = await loadQuotes(issueKey);
  const decisions = await loadDecisions(request.partNumber);
  return evaluate(request, quotes, decisions);
}

// --- actions -------------------------------------------------------------

exports.getPurchaseRequest = async (req) => {
  const { issueKey } = readPayload(req);
  if (!issueKey) return { ok: false, error: 'issueKey is required' };
  const request = await loadRequest(issueKey);
  if (!request) {
    return {
      ok: true,
      issueKey,
      found: false,
      hint: 'No purchase request is recorded yet. Add the request, then record supplier quotes.'
    };
  }
  const quotes = await loadQuotes(issueKey);
  const decisions = await loadDecisions(request.partNumber);
  return {
    ok: true,
    issueKey,
    found: true,
    request,
    quoteCount: quotes.length,
    pastDecisionCount: decisions.length
  };
};

exports.listSupplierQuotes = async (req) => {
  const { issueKey } = readPayload(req);
  if (!issueKey) return { ok: false, error: 'issueKey is required' };
  const request = await loadRequest(issueKey);
  const quotes = await loadQuotes(issueKey);
  return {
    ok: true,
    issueKey,
    currency: request ? request.currency : null,
    quotes
  };
};

exports.addSupplierQuote = async (req) => {
  const payload = readPayload(req);
  const { issueKey, vendor } = payload;
  if (!issueKey) return { ok: false, error: 'issueKey is required' };
  if (!vendor) return { ok: false, error: 'vendor is required' };
  if (payload.unitPrice === undefined || payload.unitPrice === null) {
    return { ok: false, error: 'unitPrice is required. Do not estimate it.' };
  }
  const request = await loadRequest(issueKey);
  if (!request) return { ok: false, error: 'No purchase request recorded on ' + issueKey };

  const toNumber = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
  const quote = {
    vendor: String(vendor),
    unitPrice: toNumber(payload.unitPrice),
    moq: toNumber(payload.moq),
    tooling: toNumber(payload.tooling),
    freight: toNumber(payload.freight),
    leadDays: toNumber(payload.leadDays),
    finish: payload.finish ? String(payload.finish) : null,
    receivedAt: new Date().toISOString().slice(0, 10)
  };
  if (Number.isNaN(quote.unitPrice)) {
    return { ok: false, error: 'unitPrice must be a number' };
  }

  const quotes = await loadQuotes(issueKey);
  const next = quotes.filter((q) => q.vendor !== quote.vendor).concat([quote]);
  await storage.set(quotesKey(issueKey), next);
  return {
    ok: true,
    issueKey,
    saved: quote,
    quoteCount: next.length,
    note: 'Recorded. Run evaluate-quotes before recommending a supplier.'
  };
};

exports.evaluateQuotes = async (req) => {
  const { issueKey } = readPayload(req);
  if (!issueKey) return { ok: false, error: 'issueKey is required' };
  const result = await evaluateIssue(issueKey);
  if (result.status === 'no_request' || result.status === 'no_quotes') {
    return { ok: true, issueKey, ...result };
  }
  return {
    ok: true,
    issueKey,
    status: result.status,
    verdict: result.verdict,
    trap: result.trap,
    ranking: result.ranking,
    currency: result.currency,
    rows: result.rows.map((r) => ({
      vendor: r.vendor,
      rank: r.rank,
      unitPrice: r.unitPrice,
      buyQty: r.buyQty,
      landed: r.landed,
      landedPerUnit: r.landedPerUnit,
      promiseDate: r.promiseDate,
      daysLate: r.daysLate,
      overBudget: r.overBudget,
      missing: r.missing,
      flags: r.flags,
      conflicts: r.conflicts
    })),
    plainText: toPlainText(result, issueKey)
  };
};

exports.postRecommendation = async (req) => {
  const { issueKey } = readPayload(req);
  if (!issueKey) return { ok: false, error: 'issueKey is required' };
  const result = await evaluateIssue(issueKey);
  if (result.status === 'no_request' || result.status === 'no_quotes') {
    return { ok: false, error: result.detail };
  }

  const body = toAdf(result, issueKey);
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, error: 'Jira rejected the comment', status: res.status, detail: data };
  }

  const request = await loadRequest(issueKey);
  if (request && request.partNumber && result.verdict.vendor) {
    const existing = await loadDecisions(request.partNumber);
    const entry = {
      partNumber: request.partNumber,
      vendor: result.verdict.vendor,
      issueKey,
      date: new Date().toISOString().slice(0, 10),
      outcome: 'proposed',
      reason: result.verdict.headline
    };
    await storage.set(decisionKey(request.partNumber), existing.concat([entry]).slice(-50));
  }

  return {
    ok: true,
    issueKey,
    commentId: data.id || null,
    posted: result.verdict.headline,
    recorded: request ? request.partNumber : null
  };
};

// --- shared with the panel resolvers ------------------------------------

exports.loadRequest = loadRequest;
exports.loadQuotes = loadQuotes;
exports.loadDecisions = loadDecisions;
exports.evaluateIssue = evaluateIssue;
exports.quotesKey = quotesKey;
exports.requestKey = requestKey;
exports.decisionKey = decisionKey;
exports.fixtures = fixtures;
