import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SettingsProvider, useSettings } from './SettingsContext';
import { loadUserSettings, resetAllData } from '../utils/storage';

describe('SettingsContext serialized save queue', () => {
  beforeEach(async () => {
    await resetAllData();
  });

  it('preserves all concurrent updates without last-writer-wins overwrite', async () => {
    const ctxHolder: { current: ReturnType<typeof useSettings> | null } = { current: null };

    const Probe: React.FC<{ onUpdate: (ctx: ReturnType<typeof useSettings>) => void }> = ({
      onUpdate,
    }) => {
      const ctx = useSettings();
      React.useEffect(() => {
        onUpdate(ctx);
      }, [ctx, onUpdate]);
      return React.createElement('div', { 'data-testid': 'ready' }, ctx.isSettingsLoaded ? 'yes' : 'no');
    };

    const handleUpdate = (ctx: ReturnType<typeof useSettings>) => {
      ctxHolder.current = ctx;
    };

    const { getByTestId } = render(
      React.createElement(SettingsProvider, null, React.createElement(Probe, { onUpdate: handleUpdate }))
    );

    await waitFor(() => {
      expect(getByTestId('ready')).toHaveTextContent('yes');
    });

    await Promise.all([
      ctxHolder.current!.setLanguage('en'),
      ctxHolder.current!.setTheme('dark'),
      ctxHolder.current!.setHaptics(false),
    ]);

    const saved = await loadUserSettings();
    expect(saved.language).toBe('en');
    expect(saved.theme).toBe('dark');
    expect(saved.hapticsEnabled).toBe(false);
  });
});
