'use strict';

// Talks to tools/mcp-server.cjs the way an MCP client does: JSON-RPC 2.0 over stdio.
// This is what proves the MCP surface is a protocol server and not a renamed function.

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

function start() {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'mcp-server.cjs')], {
    stdio: ['pipe', 'pipe', 'inherit']
  });
  let buffer = '';
  const waiting = new Map();
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const resolve = waiting.get(message.id);
      if (resolve) {
        waiting.delete(message.id);
        resolve(message);
      }
    }
  });
  let id = 1;
  return {
    request(method, params) {
      const payload = { jsonrpc: '2.0', id: id++, method, params };
      child.stdin.write(JSON.stringify(payload) + '\n');
      return new Promise((resolve) => waiting.set(payload.id, resolve));
    },
    notify(method, params) {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
    },
    close() {
      child.stdin.end();
    }
  };
}

const call = (client, name, args) =>
  client.request('tools/call', { name, arguments: args }).then((res) => {
    const text = res.result.content[0].text;
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      data = null;
    }
    return { res, data, text };
  });

test('an MCP client can initialise, list tools and get a verdict', async () => {
  const client = start();
  try {
    const init = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' }
    });
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.equal(init.result.serverInfo.name, 'bid-desk');
    client.notify('notifications/initialized', {});

    const list = await client.request('tools/list', {});
    const names = list.result.tools.map((t) => t.name);
    assert.deepEqual(names, [
      'get-purchase-request',
      'list-supplier-quotes',
      'upsert-purchase-request',
      'add-supplier-quote',
      'evaluate-quotes',
      'post-recommendation'
    ]);
    const evaluateTool = list.result.tools.find((t) => t.name === 'evaluate-quotes');
    assert.deepEqual(evaluateTool.inputSchema.required, ['issueKey']);
    assert.equal(evaluateTool.inputSchema.properties.issueKey.type, 'string');

    // The request is dated the day the server runs, so the due date is derived the same
    // way the app's own sample data derives it: 31 days out.
    const requiredBy = new Date(Date.now() + 31 * 86400000).toISOString().slice(0, 10);
    await call(client, 'upsert-purchase-request', {
      issueKey: 'PROC-1',
      partNumber: 'BR-114',
      quantity: 2000,
      budget: 9000,
      requiredBy
    });
    for (const quote of [
      { vendor: 'Atlas Metal', unitPrice: 3.9, moq: 2000, tooling: 1200, freight: 380, leadDays: 22, finish: 'anodized' },
      { vendor: 'Braewood', unitPrice: 4.35, moq: 2000, tooling: 0, freight: 0, leadDays: 34, finish: 'anodized' },
      { vendor: 'Corvus', unitPrice: 3.4, moq: 5000, tooling: 650, freight: 300, leadDays: 15 }
    ]) {
      const saved = await call(client, 'add-supplier-quote', Object.assign({ issueKey: 'PROC-1' }, quote));
      assert.equal(saved.data.ok, true, saved.text);
    }

    const evaluated = await call(client, 'evaluate-quotes', { issueKey: 'PROC-1' });
    assert.equal(evaluated.data.verdict.vendor, 'Atlas Metal');
    assert.equal(evaluated.data.verdict.landed, 9380);
    assert.equal(evaluated.data.rows.find((r) => r.vendor === 'Braewood').label, '3 days late');

    const posted = await call(client, 'post-recommendation', { issueKey: 'PROC-1' });
    assert.equal(posted.data.ok, true);
    assert.equal(posted.data.recorded, 'BR-114');
  } finally {
    client.close();
  }
});

test('a tool call with a missing required value returns an error, not a guess', async () => {
  const client = start();
  try {
    const result = await call(client, 'add-supplier-quote', { issueKey: 'PROC-9', vendor: 'Nobody' });
    assert.equal(result.res.result.isError, true);
    assert.match(result.text, /unitPrice is required/);
  } finally {
    client.close();
  }
});

test('an unknown method is answered with a JSON-RPC error', async () => {
  const client = start();
  try {
    const res = await client.request('resources/list', {});
    assert.equal(res.error.code, -32601);
  } finally {
    client.close();
  }
});
