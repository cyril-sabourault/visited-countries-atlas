import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { createLocalStorageRepository } from '../storage/atlasStorage';
import {
  COLOR_SCHEME_STORAGE_KEY,
  readStoredColorScheme,
  toggleColorScheme,
} from './theme';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

beforeEach(() => {
  window.localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
  delete document.documentElement.dataset.theme;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute('content', 'light dark');
});

afterEach(() => {
  cleanup();
});

describe('Darcula dark mode theme helper & Settings pill switch', () => {
  it('stores explicit dark override and removes override when toggled back to system default', () => {
    expect(readStoredColorScheme()).toBeNull();

    // System defaults to light in jsdom -> toggling turns on dark override
    const first = toggleColorScheme(null);
    expect(first).toEqual({ stored: 'dark', effective: 'dark' });
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'dark',
    );

    // Toggling back matches system (light) -> clears override so it follows OS again
    const second = toggleColorScheme('dark');
    expect(second).toEqual({ stored: null, effective: 'light' });
    expect(window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'light dark',
    );
  });

  it('renders the Sun/Moon pill switch in Settings and toggles Darcula dark mode cleanly', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    render(<App repository={repo} />);

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });

    const pillSwitch = within(settings).getByRole('switch', { name: 'Dark mode' });
    expect(pillSwitch).toHaveAttribute('aria-checked', 'false');
    expect(pillSwitch.querySelector('.is-sun')).not.toBeNull();
    expect(pillSwitch.querySelector('.is-moon')).not.toBeNull();
    expect(within(settings).getByText(/Light editorial atlas/i)).toBeInTheDocument();

    // Switch ON -> Darcula dark mode
    await user.click(pillSwitch);
    expect(pillSwitch).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(within(settings).getByText(/Darcula dark mode/i)).toBeInTheDocument();

    // Switch OFF -> back to light following system
    await user.click(pillSwitch);
    expect(pillSwitch).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(within(settings).getByText(/Light editorial atlas/i)).toBeInTheDocument();
  });
});
