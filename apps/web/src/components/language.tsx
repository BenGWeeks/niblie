"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  languages,
  languageInfo,
  languageKey,
  translator,
  type Language,
  type LanguageState,
} from "@/lib/language";

const LanguageContext = createContext<LanguageState | null>(null);
function useLanguageState() {
  const state = useContext(LanguageContext);
  if (!state) throw new Error("Missing language provider");
  return state;
}

export function LanguageProvider({
  initialLanguage,
  children,
}: {
  initialLanguage: Language;
  children: ReactNode;
}) {
  const router = useRouter();
  const [language, setLanguage] = useState(initialLanguage);
  const [saved, setSaved] = useState(true);
  const value = useMemo(
    () => ({
      language,
      tr: translator(language),
      saved,
      change(next: Language) {
        setLanguage(next);
        document.documentElement.lang = next;
        const preference = languageKey + "=" + next;
        try {
          document.cookie =
            preference +
            "; Path=/; Max-Age=31536000; SameSite=Lax" +
            (location.protocol === "https:" ? "; Secure" : "");
          const persisted = document.cookie.split(/;\s*/).includes(preference);
          setSaved(persisted);
          if (persisted) router.refresh();
        } catch {
          setSaved(false);
        }
      },
    }),
    [language, router, saved],
  );
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslate() {
  return useLanguageState().tr;
}

export function useLanguage() {
  return useLanguageState().language;
}

export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const { language, change, tr, saved } = useLanguageState();
  return (
    <div className={compact ? "language-picker compact" : "language-picker"}>
      <label>
        <Languages aria-hidden="true" size={18} />
        {!compact && <span>{tr("Language on this device")}</span>}
        <select
          aria-label={compact ? tr("Language") : undefined}
          value={language}
          onChange={(event) => change(languageInfo(event.target.value).code)}
        >
          {languages.map(({ code, name }) => (
            <option key={code} lang={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {!saved && (
        <small role="status">
          {tr("Couldn’t save this language for next time.")}
        </small>
      )}
    </div>
  );
}
