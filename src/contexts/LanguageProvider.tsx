import React, { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import '../i18n/config';

export const useLanguage = () => {
  const { t, i18n } = useTranslation();

  const setLanguage = useCallback(
    (l: string) => {
      if (l !== 'ar' && l !== 'fr') return;
      i18n.changeLanguage(l);
      localStorage.setItem('dms-language', l);
    },
    [i18n]
  );

  const stableT = useCallback(
    (key: string, options?: Record<string, unknown>) => t(key, options),
    [t]
  );

  return useMemo(
    () => ({
      language: i18n.language,
      setLanguage,
      t: stableT,
    }),
    [i18n.language, setLanguage, stableT]
  );
};

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const { i18n } = useTranslation();

  useEffect(() => {
    document.title =
      i18n.language === 'fr'
        ? 'Système de Gestion Documentaire'
        : 'نظام إدارة الوثائق';
  }, [i18n.language]);

  return <>{children}</>;
};
