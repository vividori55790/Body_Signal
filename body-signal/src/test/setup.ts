import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

if (
  typeof globalThis.crypto !== 'undefined' &&
  typeof window !== 'undefined' &&
  (!window.crypto || !window.crypto.subtle)
) {
  Object.defineProperty(window, 'crypto', {
    value: globalThis.crypto,
    configurable: true,
  });
}
