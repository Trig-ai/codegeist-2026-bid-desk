#!/usr/bin/env node
'use strict';

// Runs the whole evaluation on the recorded demo data and prints what the panel, the
// Rovo agent and the MCP tools return. One command, no Jira, no deploy:
//
//   node tools/simulate.cjs

const { createHost, adfToText } = require('./host.cjs');
const { evaluate } = require('../src/core/evaluate');
const { toPlainText } = require('../src/core/format');
const fixtures = require('../src/core/fixtures.json');

async function main() {
  const result = evaluate(fixtures.request, fixtures.quotes, fixtures.pastDecisions);
  process.stdout.write(toPlainText(result, fixtures.request.issueKey) + '\n\n');

  const host = createHost();
  await host.seed('PROC-123', '2026-12-15');
  const posted = await host.invoke('postRecommendation', { issueKey: 'PROC-123' });
  process.stdout.write('--- the comment this posts to the issue ---\n\n');
  process.stdout.write(adfToText(host.posted[0].adf) + '\n\n');
  process.stdout.write('comment id ' + posted.posted.commentId + ' · recorded against ' + posted.posted.recorded + '\n');
}

main().catch((error) => {
  process.stderr.write(String((error && error.stack) || error) + '\n');
  process.exit(1);
});
