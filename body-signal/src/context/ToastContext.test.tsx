import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './ToastContext';

const ToastProbe: React.FC = () => {
  const { showToast, dismissToast } = useToast();
  return (
    <div>
      <button type="button" onClick={() => showToast('Saved entry', { variant: 'success', durationMs: 2000 })}>
        show-success
      </button>
      <button type="button" onClick={() => showToast('Second notice', { variant: 'info', durationMs: 3000 })}>
        show-second
      </button>
      <button type="button" onClick={() => showToast('Encryption failed', { variant: 'error', durationMs: 2500 })}>
        show-error
      </button>
      <button type="button" onClick={() => showToast('   ')}>
        show-blank
      </button>
      <button type="button" onClick={dismissToast}>
        dismiss
      </button>
    </div>
  );
};

describe('ToastContext', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows status toast and auto-dismisses after durationMs', () => {
    render(
      <ToastProvider>
        <ToastProbe />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText('show-success'));
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Saved entry');

    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Saved entry');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('resets the dismiss timer when a new toast replaces an active toast', () => {
    render(
      <ToastProvider>
        <ToastProbe />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText('show-success'));
    act(() => {
      vi.advanceTimersByTime(1500);
    });

    fireEvent.click(screen.getByText('show-second'));
    expect(screen.getByRole('status')).toHaveTextContent('Second notice');

    // Original 2000ms mark passes without prematurely hiding the replacement toast
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Second notice');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('uses role="alert" for error variant, ignores blank messages, and supports manual dismissal', () => {
    render(
      <ToastProvider>
        <ToastProbe />
      </ToastProvider>
    );

    fireEvent.click(screen.getByText('show-blank'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByText('show-error'));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Encryption failed');

    fireEvent.click(screen.getByText('dismiss'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
