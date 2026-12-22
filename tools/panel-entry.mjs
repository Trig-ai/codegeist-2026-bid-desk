// Runs src/ui/index.jsx outside Atlassian, using the real @forge/react reconciler, and
// keeps the ForgeDoc tree it produces. tools/ui-paint.cjs paints that tree.
//
// This loads the deployed entry file and waits for it to render itself. If index.jsx ever
// stops calling ForgeReconciler.render, nothing is captured and the tests fail, which is
// what Jira would show too: an empty panel. Only @forge/bridge is replaced
// (see tools/shims/forge-bridge.mjs).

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
  await import('../src/ui/index.jsx');
  // The panel loads its data with promises; let those settle and the reconcile land.
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (captured.length > 1) break;
  }
  return captured;
}
