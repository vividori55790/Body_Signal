import { describe, expect, it } from 'vitest';
import { resolveSafeDeepLinkTarget } from './DeepLinkHandler';

describe('[L3] DeepLinkHandler origin & route allowlist', () => {
  it('accepts trusted localhost shortcuts and relative routes', () => {
    expect(resolveSafeDeepLinkTarget('https://localhost/?mode=acute')).toEqual({ kind: 'acute' });
    expect(resolveSafeDeepLinkTarget('https://localhost/acute')).toEqual({ kind: 'acute' });
    expect(resolveSafeDeepLinkTarget('https://localhost/entry')).toEqual({ kind: 'navigate', to: '/entry' });
    expect(resolveSafeDeepLinkTarget('/diagnostics')).toEqual({ kind: 'navigate', to: '/diagnostics' });
    expect(resolveSafeDeepLinkTarget('https://localhost/condition/cond_123')).toEqual({
      kind: 'navigate',
      to: '/condition/cond_123',
    });
  });

  it('rejects external origins, javascript/file URIs, protocol-relative URLs, and unknown routes', () => {
    expect(resolveSafeDeepLinkTarget('https://evil.example.com/?mode=acute')).toEqual({ kind: 'ignore' });
    expect(resolveSafeDeepLinkTarget('https://evil.example.com/entry')).toEqual({ kind: 'ignore' });
    expect(resolveSafeDeepLinkTarget('javascript:alert(1)')).toEqual({ kind: 'ignore' });
    expect(resolveSafeDeepLinkTarget('file:///etc/hosts')).toEqual({ kind: 'ignore' });
    expect(resolveSafeDeepLinkTarget('//evil.example.com/entry')).toEqual({ kind: 'ignore' });
    expect(resolveSafeDeepLinkTarget('https://localhost/briefing')).toEqual({ kind: 'ignore' });
    expect(resolveSafeDeepLinkTarget('https://localhost/../../etc/passwd')).toEqual({ kind: 'ignore' });
  });
});
