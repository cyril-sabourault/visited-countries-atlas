import { useEffect, useState } from 'react';
import {
  applyColorSchemeToDocument,
  COLOR_SCHEME_STORAGE_KEY,
  getEffectiveColorScheme,
  readStoredColorScheme,
  toggleColorScheme,
  type ColorScheme,
  type StoredColorScheme,
} from '../utils/theme';

export function useColorScheme() {
  const [stored, setStored] = useState<StoredColorScheme>(() => readStoredColorScheme());
  const [effective, setEffective] = useState<ColorScheme>(() =>
    getEffectiveColorScheme(readStoredColorScheme()),
  );

  useEffect(() => {
    applyColorSchemeToDocument(stored);
    setEffective(getEffectiveColorScheme(stored));
  }, [stored]);

  useEffect(() => {
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const handleMediaChange = () => {
      const currentStored = readStoredColorScheme();
      setStored(currentStored);
      setEffective(getEffectiveColorScheme(currentStored));
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== COLOR_SCHEME_STORAGE_KEY) return;
      const nextStored = readStoredColorScheme();
      setStored(nextStored);
      setEffective(getEffectiveColorScheme(nextStored));
      applyColorSchemeToDocument(nextStored);
    };

    media?.addEventListener?.('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      media?.removeEventListener?.('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const toggle = () => {
    const result = toggleColorScheme(stored);
    setStored(result.stored);
    setEffective(result.effective);
  };

  return { stored, effective, isDark: effective === 'dark', toggle };
}

interface ThemePillSwitchProps {
  id?: string;
  isDark: boolean;
  onToggle: () => void;
}

export function ThemePillSwitch({ id, isDark, onToggle }: ThemePillSwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark mode"
      title={isDark ? 'Switch to light mode' : 'Switch to Darcula dark mode'}
      className={`theme-pill-switch ${isDark ? 'is-dark' : 'is-light'}`}
      onClick={onToggle}
    >
      <span className="theme-pill-thumb" aria-hidden="true" />
      <span className="theme-pill-icon is-sun" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      </span>
      <span className="theme-pill-icon is-moon" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
        </svg>
      </span>
    </button>
  );
}
