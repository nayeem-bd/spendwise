import { Platform } from 'react-native';

import { registerServiceWorker } from './pwa';

const g = globalThis as unknown as Record<string, unknown>;
const register = jest.fn(() => Promise.resolve());
const onLoad = jest.fn();

function openPage(readyState: 'interactive' | 'complete') {
  jest.replaceProperty(Platform, 'OS', 'web');
  const page = {
    __DEV__: false,
    document: { readyState },
    window: { addEventListener: onLoad },
    navigator: { serviceWorker: { controller: null, addEventListener: jest.fn(), register } },
  };
  for (const [name, value] of Object.entries(page)) Object.defineProperty(g, name, { value, configurable: true, writable: true });
}

const names = ['__DEV__', 'document', 'window', 'navigator'];
const originals = names.map((n) => Object.getOwnPropertyDescriptor(g, n));
afterEach(() => {
  names.forEach((n, i) => (originals[i] ? Object.defineProperty(g, n, originals[i]) : delete g[n]));
  jest.restoreAllMocks();
  register.mockClear();
  onLoad.mockClear();
});

it('registers the service worker at once when the page has already loaded', () => {
  openPage('complete');
  registerServiceWorker();
  expect(register).toHaveBeenCalledWith('/sw.js');
});

it('waits for the load event while the page is still loading', () => {
  openPage('interactive');
  registerServiceWorker();
  expect(register).not.toHaveBeenCalled();
  expect(onLoad).toHaveBeenCalledWith('load', expect.any(Function));
});
