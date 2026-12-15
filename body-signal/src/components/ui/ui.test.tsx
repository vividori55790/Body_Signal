import { MemoryRouter } from 'react-router-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState, PageShell, SectionHeader, SurfaceCard } from './index';
import AmbientBackdrop from '../AmbientBackdrop';
import { UserSettingsSchema } from '../../types/health';

describe('UI Design System Primitives (v3.0.0 [10-2])', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders SurfaceCard variants with semantic surface classes and accent border toggle', () => {
    const { container } = render(
      <SurfaceCard variant="elevated" padding="lg" accentBorder interactive as="section">
        Card Body
      </SurfaceCard>
    );
    const el = container.querySelector('section');
    expect(el).not.toBeNull();
    expect(el).toHaveAttribute('data-surface-variant', 'elevated');
    expect(el?.className).toContain('surface-card-elevated');
    expect(el?.className).toContain('surface-card-accent-border');
    expect(el?.className).toContain('surface-card-interactive');
    expect(el).toHaveTextContent('Card Body');
  });

  it('renders PageShell 4-slot spatial contract (header, subHeader, body, stickyFooter)', () => {
    const onBack = vi.fn();
    render(
      <MemoryRouter>
        <PageShell
          title="Condition Hub"
          subtitle="Active tracking"
          backTo={onBack}
          backLabel="Go Back"
          headerActions={<button type="button">Edit</button>}
          subHeader={<div>Filter Chips</div>}
          stickyFooter={<button type="button">Save Record</button>}
        >
          <SectionHeader title="Medications" count={2} action={<button type="button">Add</button>} />
          <EmptyState title="No logs yet" description="Tap below to record." />
        </PageShell>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Condition Hub' })).toBeInTheDocument();
    expect(screen.getByText('Filter Chips')).toBeInTheDocument();
    expect(screen.getByTestId('page-shell-sticky-footer')).toHaveTextContent('Save Record');
    expect(screen.getByRole('heading', { name: 'Medications' })).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('No logs yet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Go Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders AmbientBackdrop living light orbs and supports lockScreenAnimationEnabled setting', () => {
    const { container } = render(<AmbientBackdrop variant="app" />);
    expect(screen.getByTestId('ambient-backdrop')).toBeInTheDocument();
    expect(container.querySelectorAll('.ambient-orb').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.ambient-dither')).not.toBeNull();

    const defaults = UserSettingsSchema.parse({});
    expect(defaults.lockScreenAnimationEnabled).toBe(true);
    const disabled = UserSettingsSchema.parse({ lockScreenAnimationEnabled: false });
    expect(disabled.lockScreenAnimationEnabled).toBe(false);
  });
});
