'use strict';

// Pure evaluation logic. No Forge calls in this file, so it can be run and reasoned
// about on its own (tools/simulate.py is a line-by-line port used to check the demo
// numbers outside Jira).

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isBlank(value) {
  return value === null || value === undefined || value === '';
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
  return Math.round(value * 100) / 100;
}

// One quote, turned into what the buyer would actually pay and when it would arrive.
function normaliseQuote(quote, request) {
  const missing = [];
  if (isBlank(quote.unitPrice)) missing.push('unit price');
  if (isBlank(quote.leadDays)) missing.push('lead time');
  if (isBlank(quote.tooling)) missing.push('tooling cost');
  if (isBlank(quote.freight)) missing.push('freight cost');
  if (isBlank(quote.finish)) missing.push('finish');

  const requested = request.quantity;
  const moq = isBlank(quote.moq) ? null : Number(quote.moq);
  const buyQty = moq !== null && moq > requested ? moq : requested;
  const moqForced = buyQty > requested;

  const costKnown = !isBlank(quote.unitPrice) && !isBlank(quote.tooling) && !isBlank(quote.freight);
  const extended = costKnown ? round2(Number(quote.unitPrice) * buyQty) : null;
  const landed = costKnown
    ? round2(extended + Number(quote.tooling) + Number(quote.freight))
    : null;
  const landedPerUnit = costKnown && buyQty > 0 ? round2(landed / buyQty) : null;

  const promiseDate = isBlank(quote.leadDays)
    ? null
    : addDays(request.quoteDate, Number(quote.leadDays));
  const daysLate =
    promiseDate && request.requiredBy ? daysBetween(request.requiredBy, promiseDate) : null;

  return {
    vendor: quote.vendor,
    unitPrice: isBlank(quote.unitPrice) ? null : Number(quote.unitPrice),
    moq,
    buyQty,
    moqForced,
    tooling: isBlank(quote.tooling) ? null : Number(quote.tooling),
    freight: isBlank(quote.freight) ? null : Number(quote.freight),
    leadDays: isBlank(quote.leadDays) ? null : Number(quote.leadDays),
    finish: isBlank(quote.finish) ? null : quote.finish,
    extended,
    landed,
    landedPerUnit,
    promiseDate,
    daysLate,
    missing,
    costKnown,
    overBudget: landed === null ? null : round2(landed - request.budget),
    fitsDate: daysLate === null ? null : daysLate <= 0,
    receivedAt: quote.receivedAt || null
  };
}

function findPastDecisions(pastDecisions, partNumber, vendor) {
  return (pastDecisions || []).filter(
    (d) => d.partNumber === partNumber && d.vendor === vendor
  );
}

function byLanded(a, b) {
  if (a.landed === null && b.landed === null) return 0;
  if (a.landed === null) return 1;
  if (b.landed === null) return -1;
  return a.landed - b.landed;
}

function money(currency, value) {
  if (value === null || value === undefined) return 'unknown';
  const whole = Number.isInteger(value);
  const formatted = Number(value).toLocaleString('en-US', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2
  });
  return currency === 'USD' ? '$' + formatted : formatted + ' ' + currency;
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
      detail: 'This issue has no purchase request recorded yet: quantity and required-by date are needed.'
    };
  }

  const rows = (quotes || []).map((q) => normaliseQuote(q, request));
  if (rows.length === 0) {
    return {
      status: 'no_quotes',
      detail: 'No supplier quotes are recorded on this request.'
    };
  }

  rows.forEach((row) => {
    row.conflicts = [];
    const history = findPastDecisions(pastDecisions, request.partNumber, row.vendor);
    const declined = history.filter((h) => h.outcome === 'declined');
    row.history = history;
    if (declined.length > 0) {
      row.conflicts.push({
        code: 'past_decline',
        text:
          row.vendor +
          ' was declined on ' +
          declined[0].date +
          ' (' +
          declined[0].issueKey +
          '): ' +
          declined[0].reason
      });
    }

    // The trap this app exists for: lowest unit price, highest order.
    row.flags = [];
    if (row.moqForced) {
      row.flags.push({
        code: 'moq_forces_larger_order',
        text:
          'MOQ ' +
          row.moq.toLocaleString('en-US') +
          ' forces buying ' +
          row.buyQty.toLocaleString('en-US') +
          ' units instead of ' +
          Number(request.quantity).toLocaleString('en-US') +
          '.'
      });
    }
    if (row.missing.length > 0) {
      row.flags.push({
        code: 'missing_fields',
        text: 'Quote does not state: ' + row.missing.join(', ') + '.'
      });
    }
    if (row.daysLate !== null && row.daysLate > 0) {
      row.flags.push({
        code: 'late',
        text:
          'Arrives ' +
          row.daysLate +
          ' day' +
          (row.daysLate === 1 ? '' : 's') +
          ' after the required date (' +
          row.promiseDate +
          ').'
      });
    }
  });

  const priced = rows.filter((r) => r.landed !== null).sort(byLanded);
  const clean = priced.filter((r) => r.daysLate !== null && r.daysLate <= 0 && r.missing.length === 0);
  const onTime = priced.filter((r) => r.daysLate !== null && r.daysLate <= 0);

  let verdict;
  if (clean.length > 0) {
    verdict = pickClean(clean[0], request);
  } else if (onTime.length > 0) {
    verdict = pickWithGaps(onTime[0], request);
  } else if (priced.length > 0) {
    verdict = pickLate(priced[0], request);
  } else {
    verdict = {
      status: 'blocked',
      vendor: null,
      headline: 'No quote can be priced. Every quote is missing a cost field.',
      reasoning: 'Ask each supplier for tooling and freight before comparing.'
    };
  }

  // Cheapest unit price, for the "cheapest per unit is not the cheapest order" note.
  const byUnit = rows
    .filter((r) => r.unitPrice !== null)
    .sort((a, b) => a.unitPrice - b.unitPrice)[0];
  const trap =
    byUnit && verdict.vendor && byUnit.vendor !== verdict.vendor && priced.length > 1
      ? {
          cheapestUnitVendor: byUnit.vendor,
          cheapestUnitPrice: byUnit.unitPrice,
          cheapestUnitLanded: byUnit.landed,
          text:
            byUnit.vendor +
            ' has the lowest unit price (' +
            money(request.currency, byUnit.unitPrice) +
            ') but not the lowest order (' +
            (byUnit.landed === null ? 'unpriced' : money(request.currency, byUnit.landed)) +
            '). ' +
            verdict.vendor +
            ' costs ' +
            money(request.currency, verdict.landed) +
            ' for the quantity that will actually ship.'
        }
      : null;

  rows.forEach((row, index) => {
    row.order = index;
  });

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
  const ranking = ordered.map((row) => row.vendor);

  return {
    status: verdict.status,
    request: {
      partNumber: request.partNumber,
      partName: request.partName || null,
      quantity: request.quantity,
      budget: request.budget,
      currency: request.currency || 'USD',
      requiredBy: request.requiredBy,
      quoteDate: request.quoteDate
    },
    rows,
    ranking: ranking,    verdict,
    trap,
    currency: request.currency || 'USD'
  };
}

function pickClean(best, request) {
  const over = round2(best.landed - request.budget);
  if (over <= 0) {
    return {
      status: 'approve',
      vendor: best.vendor,
      landed: best.landed,
      headline:
        'Approve ' +
        best.vendor +
        ' at ' +
        money(request.currency, best.landed) +
        ', ' +
        money(request.currency, Math.abs(over)) +
        ' under budget, arriving ' +
        best.promiseDate +
        '.',
      reasoning: 'Lowest landed cost among quotes that meet the required date and state every cost.'
    };
  }
  return {
    status: 'budget_exception',
    vendor: best.vendor,
    landed: best.landed,
    overBudget: over,
    headline:
      'Approve ' +
      best.vendor +
      ' at ' +
      money(request.currency, best.landed) +
      ', which is ' +
      money(request.currency, over) +
      ' over the ' +
      money(request.currency, request.budget) +
      ' budget (' +
      ((over / request.budget) * 100).toFixed(1) +
      '%).',
    reasoning:
      'It is the only quote that meets ' +
      request.requiredBy +
      ' with every cost stated. The decision is a budget exception, not a cheaper supplier.'
  };
}

function pickWithGaps(best, request) {
  return {
    status: 'incomplete_quote',
    vendor: best.vendor,
    landed: best.landed,
    headline:
      'No quote is complete enough to approve. ' +
      best.vendor +
      ' is cheapest that can meet the date at ' +
      money(request.currency, best.landed) +
      ', but the quote does not state ' +
      best.missing.join(', ') +
      '.',
    reasoning: 'The total is likely higher than shown. Ask for the missing fields before deciding.'
  };
}

function pickLate(best, request) {
  return {
    status: 'schedule_conflict',
    vendor: best.vendor,
    landed: best.landed,
    daysLate: best.daysLate,
    headline:
      'Every quote misses ' +
      request.requiredBy +
      '. The cheapest is ' +
      best.vendor +
      ' at ' +
      money(request.currency, best.landed) +
      ', arriving ' +
      best.promiseDate +
      ' (' +
      best.daysLate +
      ' days late).',
    reasoning:
      'Nothing can meet the date as quoted. Either move the required date or ask the supplier to expedite.'
  };
}

module.exports = { evaluate, normaliseQuote, money, addDays, daysBetween };
