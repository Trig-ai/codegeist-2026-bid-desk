#!/usr/bin/env node
'use strict';

// Runs the whole evaluation on the recorded demo data and prints what the panel, the
// Rovo agent and the MCP tools return. One command, no Jira, no deploy:
//
//   node tools/simulate.cjs

const { createHost, adfToText } = require('./host.cjs');

async function main() {
  // The sample is dated 15 Dec 2026, the date used in the demo video.
  const host = createHost();
  await host.seed('PROC-123', '2026-12-15');
  const evaluated = await host.invokeAction('evaluate-quotes', { issueKey: 'PROC-123' });
  process.stdout.write(evaluated.plainText + '\n\n');

  const posted = await host.invoke('postRecommendation', { issueKey: 'PROC-123' });
  process.stdout.write('--- the comment this posts to the issue ---\n\n');
  process.stdout.write(adfToText(host.posted[0].adf) + '\n\n');
  process.stdout.write('comment id ' + posted.posted.commentId + ' · recorded against ' + posted.posted.recorded + '\n');
}

main().catch((error) => {
  process.stderr.write(String((error && error.stack) || error) + '\n');
  process.exit(1);
});
