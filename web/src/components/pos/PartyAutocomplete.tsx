import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, User, UserPlus } from 'lucide-react';
import { formatINR } from '@mybill/shared';
import type { PartyRecord } from '../../store/posStore';

interface PartyAutocompleteProps {
  parties: PartyRecord[];
  selectedParty: PartyRecord | null;
  partyLabel: string;
  onSelect: (party: PartyRecord) => void;
  onCreateNew: (initialName: string) => void;
}

export function PartyAutocomplete({
  parties,
  selectedParty,
  partyLabel,
  onSelect,
  onCreateNew,
}: PartyAutocompleteProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(selectedParty?.name ?? '');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery(selectedParty?.name ?? '');
    }
  }, [selectedParty, open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const effectiveQuery =
      selectedParty && q === selectedParty.name.toLowerCase() ? '' : q;

    const list = !effectiveQuery
      ? parties
      : parties.filter(
          (p) =>
            p.name.toLowerCase().includes(effectiveQuery) ||
            p.phone.toLowerCase().includes(effectiveQuery) ||
            p.gstin.toLowerCase().includes(effectiveQuery)
        );
    return list.slice(0, 15);
  }, [parties, query, selectedParty]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [matches.length, query]);

  const syncPosition = () => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setDropdownRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 310),
    });
  };

  useEffect(() => {
    if (!open) return;
    syncPosition();
    const onScrollOrResize = () => syncPosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  const pickParty = (party: PartyRecord) => {
    onSelect(party);
    setOpen(false);
    setQuery(party.name);
  };

  const getCustomTypedName = () => {
    const trimmed = query.trim();
    if (!trimmed) return '';
    if (selectedParty && trimmed.toLowerCase() === selectedParty.name.toLowerCase()) {
      return '';
    }
    return trimmed;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery(selectedParty?.name ?? '');
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (matches.length > 0) {
        setHighlightIdx((idx) => (idx + 1) % matches.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length > 0) {
        setHighlightIdx((idx) => (idx - 1 + matches.length) % matches.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = matches[highlightIdx] ?? matches[0];
      if (chosen) {
        pickParty(chosen);
      } else {
        setOpen(false);
        onCreateNew(getCustomTypedName());
      }
    }
  };

  return (
    <div className="relative min-w-[220px] sm:min-w-[245px]">
      <div className="relative flex items-center">
        <User className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-red-600" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          aria-label={`${partyLabel} Name`}
          placeholder={`Search ${partyLabel.toLowerCase()} by name, phone, GSTIN...`}
          onFocus={(e) => {
            setOpen(true);
            syncPosition();
            e.target.select();
          }}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              setQuery(selectedParty?.name ?? '');
            }, 150);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-lg border border-red-200 bg-white py-1.5 pl-8 pr-7 text-xs font-semibold text-neutral-900 outline-none transition focus:border-red-600 focus:ring-2 focus:ring-red-100"
        />
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) {
              setOpen(false);
            } else {
              inputRef.current?.focus();
              setOpen(true);
            }
          }}
          aria-label={`Toggle ${partyLabel} suggestions`}
          className="absolute right-1.5 rounded p-0.5 text-neutral-400 hover:text-red-600"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {open &&
        dropdownRect &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: dropdownRect.top,
              left: dropdownRect.left,
              width: dropdownRect.width,
            }}
            className="z-[70] overflow-hidden rounded-xl border border-red-200 bg-white shadow-xl"
          >
            <div className="max-h-60 overflow-y-auto">
              {matches.length === 0 ? (
                <div className="px-3 py-3 text-center text-xs text-neutral-500">
                  No matching {partyLabel.toLowerCase()} found for &ldquo;{query}&rdquo;
                </div>
              ) : (
                matches.map((party, idx) => {
                  const active = idx === highlightIdx;
                  const isSelected = selectedParty?._id === party._id;
                  return (
                    <button
                      key={party._id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pickParty(party);
                      }}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      className={`flex w-full items-center justify-between gap-2 border-b border-red-50 px-3 py-2 text-left text-xs last:border-b-0 ${
                        active
                          ? 'bg-red-50 text-red-900'
                          : isSelected
                            ? 'bg-red-50/40'
                            : 'hover:bg-red-50/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-neutral-900">
                          {party.name}
                          <span className="ml-1.5 rounded bg-neutral-100 px-1 py-0.5 text-[9px] font-bold text-neutral-600">
                            {party.type}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[10px] text-neutral-500">
                          {party.phone || 'No phone'}
                          {party.gstin ? ` • ${party.gstin}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div
                          className={`text-[11px] font-bold ${
                            party.currentBalancePaise > 0
                              ? 'text-red-700'
                              : party.currentBalancePaise < 0
                                ? 'text-emerald-700'
                                : 'text-neutral-500'
                          }`}
                        >
                          {formatINR(party.currentBalancePaise, true)}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                const typed = getCustomTypedName();
                setOpen(false);
                onCreateNew(typed);
              }}
              className="flex w-full items-center gap-1.5 border-t border-red-100 bg-red-50/80 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>
                Add New {partyLabel}
                {getCustomTypedName() ? `: "${getCustomTypedName()}"` : ''}
              </span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
