'use strict';

// Bundles src/ui/index.jsx with @forge/react and runs it in Node, so the panel can be
// rendered (and its ForgeDoc captured) without Atlassian. Used by tools/host.mjs.

const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'tools', '.build', 'panel.cjs');

function build() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  esbuild.buildSync({
    entryPoints: [path.join(__dirname, 'panel-entry.mjs')],
    outfile: OUT,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    jsx: 'transform',
    loader: { '.jsx': 'jsx', '.json': 'json' },
    alias: { '@forge/bridge': path.join(__dirname, 'shims', 'forge-bridge.mjs') },
    logLevel: 'warning'
  });
  return OUT;
}

function renderPanel(host) {
  build();
  delete require.cache[require.resolve(OUT)];
  const mod = require(OUT);
  const render = mod.default || mod;
  return render(host);
}

module.exports = { renderPanel, build };
