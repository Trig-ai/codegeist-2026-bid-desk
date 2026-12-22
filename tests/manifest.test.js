'use strict';

// Guards the manifest against the mistakes that only fail at deploy time, or later,
// when a judge opens the panel. No Atlassian login needed: this reads the files.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

const ROOT = path.join(__dirname, '..');
const manifest = YAML.parse(fs.readFileSync(path.join(ROOT, 'manifest.yml'), 'utf8'));

const actionKeys = () => manifest.modules.action.map((a) => a.key);
const functionKeys = () => manifest.modules.function.map((f) => f.key);

test('the manifest has the three properties Forge requires', () => {
  assert.ok(manifest.app && manifest.app.id, 'app.id');
  assert.ok(manifest.modules, 'modules');
  assert.ok(manifest.permissions, 'permissions');
  assert.match(manifest.app.id, /^ari:cloud:ecosystem::app\/[0-9a-f-]{36}$/);
});

test('the runtime is a version Forge offers', () => {
  assert.match(manifest.app.runtime.name, /^nodejs(22|24|26)\.x$/);
  const mb = manifest.app.runtime.memoryMB;
  if (mb !== undefined) assert.ok(mb >= 128 && mb <= 1024, 'memoryMB out of range');
});

test('app.rovo metadata meets the limits that block deploys after 5 Jan 2027', () => {
  const rovo = manifest.app.rovo;
  assert.ok(rovo, 'app.rovo is required because the manifest defines rovo:mcp');
  assert.ok(rovo.tag.length <= 8, 'tag must be <= 8 characters');
  assert.ok(rovo.description.length <= 100, 'description must be <= 100 characters');
  const keywordLength = rovo.keywords.join('').length;
  assert.ok(keywordLength <= 50, 'keywords must be <= 50 characters together, got ' + keywordLength);
});

test('there is exactly one MCP module and it references real actions', () => {
  const mcp = manifest.modules['rovo:mcp'];
  assert.equal(mcp.length, 1, 'an app can have at most one rovo:mcp module');
  assert.ok(mcp[0].name.length <= 30, 'MCP server name must be <= 30 characters');
  assert.ok(mcp[0].tools.length >= 1 && mcp[0].tools.length <= 50);
  for (const tool of mcp[0].tools) {
    assert.ok(actionKeys().includes(tool), 'tool ' + tool + ' has no action module');
    assert.ok(tool.length < 64, 'tool key must be under 64 characters');
  }
  assert.equal(new Set(mcp[0].tools).size, mcp[0].tools.length, 'duplicate tool keys');
});

test('the Rovo agent is wired to the same actions it advertises', () => {
  const agents = manifest.modules['rovo:agent'];
  assert.equal(agents.length, 1);
  const agent = agents[0];
  assert.ok(agent.name.length <= 30, 'agent name must be <= 30 characters');
  const promptIsResource = /^resource:/.test(agent.prompt || '');
  assert.ok(promptIsResource || (agent.prompt && agent.prompt.length > 200), 'the agent needs a real prompt');
  assert.ok(agent.conversationStarters.length >= 1);
  for (const action of agent.actions) {
    assert.ok(actionKeys().includes(action), 'agent action ' + action + ' has no action module');
  }
  for (const tool of manifest.modules['rovo:mcp'][0].tools) {
    assert.ok(agent.actions.includes(tool), 'MCP tool ' + tool + ' is not available to the agent');
  }
});

test('function keys fit the 23 characters the manifest schema allows', () => {
  for (const key of functionKeys()) assert.ok(key.length <= 23, key + ' is ' + key.length + ' characters');
});

test('every action points at a function module that exists and exports a handler', () => {
  const actions = require(path.join(ROOT, 'src/actions.js'));
  const verbs = ['GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER'];
  for (const action of manifest.modules.action) {
    assert.ok(functionKeys().includes(action.function), action.key + ' -> missing function ' + action.function);
    assert.ok(verbs.includes(action.actionVerb), action.key + ' has an invalid actionVerb');
    assert.ok(action.name && action.name.length > 0, action.key + ' needs a name');
    assert.ok(action.description && action.description.length > 40, action.key + ' needs a real description');
    assert.ok(action.description.length <= 255, action.key + ' description is over the 255 characters the manifest schema allows');
    assert.ok(action.inputs && Object.keys(action.inputs).length > 0, action.key + ' needs inputs');
    for (const [name, input] of Object.entries(action.inputs)) {
      assert.ok(input.title, action.key + '.' + name + ' needs a title');
      assert.ok(['string', 'integer', 'number', 'boolean'].includes(input.type), action.key + '.' + name + ' has a bad type');
      assert.equal(typeof input.required, 'boolean', action.key + '.' + name + ' needs required: true|false');
      assert.ok(input.description, action.key + '.' + name + ' needs a description');
    }
    // The function handler name in the manifest must be exported by src/actions.js
    const fn = manifest.modules.function.find((f) => f.key === action.function);
    const [file, exported] = fn.handler.split('.');
    assert.equal(file, 'actions', 'action functions live in src/actions.js');
    assert.equal(typeof actions[exported], 'function', exported + ' is not exported by src/actions.js');
  }
});

test('the panel resolver is the function the panel declares', () => {
  const panel = manifest.modules['jira:issuePanel'][0];
  assert.ok(functionKeys().includes(panel.resolver.function));
  const fn = manifest.modules.function.find((f) => f.key === panel.resolver.function);
  assert.equal(fn.handler, 'index.handler');
  assert.ok(fs.existsSync(path.join(ROOT, 'src/index.js')));
});

test('the panel resource exists and the UI imports only real UI Kit 2 components', () => {
  const resource = manifest.resources.find((r) => r.key === manifest.modules['jira:issuePanel'][0].resource);
  assert.ok(resource, 'panel resource is declared');
  const source = fs.readFileSync(path.join(ROOT, resource.path), 'utf8');

  const types = fs.readFileSync(
    path.join(ROOT, 'node_modules/@forge/react/out/components/ui-kit-components.d.ts'),
    'utf8'
  ) + fs.readFileSync(
    path.join(ROOT, 'node_modules/@forge/react/out/components/index.d.ts'),
    'utf8'
  ) + fs.readFileSync(
    path.join(ROOT, 'node_modules/@forge/react/out/index.d.ts'),
    'utf8'
  );
  const exported = new Set();
  for (const match of types.matchAll(/export declare const (\w+)/g)) exported.add(match[1]);
  for (const match of types.matchAll(/export \{ (\w+)(?: as (\w+))? \}/g)) {
    exported.add(match[1]);
    if (match[2]) exported.add(match[2]);
  }

  assert.ok(exported.has('Stack') && exported.has('Textfield'), 'sanity: component list was read');

  const importBlock = source.match(/import\s*(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*'@forge\/react'/);
  assert.ok(importBlock, 'the panel imports from @forge/react');
  const imported = importBlock[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const missing = imported.filter((name) => !exported.has(name));
  assert.deepEqual(missing, [], 'these are not UI Kit 2 components: ' + missing.join(', '));
});

test('the panel is declared as UI Kit, has an icon file and mounts itself', () => {
  const panel = manifest.modules['jira:issuePanel'][0];
  assert.equal(panel.render, 'native', 'without render: native Forge treats the panel as Custom UI');
  const icon = String(panel.icon || '').match(/^resource:([^;]+);(.+)$/);
  assert.ok(icon, 'the panel needs an icon');
  const iconResource = manifest.resources.find((r) => r.key === icon[1]);
  assert.ok(iconResource, 'icon resource ' + icon[1] + ' is declared');
  assert.ok(fs.existsSync(path.join(ROOT, iconResource.path, icon[2])), 'icon file missing');
  const entry = manifest.resources.find((r) => r.key === panel.resource);
  const source = fs.readFileSync(path.join(ROOT, entry.path), 'utf8');
  assert.match(source, /ForgeReconciler\.render\(/, 'the entry file must render itself or Jira shows an empty panel');
});

test('the agent prompt resource the manifest points at exists and is not a stub', () => {
  const ref = manifest.modules['rovo:agent'][0].prompt;
  const match = ref.match(/^resource:([^;]+);(.+)$/);
  assert.ok(match, 'prompt must be resource:<key>;<path>: got ' + ref);
  const resource = manifest.resources.find((r) => r.key === match[1]);
  assert.ok(resource, 'prompt resource ' + match[1] + ' is declared');
  const promptPath = path.join(ROOT, resource.path, match[2]);
  assert.ok(fs.existsSync(promptPath), 'prompt file missing: ' + promptPath);
  const prompt = fs.readFileSync(promptPath, 'utf8');
  assert.ok(prompt.length > 500, 'the prompt should carry the rules, not two lines');
  assert.match(prompt, /evaluate-quotes/, 'the prompt must tell the agent to call the evaluation');
});

test('every declared resource path exists on disk', () => {
  for (const resource of manifest.resources) {
    assert.ok(fs.existsSync(path.join(ROOT, resource.path)), 'missing resource: ' + resource.path);
  }
});

test('the permissions the code needs are declared', () => {
  const scopes = manifest.permissions.scopes;
  assert.ok(scopes.includes('read:jira-work'), 'read:jira-work');
  assert.ok(scopes.includes('write:jira-work'), 'write:jira-work, the comment is written with it');
  assert.ok(scopes.includes('storage:app'), 'storage:app, quotes live in Forge storage');
});

test('no secret or personal data is committed in the manifest or the fixtures', () => {
  const files = ['manifest.yml', 'src/core/fixtures.json', 'src/actions.js', 'src/index.js'];
  const patterns = [
    /ATATT[0-9A-Za-z_-]{10,}/, // Atlassian API token
    /(^|[^A-Za-z])sk-[A-Za-z0-9]{20,}/, // OpenAI style key
    /ghp_[A-Za-z0-9]{20,}/, // GitHub token
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /[\w.+-]+@[\w-]+\.[a-z]{2,}/ // an email address anywhere in these files
  ];
  for (const file of files) {
    const body = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const pattern of patterns) {
      assert.doesNotMatch(body, pattern, file + ' contains something that looks like a secret or an email');
    }
  }
});
