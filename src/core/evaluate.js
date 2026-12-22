'use strict';

// Pure evaluation logic. No Forge calls in this file, so it can be run and reasoned
// about on its own. tools/simulate.mjs and tools/simulate.py run it outside Jira.
//
// The rule this file exists for: a lower unit price is not a lower order.
// Everything is computed on the quantity the supplier will actually ship, and a cost
// field the supplier left blank makes the total unknown instead of zero.

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAY_LABEL = { approve: 'Approvable', budget_exception: 'Over budget', incomplete_quote: 'Incomplete', schedule_conflict: 'Late', blocked: 'Unpriced', unpriced: 'Unpriced' };

function isBlank(value) {
  return value === null || value === undefined || value === '' ||
    (typeof value === 'number' && Number.isNaN(value));
}

function num(value) {
  return isBlank(value) ? null : Number(value);
}

function addDays(isoDate, days) {
  if (!isoDate || typeof days !== 'number' || Number.isNaN(days)) return null;
  const start = new Date(isoDate + 'T00:00:00Z');
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + days * MS_PER_DAY).toISOString().slice(0, 10);
}

function daysBetween(fromIso, toIso) {
  const a = new Date(fromIso + 'T00:00:00Z').getTime();
  const b = new Date(toIso + 'T00:00:00Z').getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function money(currency, value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 'unknown';
  const whole = Number.isInteger(Number(value));
  const formatted = Number(value).toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2
  });
  return currency === 'USD' ? '$' + formatted : formatted + ' ' + (currency || '');
}

// One quote, turned into what the buyer would actually pay and when it would arrive.
function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === value;
}

function normaliseQuote(quote, request) {
  const missing = [];
  const quoteDateValid = isValidIsoDate(request.quoteDate);
  if (isBlank(quote.unitPrice)) missing.push('unit price');
  if (isBlank(quote.leadDays)) missing.push('lead time');
  else if (!quoteDateValid) missing.push('quote date');
  if (isBlank(quote.tooling)) missing.push('tooling cost');
  if (isBlank(quote.freight)) missing.push('freight cost');
  if (isBlank(quote.finish)) missing.push('finish');

  const requested = Number(request.quantity);
  const moq = num(quote.moq);
  const buyQty = moq !== null && moq > requested ? moq : requested;
  const moqForced = buyQty > requested;

  const unitPrice = num(quote.unitPrice);
  const tooling = num(quote.tooling);
  const freight = num(quote.freight);
  const costKnown = unitPrice !== null && tooling !== null && freight !== null;

  const extended = costKnown ? round2(unitPrice * buyQty) : null;
  const landed = costKnown ? round2(extended + tooling + freight) : null;
  const landedPerUnit = costKnown && buyQty > 0 ? round2(landed / buyQty) : null;
  const budget = num(request.budget);

  const leadDays = num(quote.leadDays);
  const promiseDate = leadDays === null || !quoteDateValid ? null : addDays(request.quoteDate, leadDays);
  const daysLate =
    promiseDate && request.requiredBy ? daysBetween(request.requiredBy, promiseDate) : null;

  return {
    vendor: quote.vendor,
    unitPrice,
    moq,
    buyQty,
    moqForced,
    tooling,
    freight,
    leadDays,
    finish: isBlank(quote.finish) ? null : String(quote.finish),
    extended,
    landed,
    landedPerUnit,
    promiseDate,
    daysLate,
    missing,
    costKnown,
    overBudget: landed === null || budget === null ? null : round2(landed - budget),
    fitsDate: daysLate === null ? null : daysLate <= 0,
    receivedAt: quote.receivedAt || null
  };
}

function findPastDecisions(pastDecisions, partNumber, vendor) {
  return (pastDecisions || []).filter(
    (d) => d.partNumber === partNumber && d.vendor === vendor && d.outcome !== 'proposed'
  );
}

function byLanded(a, b) {
  if (a.landed === null && b.landed === null) return 0;
  if (a.landed === null) return 1;
  if (b.landed === null) return -1;
  return a.landed - b.landed;
}

function flagsFor(row, request) {
  const flags = [];
  if (row.moqForced) {
    flags.push({
      code: 'moq_forces_larger_order',
      text:
        'MOQ ' + row.moq.toLocaleString('en-US') + ' forces buying ' +
        row.buyQty.toLocaleString('en-US') + ' units instead of ' +
        Number(request.quantity).toLocaleString('en-US') + '.'
    });
  }
  if (row.missing.length > 0) {
    flags.push({ code: 'missing_fields', text: 'Quote does not state: ' + row.missing.join(', ') + '.' });
  }
  if (row.daysLate !== null && row.daysLate > 0) {
    flags.push({
      code: 'late',
      text:
        'Arrives ' + row.daysLate + ' day' + (row.daysLate === 1 ? '' : 's') +
        ' after the required date (' + row.promiseDate + ').'
    });
  }
  if (row.overBudget !== null && row.overBudget > 0) {
    flags.push({
      code: 'over_budget',
      text: 'Landed cost is ' + money(request.currency, row.overBudget) + ' over the budget.'
    });
  }
  return flags;
}

/**
 * Quote comparison for one purchase request.
 *
 * @param {object} request  {partNumber, quantity, budget, currency, requiredBy, quoteDate}
 * @param {object[]} quotes raw quotes as stored
 * @param {object[]} pastDecisions decisions recorded on earlier requests
 */
function evaluate(request, quotes, pastDecisions) {
  if (!request || isBlank(request.quantity) || isBlank(request.requiredBy)) {
    return {
      status: 'no_request',
      detail:
        'This issue has no purchase request recorded yet: quantity and required-by date are needed.'
    };
  }

  const currency = request.currency || 'USD';
  const rows = (quotes || []).map((q) => normaliseQuote(q, request));
  if (rows.length === 0) {
    return { status: 'no_quotes', detail: 'No supplier quotes are recorded on this request.' };
  }

  rows.forEach((row) => {
    const history = findPastDecisions(pastDecisions, request.partNumber, row.vendor);
    row.history = history;
    row.conflicts = history
      .filter((h) => h.outcome === 'declined')
      .map((h) => ({
        code: 'past_decline',
        text:
          row.vendor + ' was declined on ' + h.date + ' (' + (h.issueKey || 'earlier request') +
          '): ' + h.reason
      }));
    row.flags = flagsFor({ ...row }, request);
  });

  const priced = rows.filter((r) => r.landed !== null).sort(byLanded);
  const clean = priced.filter((r) => r.daysLate !== null && r.daysLate <= 0 && r.missing.length === 0);
  const onTime = priced.filter((r) => r.daysLate !== null && r.daysLate <= 0);

  let verdict;
  if (clean.length > 0) verdict = pickClean(clean[0], request, clean);
  else if (onTime.length > 0) verdict = pickWithGaps(onTime[0], request);
  else if (priced.length > 0) verdict = pickLate(priced[0], request);
  else {
    verdict = {
      status: 'blocked',
      vendor: null,
      landed: null,
      headline: 'No quote can be priced. Every quote is missing a cost field.',
      reasoning: 'Ask each supplier for tooling and freight before comparing.'
    };
  }

  // Cheapest unit price, for the "cheapest per unit is not the cheapest order" note.
  const byUnit = rows.filter((r) => r.unitPrice !== null).sort((a, b) => a.unitPrice - b.unitPrice)[0];
  const trap =
    byUnit && verdict.vendor && byUnit.vendor !== verdict.vendor && priced.length > 1
      ? {
          cheapestUnitVendor: byUnit.vendor,
          cheapestUnitPrice: byUnit.unitPrice,
          cheapestUnitLanded: byUnit.landed,
          text:
            byUnit.vendor + ' has the lowest unit price (' + money(currency, byUnit.unitPrice) +
            ') but not the lowest order (' +
            (byUnit.landed === null ? 'unpriced' : money(currency, byUnit.landed)) + '). ' +
            verdict.vendor + ' costs ' + money(currency, verdict.landed) +
            ' for the quantity that will actually ship.'
        }
      : null;

  // Table order follows the decision: quotes that can be approved, then quotes with
  // gaps, then quotes that miss the date, then quotes that cannot be priced.
  const ordered = [];
  const seen = new Set();
  [clean, onTime, priced, rows].forEach((group) => {
    group.forEach((row) => {
      if (!seen.has(row)) {
        seen.add(row);
        ordered.push(row);
      }
    });
  });
  ordered.forEach((row, index) => {
    row.rank = index + 1;
  });
  rows.forEach((row) => {
    if (!seen.has(row)) row.rank = null;
  });

  rows.forEach((row) => {
    row.label = labelFor(row, verdict, currency, request);
  });

  const blockers = [];
  rows.forEach((row) => {
    (row.flags || []).forEach((f) => {
      if (f.code !== 'missing_fields') blockers.push(row.vendor + ': ' + f.text);
    });
    if (row.missing.length > 0) {
      blockers.push(row.vendor + ': quote does not state ' + row.missing.join(', ') + '.');
    }
    row.conflicts.forEach((c) => blockers.push(c.text));
  });

  return {
    status: verdict.status,
    request: {
      partNumber: request.partNumber,
      partName: request.partName || null,
      quantity: Number(request.quantity),
      budget: num(request.budget),
      currency,
      requiredBy: request.requiredBy,
      quoteDate: request.quoteDate,
      buyer: request.buyer || null,
      note: request.note || null,
      sample: request.sample === true
    },
    rows,
    ranking: ordered.map((row) => row.vendor),
    verdict,
    trap,
    blockers,
    currency
  };
}

// What to show next to one supplier: the verdict's own label for the top row, and for
// the rest the single most useful reason it is not the recommendation.
function labelFor(row, verdict, currency, request) {
  if (verdict.vendor && row.vendor === verdict.vendor) {
    return DAY_LABEL[verdict.status] || 'Recommended';
  }
  if (row.landed === null) return 'Unpriced';
  if (row.daysLate !== null && row.daysLate > 0) return row.daysLate + (row.daysLate === 1 ? ' day late' : ' days late');
  if (row.missing.length > 0) return 'Missing ' + row.missing[0];
  if (row.overBudget !== null && row.overBudget > 0) return money(currency, row.overBudget) + ' over';
  return 'Alternative';
}

function pickClean(best, request, clean) {
  const budget = request.budget === null || request.budget === undefined ? null : Number(request.budget);
  const runnersUp = clean.slice(1);
  if (budget === null) {
    return {
      status: 'approve',
      vendor: best.vendor,
      landed: best.landed,
      headline:
        'Approve ' + best.vendor + ' at ' + money(request.currency, best.landed) +
        ', arriving ' + best.promiseDate + '. No budget is set on this request.',
      reasoning: 'Lowest landed cost among quotes that meet the required date and state every cost.'
    };
  }
  const over = round2(best.landed - budget);
  if (over <= 0) {
    return {
      status: 'approve',
      vendor: best.vendor,
      landed: best.landed,
      headline:
        'Approve ' + best.vendor + ' at ' + money(request.currency, best.landed) + ', ' +
        money(request.currency, Math.abs(over)) + ' under budget, arriving ' +
        best.promiseDate + '.',
      reasoning: runnersUp.length
        ? 'Lowest landed cost among quotes that meet the required date and state every cost. ' +
          'The next complete option, ' + runnersUp[0].vendor + ', is ' +
          money(request.currency, runnersUp[0].landed - best.landed) + ' more.'
        : 'Lowest landed cost among quotes that meet the required date and state every cost.'
    };
  }
  const pct =
    Number(request.budget) > 0 ? ' (' + ((over / Number(request.budget)) * 100).toFixed(1) + '%)' : '';
  return {
    status: 'budget_exception',
    vendor: best.vendor,
    landed: best.landed,
    overBudget: over,
    headline:
      'Approve ' + best.vendor + ' at ' + money(request.currency, best.landed) + ', which is ' +
      money(request.currency, over) + ' over the ' + money(request.currency, request.budget) +
      ' budget' + pct + '.',
    reasoning:
      (clean.length === 1
        ? 'It is the only quote that meets '
        : 'It is the cheapest of ' + clean.length + ' quotes that meet ') + request.requiredBy +
      ' with every cost stated. The decision is a budget exception, not a cheaper supplier.'
  };
}

function pickWithGaps(best, request) {
  return {
    status: 'incomplete_quote',
    vendor: best.vendor,
    landed: best.landed,
    headline:
      'No quote is complete enough to approve. ' + best.vendor +
      ' is cheapest that can meet the date at ' + money(request.currency, best.landed) +
      ', but the quote does not state ' + best.missing.join(', ') + '.',
    reasoning: 'The total is likely higher than shown. Ask for the missing fields before deciding.'
  };
}

function pickLate(best, request) {
  const timing = best.daysLate === null
    ? 'Lead times cannot be counted because the request has no valid quote date.'
    : 'Every quote misses ' + request.requiredBy + '.';
  const arrival = best.daysLate === null
    ? ''
    : ', arriving ' + best.promiseDate + ' (' + best.daysLate + ' days late)';
  return {
    status: 'schedule_conflict',
    vendor: best.vendor,
    landed: best.landed,
    daysLate: best.daysLate,
    headline:
      timing + ' The cheapest is ' + best.vendor +
      ' at ' + money(request.currency, best.landed) + arrival + '.',
    reasoning:
      'Nothing can meet the date as quoted. Either move the required date or ask the supplier to expedite.'
  };
}

module.exports = { evaluate, normaliseQuote, money, addDays, daysBetween, labelFor };
