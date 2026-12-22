'use strict';

const { evaluate, addDays } = require('./core/evaluate');
const { toAdf, toPlainText } = require('./core/format');
const fixtures = require('./core/fixtures.json');

// The six Rovo/MCP actions and the storage they read, written as a factory so the
// same handlers run in three places: inside Forge (the default dependencies below),
// in tests, and in tools/mcp-server.mjs which exposes them over the MCP protocol
// without needing a deployed app.
//
// storage: { get(key), set(key, value) }   commenter: { postComment(issueKey, adf) }

const requestKey = (issueKey) => 'request:' + issueKey;
const quotesKey = (issueKey) => 'quotes:' + issueKey;
// Forge storage keys allow only letters, digits, spaces and : . _ - #, up to 500 characters.
// Part numbers come from people ("BR/114"), so anything else is written as #<code point>#.
const decisionKey = (partNumber) =>
  ('decision:' + partNumber)
    .replace(/[^a-zA-Z0-9:._\s-]/gu, (c) => '#' + c.codePointAt(0).toString(16) + '#')
    .slice(0, 500);

// Action functions are called with { payload } by Rovo/MCP; keep the shape tolerant
// so the same handlers work when invoked from the UI resolver during local testing.
function readPayload(req) {
  if (!req) return {};
  if (req.payload && typeof req.payload === 'object') return req.payload;
  return req;
}

function toNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const t = new Date(String(value) + 'T00:00:00Z');
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === String(value);
}

function createHandlers(deps) {
  const storage = deps.storage;
  const commenter = deps.commenter;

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

  const handlers = {};

  handlers.getPurchaseRequest = async (req) => {
    const { issueKey } = readPayload(req);
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    const request = await loadRequest(issueKey);
    if (!request) {
      return {
        ok: true,
        issueKey,
        found: false,
        hint: 'No purchase request is recorded yet. Record the request, then add supplier quotes.'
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

  handlers.listSupplierQuotes = async (req) => {
    const { issueKey } = readPayload(req);
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    const request = await loadRequest(issueKey);
    const quotes = await loadQuotes(issueKey);
    return { ok: true, issueKey, currency: request ? request.currency : null, quotes };
  };

  handlers.upsertPurchaseRequest = async (req) => {
    const p = readPayload(req);
    const { issueKey } = p;
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    const quantity = toNumber(p.quantity);
    if (quantity === null || Number.isNaN(quantity) || quantity <= 0 || !Number.isInteger(quantity)) {
      return { ok: false, error: 'quantity is required and must be a positive whole number' };
    }
    if (!p.requiredBy) return { ok: false, error: 'requiredBy is required (YYYY-MM-DD)' };
    if (!isIsoDate(p.requiredBy)) {
      return { ok: false, error: 'requiredBy must be a real date in YYYY-MM-DD' };
    }
    if (p.quoteDate && !isIsoDate(p.quoteDate)) {
      return { ok: false, error: 'quoteDate must be a real date in YYYY-MM-DD' };
    }
    const budget = toNumber(p.budget);
    // A budget that cannot be read must not turn into "no budget": the verdict would approve
    // an order nobody checked against the money.
    if (Number.isNaN(budget)) return { ok: false, error: 'budget must be a number' };
    if (budget !== null && budget < 0) return { ok: false, error: 'budget cannot be negative' };
    const existing = await loadRequest(issueKey);
    const request = {
      issueKey,
      partNumber: p.partNumber ? String(p.partNumber) : existing ? existing.partNumber : null,
      partName: p.partName ? String(p.partName) : existing ? existing.partName : null,
      quantity,
      budget,
      currency: (p.currency ? String(p.currency) : existing ? existing.currency : 'USD') || 'USD',
      requiredBy: String(p.requiredBy),
      quoteDate: p.quoteDate ? String(p.quoteDate) : new Date().toISOString().slice(0, 10),
      buyer: p.buyer ? String(p.buyer) : existing ? existing.buyer : null,
      note: p.note ? String(p.note) : existing ? existing.note : null,
      // Set only by seedDemo, so the panel offers "Reset sample" on the sample and never
      // on a request somebody typed in.
      sample: p.sample === true
    };
    await storage.set(requestKey(issueKey), request);
    return { ok: true, issueKey, request };
  };

  handlers.addSupplierQuote = async (req) => {
    const p = readPayload(req);
    const { issueKey, vendor } = p;
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    if (!vendor) return { ok: false, error: 'vendor is required' };
    if (p.unitPrice === undefined || p.unitPrice === null || p.unitPrice === '') {
      return { ok: false, error: 'unitPrice is required. Do not estimate it.' };
    }
    const request = await loadRequest(issueKey);
    if (!request) return { ok: false, error: 'No purchase request recorded on ' + issueKey };

    const quote = {
      vendor: String(vendor).trim(),
      unitPrice: toNumber(p.unitPrice),
      moq: toNumber(p.moq),
      tooling: toNumber(p.tooling),
      freight: toNumber(p.freight),
      leadDays: toNumber(p.leadDays),
      finish: p.finish ? String(p.finish) : null,
      receivedAt: p.receivedAt ? String(p.receivedAt) : new Date().toISOString().slice(0, 10)
    };
    for (const key of ['unitPrice', 'moq', 'tooling', 'freight', 'leadDays']) {
      if (Number.isNaN(quote[key])) return { ok: false, error: key + ' must be a number' };
      if (quote[key] !== null && quote[key] < 0) return { ok: false, error: key + ' cannot be negative' };
    }

    const quotes = await loadQuotes(issueKey);
    const next = quotes.filter((q) => String(q.vendor).toLowerCase() !== quote.vendor.toLowerCase()).concat([quote]);
    await storage.set(quotesKey(issueKey), next);
    return {
      ok: true,
      issueKey,
      saved: quote,
      quoteCount: next.length,
      note: 'Recorded. Run evaluate-quotes before recommending a supplier.'
    };
  };

  handlers.evaluateQuotes = async (req) => {
    const { issueKey } = readPayload(req);
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    const result = await evaluateIssue(issueKey);
    if (result.status === 'no_request' || result.status === 'no_quotes') {
      return { ok: true, issueKey, status: result.status, detail: result.detail };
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
        label: r.label,
        unitPrice: r.unitPrice,
        moq: r.moq,
        buyQty: r.buyQty,
        extended: r.extended,
        tooling: r.tooling,
        freight: r.freight,
        landed: r.landed,
        landedPerUnit: r.landedPerUnit,
        promiseDate: r.promiseDate,
        daysLate: r.daysLate,
        overBudget: r.overBudget,
        missing: r.missing,
        flags: r.flags,
        conflicts: r.conflicts,
        history: r.history || []
      })),
      plainText: toPlainText(result, issueKey)
    };
  };

  handlers.postRecommendation = async (req) => {
    const { issueKey } = readPayload(req);
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    const result = await evaluateIssue(issueKey);
    if (result.status === 'no_request' || result.status === 'no_quotes') {
      return { ok: false, error: result.detail };
    }

    const posted = await commenter.postComment(issueKey, toAdf(result, issueKey));
    if (!posted.ok) {
      return { ok: false, error: 'Jira rejected the comment', status: posted.status, detail: posted.detail };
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
      commentId: posted.id || null,
      posted: result.verdict.headline,
      recorded: request ? request.partNumber : null
    };
  };

  handlers.loadRequest = loadRequest;
  handlers.loadQuotes = loadQuotes;
  handlers.loadDecisions = loadDecisions;
  handlers.evaluateIssue = evaluateIssue;

  // Fills an issue with the recorded demo scenario. The dates are built from the day it
  // runs, so the story stays true: quotes land now, the line needs parts 31 days out,
  // and one supplier's 34-day lead time misses that date by three days.
  handlers.seedDemo = async (issueKey, today) => {
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    const f = fixtures;
    const quoteDate = today || new Date().toISOString().slice(0, 10);
    await handlers.upsertPurchaseRequest({
      issueKey,
      partNumber: f.request.partNumber,
      partName: f.request.partName,
      quantity: f.request.quantity,
      budget: f.request.budget,
      currency: f.request.currency,
      requiredBy: addDays(quoteDate, f.request.requiredByOffsetDays || 31),
      quoteDate,
      buyer: f.request.buyer,
      note: f.request.note,
      sample: true
    });
    for (const q of f.quotes) {
      await handlers.addSupplierQuote(Object.assign({ receivedAt: quoteDate }, q, { issueKey }));
    }
    const byPart = {};
    f.pastDecisions.forEach((d) => {
      byPart[d.partNumber] = (byPart[d.partNumber] || []).concat([d]);
    });
    for (const part of Object.keys(byPart)) {
      await storage.set(decisionKey(part), byPart[part]);
    }
    return { ok: true, issueKey, quoteDate };
  };

  handlers.clearIssue = async (issueKey) => {
    if (!issueKey) return { ok: false, error: 'issueKey is required' };
    if (storage.delete) {
      await storage.delete(requestKey(issueKey));
      await storage.delete(quotesKey(issueKey));
    } else {
      await storage.set(requestKey(issueKey), null);
      await storage.set(quotesKey(issueKey), null);
    }
    return { ok: true, issueKey };
  };
  return handlers;
}

// --- defaults for the Forge runtime ---------------------------------------

function forgeDeps() {
  // Required lazily so this module can be imported by tests and tools that run
  // outside Forge (where @forge/api has no host to talk to). @forge/api 8 no longer
  // exports storage; it lives in @forge/kvs.
  const { asApp, route } = require('@forge/api');
  const { kvs } = require('@forge/kvs');
  return {
    storage: {
      get: (key) => kvs.get(key),
      set: (key, value) => kvs.set(key, value),
      delete: (key) => kvs.delete(key)
    },
    commenter: {
      postComment: async (issueKey, adf) => {
        const res = await asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: adf })
        });
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, id: data && data.id, status: res.status, detail: data };
      }
    }
  };
}

// The Forge runtime creates the handlers on first use, so importing this file in a
// test or a local tool never touches @forge/api.
let forgeHandlers = null;
function handlers() {
  if (!forgeHandlers) forgeHandlers = createHandlers(forgeDeps());
  return forgeHandlers;
}

// Used by tools/host.mjs: run the same handlers against a local storage instead of
// Forge storage, with no changes to src/index.js or the actions themselves.
function configure(deps) {
  forgeHandlers = createHandlers(deps);
}

module.exports = {
  getPurchaseRequest: (req) => handlers().getPurchaseRequest(req),
  listSupplierQuotes: (req) => handlers().listSupplierQuotes(req),
  upsertPurchaseRequest: (req) => handlers().upsertPurchaseRequest(req),
  addSupplierQuote: (req) => handlers().addSupplierQuote(req),
  evaluateQuotes: (req) => handlers().evaluateQuotes(req),
  postRecommendation: (req) => handlers().postRecommendation(req),
  evaluateIssue: (issueKey) => handlers().evaluateIssue(issueKey),
  loadRequest: (issueKey) => handlers().loadRequest(issueKey),
  loadQuotes: (issueKey) => handlers().loadQuotes(issueKey),
  loadDecisions: (partNumber) => handlers().loadDecisions(partNumber),
  seedDemo: (issueKey, today) => handlers().seedDemo(issueKey, today),
  clearIssue: (issueKey) => handlers().clearIssue(issueKey),
  createHandlers,
  configure,
  forgeDeps,
  requestKey,
  quotesKey,
  decisionKey,
  fixtures
};
