#!/usr/bin/env node
'use strict';

// Bid Desk as an MCP server over stdio, so an MCP client can call the same six tools the
// deployed Forge app exposes to Rovo Studio.
//
//   node tools/mcp-server.cjs
//
// In the deployed app these tools are reached at https://mcp.atlassian.com/forge/<appId>
// and are backed by Forge storage. Here they are backed by an in-memory store through
// tools/host.cjs, so the protocol, the tool schemas, the ranking and the verdict are the
// app's own code. Protocol: MCP 2025-06-18, newline-delimited JSON-RPC 2.0.

const readline = require('node:readline');
const { createHost } = require('./host.cjs');
const YAML = require('yaml');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const manifest = YAML.parse(fs.readFileSync(path.join(ROOT, 'manifest.yml'), 'utf8'));
const host = createHost();

// The tool list comes from the manifest, so what this server advertises cannot drift
// from what the Forge app exposes.
const TOOLS = manifest.modules['rovo:mcp'][0].tools.map((key) => {
  const action = manifest.modules.action.find((a) => a.key === key);
  const properties = {};
  const required = [];
  for (const [name, input] of Object.entries(action.inputs)) {
    properties[name] = { type: input.type, description: input.description };
    if (input.required) required.push(name);
  }
  return {
    name: action.key,
    description: action.description.replace(/\s+/g, ' ').trim(),
    inputSchema: { type: 'object', properties, required, additionalProperties: false }
  };
});

function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

async function callTool(name, args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { isError: true, text: 'Unknown tool: ' + name };

  const result = await host.invokeAction(name, args || {});
  return { isError: result && result.ok === false, text: JSON.stringify(result, null, 2), result };
}

async function handle(request) {
  const { id, method, params } = request;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'bid-desk', version: '0.2.0' }
      }
    };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }

  if (method === 'tools/call') {
    const { name, arguments: args } = params || {};
    const outcome = await callTool(name, args);
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: outcome.text }],
        isError: Boolean(outcome.isError)
      }
    };
  }

  if (method && method.startsWith('notifications/')) return null;

  return {
    jsonrpc: '2.0',
    id: id === undefined ? null : id,
    error: { code: -32601, message: 'Method not found: ' + method }
  };
}

function main() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', async (line) => {
    const text = line.trim();
    if (!text) return;
    let request;
    try {
      request = JSON.parse(text);
    } catch (error) {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    try {
      const response = await handle(request);
      if (response) send(response);
    } catch (error) {
      send({
        jsonrpc: '2.0',
        id: request.id === undefined ? null : request.id,
        error: { code: -32603, message: String((error && error.message) || error) }
      });
    }
  });
  rl.on('close', () => process.exit(0));
}

if (require.main === module) main();

module.exports = { TOOLS, handle };
