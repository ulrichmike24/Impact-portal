import React, { createContext, useContext, useState } from 'react';
import type { LanguageCode } from '../types/domain';
import { getDictionary } from '../utils/i18n';

interface LanguageContextValue {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  t: ReturnType<typeof getDictionary>;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LanguageCode>(() => {
    try {
      const saved = window.localStorage.getItem('alliancepro_lang');
      return saved === 'en' ? 'en' : 'fr';
    } catch {
      return 'fr';
    }
  });

  const setLang = (next: LanguageCode) => {
    setLangState(next);
    document.documentElement.lang = next;
    try {
      window.localStorage.setItem('alliancepro_lang', next);
    } catch {
      // ignore storage failure
    }
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: getDictionary(lang) }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
