export type ColorScheme = 'light' | 'dark';
export type StoredColorScheme = ColorScheme | null;

export const COLOR_SCHEME_STORAGE_KEY = 'world-atlas:color-scheme';

export function getSystemColorScheme(): ColorScheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function readStoredColorScheme(): StoredColorScheme {
  try {
    const value = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

export function getEffectiveColorScheme(stored: StoredColorScheme = readStoredColorScheme()): ColorScheme {
  return stored ?? getSystemColorScheme();
}

export function applyColorSchemeToDocument(stored: StoredColorScheme): void {
  if (typeof document === 'undefined') return;

  let meta = document.querySelector('meta[name="color-scheme"]');
  if (!meta && document.head) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'color-scheme');
    document.head.appendChild(meta);
  }
  if (meta) {
    meta.setAttribute('content', stored ?? 'light dark');
  }

  if (stored === 'light' || stored === 'dark') {
    document.documentElement.dataset.theme = stored;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

/**
 * Two-state dark-mode toggle following Modern Web Guidance:
 * - Target = opposite of the currently rendered scheme.
 * - If target matches the current system preference, remove the stored override so the app
 *   reverts to following OS preference automatically.
 * - Otherwise persist the literal override ('light' or 'dark').
 */
export function toggleColorScheme(currentStored: StoredColorScheme = readStoredColorScheme()): {
  stored: StoredColorScheme;
  effective: ColorScheme;
} {
  const system = getSystemColorScheme();
  const rendered: ColorScheme = currentStored ?? system;
  const target: ColorScheme = rendered === 'dark' ? 'light' : 'dark';
  const nextStored: StoredColorScheme = target === system ? null : target;

  try {
    if (nextStored === null) {
      window.localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, nextStored);
    }
  } catch {
    // Apply in-memory even if localStorage is restricted
  }

  applyColorSchemeToDocument(nextStored);
  return { stored: nextStored, effective: target };
}
