/**
 * Nyvora language provider.
 *
 * The saved language is loaded before first paint (localStorage cache), then
 * reconciled with the FD53 account value as soon as `/auth/me` returns. Changing
 * it updates the whole UI in the same tick — no logout, no reload — and the
 * caller writes it back to FD53 so every other app and device follows.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  DEFAULT_LANGUAGE,
  availableLanguages,
  detectDeviceLanguage,
  directionFor,
  normalizeLanguage,
  resolveLanguage,
  translator,
  type LanguageCode,
  type LanguageMeta,
} from "./index";

const STORAGE_KEY = "nyvora_language";

type LanguageContextValue = {
  language: LanguageCode;
  direction: "ltr" | "rtl";
  languages: LanguageMeta[];
  /** Instant, local-only change. Persist to FD53 separately. */
  setLanguage: (language: string | null | undefined) => LanguageCode;
  /** Adopt the account language without writing it back. */
  syncLanguage: (language: string | null | undefined) => void;
  t: (key: string, vars?: Record<string, string | number | undefined | null>) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readStoredLanguage(): LanguageCode {
  try {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    const normalized = normalizeLanguage(stored);
    if (normalized) return normalized;
  } catch {
    /* storage can be unavailable in private mode */
  }
  return resolveLanguage(detectDeviceLanguage());
}

function applyDocumentLanguage(language: LanguageCode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.lang = language;
  root.dir = directionFor(language);
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => readStoredLanguage());

  useEffect(() => {
    applyDocumentLanguage(language);
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      /* ignore */
    }
  }, [language]);

  const setLanguage = useCallback((next: string | null | undefined) => {
    const normalized = resolveLanguage(next ?? DEFAULT_LANGUAGE);
    setLanguageState(normalized);
    return normalized;
  }, []);

  const syncLanguage = useCallback((next: string | null | undefined) => {
    const normalized = normalizeLanguage(next);
    if (!normalized) return;
    setLanguageState((current) => (current === normalized ? current : normalized));
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      direction: directionFor(language),
      languages: availableLanguages(),
      setLanguage,
      syncLanguage,
      t: translator(language),
    }),
    [language, setLanguage, syncLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (!value) {
    throw new Error("useLanguage must be used inside <LanguageProvider>");
  }
  return value;
}
