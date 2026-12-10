import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TokenChipInput, TokenSuggestion, appendUniqueTokens, toggleTokenValue } from './TokenChipInput';

const SAMPLE_SUGGESTIONS: TokenSuggestion[] = [
  { id: 'med-1', label: 'Acetaminophen 500mg', highlighted: true },
  { id: 'med-2', label: 'Ibuprofen 400mg', badge: '8 left' },
];

const Harness: React.FC<{
  initial?: string[];
  commitOnSpace?: boolean;
  onIds?: (ids: string[]) => void;
}> = ({ initial = [], commitOnSpace = true, onIds }) => {
  const [values, setValues] = useState<string[]>(initial);
  return (
    <TokenChipInput
      values={values}
      suggestions={SAMPLE_SUGGESTIONS}
      commitOnSpace={commitOnSpace}
      inputAriaLabel="Medication tokens"
      placeholder="Type and press Enter, comma, or Space"
      onChange={(next, ids) => {
        setValues(next);
        onIds?.(ids);
      }}
    />
  );
};

describe('TokenChipInput', () => {
  afterEach(() => {
    cleanup();
  });

  it('toggles suggestion chips cleanly without duplicate string accumulation and reports matched IDs', () => {
    const onIds = vi.fn();
    render(<Harness onIds={onIds} />);

    const chip = screen.getByRole('button', { name: /Acetaminophen 500mg/i });
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(onIds).toHaveBeenLastCalledWith(['med-1']);

    // Clicking again toggles OFF instead of duplicating
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(onIds).toHaveBeenLastCalledWith([]);
  });

  it('auto-tokenizes on Space, Comma, and Enter and allows tapping chips to remove', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Medication tokens');

    // Space delimiter commits token
    fireEvent.change(input, { target: { value: 'Naproxen ' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem', { name: 'Remove Naproxen' })).toBeInTheDocument();

    // Comma-separated paste commits multiple unique tokens (deduplicates case-insensitively)
    fireEvent.change(input, { target: { value: 'naproxen, Famotidine, ' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    // Enter commits remaining draft
    fireEvent.change(input, { target: { value: 'Melatonin' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    // Clicking chip removes it
    fireEvent.click(screen.getByRole('listitem', { name: 'Remove Famotidine' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('does not split tokens mid-IME composition (Korean/CJK safety)', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Medication tokens');

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '아세트아미노펜 ' } });
    // Still composing: must not commit yet
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);

    fireEvent.compositionEnd(input, { currentTarget: { value: '아세트아미노펜' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('listitem', { name: 'Remove 아세트아미노펜' })).toBeInTheDocument();
  });

  it('respects pure helper deduplication and maxTokens boundary', () => {
    expect(appendUniqueTokens(['A'], 'a, B, C', { maxTokens: 2 })).toEqual(['A', 'B']);
    expect(toggleTokenValue(['Alpha'], 'alpha')).toEqual([]);
  });
});
