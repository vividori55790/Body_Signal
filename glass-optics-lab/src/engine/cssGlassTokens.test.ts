import { describe, expect, it } from 'vitest';
import {
  buildBignalCssTokenBlock,
  DEFAULT_CSS_GLASS_TOKENS,
  estimateMutedTextContrast,
  sanitizeModeConfig,
} from './cssGlassTokens';

describe('cssGlassTokens pure-CSS 4-property generator', () => {
  it('emits valid @glass-tokens marker block without SVG url() filters', () => {
    const css = buildBignalCssTokenBlock(DEFAULT_CSS_GLASS_TOKENS);
    expect(css).toContain('/* @glass-tokens:start */');
    expect(css).toContain('/* @glass-tokens:end */');
    expect(css).toContain('--morph-blur: blur(var(--glass-blur-px)) saturate(var(--glass-saturate));');
    expect(css).toContain('--morph-highlight-elevated:');
    expect(css).not.toContain('url(#');
  });

  it('maintains WCAG AA >= 4.5:1 muted text contrast on default tokens', () => {
    expect(estimateMutedTextContrast('light', DEFAULT_CSS_GLASS_TOKENS.light)).toBeGreaterThanOrEqual(4.5);
    expect(estimateMutedTextContrast('dark', DEFAULT_CSS_GLASS_TOKENS.dark)).toBeGreaterThanOrEqual(4.5);
  });

  it('clamps out-of-range user inputs safely', () => {
    const safe = sanitizeModeConfig({ blurPx: 99, cardTopAlpha: 0.01, shadowDepth: 5 }, DEFAULT_CSS_GLASS_TOKENS.light);
    expect(safe.blurPx).toBe(32);
    expect(safe.cardTopAlpha).toBe(0.35);
    expect(safe.shadowDepth).toBe(1.8);
  });
});
