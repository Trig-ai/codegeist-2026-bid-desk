'use strict';

const { money } = require('./evaluate');

// Turns an evaluation into the two things that leave the app: a plain-text version
// (clipboard, terminal, the Rovo answer) and an Atlassian Document Format comment.
//
// The ADF here uses only doc / heading / paragraph / table / bulletList / text, the
// nodes a Jira comment renders natively. tests/format.test.js validates the output
// against the ADF schema Atlassian ships (@atlaskit/adf-utils), so a comment cannot
// be rejected for a malformed node.

function cell(value) {
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

// Fixed columns: 8 cells per row, so the header and the body always line up.
const COLUMNS = [
  'Supplier',
  'Unit',
  'Buy qty',
  'Extended',
  'Tooling',
  'Freight',
  'Landed',
  'Arrives'
];

function tableCells(result, r) {
  const c = result.currency;
  return [
    cell(r.vendor),
    cell(r.unitPrice === null ? null : money(c, r.unitPrice)),
    cell(r.buyQty === null ? null : r.buyQty.toLocaleString('en-US')),
    cell(r.extended === null ? null : money(c, r.extended)),
    cell(r.tooling === null ? null : money(c, r.tooling)),
    cell(r.freight === null ? null : money(c, r.freight)),
    cell(r.landed === null ? 'unknown' : money(c, r.landed)),
    cell((r.promiseDate || 'not stated') + (r.daysLate > 0 ? ' (+' + r.daysLate + 'd)' : ''))
  ];
}

function orderedRows(result) {
  return result.rows.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
}

function tableLines(result) {
  const header = '| ' + COLUMNS.join(' | ') + ' |';
  const rule = '| ' + COLUMNS.map(() => '---').join(' | ') + ' |';
  const body = orderedRows(result).map((r) => '| ' + tableCells(result, r).join(' | ') + ' |');
  return [header, rule].concat(body);
}

function noteLines(result) {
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
  return notes;
}

// Plain text version, for the clipboard, the video and the submission write-up.
function toPlainText(result, issueKey) {
  if (!result || result.status === 'no_quotes' || result.status === 'no_request') {
    return 'Bid Desk: ' + (result ? result.detail : 'nothing to compare.');
  }
  const r = result.request;
  const lines = [];
  lines.push(
    'Bid Desk comparison — ' + issueKey + ' (' + (r.partNumber || 'part') + ', ' +
    r.quantity.toLocaleString('en-US') + ' units, required ' + r.requiredBy + ')'
  );
  lines.push('');
  lines.push('Verdict: ' + result.verdict.headline);
  lines.push('Reason: ' + result.verdict.reasoning);
  lines.push('');
  tableLines(result).forEach((l) => lines.push(l));
  lines.push('');
  noteLines(result).forEach((l) => lines.push(l));
  lines.push('');
  lines.push(
    'Quotes as recorded on ' + (r.quoteDate || 'the request date') +
    '. Nothing has been ordered; this is a comparison, not a purchase.'
  );
  return lines.join('\n');
}

// --- Atlassian Document Format ---------------------------------------------

function textNode(text, marks) {
  const node = { type: 'text', text: String(text) };
  if (marks && marks.length) node.marks = marks;
  return node;
}

function paragraph(text, marks) {
  return { type: 'paragraph', content: text === '' ? [] : [textNode(text, marks)] };
}

function heading(text, level) {
  return { type: 'heading', attrs: { level: level || 3 }, content: [textNode(text)] };
}

function bulletList(items) {
  return {
    type: 'bulletList',
    content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] }))
  };
}

function adfTableCell(text, header) {
  return {
    type: header ? 'tableHeader' : 'tableCell',
    attrs: {},
    content: [paragraph(text, header ? [{ type: 'strong' }] : undefined)]
  };
}

function adfTable(result) {
  const rows = orderedRows(result).map((r) => ({
    type: 'tableRow',
    content: tableCells(result, r).map((text) => adfTableCell(text, false))
  }));
  return {
    type: 'table',
    attrs: { isNumberColumnEnabled: false, layout: 'align-start' },
    content: [
      { type: 'tableRow', content: COLUMNS.map((text) => adfTableCell(text, true)) }
    ].concat(rows)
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

  content.push(heading('Bid Desk comparison', 3));
  content.push(
    paragraph(
      (issueKey ? issueKey + ' · ' : '') + (r.partNumber || 'Part') + ' · ' +
      r.quantity.toLocaleString('en-US') + ' units · required ' + r.requiredBy +
      ' · budget ' + money(result.currency, r.budget) + '.'
    )
  );

  content.push(heading('Verdict', 4));
  content.push(paragraph(result.verdict.headline, [{ type: 'strong' }]));
  content.push(paragraph(result.verdict.reasoning));

  content.push(heading('Quotes as recorded', 4));
  content.push(adfTable(result));

  const notes = noteLines(result);
  if (notes.length) {
    content.push(heading('What the numbers do not show', 4));
    content.push(bulletList(notes));
  }

  content.push(
    paragraph(
      'Quotes as recorded on ' + (r.quoteDate || 'the request date') +
      '. Nothing has been ordered; this is a comparison, not a purchase.'
    )
  );

  return { type: 'doc', version: 1, content };
}

module.exports = { toPlainText, toAdf, tableLines, COLUMNS };
