'use strict';

// Renders the ADF comment this app posts as HTML, for screenshots and the demo video.
// Only the node types the app emits are handled, and the input is the exact ADF that was
// validated against Atlassian's schema in tests/format.test.js.

const esc = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function inlineText(node) {
  if (!node) return '';
  if (node.type === 'text') {
    let text = esc(node.text);
    const marks = node.marks || [];
    if (marks.some((m) => m.type === 'strong')) text = '<strong>' + text + '</strong>';
    if (marks.some((m) => m.type === 'em')) text = '<em>' + text + '</em>';
    return text;
  }
  return (node.content || []).map(inlineText).join('');
}

function block(node) {
  switch (node.type) {
    case 'heading': {
      const level = (node.attrs && node.attrs.level) || 3;
      return `<h${level}>${inlineText(node)}</h${level}>`;
    }
    case 'paragraph':
      return `<p>${inlineText(node)}</p>`;
    case 'bulletList':
      return (
        '<ul>' +
        node.content
          .map((item) => '<li>' + (item.content || []).map((child) => inlineText(child)).join('') + '</li>')
          .join('') +
        '</ul>'
      );
    case 'table': {
      const rows = node.content || [];
      const head = rows[0];
      const body = rows.slice(1);
      return (
        '<table><thead><tr>' +
        (head.content || []).map((cell) => '<th>' + inlineText(cell) + '</th>').join('') +
        '</tr></thead><tbody>' +
        body
          .map(
            (row) =>
              '<tr>' + (row.content || []).map((cell) => '<td>' + inlineText(cell) + '</td>').join('') + '</tr>'
          )
          .join('') +
        '</tbody></table>'
      );
    }
    default:
      return '';
  }
}

function adfToHtml(adf) {
  return (adf.content || []).map(block).join('\n');
}

function commentPage(adf, options = {}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Bid Desk comment</title>
<style>
  body{margin:0;background:${options.background || '#FFFFFF'};width:${options.width || 760}px;
    padding:${options.padding || '24px 28px'};box-sizing:border-box;
    font-family:"Atlassian Sans",Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    color:#172B4D;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased;}
  h3{font-size:16px;line-height:20px;margin:0 0 8px;font-weight:600;}
  h4{font-size:14px;line-height:20px;margin:16px 0 6px;font-weight:600;}
  p{margin:0 0 8px;}
  ul{margin:0 0 8px;padding-left:22px;}
  li{margin:0 0 4px;}
  table{border-collapse:collapse;width:100%;margin:8px 0 4px;font-size:13px;}
  th{text-align:left;font-weight:600;background:#F1F2F4;padding:6px 8px;border:1px solid #DFE1E6;}
  td p{margin:0;}
  td{padding:6px 8px;border:1px solid #DFE1E6;white-space:nowrap;}
  ${options.extraCss || ''}
</style></head>
<body>${adfToHtml(adf)}</body></html>`;
}

module.exports = { adfToHtml, commentPage };
