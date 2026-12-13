/**
 * Automated Mobile Visual & Functional QA Runner (Playwright Isolated Chromium)
 * Usage: node scripts/qa-mobile-browser.mjs
 * Env:
 *   QA_URL     - Target URL (default: http://localhost:5173/)
 *   QA_OUT_DIR - Screenshot output dir (default: os.tmpdir()/bignal-qa-screenshots)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const QA_URL = process.env.QA_URL || 'http://localhost:5173/';
const OUT_DIR = process.env.QA_OUT_DIR || path.join(os.tmpdir(), 'bignal-qa-screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const results = [];
const consoleErrors = [];
const pageErrors = [];

function record(name, pass, detail = '') {
  results.push({ name, pass, detail });
  const icon = pass ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function checkNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const ok = metrics.scrollWidth <= metrics.innerWidth + 2;
  record(
    `No horizontal overflow (${label})`,
    ok,
    `scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`
  );
  return ok;
}

async function enterPinDigits(page, digits) {
  for (const d of digits) {
    const btn = page.locator(`button[aria-label="숫자 ${d}"], button[aria-label="Digit ${d}"]`).first();
    await btn.waitFor({ state: 'visible', timeout: 8000 });
    await btn.click();
    await page.waitForTimeout(70);
  }
}

async function completeOnboardingIfNeeded(page) {
  await page.waitForTimeout(900);

  // 1a. First-launch Welcome (Step 1 of 2)
  const welcomeNext = page.locator('[data-testid="first-launch-next"]');
  if (await welcomeNext.isVisible().catch(() => false)) {
    await page.screenshot({ path: path.join(OUT_DIR, '00-onboarding-welcome.png') });
    await checkNoHorizontalOverflow(page, 'Onboarding Welcome');
    await welcomeNext.click();
    await page.waitForTimeout(400);
  }

  // 1b. Disclaimer gate (Step 2 of 2)
  const disclaimerBtn = page.locator(
    'button:has-text("동의하고 Bignal 시작하기"), button:has-text("Agree and Start Bignal")'
  ).first();
  if (await disclaimerBtn.isVisible().catch(() => false)) {
    await page.screenshot({ path: path.join(OUT_DIR, '00b-onboarding-terms.png') });
    await checkNoHorizontalOverflow(page, 'Onboarding Terms');
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      const cb = checkboxes.nth(i);
      if (await cb.isVisible().catch(() => false)) {
        if (!(await cb.isChecked().catch(() => true))) {
          await cb.check();
        }
      }
    }
    await disclaimerBtn.click();
    await page.waitForTimeout(500);
  }

  // 2. Mandatory initial 6-digit PIN setup (verify weak PIN rejected, then set strong PIN 258049)
  const pinDialog = page.locator('[role="dialog"][aria-labelledby="pin-modal-title"]');
  if (await pinDialog.isVisible().catch(() => false)) {
    await enterPinDigits(page, '123456');
    await page.waitForTimeout(300);
    const weakRejected = await page
      .getByText(/추측하기 쉬운 PIN|Easily guessed PINs/i)
      .isVisible()
      .catch(() => false);
    record('Onboarding weak PIN 123456 rejected', weakRejected);

    await enterPinDigits(page, '258049');
    await page.waitForTimeout(350);
    await enterPinDigits(page, '258049');
    await page.waitForTimeout(1500);
  }

  // 3. Biometric onboarding prompt (if shown)
  const skipBioBtn = page.locator(
    'button:has-text("PIN만"), button:has-text("PIN Only"), button:has-text("나중에")'
  ).first();
  if (await skipBioBtn.isVisible().catch(() => false)) {
    await skipBioBtn.click();
    await page.waitForTimeout(400);
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'ko-KR',
  });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  try {
    console.log(`Navigating to ${QA_URL} (390x844 mobile portrait)...`);
    await page.goto(QA_URL, { waitUntil: 'networkidle', timeout: 20000 });
    await completeOnboardingIfNeeded(page);

    // Wait for main Dashboard nav
    await page.locator('nav').first().waitFor({ state: 'visible', timeout: 10000 });
    record('Initial onboarding & reach Dashboard', true);

    // 1. Seed DEV dummy data if button exists
    const seedBtn = page.locator('button:has-text("더미 넣기"), button:has-text("Seed Dummy")').first();
    const seedReady = await seedBtn.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
    if (seedReady) {
      await seedBtn.click();
      await page.getByText(/요추 염좌|Lumbar/i).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(350);
      record('DEV dummy data seeding', true, 'Seeded realistic test dataset');
    } else {
      record('DEV dummy data seeding', false, 'DevSeedBar button not found');
    }

    // 2. Reload & verify single continuous Splash -> LockScreen morph
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    const lockScreen = page.locator('[data-testid="lock-screen"]');
    await lockScreen.waitFor({ state: 'visible', timeout: 10000 });
    const initialStage = await lockScreen.getAttribute('data-morph-stage');
    const animatedAttr = await lockScreen.getAttribute('data-animated-entry');
    await page.waitForTimeout(1300);
    const readyStage = await lockScreen.getAttribute('data-morph-stage');
    await page.screenshot({ path: path.join(OUT_DIR, '01-lock-screen.png') });
    record(
      'Single continuous Splash->Lock morph',
      animatedAttr === 'true' && readyStage === 'ready',
      `initialStage=${initialStage}, readyStage=${readyStage}, animated=${animatedAttr}`
    );

    // Unlock with PIN 258049
    await enterPinDigits(page, '258049');
    await page.locator('nav').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(500);

    // 3. Dashboard checks (no Local Encrypted badge, ambient backdrop present, glassmorphism)
    const ambientCount = await page.locator('[data-testid="ambient-backdrop"] .ambient-orb').count();
    const headerText = (await page.locator('header').first().innerText().catch(() => '')).trim();
    const noTrustOnDash = !/로컬 암호화|Local Encrypted|AES-256/i.test(headerText);
    record(
      'Dashboard ambient backdrop & clean header (no TrustBadge)',
      ambientCount >= 3 && noTrustOnDash,
      `orbs=${ambientCount}, header="${headerText.replace(/\s+/g, ' ')}"`
    );
    await checkNoHorizontalOverflow(page, 'Dashboard Light');
    await page.screenshot({ path: path.join(OUT_DIR, '02-dashboard-light.png'), fullPage: false });

    // 4. History Tabs: List, Calendar (Month/Week), Stats, Diagnostics (Feed/Grid)
    await page.locator('nav a[href="/history"]').click();
    await page.waitForTimeout(500);
    await checkNoHorizontalOverflow(page, 'History List');
    await page.screenshot({ path: path.join(OUT_DIR, '03-history-list.png') });

    // Calendar tab
    await page.locator('button:has-text("캘린더"), button:has-text("Calendar")').first().click();
    await page.waitForTimeout(450);
    await checkNoHorizontalOverflow(page, 'History Calendar Month');
    await page.screenshot({ path: path.join(OUT_DIR, '04-calendar-month.png') });
    await page.locator('button:has-text("주간"), button:has-text("Week")').first().click();
    await page.waitForTimeout(350);
    await checkNoHorizontalOverflow(page, 'History Calendar Week');

    // Stats tab
    await page.locator('button:has-text("통계"), button:has-text("Stats")').first().click();
    await page.waitForTimeout(450);
    await checkNoHorizontalOverflow(page, 'History Stats');
    await page.screenshot({ path: path.join(OUT_DIR, '05-stats.png') });

    // Diagnostics / Vault tab
    await page.locator('button:has-text("진단·실손"), button:has-text("Vault")').first().click();
    await page.waitForTimeout(450);
    await checkNoHorizontalOverflow(page, 'Diagnostics Feed');
    await page.screenshot({ path: path.join(OUT_DIR, '06-diagnostics-feed.png') });
    const gridBtn = page.locator('button:has-text("그리드"), button:has-text("Grid")').first();
    if (await gridBtn.isVisible().catch(() => false)) {
      await gridBtn.click();
      await page.waitForTimeout(300);
      await checkNoHorizontalOverflow(page, 'Diagnostics Grid');
    }

    // 5. Condition Detail Hub
    await page.locator('nav a[href="/"]').click();
    await page.waitForTimeout(450);
    const firstCondTitle = page.locator('[data-surface-variant="default"] h3').first();
    if (await firstCondTitle.isVisible().catch(() => false)) {
      await firstCondTitle.click();
      await page.waitForTimeout(500);
      const onConditionRoute = page.url().includes('/condition/');
      record('Open ConditionDetail Hub', onConditionRoute, page.url());
      await checkNoHorizontalOverflow(page, 'ConditionDetail');
      await page.screenshot({ path: path.join(OUT_DIR, '07-condition-detail.png') });
    } else {
      record('Open ConditionDetail Hub', false, 'No tracked condition card visible');
    }

    // 6. Settings: Display & Usability (Dark + Indigo Accent + Lock Animation Toggle) & Security TrustBadge
    await page.locator('nav a[href="/settings"]').click();
    await page.waitForTimeout(450);
    await checkNoHorizontalOverflow(page, 'Settings Root');
    await page.locator('button:has-text("화면 및 사용성"), button:has-text("Display & Usability")').first().click();
    await page.waitForTimeout(450);
    await checkNoHorizontalOverflow(page, 'Settings General');
    await page.screenshot({ path: path.join(OUT_DIR, '08-settings-general.png') });

    // Switch to Dark + Indigo accent
    await page.locator('button:has-text("다크"), button:has-text("Dark")').first().click();
    await page.waitForTimeout(250);
    await page.locator('button[role="radio"]:has-text("인디고"), button[role="radio"]:has-text("Indigo")').first().click();
    await page.waitForTimeout(300);
    const themeCheck = await page.evaluate(() => ({
      dark: document.documentElement.classList.contains('dark'),
      accent: document.documentElement.dataset.accent,
    }));
    record('Dark mode + Indigo accent live switch', themeCheck.dark && themeCheck.accent === 'indigo', JSON.stringify(themeCheck));

    // Check Lock Screen Entry Animation toggle exists and works
    const lockAnimSwitch = page.locator('button[role="switch"][aria-label*="잠금화면"], button[role="switch"][aria-label*="Lock screen"]').first();
    const switchVisible = await lockAnimSwitch.isVisible().catch(() => false);
    const beforeChecked = switchVisible ? await lockAnimSwitch.getAttribute('aria-checked') : null;
    if (switchVisible) {
      await lockAnimSwitch.click();
      await page.waitForTimeout(300);
    }
    const afterChecked = switchVisible ? await lockAnimSwitch.getAttribute('aria-checked') : null;
    record('Lock screen animation toggle in Settings', switchVisible && beforeChecked === 'true' && afterChecked === 'false', `${beforeChecked} -> ${afterChecked}`);

    // Verify reload skips animation immediately when disabled
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await lockScreen.waitFor({ state: 'visible', timeout: 10000 });
    const disabledAnimAttr = await lockScreen.getAttribute('data-animated-entry');
    const disabledStage = await lockScreen.getAttribute('data-morph-stage');
    record('Lock animation disabled respected on reload', disabledAnimAttr === 'false' && disabledStage === 'ready', `animated=${disabledAnimAttr}, stage=${disabledStage}`);
    await enterPinDigits(page, '258049');
    await page.locator('nav').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(450);

    // Capture Dark + Indigo Dashboard
    await page.locator('nav a[href="/"]').click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(OUT_DIR, '09-dashboard-dark-indigo.png') });

    // Check Security & Lock has TrustBadge
    await page.locator('nav a[href="/settings"]').click();
    await page.waitForTimeout(350);
    await page.locator('button:has-text("보안 및 잠금"), button:has-text("Security & Lock")').first().click();
    await page.waitForTimeout(400);
    const secText = await page.locator('main').innerText();
    record('TrustBadge relocated to Settings > Security', /로컬 암호화|Local Encrypted|무결성|Integrity/i.test(secText));

    // Re-enable lock screen animation toggle for clean state & test Visual Quality Tiers
    await page.locator('nav a[href="/settings"]').click();
    await page.waitForTimeout(300);
    await page.locator('button:has-text("화면 및 사용성"), button:has-text("Display & Usability")').first().click();
    await page.waitForTimeout(300);
    await lockAnimSwitch.click();
    await page.waitForTimeout(200);

    // Test Visual Quality selector: Balanced -> check scrolling card blur stripped while chrome keeps blur
    const qualityGroup = page.locator('[role="radiogroup"][aria-label*="그래픽 품질"], [role="radiogroup"][aria-label*="Visual Quality"]').first();
    const balancedBtn = qualityGroup.locator('button[role="radio"]:has-text("균형"), button[role="radio"]:has-text("Balanced")').first();
    const highBtn = qualityGroup.locator('button[role="radio"]:has-text("최고"), button[role="radio"]:has-text("High")').first();
    const lowBtn = qualityGroup.locator('button[role="radio"]:has-text("절전"), button[role="radio"]:has-text("Low")').first();
    const autoBtn = qualityGroup.locator('button[role="radio"]:has-text("자동"), button[role="radio"]:has-text("Auto")').first();

    await balancedBtn.click();
    await page.waitForTimeout(250);
    await page.locator('nav a[href="/"]').click();
    await page.waitForTimeout(350);
    const balancedMetrics = await page.evaluate(() => {
      const card = document.querySelector('.surface-card-default');
      const header = document.querySelector('.surface-card-glass');
      return {
        tier: document.documentElement.dataset.visualQuality,
        cardBlur: card ? getComputedStyle(card).backdropFilter : '',
        chromeBlur: header ? getComputedStyle(header).backdropFilter : '',
      };
    });
    record(
      'Balanced visual quality tier strips card blur while preserving panel blur',
      balancedMetrics.tier === 'balanced' &&
        balancedMetrics.cardBlur === 'none' &&
        balancedMetrics.chromeBlur.includes('blur'),
      JSON.stringify(balancedMetrics)
    );
    await page.screenshot({ path: path.join(OUT_DIR, '13-dashboard-balanced.png') });

    // Switch to Low then back to Auto
    await page.locator('nav a[href="/settings"]').click();
    await page.waitForTimeout(250);
    await page.locator('button:has-text("화면 및 사용성"), button:has-text("Display & Usability")').first().click();
    await page.waitForTimeout(250);
    await lowBtn.click();
    await page.waitForTimeout(200);
    const lowTier = await page.evaluate(() => document.documentElement.dataset.visualQuality);
    await highBtn.click();
    await page.waitForTimeout(200);
    const highTier = await page.evaluate(() => document.documentElement.dataset.visualQuality);
    await autoBtn.click();
    await page.waitForTimeout(200);
    record(
      'Visual quality manual switches (low / high / auto)',
      lowTier === 'low' && highTier === 'high',
      `low=${lowTier}, high=${highTier}`
    );

    // 7. Apple-style Floating Capsule Drag-Scrub Bottom Navigation
    await page.locator('nav a[href="/"]').click();
    await page.waitForTimeout(400);
    const navTrack = page.locator('nav > div').first();
    const box = await navTrack.boundingBox();
    const tabCount = await page.locator('nav a').count();
    if (box && tabCount >= 2) {
      const startX = box.x + box.width * (0.5 / tabCount);
      const targetHistoryX = box.x + box.width * (1.5 / tabCount);
      const y = box.y + box.height * 0.5;
      await page.mouse.move(startX, y);
      await page.mouse.down();
      await page.mouse.move(startX + 25, y, { steps: 4 });
      await page.mouse.move(targetHistoryX, y, { steps: 6 });
      await page.waitForTimeout(220);
      const scrubbingState = await page.locator('nav').first().getAttribute('data-scrubbing');
      const thumbVisible = await page.locator('[data-testid="nav-scrub-thumb"]').isVisible().catch(() => false);
      await page.screenshot({ path: path.join(OUT_DIR, '10-nav-capsule-scrub.png') });
      await page.mouse.up();
      await page.waitForTimeout(400);
      const afterScrubState = await page.locator('nav').first().getAttribute('data-scrubbing');
      const navigatedToHistory = page.url().includes('/history');
      record(
        'Bottom nav floating capsule drag-scrub & tab switch',
        scrubbingState === 'true' && thumbVisible && afterScrubState === 'false' && navigatedToHistory,
        `during=${scrubbingState}, thumb=${thumbVisible}, after=${afterScrubState}, url=${page.url()}`
      );
    } else {
      record('Bottom nav floating capsule drag-scrub & tab switch', false, 'Nav boundingBox null');
    }

    // 8. 200% Dynamic Text Zoom Stress Check (WCAG 2.1 SC 1.4.4)
    await page.locator('nav a[href="/"]').click();
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '30px';
    });
    await page.waitForTimeout(300);
    await checkNoHorizontalOverflow(page, 'Dashboard ~188% font scale');
    await page.screenshot({ path: path.join(OUT_DIR, '11-dashboard-large-font.png') });

    // 9. HiDPI Tablet / Laptop Viewport Adaptive Ambience & Blur Check (1280x800)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    const mobileBlurVal = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--morph-blur').trim()
    );
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(350);
    const desktopMetrics = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      const orb1 = document.querySelector('.ambient-orb-1');
      const orb4 = document.querySelector('.ambient-orb-4');
      return {
        morphBlur: rootStyle.getPropertyValue('--morph-blur').trim(),
        orb1Width: orb1 ? Math.round(orb1.getBoundingClientRect().width) : 0,
        orb4Visible: orb4 ? getComputedStyle(orb4).display !== 'none' : false,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });
    const parseBlurPx = (val) => {
      const m = /blur\(([0-9.]+)px\)/.exec(val || '');
      return m ? parseFloat(m[1]) : 0;
    };
    const mobileBlurPx = parseBlurPx(mobileBlurVal);
    const desktopBlurPx = parseBlurPx(desktopMetrics.morphBlur);
    record(
      'HiDPI Laptop/Tablet dynamic ambience & blur scaling (1280x800)',
      desktopBlurPx >= mobileBlurPx + 6 &&
        desktopMetrics.orb1Width >= 500 &&
        desktopMetrics.orb4Visible &&
        desktopMetrics.scrollWidth <= desktopMetrics.innerWidth + 2,
      JSON.stringify({ mobileBlur: mobileBlurVal, ...desktopMetrics })
    );
    await page.screenshot({ path: path.join(OUT_DIR, '12-desktop-hidpi-dark.png') });

    // Console & runtime error gate
    record('Zero console.error messages', consoleErrors.length === 0, consoleErrors.join(' | '));
    record('Zero uncaught pageerror exceptions', pageErrors.length === 0, pageErrors.join(' | '));

    const failed = results.filter((r) => !r.pass);
    console.log(`\nQA Summary: ${results.length - failed.length}/${results.length} PASSED`);
    console.log(`Screenshots saved in: ${OUT_DIR}`);
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('QA runner fatal error:', err);
  process.exit(1);
});
