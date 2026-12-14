#!/usr/bin/env node
'use strict';

// A small MCP client that starts tools/mcp-server.cjs and runs a scripted session over
// the real protocol. Used to record the MCP part of the demo and to prove the server
// answers a client, not just a function call:
//
//   node tools/mcp-client.cjs            # JSON-RPC exchange, exactly as received
//   node tools/mcp-client.cjs --pretty   # the same session, summarised for reading

const { spawn } = require('node:child_process');
const path = require('node:path');

const SERVER = path.join(__dirname, 'mcp-server.cjs');
const PRETTY = process.argv.includes('--pretty');
const ISSUE = process.env.ISSUE_KEY || 'PROC-123';

class Client {
  constructor() {
    this.child = spawn(process.execPath, [SERVER], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.buffer = '';
    this.pending = new Map();
    this.nextId = 1;
    this.log = [];
    this.child.stdout.on('data', (chunk) => {
      this.buffer += chunk.toString();
      let index;
      while ((index = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, index).trim();
        this.buffer = this.buffer.slice(index + 1);
        if (!line) continue;
        const message = JSON.parse(line);
        const resolve = this.pending.get(message.id);
        if (resolve) {
          this.pending.delete(message.id);
          resolve(message);
        }
      }
    });
  }

  request(method, params) {
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params };
    this.log.push({ direction: 'send', message: payload });
    this.child.stdin.write(JSON.stringify(payload) + '\n');
    return new Promise((resolve) => this.pending.set(id, resolve));
  }

  notify(method, params) {
    const payload = { jsonrpc: '2.0', method, params };
    this.log.push({ direction: 'send', message: payload });
    this.child.stdin.write(JSON.stringify(payload) + '\n');
  }

  close() {
    this.child.stdin.end();
  }
}

function summarise(tool, result) {
  const text = result.result.content[0].text;
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return text;
  }
  if (tool === 'evaluate-quotes' && data.verdict) {
    const lines = [data.verdict.headline, data.verdict.reasoning, ''];
    data.rows.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99)).forEach((row) => {
      lines.push(
        '  ' + row.rank + '. ' + row.vendor.padEnd(12) +
        String(row.landed === null ? 'unknown' : '$' + row.landed.toLocaleString('en-US')).padStart(8) +
        '  ' + row.label
      );
    });
    if (data.trap) lines.push('', data.trap.text);
    return lines.join('\n');
  }
  return text;
}

function addDays(iso, days) {
  const date = new Date(iso + 'T00:00:00Z');
  return new Date(date.getTime() + days * 86400000).toISOString().slice(0, 10);
}

function adfToText(adf) {
  const textOf = (node) =>
    (node.content || []).map((c) => (c.type === 'text' ? c.text : textOf(c))).join('');
  const lines = [];
  const walk = (node) => {
    if (!node) return;
    if (node.type === 'heading') lines.push(textOf(node));
    else if (node.type === 'paragraph') lines.push(textOf(node));
    else if (node.type === 'tableRow') lines.push('| ' + node.content.map(textOf).join(' | ') + ' |');
    else if (node.type === 'listItem') lines.push('  - ' + textOf(node));
    (node.children || []).forEach(walk);
    if (node.type !== 'doc' && node.type !== 'tableRow' && node.type !== 'listItem') return;
    (node.content || []).forEach(walk);
  };
  walk(adf);
  return lines.filter(Boolean).join('\n');
}

async function main() {
  const client = new Client();
  const today = new Date().toISOString().slice(0, 10);
  const requiredBy = addDays(today, 31);
  try {
    const init = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'bid-desk-demo-client', version: '1.0.0' }
    });
    if (!PRETTY) console.log(JSON.stringify(init.result.serverInfo));

    client.notify('notifications/initialized', {});

    const list = await client.request('tools/list', {});
    const names = list.result.tools.map((t) => t.name);
    console.log('tools: ' + names.join(', '));

    const calls = [
      ['get-purchase-request', { issueKey: ISSUE }],
      ['upsert-purchase-request', {
        issueKey: ISSUE,
        partNumber: 'BR-114',
        partName: 'Bracket, anodized',
        quantity: 2000,
        budget: 9000,
        currency: 'USD',
        requiredBy,
        buyer: 'M. Okafor'
      }],
      ['add-supplier-quote', { issueKey: ISSUE, vendor: 'Atlas Metal', unitPrice: 3.9, moq: 2000, tooling: 1200, freight: 380, leadDays: 22, finish: 'anodized' }],
      ['add-supplier-quote', { issueKey: ISSUE, vendor: 'Braewood', unitPrice: 4.35, moq: 2000, tooling: 0, freight: 0, leadDays: 34, finish: 'anodized' }],
      ['add-supplier-quote', { issueKey: ISSUE, vendor: 'Corvus', unitPrice: 3.4, moq: 5000, tooling: 650, freight: 300, leadDays: 15 }],
      ['evaluate-quotes', { issueKey: ISSUE }],
      ['post-recommendation', { issueKey: ISSUE }]
    ];

    for (const [name, args] of calls) {
      const result = await client.request('tools/call', { name, arguments: args });
      console.log('\n> ' + name);
      const raw = result.result.content[0].text;
      console.log(PRETTY ? summarise(name, result) : raw);
    }

    if (!PRETTY) {
      console.log('\nrequests sent over the protocol: ' + client.log.filter((e) => e.direction === 'send').length);
    }
  } finally {
    client.close();
  }
}

main().catch((error) => {
  process.stderr.write(String((error && error.stack) || error) + '\n');
  process.exit(1);
});
