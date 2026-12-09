import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface PaystackBankOption {
  code: string;
  name: string;
}

interface PaystackBankSelectProps {
  banks: PaystackBankOption[];
  value: PaystackBankOption | null;
  onChange: (bank: PaystackBankOption) => void;
  disabled?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  placeholder?: string;
}

function normalizeBankText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export const PaystackBankSelect: React.FC<PaystackBankSelectProps> = ({
  banks,
  value,
  onChange,
  disabled = false,
  loading = false,
  error = null,
  onRetry,
  placeholder = 'Select your bank',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const needle = normalizeBankText(query);
    if (!needle) return banks;
    return banks.filter((bank) => {
      const code = bank.code.trim();
      return normalizeBankText(bank.name).includes(needle) || code.includes(query.trim());
    });
  }, [banks, query]);

  useEffect(() => {
    if (!open) return;
    setHighlighted(0);
    const timer = setTimeout(() => searchRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open]);

  const selectBank = (bank: PaystackBankOption) => {
    onChange(bank);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlighted((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlighted((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const match = filtered[highlighted];
      if (match) selectBank(match);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  const showRetry = Boolean(error && onRetry);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm text-left flex items-center justify-between gap-2 disabled:opacity-50"
      >
        <span className={value ? 'text-slate-100' : 'text-slate-500'}>
          {value ? value.name : loading ? 'Loading banks…' : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-xl bg-[#11151E] border border-[#2A3145] shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2 px-3 border-b border-[#232A3B]">
            <Search className="w-4 h-4 shrink-0 text-slate-500" />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setHighlighted(0);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search banks…"
              className="w-full min-h-[42px] bg-transparent text-sm text-slate-100 placeholder:text-slate-500 outline-none"
              aria-label="Search banks"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear bank search"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-500 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div role="listbox" aria-label="Supported banks" className="max-h-60 overflow-y-auto">
            {loading && banks.length === 0 && (
              <p className="px-3.5 py-3 text-xs text-slate-400">Loading supported banks…</p>
            )}
            {!loading && error && banks.length === 0 && (
              <div className="px-3.5 py-3 space-y-2">
                <p className="text-xs text-amber-300">Could not load the bank list.</p>
                {showRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="min-h-[36px] px-3 rounded-lg bg-[#181D29] border border-[#232A3B] text-xs font-bold text-slate-200"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}
            {!loading && !error && filtered.length === 0 && (
              <p className="px-3.5 py-3 text-xs text-slate-400">
                {query ? `No bank matches “${query}”.` : 'No supported banks available.'}
              </p>
            )}
            {filtered.map((bank, index) => {
              const selected = value?.code === bank.code;
              return (
                <button
                  key={bank.code}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setHighlighted(index)}
                  onClick={() => selectBank(bank)}
                  className={`w-full min-h-[42px] px-3.5 flex items-center justify-between gap-2 text-left text-sm transition-colors ${
                    index === highlighted ? 'bg-[#1D2432] text-white' : 'text-slate-200'
                  }`}
                >
                  <span className="truncate">{bank.name}</span>
                  {selected && <Check className="w-4 h-4 shrink-0 text-emerald-400" />}
                </button>
              );
            })}
          </div>

          {error && banks.length > 0 && showRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="w-full min-h-[38px] px-3.5 border-t border-[#232A3B] text-left text-[11px] font-semibold text-amber-300"
            >
              Showing a saved list. Tap to refresh.
            </button>
          )}
        </div>
      )}
    </div>
  );
};
