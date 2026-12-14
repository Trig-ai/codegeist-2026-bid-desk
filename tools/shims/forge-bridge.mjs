// Stands in for @forge/bridge when the panel is rendered outside Atlassian.
// tools/panel-entry.mjs is bundled by esbuild with @forge/bridge aliased to this file,
// so src/ui/index.jsx runs unchanged and its invoke() calls reach tools/host.mjs.

const host = () => {
  if (!globalThis.__bidDeskHost) {
    throw new Error('No local host: set globalThis.__bidDeskHost before rendering the panel.');
  }
  return globalThis.__bidDeskHost;
};

export const invoke = (name, payload) => host().invoke(name, payload);

export const view = {
  getContext: async () => host().context(),
  theme: async () => ({ colorMode: 'light' }),
  submit: async () => undefined,
  close: async () => undefined
};

export const router = {
  navigate: async () => undefined,
  open: async () => undefined
};

export const events = { on: () => {}, emit: () => {} };

export const requestBitbucket = async () => ({});
export const requestConfluence = async () => ({});
export const requestJira = async () => ({});

export default { invoke, view, router, events };
