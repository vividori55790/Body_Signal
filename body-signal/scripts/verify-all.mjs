#!/usr/bin/env node
/**
 * Unified Black-Box Verification Gate (`npm run verify`) for P2501_Bignal.
 * Exits 0 ONLY when all L2/L3 static, domain, compliance, bundle, and empirical browser checks pass.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');
const DIST_ASSETS = path.join(ROOT_DIR, 'dist', 'assets');
const ARTIFACTS_DIR = path.join(ROOT_DIR, '.verify-artifacts');
const isWin = process.platform === 'win32';

const stages = [];

function runCmd(label, cmd, args, useShell = isWin) {
  console.log(`\n=== [STAGE] ${label} ===`);
  const start = Date.now();
  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: useShell,
  });
  const ms = Date.now() - start;
  const pass = res.status === 0;
  stages.push({ label, pass, detail: `exit=${res.status} (${(ms / 1000).toFixed(1)}s)` });
  return pass;
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function runStaticStandardsGuard() {
  console.log('\n=== [STAGE] L3 Static Standards & Hard-Ban Guard ===');
  const violations = [];

  // 1. Forbidden legacy runtime optical engine files must stay deleted
  for (const rel of ['src/utils/glassTokens.ts', 'src/styles/glassTokens.json']) {
    if (fs.existsSync(path.join(ROOT_DIR, rel))) {
      violations.push(`Forbidden legacy file exists: ${rel}`);
    }
  }

  // 2. Single Source of Truth markers in src/index.css
  const indexCssPath = path.join(SRC_DIR, 'index.css');
  const indexCss = fs.readFileSync(indexCssPath, 'utf8');
  if (!indexCss.includes('/* @glass-tokens:start */') || !indexCss.includes('/* @glass-tokens:end */')) {
    violations.push('src/index.css missing @glass-tokens:start / @glass-tokens:end SSOT markers');
  }

  // 3. Scan src/ for forbidden patterns
  const forbiddenPatterns = [
    { name: 'SVG backdrop-filter url(#...)', re: /backdrop-filter\s*:[^;]*url\(#/i },
    { name: 'Runtime glass style injection', re: /bignal-glass-tokens-runtime/ },
    { name: 'Runtime SVG optics injection', re: /bignal-glass-optics-svg/ },
    { name: 'Overhead glare class (.ambient-top-light)', re: /ambient-top-light/ },
    { name: 'Bottom glare class (.ambient-bottom-light)', re: /ambient-bottom-light/ },
  ];

  for (const file of walkFiles(SRC_DIR)) {
    if (!/\.(ts|tsx|css)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const pat of forbiddenPatterns) {
      if (pat.re.test(text)) {
        violations.push(`${pat.name} found in ${path.relative(ROOT_DIR, file)}`);
      }
    }
  }

  if (violations.length > 0) {
    for (const v of violations) console.error(`  [FAIL] ${v}`);
    stages.push({ label: 'L3 Static Standards Guard', pass: false, detail: `${violations.length} violation(s)` });
    return false;
  }

  console.log('  [PASS] 0 forbidden optical patterns, single CSS SSOT intact.');
  stages.push({ label: 'L3 Static Standards Guard', pass: true, detail: '0 violations' });
  return true;
}

function measureBundleDelta() {
  if (!fs.existsSync(DIST_ASSETS)) return null;
  let jsBytes = 0;
  let cssBytes = 0;
  for (const f of fs.readdirSync(DIST_ASSETS)) {
    const size = fs.statSync(path.join(DIST_ASSETS, f)).size;
    if (f.endsWith('.js')) jsBytes += size;
    if (f.endsWith('.css')) cssBytes += size;
  }
  const beforePath = path.join(ARTIFACTS_DIR, 'before-bundle.json');
  const before = fs.existsSync(beforePath) ? JSON.parse(fs.readFileSync(beforePath, 'utf8')) : null;
  const jsDeltaKb = before ? Number(((jsBytes - before.jsBytes) / 1024).toFixed(2)) : null;
  const cssDeltaKb = before ? Number(((cssBytes - before.cssBytes) / 1024).toFixed(2)) : null;
  const summary = {
    jsKb: Number((jsBytes / 1024).toFixed(2)),
    cssKb: Number((cssBytes / 1024).toFixed(2)),
    jsDeltaKb,
    cssDeltaKb,
  };
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'after-bundle.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(
    `  [BUNDLE] JS=${summary.jsKb} KiB (${jsDeltaKb === null ? 'n/a' : `${jsDeltaKb >= 0 ? '+' : ''}${jsDeltaKb} KiB`}) | CSS=${summary.cssKb} KiB (${cssDeltaKb === null ? 'n/a' : `${cssDeltaKb >= 0 ? '+' : ''}${cssDeltaKb} KiB`})`
  );
  return summary;
}

const npx = isWin ? 'npx.cmd' : 'npx';
const npm = isWin ? 'npm.cmd' : 'npm';

const okTsc = runCmd('L2 TypeScript Typecheck (tsc --noEmit)', npx, ['tsc', '--noEmit']);
const okLint = runCmd('L2 ESLint Check', npm, ['run', 'lint']);
const okGuard = runStaticStandardsGuard();
const okBuild = runCmd('L3 Production Build', npm, ['run', 'build']);
const bundle = okBuild ? measureBundleDelta() : null;
const okUnit = runCmd('L3 Unit & Domain Tests (vitest)', npm, ['run', 'test:unit']);
const okCompliance = runCmd('L3 SaMD Compliance Guard', npm, ['run', 'test:compliance']);
const okUi = runCmd(
  'L3 Empirical Browser UI Audit + Contact Sheet',
  process.execPath,
  [path.join(__dirname, 'verify-ui-empirical.mjs'), '--mode=verify'],
  false
);

const allPass = okTsc && okLint && okGuard && okBuild && okUnit && okCompliance && okUi;

console.log('\n================ VERIFICATION EVIDENCE SUMMARY ================');
for (const s of stages) {
  console.log(`  [${s.pass ? 'PASS' : 'FAIL'}] ${s.label.padEnd(46)} ${s.detail}`);
}
if (bundle) {
  console.log(
    `  [INFO] Bundle: JS ${bundle.jsKb} KiB (${bundle.jsDeltaKb ?? 'n/a'} KiB) · CSS ${bundle.cssKb} KiB (${bundle.cssDeltaKb ?? 'n/a'} KiB)`
  );
}
const sheetPath = path.join(ARTIFACTS_DIR, 'contact-sheet.png');
if (fs.existsSync(sheetPath)) {
  console.log(`  [INFO] Contact Sheet: ${sheetPath}`);
}
console.log(`================ OVERALL: ${allPass ? 'PASS (exit 0)' : 'FAIL (exit 1)'} ================\n`);

process.exit(allPass ? 0 : 1);
