#!/usr/bin/env node
'use strict';

// Writes a viewable HTML preview of the issue panel, painted from the ForgeDoc the real
// component produces:
//
//   node tools/preview.cjs [outfile] [issueKey] [quoteDate]
//
// docs/preview/panel.html is committed so anyone can open the panel without a deploy.

const fs = require('node:fs');
const path = require('node:path');
const { createHost } = require('./host.cjs');
const { renderPanel } = require('./render-panel.cjs');
const { paintPanel } = require('./ui-paint.cjs');

const ROOT = path.join(__dirname, '..');

async function main() {
  const [outArg, issueKey = 'PROC-123', quoteDate = '2026-12-15'] = process.argv.slice(2);
  const out = path.join(ROOT, outArg || 'docs/preview/panel.html');
  const host = createHost();
  await host.seed(issueKey, quoteDate);
  const docs = await renderPanel(host);
  const doc = docs[docs.length - 1];
  if (!doc || doc.error) throw new Error('panel render failed: ' + (doc && doc.error));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, paintPanel(doc));
  process.stdout.write('wrote ' + path.relative(ROOT, out) + '\n');
}

main().catch((error) => {
  process.stderr.write(String((error && error.stack) || error) + '\n');
  process.exit(1);
});
