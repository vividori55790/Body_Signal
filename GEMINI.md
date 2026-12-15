# P2501_Bignal — Project Invariants & Verification Spec

## Single Source of Truth (SSOT)
- Visual tokens (2-Layer SSOT): `body-signal/src/styles/tokens.css` (`/* @glass-tokens:start..end */`)
- Headless domain write layer: `body-signal/src/domain/commands.ts` (`CommandResult<T>`)
- Unified verification gate: `cd body-signal && npm run verify`

## Invariants (Must Never Break)
- `[L3: npm run verify]` Typecheck (`tsc --noEmit`), lint, unit tests, SaMD guard, and Playwright 6-matrix UI audit must exit 0.
- `[L3: verify-ui-empirical.mjs]` Real pixel-sampled WCAG AA contrast ≥ 4.5:1 on cards across `light/dark × high/balanced/low`, 0 console/page errors, 0px horizontal overflow.
- `[L3: verify-ui-empirical.mjs]` Mobile `balanced` tier disables scrolling-card blur AND keeps card opacity ≥ 0.70 (`low` ≥ 0.85).
- `[L2: domain/commands.ts]` All writes pass `CommandResult<T>`; SHA-256 audited records use soft-delete (`deletedAt`) + persist-before-commit.
- `[L3: compliance_samd_guard_test.mjs]` Zero diagnostic/prescriptive SaMD language; Android zero-network, `SecureCapacitorWebView` OS hardening, and KeyStore `HmacSHA256` delegation (no plaintext hardware secret in JS) hard-locked; native security changes verified live on Track A Google Play AVD.

## Hard Bans (Must Never Do)
- `[L3: verify-all.mjs]` NO runtime `<style>`/`<svg>` optical token injection (`glassTokens.ts`, `#bignal-glass-optics-svg`) in `body-signal`.
- `[L3: verify-ui-empirical.mjs]` NO `backdrop-filter: url(#...)`, NO `.ambient-top-light` / `.ambient-bottom-light` glare layers.
- `[L3: secret_leak_guard]` NO `.env*`, keys, debug tokens, or raw/personal PHI in output, commits, or `dist/`.
- `[L1: soft]` Never claim UI/visual fixes done without `npm run verify` exit 0 + Before/After Contact Sheet visual review.

## Environment
- Windows PowerShell 5.1 (`;` not `&&`). Local-first React 19 + Vite 7 + Tailwind 3 + Capacitor 8 Android (`body-signal/`).
