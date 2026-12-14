#!/usr/bin/env node
'use strict';

// A local stand-in for the Forge runtime.
//
// It gives the real resolvers in src/index.js a storage and a Jira comment endpoint, so
// the panel, the actions and the evaluation can be exercised without deploying:
//
//   node tools/host.cjs state PROC-123          # seed the sample request, print the panel view
//   node tools/host.cjs comment PROC-123        # post the comparison, print the comment
//   node tools/host.cjs doc PROC-123            # print the ForgeDoc the panel component renders
//
// Nothing here talks to Atlassian. It is a development and demo harness, not a deploy.

const fs = require('node:fs');
const path = require('node:path');

const actions = require('../src/actions.js');

const ROOT = path.join(__dirname, '..');

function memoryStorage() {
  const map = new Map();
  return {
    map,
    get: async (key) => (map.has(key) ? map.get(key) : null),
    set: async (key, value) => {
      map.set(key, value);
    },
    delete: async (key) => {
      map.delete(key);
    }
  };
}

function createHost(options = {}) {
  const storage = options.storage || memoryStorage();
  const posted = [];
  actions.configure({
    storage,
    commenter: {
      postComment: async (issueKey, adf) => {
        posted.push({ issueKey, adf, at: new Date().toISOString() });
        return { ok: true, id: String(10000 + posted.length), status: 201 };
      }
    }
  });

  // src/index.js's resolver definitions, called the way Forge calls them.
  const definitions = require('../src/index.js').handler;
  const resolver = (functionKey, payload, context) =>
    definitions({ call: { functionKey, payload }, context: context || {} }, {});

  return {
    storage,
    posted,
    resolver,
    invoke: (functionKey, payload) => resolver(functionKey, payload),
    // The Rovo/MCP action handlers, named the way the manifest names them (kebab-case
    // action key -> camelCase export on src/actions.js).
    invokeAction: (name, payload) => {
      const camel = String(name).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (typeof actions[camel] !== 'function') {
        throw new Error('No such action: ' + name);
      }
      return actions[camel]({ payload: payload || {} });
    },
    context: (issueKey) => ({
      extension: { issue: { key: issueKey || 'PROC-123', id: '10001' } },
      platformContext: { product: 'Jira' },
      localId: 'local'
    }),
    seed: (issueKey, today) => resolver('seedDemo', { issueKey, today })
  };
}

// The ADF comment as plain text, for a terminal or a video caption.
function adfToText(adf) {
  const lines = [];
  const textOf = (node) =>
    (node.content || [])
      .map((child) => (child.type === 'text' ? child.text : textOf(child)))
      .join('');
  const walk = (node) => {
    if (!node) return;
    switch (node.type) {
      case 'doc':
        node.content.forEach(walk);
        break;
      case 'heading':
        lines.push('#'.repeat(node.attrs.level) + ' ' + textOf(node));
        break;
      case 'paragraph':
        lines.push(textOf(node));
        break;
      case 'bulletList':
        node.content.forEach((item) => lines.push('  - ' + textOf(item)));
        break;
      case 'table':
        node.content.forEach((row) =>
          lines.push('| ' + row.content.map((cell) => textOf(cell)).join(' | ') + ' |')
        );
        break;
      default:
        (node.content || []).forEach(walk);
    }
  };
  walk(adf);
  return lines.filter((line) => line !== '').join('\n');
}

async function main() {
  const [command, issueKey = 'PROC-123', today] = process.argv.slice(2);
  const host = createHost();

  if (command === 'state') {
    await host.seed(issueKey, today);
    const view = await host.invoke('getPanelData', { issueKey });
    process.stdout.write(JSON.stringify(view, null, 2) + '\n');
    return;
  }

  if (command === 'comment') {
    await host.seed(issueKey, today);
    const result = await host.invoke('postRecommendation', { issueKey });
    const adf = host.posted[0].adf;
    const out = path.join(ROOT, 'docs', 'sample-comment.adf.json');
    fs.writeFileSync(out, JSON.stringify(adf, null, 2) + '\n');
    process.stdout.write(adfToText(adf) + '\n');
    process.stdout.write(
      '\ncomment id: ' + result.posted.commentId + ' · adf written to docs/sample-comment.adf.json\n'
    );
    return;
  }

  if (command === 'doc') {
    const { renderPanel } = require('./render-panel.cjs');
    await host.seed(issueKey, today);
    const docs = await renderPanel(host);
    if (!docs.length) throw new Error('the panel produced no ForgeDoc');
    if (docs[0].error) throw new Error('the panel reported an error: ' + docs[0].error);
    process.stdout.write(JSON.stringify(docs[docs.length - 1], null, 2) + '\n');
    return;
  }

  process.stderr.write('usage: node tools/host.cjs <state|comment|doc> [issueKey] [quoteDate]\n');
  process.exit(1);
}

module.exports = { createHost, adfToText };

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(String((error && error.stack) || error) + '\n');
    process.exit(1);
  });
}
