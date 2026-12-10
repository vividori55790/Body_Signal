import React, { useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';

export interface TokenSuggestion {
  id?: string;
  label: string;
  badge?: string;
  highlighted?: boolean;
}

export interface TokenChipInputProps {
  /** Currently selected/entered tokens (deduplicated). */
  values: string[];
  /** Called whenever tokens change; second argument provides matched suggestion IDs. */
  onChange: (nextValues: string[], matchedSuggestionIds: string[]) => void;
  /** Optional quick-select preset chips that toggle cleanly without duplicating strings. */
  suggestions?: TokenSuggestion[];
  /** Optional accessible label for the text input. */
  inputAriaLabel?: string;
  /** Input placeholder text. */
  placeholder?: string;
  /** Whether pressing Space commits a token (default true; commas and Enter always commit). */
  commitOnSpace?: boolean;
  /** Commit any pending draft text on input blur (default true). */
  commitOnBlur?: boolean;
  /** Maximum number of tokens allowed (default 20). */
  maxTokens?: number;
  /** Maximum characters per token (default 80). */
  maxTokenLength?: number;
  /** Optional label for the add button / remove aria prefix. */
  addLabel?: string;
  removeLabelPrefix?: string;
  /** Optional extra trailing action next to suggestions (e.g. "+ Custom Med"). */
  trailingSuggestionAction?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

function normalizeKey(token: string): string {
  return token.trim().toLowerCase();
}

/**
 * Pure helper: splits raw text on commas (and optionally whitespace) and appends unique tokens.
 */
export function appendUniqueTokens(
  existing: string[],
  rawChunk: string,
  options?: { splitOnSpace?: boolean; maxTokens?: number; maxTokenLength?: number }
): string[] {
  const splitOnSpace = options?.splitOnSpace ?? true;
  const maxTokens = options?.maxTokens ?? 20;
  const maxTokenLength = options?.maxTokenLength ?? 80;

  const pattern = splitOnSpace ? /[\s,]+/ : /,+/;
  const candidates = rawChunk
    .split(pattern)
    .map((part) => part.trim().slice(0, maxTokenLength))
    .filter(Boolean);

  if (candidates.length === 0) return existing;

  const seen = new Set(existing.map(normalizeKey));
  const next = [...existing];
  for (const token of candidates) {
    if (next.length >= maxTokens) break;
    const key = normalizeKey(token);
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(token);
  }
  return next.length === existing.length ? existing : next;
}

/**
 * Pure helper: toggles a token on/off case-insensitively without duplicate accumulation.
 */
export function toggleTokenValue(
  existing: string[],
  label: string,
  maxTokens = 20,
  maxTokenLength = 80
): string[] {
  const clean = label.trim().slice(0, maxTokenLength);
  if (!clean) return existing;
  const key = normalizeKey(clean);
  const idx = existing.findIndex((item) => normalizeKey(item) === key);
  if (idx >= 0) {
    return existing.filter((_, i) => i !== idx);
  }
  if (existing.length >= maxTokens) return existing;
  return [...existing, clean];
}

function resolveMatchedSuggestionIds(
  tokens: string[],
  suggestions: TokenSuggestion[]
): string[] {
  if (!suggestions.length || !tokens.length) return [];
  const tokenKeys = new Set(tokens.map(normalizeKey));
  const ids: string[] = [];
  for (const s of suggestions) {
    if (s.id && tokenKeys.has(normalizeKey(s.label))) {
      ids.push(s.id);
    }
  }
  return ids;
}

/**
 * Reusable token chip input for medications, symptoms, and PQRST descriptors (v3.0.0 [10-2]).
 * - Suggestion chips toggle on/off without duplicating text
 * - Typing Space / Comma / Enter commits manageable chip tokens below the input
 * - Guarded against Korean/CJK IME mid-composition splits
 */
export const TokenChipInput: React.FC<TokenChipInputProps> = ({
  values,
  onChange,
  suggestions = [],
  inputAriaLabel = 'Add item',
  placeholder = '',
  commitOnSpace = true,
  commitOnBlur = true,
  maxTokens = 20,
  maxTokenLength = 80,
  addLabel = 'Add',
  removeLabelPrefix = 'Remove',
  trailingSuggestionAction,
  disabled = false,
  className = '',
}) => {
  const [draft, setDraft] = useState('');
  const isComposingRef = useRef(false);

  const emitChange = (nextValues: string[]) => {
    onChange(nextValues, resolveMatchedSuggestionIds(nextValues, suggestions));
  };

  const commitDraft = (rawText: string, splitOnSpace: boolean) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setDraft('');
      return;
    }
    const next = appendUniqueTokens(values, trimmed, {
      splitOnSpace,
      maxTokens,
      maxTokenLength,
    });
    setDraft('');
    if (next !== values) {
      emitChange(next);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (isComposingRef.current) {
      setDraft(raw);
      return;
    }

    const delimiterRegex = commitOnSpace ? /[\s,]/ : /,/;
    if (delimiterRegex.test(raw)) {
      const endsWithDelimiter = commitOnSpace ? /[\s,]$/.test(raw) : /,$/.test(raw);
      if (endsWithDelimiter) {
        commitDraft(raw, commitOnSpace);
      } else {
        const parts = raw.split(commitOnSpace ? /[\s,]+/ : /,+/);
        const tail = parts.pop() ?? '';
        const head = parts.join(',');
        const next = appendUniqueTokens(values, head, {
          splitOnSpace: false,
          maxTokens,
          maxTokenLength,
        });
        setDraft(tail);
        if (next !== values) {
          emitChange(next);
        }
      }
      return;
    }
    setDraft(raw);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || isComposingRef.current) return;

    if (e.key === 'Enter' || e.key === ',') {
      if (draft.trim()) {
        e.preventDefault();
        commitDraft(draft, commitOnSpace);
      } else if (e.key === ',') {
        e.preventDefault();
      }
      return;
    }

    if (commitOnSpace && e.key === ' ') {
      if (draft.trim()) {
        e.preventDefault();
        commitDraft(draft, true);
      }
      return;
    }

    if (e.key === 'Backspace' && !draft && values.length > 0) {
      emitChange(values.slice(0, -1));
    }
  };

  const handleSuggestionToggle = (label: string) => {
    if (disabled) return;
    const next = toggleTokenValue(values, label, maxTokens, maxTokenLength);
    if (next !== values) {
      emitChange(next);
    }
  };

  const handleRemoveToken = (index: number) => {
    if (disabled) return;
    emitChange(values.filter((_, i) => i !== index));
  };

  const selectedKeys = new Set(values.map(normalizeKey));

  return (
    <div className={`space-y-2.5 ${className}`}>
      {(suggestions.length > 0 || trailingSuggestionAction) && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Suggestions">
          {suggestions.map((item) => {
            const isSelected = selectedKeys.has(normalizeKey(item.label));
            return (
              <button
                key={item.id || item.label}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => handleSuggestionToggle(item.label)}
                className={`inline-flex items-center gap-1 min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border transition-all disabled:opacity-50 ${
                  isSelected
                    ? 'bg-semantic-accent border-transparent shadow-sm'
                    : item.highlighted
                    ? 'bg-semantic-accent-soft border-[var(--accent-ring)]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[var(--accent-ring)]'
                }`}
              >
                {isSelected && <Check size={12} strokeWidth={2.75} />}
                <span>{item.label}</span>
                {item.badge && (
                  <span className="text-[10px] opacity-80 font-semibold">({item.badge})</span>
                )}
              </button>
            );
          })}
          {trailingSuggestionAction}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          disabled={disabled}
          aria-label={inputAriaLabel}
          placeholder={placeholder}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isComposingRef.current = false;
            setDraft(e.currentTarget.value);
          }}
          onBlur={() => {
            if (commitOnBlur && draft.trim()) {
              commitDraft(draft, commitOnSpace);
            }
          }}
          className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] disabled:opacity-50"
        />
        <button
          type="button"
          disabled={disabled || !draft.trim()}
          aria-label={addLabel}
          onClick={() => commitDraft(draft, commitOnSpace)}
          className="shrink-0 min-h-[42px] px-3 rounded-xl bg-semantic-accent font-bold text-xs inline-flex items-center gap-1 shadow-sm disabled:opacity-40"
        >
          <Plus size={14} />
          <span>{addLabel}</span>
        </button>
      </div>

      {values.length > 0 && (
        <div
          className="flex flex-wrap gap-1.5 pt-0.5"
          data-testid="token-chip-list"
          role="list"
          aria-label="Selected tokens"
        >
          {values.map((token, idx) => (
            <button
              key={`${normalizeKey(token)}-${idx}`}
              type="button"
              role="listitem"
              disabled={disabled}
              aria-label={`${removeLabelPrefix} ${token}`}
              onClick={() => handleRemoveToken(idx)}
              className="inline-flex items-center gap-1.5 min-h-[34px] pl-3 pr-2.5 py-1 rounded-full text-xs font-bold bg-semantic-accent-soft border border-[var(--accent-ring)] hover:opacity-85 transition-opacity disabled:opacity-50"
            >
              <span className="break-all text-left">{token}</span>
              <X size={13} strokeWidth={2.5} className="shrink-0 opacity-80" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default TokenChipInput;
