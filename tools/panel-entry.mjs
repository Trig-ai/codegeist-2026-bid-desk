// Renders src/ui/index.jsx outside Atlassian, using the real @forge/react reconciler,
// and keeps the ForgeDoc tree it produces. tools/panel-preview.mjs paints that tree.
//
// The panel component, the resolvers behind it and the evaluation are the same files
// that deploy to Forge; only @forge/bridge is replaced (see tools/shims/forge-bridge.mjs).

import React from 'react';
import * as ForgeReact from '@forge/react';
import App from '../src/ui/index.jsx';

// @forge/react is CJS with a default export; resolve it however the bundler wrapped it.
const mod = ForgeReact.default || ForgeReact;
const ForgeReconciler = mod && mod.default && mod.default.render ? mod.default : mod;

export default async function renderPanel(host) {
  const captured = [];
  globalThis.__bidDeskHost = host;
  globalThis.self = {
    __bridge: {
      callBridge: (cmd, data) => {
        if (cmd === 'reconcile') captured.push(data.forgeDoc);
        if (cmd === 'onError') captured.push({ error: String((data && data.error) || 'unknown') });
      }
    }
  };
  ForgeReconciler.render(React.createElement(App));
  // The panel loads its data with promises; let those settle and the reconcile land.
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (captured.length > 1) break;
  }
  return captured;
}
