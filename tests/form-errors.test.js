'use strict';

// Drives the real panel the way a buyer does: load the sample, open the form, save a quote
// without a price. The message has to sit inside the form, under the fields and above the
// buttons, because the top of the panel is scrolled out of sight by then.

const test = require('node:test');
const assert = require('node:assert/strict');

const { createHost } = require('../tools/host.cjs');
const { renderPanel } = require('../tools/render-panel.cjs');

const textOf = (node) =>
  node.type === 'String' ? node.props.text || '' : (node.children || []).map(textOf).join('');

function flat(node, out = []) {
  out.push(node);
  (node.children || []).forEach((child) => flat(child, out));
  return out;
}

test('a quote without a price is refused beside the form, in words from the form', async () => {
  const docs = await renderPanel(createHost());
  const nodes = () => flat(docs[docs.length - 1]);
  const click = async (label) => {
    const button = nodes().find((n) => n.type === 'Button' && textOf(n).includes(label));
    assert.ok(button, 'no button: ' + label);
    await button.props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 80));
  };

  await click('Load the sample request');
  await click('Add a quote');
  const supplier = nodes().find((n) => n.type === 'Textfield' && n.props.placeholder === 'Corvus');
  supplier.props.onChange({ target: { value: 'Halgren' } });
  await new Promise((resolve) => setTimeout(resolve, 80));
  await click('Save quote');

  const after = nodes();
  const errors = after.filter((n) => n.type === 'ErrorMessage');
  assert.equal(errors.length, 1);
  assert.equal(textOf(errors[0]), 'Unit price is needed. Ask the supplier for it; do not estimate it.');

  const at = after.indexOf(errors[0]);
  const lastField = after.map((n) => n.type).lastIndexOf('Textfield');
  const save = after.findIndex((n) => n.type === 'Button' && textOf(n) === 'Save quote');
  assert.ok(lastField < at && at < save, 'the message is not between the fields and the buttons');

  await click('Cancel');
  assert.equal(nodes().filter((n) => n.type === 'ErrorMessage').length, 0);
});
