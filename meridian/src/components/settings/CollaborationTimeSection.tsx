import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CollaborationWindow } from '../../types/member.ts';
import { Button } from '../ui/Button.tsx';
import { cn } from '../../lib/utils.ts';

const MAX_WINDOWS = 5;

const PRESETS: { id: string; label: string; windows: CollaborationWindow[] }[] = [
  {
    id: 'standard-9-5',
    label: 'Standard 9-5',
    windows: [{ startMinute: 9 * 60, endMinute: 17 * 60 }],
  },
  {
    id: 'split',
    label: 'Split morning / afternoon',
    windows: [
      { startMinute: 9 * 60, endMinute: 12 * 60 },
      { startMinute: 13 * 60, endMinute: 17 * 60 },
    ],
  },
  {
    id: 'clear',
    label: 'Clear',
    windows: [],
  },
];

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function minutesToHHMM(m: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(m)));
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

function hhmmToMinutes(s: string): number | null {
  const parts = s.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function sameWindows(a: CollaborationWindow[], b: CollaborationWindow[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].startMinute !== b[i].startMinute || a[i].endMinute !== b[i].endMinute) return false;
  }
  return true;
}

interface RowError {
  message: string;
}

function validate(windows: CollaborationWindow[]): Map<number, RowError> {
  const errors = new Map<number, RowError>();

  windows.forEach((w, i) => {
    if (w.endMinute <= w.startMinute) {
      errors.set(i, { message: 'End time must be after start time.' });
    }
  });

  const sortedIdx = windows
    .map((w, i) => ({ w, i }))
    .sort((a, b) => a.w.startMinute - b.w.startMinute);
  for (let k = 1; k < sortedIdx.length; k++) {
    const prev = sortedIdx[k - 1];
    const curr = sortedIdx[k];
    if (curr.w.startMinute < prev.w.endMinute) {
      if (!errors.has(curr.i)) {
        errors.set(curr.i, { message: 'Overlaps with another window.' });
      }
    }
  }

  return errors;
}

interface CollaborationTimeSectionProps {
  initial: CollaborationWindow[];
  timezone?: string;
  saving: boolean;
  onSave: (windows: CollaborationWindow[]) => Promise<void> | void;
}

export function CollaborationTimeSection({ initial, timezone, saving, onSave }: CollaborationTimeSectionProps) {
  const [draft, setDraft] = useState<CollaborationWindow[]>(() => initial.map((w) => ({ ...w })));

  useEffect(() => {
    setDraft(initial.map((w) => ({ ...w })));
  }, [initial]);

  const errors = useMemo(() => validate(draft), [draft]);
  const hasErrors = errors.size > 0;
  const dirty = !sameWindows(draft, initial);
  const canSave = dirty && !hasErrors && !saving;

  const updateRow = useCallback((idx: number, patch: Partial<CollaborationWindow>) => {
    setDraft((prev) => prev.map((w, i) => (i === idx ? { ...w, ...patch } : w)));
  }, []);

  const addRow = useCallback(() => {
    setDraft((prev) => {
      if (prev.length >= MAX_WINDOWS) return prev;
      const lastEnd = prev.length > 0 ? prev[prev.length - 1].endMinute : 9 * 60;
      const start = Math.min(lastEnd + 60, 22 * 60);
      const end = Math.min(start + 180, 23 * 60);
      return [...prev, { startMinute: start, endMinute: end }];
    });
  }, []);

  const removeRow = useCallback((idx: number) => {
    setDraft((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const applyPreset = useCallback((id: string) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (preset) setDraft(preset.windows.map((w) => ({ ...w })));
  }, []);

  const reset = useCallback(() => {
    setDraft(initial.map((w) => ({ ...w })));
  }, [initial]);

  const handleSave = useCallback(async () => {
    if (!canSave) return;
    const normalized = [...draft].sort((a, b) => a.startMinute - b.startMinute);
    await onSave(normalized);
  }, [canSave, draft, onSave]);

  return (
    <section
      data-component="CollaborationTimeSection"
      className="mt-6 rounded-2xl border border-outline-variant/20 bg-surface-container-low p-5 sm:p-6"
    >
      <h2 className="mb-1 text-base font-headline font-semibold">Your collaboration time</h2>
      <p className="mb-4 text-sm text-on-surface-variant">
        When you're generally available to collaborate with teammates.
        {timezone && <> Shown in <span className="font-semibold">{timezone}</span>.</>}
      </p>

      {draft.length === 0 ? (
        <div className="rounded-xl border border-dashed border-outline-variant/40 bg-surface-container-lowest px-4 py-6 text-center">
          <p className="text-sm text-on-surface-variant/70">No collaboration time provided.</p>
          <p className="mt-1 text-xs text-on-surface-variant/50">
            Add a window so teammates can see when you're typically available.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {draft.map((w, idx) => {
            const err = errors.get(idx);
            return (
              <li key={idx} className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={minutesToHHMM(w.startMinute)}
                    onChange={(e) => {
                      const m = hhmmToMinutes(e.target.value);
                      if (m != null) updateRow(idx, { startMinute: m });
                    }}
                    aria-label={`Window ${idx + 1} start time`}
                    className={cn(
                      'rounded-lg border bg-surface-container px-3 py-2 text-sm text-on-surface outline-none transition-colors',
                      err ? 'border-error' : 'border-outline-variant/40 focus:border-primary',
                    )}
                  />
                  <span className="text-sm text-on-surface-variant">–</span>
                  <input
                    type="time"
                    value={minutesToHHMM(w.endMinute)}
                    onChange={(e) => {
                      const m = hhmmToMinutes(e.target.value);
                      if (m != null) updateRow(idx, { endMinute: m });
                    }}
                    aria-label={`Window ${idx + 1} end time`}
                    className={cn(
                      'rounded-lg border bg-surface-container px-3 py-2 text-sm text-on-surface outline-none transition-colors',
                      err ? 'border-error' : 'border-outline-variant/40 focus:border-primary',
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    aria-label={`Remove window ${idx + 1}`}
                    className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-highest hover:text-error cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-lg">delete</span>
                  </button>
                </div>
                {err && (
                  <p className="text-xs text-error">{err.message}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon="add"
          onClick={addRow}
          disabled={draft.length >= MAX_WINDOWS}
        >
          Add window
        </Button>
        <span className="mx-1 h-5 w-px bg-outline-variant/30" />
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className="rounded-full border border-outline-variant/40 bg-transparent px-3 py-1 text-xs font-medium text-on-surface-variant transition-colors hover:border-primary/50 hover:text-primary cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-end gap-2">
        {dirty && (
          <Button variant="ghost" size="sm" onClick={reset} disabled={saving}>
            Discard changes
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          onClick={handleSave}
          disabled={!canSave}
          isLoading={saving}
        >
          Save collaboration time
        </Button>
      </div>
    </section>
  );
}
