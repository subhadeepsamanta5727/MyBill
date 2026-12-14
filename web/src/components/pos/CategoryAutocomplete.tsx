import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Tag } from 'lucide-react';

interface CategoryAutocompleteProps {
  categories: string[];
  value: string;
  onSelect: (category: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  categoryCounts?: Map<string, number>;
}

export function CategoryAutocomplete({
  categories,
  value,
  onSelect,
  placeholder = 'All Categories',
  ariaLabel = 'Select Category',
  categoryCounts,
}: CategoryAutocompleteProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery(value);
    }
  }, [value, open]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const effectiveQuery = value && q === value.toLowerCase() ? '' : q;

    const allOpt = { value: '', label: 'All Categories' };
    const matchedCats = categories
      .filter((c) => !effectiveQuery || c.toLowerCase().includes(effectiveQuery))
      .map((c) => ({ value: c, label: c }));

    if (!effectiveQuery || 'all categories'.includes(effectiveQuery)) {
      return [allOpt, ...matchedCats];
    }
    return matchedCats;
  }, [categories, query, value]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [options.length, query]);

  const syncPosition = () => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setDropdownRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 190),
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

  const pickOption = (val: string) => {
    onSelect(val);
    setOpen(false);
    setQuery(val);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery(value);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (options.length > 0) {
        setHighlightIdx((idx) => (idx + 1) % options.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length > 0) {
        setHighlightIdx((idx) => (idx - 1 + options.length) % options.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = options[highlightIdx] ?? options[0];
      if (chosen) {
        pickOption(chosen.value);
      }
    }
  };

  return (
    <div className="relative min-w-[145px]">
      <div className="relative flex items-center">
        <Tag className="pointer-events-none absolute left-2 h-3 w-3 text-red-500" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          aria-label={ariaLabel}
          placeholder={placeholder}
          onFocus={(e) => {
            setOpen(true);
            syncPosition();
            e.target.select();
          }}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              setQuery(value);
            }, 150);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-md border border-red-200 bg-white py-1.5 pl-6 pr-6 text-xs font-medium text-neutral-800 outline-none transition focus:border-red-600 focus:ring-2 focus:ring-red-100"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle Category Dropdown"
          onMouseDown={(e) => {
            e.preventDefault();
            if (open) {
              setOpen(false);
            } else {
              inputRef.current?.focus();
              setOpen(true);
            }
          }}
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
            className="z-[75] max-h-56 overflow-y-auto rounded-xl border border-red-200 bg-white shadow-xl"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2.5 text-center text-xs text-neutral-500">
                No category matching &ldquo;{query}&rdquo;
              </div>
            ) : (
              options.map((opt, idx) => {
                const active = idx === highlightIdx;
                const isSelected = opt.value === value;
                const count = opt.value ? categoryCounts?.get(opt.value) : undefined;
                return (
                  <button
                    key={opt.value || '__ALL__'}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickOption(opt.value);
                    }}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    className={`flex w-full items-center justify-between gap-2 border-b border-red-50 px-3 py-1.5 text-left text-xs last:border-b-0 ${
                      active
                        ? 'bg-red-50 text-red-900'
                        : isSelected
                          ? 'bg-red-50/40 font-semibold text-red-700'
                          : 'hover:bg-red-50/60'
                    }`}
                  >
                    <span className="truncate font-medium">{opt.label}</span>
                    {count !== undefined && (
                      <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 tabular-nums">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
