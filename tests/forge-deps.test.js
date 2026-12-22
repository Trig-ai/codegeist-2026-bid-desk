'use strict';

// The other tests swap storage and Jira for local stand-ins, so they cannot notice when
// the Forge packages change shape. These check the real defaults the deployed app uses.

const test = require('node:test');
const assert = require('node:assert/strict');

const { forgeDeps, decisionKey, requestKey, quotesKey } = require('../src/actions');

// developer.atlassian.com/platform/forge/limits-kvs-ce/
const KVS_KEY = /^(?!\s+$)[a-zA-Z0-9:._\s-#]+$/;

test('the default storage and commenter are built from exports that exist', () => {
  const api = require('@forge/api');
  const { kvs } = require('@forge/kvs');
  assert.equal(typeof api.asApp, 'function');
  assert.equal(typeof api.route, 'function');
  for (const name of ['get', 'set', 'delete']) assert.equal(typeof kvs[name], 'function', 'kvs.' + name);

  const deps = forgeDeps();
  for (const name of ['get', 'set', 'delete']) assert.equal(typeof deps.storage[name], 'function', name);
  assert.equal(typeof deps.commenter.postComment, 'function');
});

test('storage keys stay inside what Forge accepts, whatever the part number', () => {
  for (const part of ['BR-114', 'BR/114', 'A&B (rev 2)', '브라켓', 'x'.repeat(900)]) {
    const key = decisionKey(part);
    assert.match(key, KVS_KEY, part);
    assert.ok(key.length <= 500, part);
  }
  assert.match(requestKey('PROC-123'), KVS_KEY);
  assert.match(quotesKey('PROC-123'), KVS_KEY);
});

test('different part numbers never share a key, and plain ones are unchanged', () => {
  assert.equal(decisionKey('BR-114'), 'decision:BR-114');
  assert.equal(new Set(['BR/114', 'BR114', 'BR-114', 'BR#2f#114'].map(decisionKey)).size, 4);
});
