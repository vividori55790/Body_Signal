import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  encryptWithKey,
  decryptWithKey,
  matchesAadContext,
  sanitizeDangerousJsonKeys,
} from '../crypto';
import {
  assertSafeAgeScryptWorkFactor,
  decryptVaultFromAge,
  MAX_AGE_SCRYPT_WORK_FACTOR,
} from '../ageVault';
import { resolveSafeDeepLinkTarget } from '../../components/DeepLinkHandler';
import { calculateInsuranceClaimStatus } from '../insurance';

describe('Property-Based Security Fuzzing (fast-check)', () => {
  it('[FUZZ-CRYPTO-1] AES-GCM roundtrip & 1-bit ciphertext tampering always fails', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);

    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 0, maxLength: 500 }),
        fc.stringMatching(/^[a-z0-9_:-]{1,40}$/),
        async (plaintext, aadSuffix) => {
          const aad = `bignal:v2|fuzz|${aadSuffix}`;
          const pkg = await encryptWithKey(plaintext, key, 'device', aad);
          const roundtrip = await decryptWithKey(pkg, key, aad);
          expect(roundtrip).toBe(plaintext);

          // Flip 1 character in the base64 ciphertext -> MUST reject
          const ctBytes = Uint8Array.from(atob(pkg.ct), (c) => c.charCodeAt(0));
          ctBytes[0] ^= 0x01;
          const tamperedCt = btoa(String.fromCharCode(...ctBytes));
          await expect(decryptWithKey({ ...pkg, ct: tamperedCt }, key, aad)).rejects.toThrow();

          // Wrong AAD -> MUST reject
          await expect(decryptWithKey(pkg, key, `${aad}_other`)).rejects.toThrow();
        }
      ),
      { numRuns: 60 }
    );
  });

  it('[FUZZ-AAD-2] matchesAadContext never allows non-delimiter prefix collisions', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z0-9_|:-]{3,40}$/),
        fc.stringMatching(/^[a-z0-9_.-]{1,20}$/),
        (prefix, nonDelimiterSuffix) => {
          const collided = `${prefix}${nonDelimiterSuffix}`;
          expect(matchesAadContext(collided, prefix)).toBe(false);
          expect(matchesAadContext(prefix, prefix)).toBe(true);
          expect(matchesAadContext(`${prefix}|child`, prefix)).toBe(true);
        }
      ),
      { numRuns: 300 }
    );
  });

  it('[FUZZ-PROTO-3] sanitizeDangerousJsonKeys removes arbitrary nested forbidden keys without polluting Object.prototype', () => {
    const keyArb = fc.oneof(
      fc.constant('__proto__'),
      fc.constant('constructor'),
      fc.constant('prototype'),
      fc.string({ minLength: 1, maxLength: 16 })
    );
    const jsonValArb: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
      value: fc.oneof(
        { depthSize: 'small' },
        fc.string({ maxLength: 32 }),
        fc.integer(),
        fc.boolean(),
        fc.constant(null),
        fc.array(tie('value'), { maxLength: 4 }),
        fc.dictionary(keyArb, tie('value'), { maxKeys: 5 })
      ),
    })).value;

    const hasForbiddenOwnKey = (val: unknown): boolean => {
      if (Array.isArray(val)) return val.some(hasForbiddenOwnKey);
      if (val && typeof val === 'object') {
        const obj = val as Record<string, unknown>;
        for (const k of Object.keys(obj)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') return true;
          if (hasForbiddenOwnKey(obj[k])) return true;
        }
      }
      return false;
    };

    fc.assert(
      fc.property(jsonValArb, (raw) => {
        // Roundtrip through JSON.parse to simulate untrusted wire JSON with literal "__proto__" keys
        const parsed = JSON.parse(JSON.stringify(raw));
        const cleaned = sanitizeDangerousJsonKeys(parsed);
        expect(hasForbiddenOwnKey(cleaned)).toBe(false);
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      }),
      { numRuns: 200 }
    );
  });

  it('[FUZZ-DEEPLINK-4] resolveSafeDeepLinkTarget rejects all external hosts, non-HTTP(S) schemes, and arbitrary paths', () => {
    const badSchemes = fc.constantFrom(
      'javascript:',
      'data:',
      'file:',
      'content:',
      'intent:',
      'vbscript:',
      'ftp:',
      'blob:'
    );
    fc.assert(
      fc.property(badSchemes, fc.string({ maxLength: 80 }), (scheme, rest) => {
        expect(resolveSafeDeepLinkTarget(`${scheme}${rest}`)).toEqual({ kind: 'ignore' });
      }),
      { numRuns: 250 }
    );

    fc.assert(
      fc.property(
        fc.webUrl().filter((u) => {
          try {
            const h = new URL(u).hostname.toLowerCase();
            return h !== 'localhost' && h !== '127.0.0.1';
          } catch {
            return true;
          }
        }),
        (externalUrl) => {
          expect(resolveSafeDeepLinkTarget(externalUrl)).toEqual({ kind: 'ignore' });
        }
      ),
      { numRuns: 250 }
    );

    // Host spoofing patterns (userinfo @, subdomain suffix, protocol-relative //)
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9-]{1,20}$/), (sub) => {
        expect(resolveSafeDeepLinkTarget(`https://localhost@${sub}.example.com/entry`)).toEqual({
          kind: 'ignore',
        });
        expect(resolveSafeDeepLinkTarget(`https://localhost.${sub}.com/entry`)).toEqual({
          kind: 'ignore',
        });
        expect(resolveSafeDeepLinkTarget(`//${sub}.example.com/entry`)).toEqual({
          kind: 'ignore',
        });
      }),
      { numRuns: 150 }
    );
  });

  it('[FUZZ-AGE-5] ageVault rejects out-of-range scrypt logN headers and random binary blobs cleanly', async () => {
    const enc = new TextEncoder();
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: MAX_AGE_SCRYPT_WORK_FACTOR + 1, max: 64 }),
          fc.integer({ min: -50, max: 0 })
        ),
        (badLogN) => {
          const header = enc.encode(
            `age-encryption.org/v1\n-> scrypt AAAAAAAAAAAAAAAAAAAAAA ${badLogN}\nbody\n--- mac\n`
          );
          expect(() => assertSafeAgeScryptWorkFactor(header)).toThrow(/scrypt/);
        }
      ),
      { numRuns: 150 }
    );

    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ minLength: 0, maxLength: 512 }), async (randomBytes) => {
        await expect(decryptVaultFromAge(randomBytes, 'StrongPassphrase123!')).rejects.toThrow();
      }),
      { numRuns: 100 }
    );
  });

  it('[FUZZ-INSURANCE-6] calculateInsuranceClaimStatus never falls back to D-1095 on arbitrary malformed date strings', () => {
    fc.assert(
      fc.property(
        fc
          .string({ maxLength: 40 })
          .filter((s) => !/^\d{4}-\d{2}-\d{2}/.test(s.trim()) && Number.isNaN(Date.parse(s))),
        (garbageDate) => {
          const res = calculateInsuranceClaimStatus(garbageDate, 'pending');
          expect(res.urgency).toBe('invalid_date');
        }
      ),
      { numRuns: 250 }
    );
  });
});
