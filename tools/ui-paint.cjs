'use strict';

// Paints a ForgeDoc tree as HTML, standing in for the Atlassian host that normally
// renders it. Only the components src/ui/index.jsx actually uses are implemented.
//
// This exists so the panel can be looked at, screenshotted and filmed before (or
// without) a deploy. The tree it paints is produced by the real component through the
// real @forge/react reconciler (tools/host.cjs doc), so the layout, the copy and the
// numbers are the app's own; the CSS below approximates the Atlassian design system.

const SPACE = {
  'space.0': 0,
  'space.025': 2,
  'space.050': 4,
  'space.075': 6,
  'space.100': 8,
  'space.150': 12,
  'space.200': 16,
  'space.250': 20,
  'space.300': 24,
  'space.400': 32,
  'space.500': 40,
  'space.600': 48,
  'space.800': 64
};

const TEXT_SIZE = { small: '12px', medium: '14px', large: '16px' };
const WEIGHT = { regular: 400, medium: 500, semibold: 600, bold: 700 };
const HEADING_SIZE = { xsmall: 14, small: 16, medium: 20, large: 24, xlarge: 28, xxlarge: 32 };

const LOZENGE = {
  default: ['#F1F2F4', '#44546F'],
  success: ['#E3FCEF', '#216E4E'],
  warning: ['#FFF0B3', '#7F5F01'],
  removed: ['#FFEDEB', '#AE2E24'],
  inprogress: ['#DEEBFF', '#0055CC'],
  moved: ['#DEEBFF', '#0055CC'],
  new: ['#DEEBFF', '#0055CC']
};

const MESSAGE = {
  information: ['#E9F2FF', '#0052CC'],
  warning: ['#FFF7D6', '#E56910'],
  error: ['#FFEDEB', '#CA3521'],
  success: ['#DCFFF1', '#22A06B'],
  discovery: ['#F3F0FF', '#8270DB']
};

const esc = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const px = (token) => (SPACE[token] === undefined ? 8 : SPACE[token]) + 'px';

function textOf(node) {
  if (!node) return '';
  if (node.type === 'String') return (node.props && node.props.text) || '';
  return (node.children || []).map(textOf).join('');
}

function paintText(node) {
  const props = node.props || {};
  const size = TEXT_SIZE[props.size] || '14px';
  const weight = WEIGHT[props.weight] || 400;
  const subtle = props.color === 'color.text.subtle' || props.color === 'subtle';
  const color = subtle ? '#6B778C' : '#172B4D';
  const content = (node.children || [])
    .map((child) =>
      child.type === 'String'
        ? esc((child.props && child.props.text) || '')
        : child.type === 'Strong'
          ? paint(child)
          : paintText(child)
    )
    .join('');
  return `<span style="font-size:${size};font-weight:${weight};color:${color};line-height:${
    size === '12px' ? '16px' : '20px'
  }">${content}</span>`;
}

function paint(node) {
  const props = (node && node.props) || {};
  const kids = (node && node.children) || [];

  switch (node.type) {
    case 'Root':
      return kids.map(paint).join('');

    case 'String':
      return esc((props && props.text) || '');

    case 'Stack':
      return `<div style="display:flex;flex-direction:column;gap:${px(props.space)};${
        props.alignInline ? 'align-items:' + (props.alignInline === 'center' ? 'center' : 'flex-start') + ';' : ''
      }">${kids.map(paint).join('')}</div>`;

    case 'Inline':
      return `<div style="display:flex;flex-direction:row;gap:${px(props.space)};align-items:${
        props.alignBlock === 'center' ? 'center' : props.alignBlock === 'end' ? 'flex-end' : 'flex-start'
      };${props.spread ? 'justify-content:space-between;' : 'flex-wrap:wrap;'}">${kids
        .map(paint)
        .join('')}</div>`;

    case 'Box':
      return `<div style="padding:${props.padding ? px(props.padding) : '0'}">${kids.map(paint).join('')}</div>`;

    case 'Heading': {
      const size = HEADING_SIZE[props.size] || 20;
      return `<div style="font-size:${size}px;font-weight:600;color:#172B4D;line-height:${
        size + 4
      }px;margin:0">${kids.map(paint).join('')}</div>`;
    }

    case 'Text':
      return `<div>${paintText(node)}</div>`;

    case 'Lozenge': {
      const [bg, fg] = LOZENGE[props.appearance] || LOZENGE.default;
      return `<span style="display:inline-block;background:${bg};color:${fg};border-radius:3px;padding:0 4px;font-size:11px;font-weight:700;line-height:16px;text-transform:uppercase;letter-spacing:0.2px;white-space:nowrap">${esc(
        textOf(node)
      )}</span>`;
    }

    case 'SectionMessage': {
      const [bg, accent] = MESSAGE[props.appearance] || MESSAGE.information;
      const title = props.title ? esc(props.title) : '';
      const icon =
        '<svg width="16" height="16" viewBox="0 0 16 16" style="flex:0 0 16px;margin-top:2px">' +
        `<circle cx="8" cy="8" r="7.25" fill="none" stroke="${accent}" stroke-width="1.5"/>` +
        `<rect x="7.1" y="4" width="1.8" height="5.2" rx="0.9" fill="${accent}"/>` +
        `<circle cx="8" cy="11.4" r="1" fill="${accent}"/></svg>`;
      return `<div style="display:flex;gap:8px;background:${bg};border-left:3px solid ${accent};border-radius:3px;padding:12px 12px 12px 10px">
        ${icon}
        <div style="display:flex;flex-direction:column;gap:4px;flex:1;min-width:0">
          ${title ? `<div style="font-weight:600;font-size:14px;line-height:20px;color:#172B4D">${title}</div>` : ''}
          ${kids.map(paint).join('')}
        </div>
      </div>`;
    }

    case 'Button': {
      const primary = props.appearance === 'primary';
      const style = primary
        ? 'background:#0052CC;color:#FFFFFF;'
        : props.appearance === 'subtle'
          ? 'background:transparent;color:#44546F;'
          : 'background:#F1F2F4;color:#172B4D;';
      return `<span data-button="${esc(node.key || '')}"${props.isDisabled ? ' data-off="1"' : ''} style="display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:3px;font-size:14px;font-weight:500;${style}${
        props.isDisabled ? 'opacity:0.4;' : ''
      }white-space:nowrap">${esc(textOf(node))}</span>`;
    }

    case 'ButtonGroup':
      return `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">${kids
        .map(paint)
        .join('')}</div>`;

    case 'Label':
      return `<div style="font-size:12px;font-weight:600;color:#44546F;line-height:16px">${esc(
        textOf(node)
      )}</div>`;

    case 'HelperMessage':
      return `<div style="font-size:12px;color:#6B778C;line-height:16px">${esc(textOf(node))}</div>`;

    case 'ErrorMessage':
      return `<div style="font-size:12px;color:#AE2E24;line-height:16px">${esc(textOf(node))}</div>`;

    case 'Textfield':
      return `<div data-field="${esc(node.key || '')}" data-value="${esc(props.value || '')}" data-hint="${esc(props.placeholder || '')}" style="height:32px;border:1px solid #8590A2;border-radius:3px;padding:0 8px;display:flex;align-items:center;font-size:14px;color:${
        props.value ? '#172B4D' : '#8993A4'
      }">${esc(props.value || props.placeholder || '')}</div>`;

    case 'Strong':
      return `<strong>${esc(textOf(node))}</strong>`;

    // DynamicTable reaches the host as head and rows wrappers holding Cells.
    case 'DynamicTable': {
      const part = (name) => (kids.find((k) => k.props && k.props.name === name) || { children: [] }).children;
      const cells = (list, tag, style) =>
        list.map((cell) => `<${tag} style="text-align:left;padding:8px 12px 8px 0;${style}">${(cell.children || []).map(paint).join('')}</${tag}>`).join('');
      return `<table style="border-collapse:collapse;width:100%"><thead><tr style="border-bottom:2px solid #DCDFE4">${cells(
        part('head'),
        'th',
        'font-size:12px;font-weight:600;color:#505258'
      )}</tr></thead><tbody>${part('rows')
        .map((row) => `<tr style="border-bottom:1px solid #DCDFE4">${cells(row.children || [], 'td', 'vertical-align:middle')}</tr>`)
        .join('')}</tbody></table>`;
    }

    case 'Spinner':
      return '<span style="display:inline-block;width:12px;height:12px;border:2px solid #DFE1E6;border-top-color:#0052CC;border-radius:50%"></span>';

    default:
      return `<div data-unknown="${esc(node.type)}">${kids.map(paint).join('')}</div>`;
  }
}

function paintPanel(doc, options = {}) {
  const width = options.width || 420;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Bid Desk — issue panel</title>
<style>
  html,body{margin:0;background:${options.background || '#FFFFFF'};}
  body{width:${width}px;box-sizing:border-box;padding:${options.padding || '16px'};
    font-family:"Atlassian Sans",Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
    -webkit-font-smoothing:antialiased;color:#172B4D;}
  *{box-sizing:border-box;}
</style></head>
<body>${paint(doc)}</body></html>`;
}

module.exports = { paintPanel, paint };
