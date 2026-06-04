import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../../lib/utils.ts';

function getTzMeta(tz: string): { offset: string; longName: string; abbr: string } {
  try {
    const now = new Date();
    const offsetParts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    }).formatToParts(now);
    const offset = offsetParts.find((p) => p.type === 'timeZoneName')?.value ?? '';

    const longParts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'long',
    }).formatToParts(now);
    const longName = longParts.find((p) => p.type === 'timeZoneName')?.value ?? '';

    const shortParts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'short',
    }).formatToParts(now);
    const abbr = shortParts.find((p) => p.type === 'timeZoneName')?.value ?? '';

    return { offset, longName, abbr };
  } catch {
    return { offset: '', longName: '', abbr: '' };
  }
}

interface TzEntry {
  id: string;
  offset: string;
  longName: string;
  abbr: string;
  searchText: string;
}

function parseOffsetMinutes(offset: string): number {
  const m = offset.match(/GMT([+-]?)(\d{1,2})(?::(\d{2}))?/);
  if (!m) return 0;
  const sign = m[1] === '-' ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] || 0));
}

function buildTimezoneList(): TzEntry[] {
  const zones = Intl.supportedValuesOf('timeZone');
  const entries = zones.map((tz) => {
    const { offset, longName, abbr } = getTzMeta(tz);
    return {
      id: tz,
      offset,
      longName,
      abbr,
      searchText: `${tz} ${longName} ${abbr} ${offset}`.toLowerCase().replace(/\s+/g, '_'),
      _offsetMin: parseOffsetMinutes(offset),
    };
  });
  entries.sort((a, b) => a._offsetMin - b._offsetMin || a.id.localeCompare(b.id));
  return entries;
}

interface TimezonePickerProps {
  value?: string;
  onChange: (timezone: string) => void;
}

export function TimezonePicker({ value, onChange }: TimezonePickerProps) {
  const allZones = useMemo(() => buildTimezoneList(), []);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    if (!query) return allZones;
    const q = query.toLowerCase().replace(/\s+/g, '_');
    return allZones.filter((z) => z.searchText.includes(q));
  }, [allZones, query]);

  useEffect(() => { setHighlightIdx(0); }, [filtered]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const item = listRef.current.children[highlightIdx] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [highlightIdx, open]);

  const select = useCallback((tz: string) => {
    onChange(tz);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  }, [onChange]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setOpen(true);
        e.preventDefault();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightIdx((i) => Math.min(i + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightIdx((i) => Math.max(i - 1, 0));
        break;
      case 'Enter':
        e.preventDefault();
        if (filtered[highlightIdx]) select(filtered[highlightIdx].id);
        break;
      case 'Escape':
        e.preventDefault();
        setOpen(false);
        break;
    }
  }, [open, filtered, highlightIdx, select]);

  const selectedEntry = useMemo(() => value ? allZones.find((z) => z.id === value) : undefined, [allZones, value]);
  const displayValue = selectedEntry ? `${selectedEntry.longName || selectedEntry.id} (${selectedEntry.offset})` : 'Select timezone…';

  const handleTriggerClick = useCallback(() => {
    if (!open) {
      setOpen(true);
      setQuery('');
      inputRef.current?.focus();
    }
  }, [open]);

  return (
    <div ref={containerRef} className="relative w-full max-w-md" data-component="TimezonePicker">
      <div
        className={cn(
          'flex cursor-pointer items-center gap-2 rounded-xl border bg-surface-container px-4 py-3 transition-colors',
          open ? 'border-primary' : 'border-outline-variant/40',
        )}
        onClick={handleTriggerClick}
      >
        <span className="material-symbols-outlined text-lg text-on-surface-variant shrink-0">language</span>
        {open ? (
          <input
            ref={inputRef}
            type="text"
            className="flex-1 min-w-0 bg-transparent text-sm text-on-surface outline-none placeholder:text-on-surface-variant/60"
            placeholder="Search timezones…"
            value={query}
            onChange={(e) => { setQuery(e.target.value); }}
            onKeyDown={handleKeyDown}
            aria-label="Search timezones"
            aria-expanded={open}
            role="combobox"
            aria-autocomplete="list"
            autoFocus
          />
        ) : (
          <span className="flex-1 min-w-0 truncate text-sm text-on-surface">
            {displayValue}
          </span>
        )}
        <span className={cn(
          'material-symbols-outlined text-lg text-on-surface-variant shrink-0 transition-transform',
          open && 'rotate-180',
        )}>expand_more</span>
      </div>

      {open && (
        <ul
          ref={listRef}
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-outline-variant/30 bg-surface-container shadow-lg"
        >
          {filtered.length === 0 && (
            <li className="px-4 py-3 text-sm text-on-surface-variant/60">No matching timezones</li>
          )}
          {filtered.map((tz, i) => (
            <li
              key={tz.id}
              role="option"
              aria-selected={tz.id === value}
              className={cn(
                'cursor-pointer px-4 py-2.5 transition-colors',
                i === highlightIdx && 'bg-primary/10',
                tz.id === value && 'font-semibold text-primary',
                tz.id !== value && 'text-on-surface hover:bg-surface-container-high',
              )}
              onMouseEnter={() => setHighlightIdx(i)}
              onClick={() => select(tz.id)}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm truncate">{tz.id}</span>
                <span className="shrink-0 text-xs text-on-surface-variant/60">{tz.offset}</span>
              </div>
              {tz.longName && (
                <div className="text-xs text-on-surface-variant/50 truncate">{tz.longName}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
