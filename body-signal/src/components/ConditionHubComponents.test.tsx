import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Condition, PainLogRevision } from '../types/health';
import { RevisionTimelineModal } from './RevisionTimelineModal';
import { MergeConditionModal } from './MergeConditionModal';

describe('Condition Hub Modals (v3.0.0 [10-4])', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders RevisionTimelineModal with snapshot history and closes on button click', () => {
    const onClose = vi.fn();
    const revisions: PainLogRevision[] = [
      {
        editedAt: '2026-12-10T10:00:00.000Z',
        reason: 'edit',
        previous: {
          conditionId: 'c-1',
          date: '2026-12-10T09:00:00.000Z',
          intensity: 7,
          medication: 'Acetaminophen 500mg',
          notes: 'Initial note',
        },
      },
    ];

    render(
      <RevisionTimelineModal
        isOpen={true}
        onClose={onClose}
        title="Pain Log Revision History"
        currentSummary="Score 5/10 · Ibuprofen 400mg"
        revisions={revisions}
        isEn={true}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Score 5/10 · Ibuprofen 400mg')).toBeInTheDocument();
    expect(screen.getByText('Edited')).toBeInTheDocument();
    expect(screen.getByText(/Score: 7\/10/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lets user select destination condition and confirms merge in MergeConditionModal', async () => {
    const onClose = vi.fn();
    const onConfirmMerge = vi.fn().mockResolvedValue(undefined);
    const source: Condition = {
      id: 'c-src',
      label: 'Lower Back Discomfort',
      bodyPart: '허리',
      onsetDate: '2026-12-01',
      isArchived: false,
    };
    const targets: Condition[] = [
      {
        id: 'c-dst-1',
        label: 'Lumbar Disc',
        bodyPart: '허리',
        onsetDate: '2026-11-15',
        isArchived: false,
      },
      {
        id: 'c-dst-2',
        label: 'Knee Strain',
        bodyPart: '무릎',
        onsetDate: '2026-11-20',
        isArchived: false,
      },
    ];

    render(
      <MergeConditionModal
        isOpen={true}
        onClose={onClose}
        sourceCondition={source}
        candidateTargets={targets}
        logCount={4}
        diagnosticCount={1}
        onConfirmMerge={onConfirmMerge}
        isEn={true}
      />
    );

    const select = screen.getByLabelText('Destination Condition');
    fireEvent.change(select, { target: { value: 'c-dst-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Merge' }));

    await waitFor(() => {
      expect(onConfirmMerge).toHaveBeenCalledWith('c-dst-2');
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
