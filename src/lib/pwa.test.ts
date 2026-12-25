import { Platform } from 'react-native';

import { registerServiceWorker } from './pwa';

const register = jest.fn(() => Promise.resolve());
const onLoad = jest.fn();

function openPage(readyState: 'interactive' | 'complete') {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, 'OS', 'web');
  Object.assign(globalThis, { __DEV__: false, document: { readyState }, window: { addEventListener: onLoad } });
  // Node's navigator is getter-only.
  const serviceWorker = { controller: null, addEventListener: jest.fn(), register };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker } });
}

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
