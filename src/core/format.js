'use strict';

const { money } = require('./core/evaluate');

function cell(value) {
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

function tableLines(result) {
  const c = result.currency;
  const header = '| Supplier | Unit | Buy qty | Extended | Tooling | Freight | Landed | Arrives |';
  const rule = '| --- | --- | --- | --- | --- | --- | --- | --- |';
  const body = result.rows
    .slice()
    .sort((a, b) => (a.rank || 99) - (b.rank || 99))
    .map((r) =>
      [
        '',
        r.vendor,
        cell(r.unitPrice === null ? null : money(c, r.unitPrice)),
        cell(r.buyQty.toLocaleString('en-US')),
        cell(r.extended === null ? null : money(c, r.extended)),
        cell(r.tooling === null ? null : money(c, r.tooling)),
        cell(r.freight === null ? null : money(c, r.freight)),
        cell(r.landed === null ? 'unknown' : money(c, r.landed)),
        cell(r.promiseDate || 'not stated') + (r.daysLate > 0 ? ' (+' + r.daysLate + 'd)' : ''),
        ''
      ].join(' | ')
    );
  return [header, rule].concat(body);
}

// Plain text version, for the clipboard, the video and the submission write-up.
function toPlainText(result, issueKey) {
  if (!result || (result.status === 'no_quotes' || result.status === 'no_request')) {
    return 'Bid Desk: ' + (result ? result.detail : 'nothing to compare.');
  }
  const c = result.currency;
  const r = result.request;
  const lines = [];
  lines.push(
    'Bid Desk comparison — ' +
      issueKey +
      ' (' +
      (r.partNumber || 'part') +
      ', ' +
      r.quantity.toLocaleString('en-US') +
      ' units, required ' +
      r.requiredBy +
      ')'
  );
  lines.push('');
  lines.push('Verdict: ' + result.verdict.headline);
  lines.push('Reason: ' + result.verdict.reasoning);
  lines.push('');
  tableLines(result).forEach((l) => lines.push(l));
  lines.push('');
  if (result.trap) {
    lines.push('Lowest unit price is not the lowest order: ' + result.trap.text);
  }
  result.rows.forEach((row) => {
    (row.flags || []).forEach((f) => {
      if (f.code !== 'missing_fields') lines.push(row.vendor + ': ' + f.text);
    });
    if (row.missing && row.missing.length > 0) {
      lines.push(row.vendor + ': quote does not state ' + row.missing.join(', ') + '.');
    }
    (row.conflicts || []).forEach((cf) => lines.push(cf.text));
  });
  lines.push('');
  lines.push(
    'Quotes as recorded on ' +
      (r.quoteDate || 'the request date') +
      '. Nothing has been ordered; this is a comparison, not a purchase.'
  );
  return lines.join('\n');
}

// Atlassian Document Format. Paragraphs and bullet lists only: every node here is
// valid ADF, so the comment cannot be rejected for a malformed table.
function textNode(text, marks) {
  const node = { type: 'text', text: String(text) };
  if (marks && marks.length) node.marks = marks;
  return node;
}

function paragraph(text, marks) {
  return { type: 'paragraph', content: [textNode(text, marks)] };
}

function bulletList(items) {
  return {
    type: 'bulletList',
    content: items.map((item) => ({
      type: 'listItem',
      content: [paragraph(item)]
    }))
  };
}

function toAdf(result, issueKey) {
  if (!result || result.status === 'no_quotes' || result.status === 'no_request') {
    return {
      type: 'doc',
      version: 1,
      content: [paragraph('Bid Desk: ' + (result ? result.detail : 'nothing to compare.'))]
    };
  }
  const r = result.request;
  const content = [];

  content.push(paragraph('Bid Desk comparison', [{ type: 'strong' }]));
  content.push(
    paragraph(
      (r.partNumber || 'Part') +
        ', ' +
        r.quantity.toLocaleString('en-US') +
        ' units, required ' +
        r.requiredBy +
        ', budget ' +
        money(result.currency, r.budget) +
        '.'
    )
  );
  content.push(paragraph(''));
  content.push(
    paragraph('Verdict: ' + result.verdict.headline, [{ type: 'strong' }])
  );
  content.push(paragraph('Reason: ' + result.verdict.reasoning));

  const notes = [];
  if (result.trap) notes.push('Lowest unit price is not the lowest order. ' + result.trap.text);
  result.rows.forEach((row) => {
    (row.flags || []).forEach((f) => {
      if (f.code !== 'missing_fields') notes.push(row.vendor + ': ' + f.text);
    });
    if (row.missing && row.missing.length > 0) {
      notes.push(row.vendor + ': quote does not state ' + row.missing.join(', ') + '.');
    }
    (row.conflicts || []).forEach((cf) => notes.push(cf.text));
  });
  if (notes.length) {
    content.push(paragraph(''));
    content.push(paragraph('What the numbers do not show'));
    content.push(bulletList(notes));
  }

  content.push(paragraph(''));
  content.push(
    paragraph(
      'Quotes as recorded on ' +
        (r.quoteDate || 'the request date') +
        '. Nothing has been ordered; this is a comparison, not a purchase.'
    )
  );

  return { type: 'doc', version: 1, content: content };
}

module.exports = { toPlainText, toAdf };
