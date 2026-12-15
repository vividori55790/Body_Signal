#!/usr/bin/env node
/**
 * Empirical Browser UI Verification & Before/After Contact Sheet Generator (L3)
 *
 * Usage:
 *   node scripts/verify-ui-empirical.mjs --mode=before   (capture baseline screenshots & metrics)
 *   node scripts/verify-ui-empirical.mjs --mode=verify   (enforce L3 visual/contrast/tier invariants + generate Contact Sheet)
 *
 * Zero external image dependencies: uses Playwright Chromium to verify rendered DOM,
 * computed styles, pixel-sampled WCAG contrast ratios, and render a paired Contact Sheet PNG.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ARTIFACTS_DIR = path.join(ROOT_DIR, '.verify-artifacts');

const args = new Set(process.argv.slice(2));
const mode = args.has('--mode=before') ? 'before' : 'verify';
const PORT = Number(process.env.VERIFY_UI_PORT || 4179);
const BASE_URL = `http://127.0.0.1:${PORT}/`;

const MATRIX = [
  { id: 'light-high', theme: 'light', quality: 'high', label: 'Light · High (Full Blur)' },
  { id: 'light-balanced', theme: 'light', quality: 'balanced', label: 'Light · Balanced (Mobile Default)' },
  { id: 'light-low', theme: 'light', quality: 'low', label: 'Light · Low (Power Saver)' },
  { id: 'dark-high', theme: 'dark', quality: 'high', label: 'Dark · High (Full Blur)' },
  { id: 'dark-balanced', theme: 'dark', quality: 'balanced', label: 'Dark · Balanced (Mobile Default)' },
  { id: 'dark-low', theme: 'dark', quality: 'low', label: 'Dark · Low (Power Saver)' },
];

fs.mkdirSync(path.join(ARTIFACTS_DIR, 'before'), { recursive: true });
fs.mkdirSync(path.join(ARTIFACTS_DIR, 'after'), { recursive: true });

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await wait(350);
  }
  throw new Error(`Dev server did not become ready at ${url} within ${timeoutMs}ms`);
}

function startDevServer() {
  const isWin = process.platform === 'win32';
  const cmd = isWin ? 'npx.cmd' : 'npx';
  const proc = spawn(cmd, ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
  });
  return proc;
}

function stopDevServer(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(proc.pid), '/f', '/t'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // best-effort cleanup
  }
}

async function enterPinDigits(page, digits) {
  for (const d of digits) {
    const btn = page.locator(`button[aria-label="숫자 ${d}"], button[aria-label="Digit ${d}"]`).first();
    await btn.waitFor({ state: 'visible', timeout: 8000 });
    await btn.click();
    await page.waitForTimeout(60);
  }
}

async function completeOnboardingAndSeed(page) {
  const welcomeNext = page.locator('[data-testid="first-launch-next"]');
  if (await welcomeNext.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false)) {
    await welcomeNext.click();
  }

  const disclaimerBtn = page
    .locator('button:has-text("동의하고 Bignal 시작하기"), button:has-text("Agree and Start Bignal")')
    .first();
  if (await disclaimerBtn.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false)) {
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      const cb = checkboxes.nth(i);
      if ((await cb.isVisible().catch(() => false)) && !(await cb.isChecked().catch(() => true))) {
        await cb.check();
      }
    }
    await disclaimerBtn.click();
  }

  const pinDialog = page.locator('[role="dialog"][aria-labelledby="pin-modal-title"]');
  if (await pinDialog.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false)) {
    await enterPinDigits(page, '258049');
    await page.waitForTimeout(300);
    await enterPinDigits(page, '258049');
  }

  const navLocator = page.locator('nav').first();
  const skipBioBtn = page
    .locator('button:has-text("PIN만"), button:has-text("PIN Only"), button:has-text("나중에")')
    .first();
  await Promise.race([
    navLocator.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
    skipBioBtn.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}),
  ]);
  if (await skipBioBtn.isVisible().catch(() => false)) {
    await skipBioBtn.click();
  }

  await navLocator.waitFor({ state: 'visible', timeout: 12000 });

  const seedBtn = page.locator('button:has-text("더미 넣기"), button:has-text("Seed Dummy")').first();
  if (await seedBtn.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false)) {
    await page.waitForTimeout(350);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await seedBtn.click({ timeout: 5000 });
        break;
      } catch (err) {
        if (attempt === 2) throw err;
        await page.waitForTimeout(400);
      }
    }
    await page.getByText(/요추 염좌|Lumbar/i).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(450);
  }
}

/**
 * Sample actual rendered card background pixels from the screenshot PNG and compare
 * against computed primary text color inside `.surface-card-default` / `.surface-card-elevated`
 * to compute real WCAG 2.1 relative luminance contrast ratio.
 */
async function measureRealContrast(helperPage, pngBase64, textSamples, dpr) {
  return helperPage.evaluate(
    async ({ b64, samples, scale }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();

      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      function parseRgb(str) {
        const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(str || '');
        if (!m) return null;
        return [Number(m[1]), Number(m[2]), Number(m[3])];
      }

      function relLum([r, g, b]) {
        const toLin = (c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
      }

      function contrastRatio(rgb1, rgb2) {
        const l1 = relLum(rgb1);
        const l2 = relLum(rgb2);
        const hi = Math.max(l1, l2);
        const lo = Math.min(l1, l2);
        return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
      }

      const evaluated = [];
      for (const s of samples) {
        const fg = parseRgb(s.color);
        if (!fg) continue;
        // Sample clean background padding points inside the parent card (near card top-right / bottom-left inset)
        const pts = [
          [s.cardX + s.cardW - 10, s.cardY + 10],
          [s.cardX + 10, s.cardY + s.cardH - 10],
          [s.cardX + Math.min(s.cardW - 10, Math.max(10, s.textX - s.cardX - 4)), s.cardY + 10],
        ];
        const bgRgbs = [];
        for (const [cx, cy] of pts) {
          const px = Math.max(0, Math.min(canvas.width - 1, Math.round(cx * scale)));
          const py = Math.max(0, Math.min(canvas.height - 1, Math.round(cy * scale)));
          const d = ctx.getImageData(px, py, 1, 1).data;
          bgRgbs.push([d[0], d[1], d[2]]);
        }
        // Average sampled card background pixels
        const avgBg = [
          Math.round(bgRgbs.reduce((a, p) => a + p[0], 0) / bgRgbs.length),
          Math.round(bgRgbs.reduce((a, p) => a + p[1], 0) / bgRgbs.length),
          Math.round(bgRgbs.reduce((a, p) => a + p[2], 0) / bgRgbs.length),
        ];
        const ratio = contrastRatio(fg, avgBg);
        evaluated.push({ tag: s.tag, text: s.text, ratio, fg, avgBg });
      }
      const minRatio = evaluated.length ? Math.min(...evaluated.map((e) => e.ratio)) : 0;
      const avgRatio = evaluated.length
        ? Number((evaluated.reduce((a, e) => a + e.ratio, 0) / evaluated.length).toFixed(2))
        : 0;
      return { count: evaluated.length, minRatio, avgRatio, worst: evaluated.sort((a, b) => a.ratio - b.ratio)[0] || null };
    },
    { b64: pngBase64, samples: textSamples, scale: dpr }
  );
}

async function generateContactSheet(browser, beforeMetrics, afterMetrics) {
  const sheetPage = await browser.newPage({ viewport: { width: 1440, height: 1800 }, deviceScaleFactor: 1 });
  const rowsHtml = MATRIX.map((m) => {
    const beforeFile = path.join(ARTIFACTS_DIR, 'before', `${m.id}.png`);
    const afterFile = path.join(ARTIFACTS_DIR, 'after', `${m.id}.png`);
    const hasBefore = fs.existsSync(beforeFile);
    const hasAfter = fs.existsSync(afterFile);
    const beforeB64 = hasBefore ? fs.readFileSync(beforeFile).toString('base64') : '';
    const afterB64 = hasAfter ? fs.readFileSync(afterFile).toString('base64') : '';
    const bm = beforeMetrics?.states?.[m.id];
    const am = afterMetrics?.states?.[m.id];

    const badge = (metrics) => {
      if (!metrics) return '<span class="badge muted">N/A</span>';
      const ok = metrics.minContrast >= 4.5 && !metrics.hasUrlBackdrop && !metrics.hasRuntimeStyle;
      return `<span class="badge ${ok ? 'pass' : 'fail'}">min ${metrics.minContrast}:1 · blur:${metrics.cardBackdrop === 'none' ? 'off' : 'on'} · alpha:${metrics.cardAlpha ?? '-'}</span>`;
    };

    return `
      <div class="pair">
        <div class="pair-title">${m.label}</div>
        <div class="cols">
          <div class="card">
            <div class="sub">BEFORE ${badge(bm)}</div>
            ${hasBefore ? `<img src="data:image/png;base64,${beforeB64}" />` : '<div class="empty">No Before capture</div>'}
          </div>
          <div class="card">
            <div class="sub">AFTER ${badge(am)}</div>
            ${hasAfter ? `<img src="data:image/png;base64,${afterB64}" />` : '<div class="empty">No After capture</div>'}
          </div>
        </div>
      </div>
    `;
  }).join('\n');

  const html = `<!doctype html>
  <html><head><meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
    h1 { margin: 0 0 6px; font-size: 20px; }
    .meta { color: #94a3b8; font-size: 13px; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; }
    .pair { background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 12px; }
    .pair-title { font-size: 14px; font-weight: 700; margin-bottom: 8px; color: #e2e8f0; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .card { background: #0b1220; border-radius: 10px; padding: 8px; }
    .sub { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; margin-bottom: 6px; color: #cbd5e1; }
    .badge { padding: 2px 6px; border-radius: 999px; font-size: 10px; font-weight: 700; }
    .badge.pass { background: #065f46; color: #a7f3d0; }
    .badge.fail { background: #9f1239; color: #fecdd3; }
    .badge.muted { background: #334155; color: #cbd5e1; }
    img { width: 100%; border-radius: 8px; display: block; border: 1px solid #334155; }
    .empty { height: 220px; display: flex; align-items: center; justify-content: center; color: #64748b; font-size: 12px; }
  </style></head>
  <body>
    <h1>Bignal Visual Empirical Verification — Before vs. After Contact Sheet (6-Matrix)</h1>
    <div class="meta">Generated ${new Date().toISOString()} · Viewport 390×844 @2x · WCAG AA target ≥ 4.5:1</div>
    <div class="grid">${rowsHtml}</div>
  </body></html>`;

  await sheetPage.setContent(html, { waitUntil: 'load' });
  const fullHeight = await sheetPage.evaluate(() => document.documentElement.scrollHeight);
  await sheetPage.setViewportSize({ width: 1440, height: Math.min(4000, fullHeight + 24) });
  const outPath = path.join(ARTIFACTS_DIR, 'contact-sheet.png');
  await sheetPage.screenshot({ path: outPath, fullPage: true });
  await sheetPage.close();
  return outPath;
}

async function main() {
  const serverProc = startDevServer();
  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const failures = [];

  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
    const dpr = 2;
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: dpr,
      isMobile: true,
      hasTouch: true,
      locale: 'ko-KR',
    });
    const page = await context.newPage();
    const helperPage = await browser.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 25000 });
    await completeOnboardingAndSeed(page);

    const outSubdir = path.join(ARTIFACTS_DIR, mode === 'before' ? 'before' : 'after');
    const stateMetrics = {};

    for (const item of MATRIX) {
      await page.evaluate(({ theme, quality }) => {
        const html = document.documentElement;
        if (theme === 'dark') html.classList.add('dark');
        else html.classList.remove('dark');
        html.dataset.visualQuality = quality;
        window.scrollTo(0, 0);
      }, item);
      await page.waitForTimeout(250);

      const shotPath = path.join(outSubdir, `${item.id}.png`);
      const buf = await page.screenshot({ path: shotPath, fullPage: false });

      const domAudit = await page.evaluate(() => {
        const scrollWidth = document.documentElement.scrollWidth;
        const innerWidth = window.innerWidth;
        const hasRuntimeStyle = Boolean(document.getElementById('bignal-glass-tokens-runtime'));
        const hasOpticsSvg = Boolean(document.getElementById('bignal-glass-optics-svg'));
        const hasTopLightGlare = Boolean(document.querySelector('.ambient-top-light'));
        const hasBottomLightGlare = Boolean(document.querySelector('.ambient-bottom-light'));

        let hasUrlBackdrop = false;
        const allEls = Array.from(document.querySelectorAll('*'));
        for (const el of allEls) {
          const cs = getComputedStyle(el);
          const bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
          if (bf.includes('url(')) {
            hasUrlBackdrop = true;
            break;
          }
        }

        const firstCard = document.querySelector('.surface-card-default');
        let cardBackdrop = 'missing';
        let cardAlpha = null;
        if (firstCard) {
          const cs = getComputedStyle(firstCard);
          cardBackdrop = cs.backdropFilter || cs.webkitBackdropFilter || 'none';
          // Parse first rgba alpha from backgroundImage or backgroundColor
          const bgStr = `${cs.backgroundImage} ${cs.backgroundColor}`;
          const alphas = Array.from(bgStr.matchAll(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/g))
            .map((m) => Number(m[1]))
            .filter((n) => Number.isFinite(n) && n > 0.01);
          // Filter out thin sheen alphas when gradient has surface stops; pick max surface alpha
          cardAlpha = alphas.length ? Number(Math.max(...alphas).toFixed(2)) : null;
        }

        const textSamples = [];
        const cards = Array.from(document.querySelectorAll('.surface-card-default, .surface-card-elevated'));
        for (const card of cards.slice(0, 6)) {
          const cr = card.getBoundingClientRect();
          if (cr.width < 80 || cr.height < 40 || cr.bottom < 0 || cr.top > window.innerHeight) continue;
          const headings = Array.from(card.querySelectorAll('h1, h2, h3, p')).slice(0, 3);
          for (const el of headings) {
            const tr = el.getBoundingClientRect();
            const txt = (el.textContent || '').trim();
            if (!txt || tr.width < 10 || tr.height < 8 || tr.bottom > window.innerHeight) continue;
            const cs = getComputedStyle(el);
            textSamples.push({
              tag: el.tagName.toLowerCase(),
              text: txt.slice(0, 28),
              color: cs.color,
              cardX: cr.left,
              cardY: cr.top,
              cardW: cr.width,
              cardH: cr.height,
              textX: tr.left,
              textY: tr.top,
            });
          }
        }

        return {
          overflowPx: Math.max(0, scrollWidth - innerWidth),
          hasRuntimeStyle,
          hasOpticsSvg,
          hasTopLightGlare,
          hasBottomLightGlare,
          hasUrlBackdrop,
          cardBackdrop,
          cardAlpha,
          textSamples,
        };
      });

      const contrast = await measureRealContrast(helperPage, buf.toString('base64'), domAudit.textSamples, dpr);

      stateMetrics[item.id] = {
        overflowPx: domAudit.overflowPx,
        hasRuntimeStyle: domAudit.hasRuntimeStyle,
        hasOpticsSvg: domAudit.hasOpticsSvg,
        hasTopLightGlare: domAudit.hasTopLightGlare,
        hasBottomLightGlare: domAudit.hasBottomLightGlare,
        hasUrlBackdrop: domAudit.hasUrlBackdrop,
        cardBackdrop: domAudit.cardBackdrop,
        cardAlpha: domAudit.cardAlpha,
        minContrast: contrast.minRatio,
        avgContrast: contrast.avgRatio,
        worstSample: contrast.worst,
      };

      const m = stateMetrics[item.id];
      console.log(
        `[${mode.toUpperCase()}] ${item.id.padEnd(15)} | contrast min=${m.minContrast}:1 avg=${m.avgContrast}:1 | overflow=${m.overflowPx}px | blur=${m.cardBackdrop === 'none' ? 'none' : m.cardBackdrop.slice(0, 24)} | alpha=${m.cardAlpha} | glare=${m.hasTopLightGlare} | urlFilter=${m.hasUrlBackdrop}`
      );

      if (mode === 'verify') {
        if (m.overflowPx > 2) failures.push(`${item.id}: horizontal overflow ${m.overflowPx}px`);
        if (m.hasRuntimeStyle) failures.push(`${item.id}: forbidden #bignal-glass-tokens-runtime <style> present`);
        if (m.hasOpticsSvg) failures.push(`${item.id}: forbidden #bignal-glass-optics-svg present`);
        if (m.hasTopLightGlare || m.hasBottomLightGlare) failures.push(`${item.id}: forbidden top/bottom glare element present`);
        if (m.hasUrlBackdrop) failures.push(`${item.id}: forbidden backdrop-filter: url(#...) detected`);
        if (m.minContrast < 4.5) {
          failures.push(`${item.id}: WCAG AA contrast failed (min ${m.minContrast}:1 < 4.5:1 on "${m.worstSample?.text}")`);
        }
        if (item.quality === 'high' && !m.cardBackdrop.includes('blur(')) {
          failures.push(`${item.id}: high tier missing blur() on .surface-card-default`);
        }
        if (item.quality === 'balanced') {
          if (m.cardBackdrop !== 'none') failures.push(`${item.id}: balanced tier should disable scrolling card blur`);
          if (m.cardAlpha === null || m.cardAlpha < 0.7) {
            failures.push(`${item.id}: balanced tier card alpha ${m.cardAlpha} < 0.70 (washed-out risk)`);
          }
        }
        if (item.quality === 'low') {
          if (m.cardBackdrop !== 'none') failures.push(`${item.id}: low tier should disable blur`);
          if (m.cardAlpha === null || m.cardAlpha < 0.85) {
            failures.push(`${item.id}: low tier card alpha ${m.cardAlpha} < 0.85`);
          }
        }
      }
    }

    if (mode === 'verify') {
      if (consoleErrors.length > 0) failures.push(`Console errors (${consoleErrors.length}): ${consoleErrors[0]}`);
      if (pageErrors.length > 0) failures.push(`Page errors (${pageErrors.length}): ${pageErrors[0]}`);
    }

    const report = {
      mode,
      timestamp: new Date().toISOString(),
      consoleErrors,
      pageErrors,
      states: stateMetrics,
      failures,
    };
    const reportPath = path.join(ARTIFACTS_DIR, `${mode === 'before' ? 'before' : 'after'}-metrics.json`);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');

    if (mode === 'verify') {
      const beforePath = path.join(ARTIFACTS_DIR, 'before-metrics.json');
      const beforeMetrics = fs.existsSync(beforePath) ? JSON.parse(fs.readFileSync(beforePath, 'utf8')) : null;
      const sheetPath = await generateContactSheet(browser, beforeMetrics, report);
      console.log(`[CONTACT_SHEET] ${sheetPath}`);
    }

    if (failures.length > 0) {
      console.error('\n[FAIL] Empirical UI Verification failed:');
      for (const f of failures) console.error(`  - ${f}`);
      process.exitCode = 1;
    } else {
      console.log(`\n[PASS] Empirical UI Verification (${mode}) succeeded with 0 failures.`);
    }
  } finally {
    if (browser) await browser.close();
    stopDevServer(serverProc);
  }
}

main().catch((err) => {
  console.error('[FATAL] verify-ui-empirical failed:', err);
  process.exit(1);
});
