/**
 * Searchable language selector for every FD53 app.
 *
 * FD53 supports any valid BCP 47 tag, so the picker searches the shared
 * registry (code, English name, native name) instead of a fixed list. Typing a
 * full tag that is not in the index (e.g. `zh-Hant-HK`) offers it directly.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { languageMeta, searchLanguages } from "../i18n";
import { useLanguage } from "../i18n/LanguageProvider";

type LanguagePickerProps = {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  className?: string;
  maxResults?: number;
};

export function LanguagePicker({
  value,
  onChange,
  disabled = false,
  className,
  maxResults = 60,
}: LanguagePickerProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const current = useMemo(() => languageMeta(value), [value]);
  const results = useMemo(
    () => searchLanguages(query, maxResults),
    [query, maxResults],
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const focus = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focus);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
  };

  return (
    <div className={`relative ${className ?? ""}`}>
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#181D29] border border-[#232A3B] text-sm flex items-center justify-between gap-2 text-left"
      >
        <span className="min-w-0 truncate">
          <span className="font-medium">{current.nativeName}</span>
          {current.nativeName !== current.name && (
            <span className="text-slate-400"> — {current.name}</span>
          )}
          <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-400/80">
            {current.code}
          </span>
        </span>
        <ChevronDown className="w-4 h-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-xl border border-[#232A3B] bg-[#11162A] shadow-2xl">
            <div className="flex items-center gap-2 border-b border-[#232A3B] px-3 py-2">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("common.searchLanguages")}
                aria-label={t("common.searchLanguages")}
                className="w-full bg-transparent text-sm outline-none placeholder:text-slate-500"
              />
            </div>
            <ul role="listbox" className="max-h-72 overflow-y-auto py-1">
              {results.length === 0 && (
                <li className="px-3 py-2 text-xs text-slate-400">
                  {t("common.noLanguageMatch", { query })}
                </li>
              )}
              {results.map((option) => {
                const active = option.code === current.code;
                return (
                  <li key={option.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => choose(option.code)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-[#1B2133] ${
                        active ? "bg-[#1B2133]" : ""
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{option.nativeName}</span>
                        <span className="text-slate-400"> — {option.name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="text-[10px] uppercase text-slate-500">
                          {option.code}
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-amber-400" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
