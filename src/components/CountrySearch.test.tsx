import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../App';
import { createLocalStorageRepository } from '../storage/atlasStorage';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

const originalPlatform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');
const originalUserAgentData = Object.getOwnPropertyDescriptor(window.navigator, 'userAgentData');

afterEach(() => {
  cleanup();
  if (originalPlatform) {
    Object.defineProperty(window.navigator, 'platform', originalPlatform);
  }
  if (originalUserAgentData) {
    Object.defineProperty(window.navigator, 'userAgentData', originalUserAgentData);
  } else {
    delete (window.navigator as Navigator & { userAgentData?: unknown }).userAgentData;
  }
});

describe('CountrySearch keyboard shortcuts', () => {
  it('opens and focuses search on / (including Shift+/ for AZERTY/QWERTZ layouts) without typing / into the input', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    render(<App repository={repo} />);

    // Plain /
    await user.keyboard('/');
    const searchInput = screen.getByRole('searchbox', { name: /Search countries/i });
    expect(searchInput).toHaveFocus();
    expect(searchInput).toHaveValue('');

    // Escape dismisses search
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('searchbox', { name: /Search countries/i })).not.toBeInTheDocument();

    // Shift+/ (e.g., French AZERTY or German QWERTZ)
    fireEvent.keyDown(window, { key: '/', shiftKey: true });
    const reopened = screen.getByRole('searchbox', { name: /Search countries/i });
    expect(reopened).toHaveFocus();
    expect(reopened).toHaveValue('');
  });

  it('ignores / when focus is inside an input, textarea, select, or contenteditable element', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    const { container } = render(<App repository={repo} />);

    // Open France panel to get real input/textarea/select controls
    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    const panel = screen.getByRole('dialog', { name: 'France' });

    const notes = within(panel).getByLabelText(/Memories, notes/i);
    await user.type(notes, 'a/b');
    expect(notes).toHaveValue('a/b');
    expect(screen.queryByRole('searchbox', { name: /Search countries/i })).not.toBeInTheDocument();

    const yearInput = within(panel).getByLabelText(/Year/i);
    yearInput.focus();
    fireEvent.keyDown(yearInput, { key: '/' });
    expect(screen.queryByRole('searchbox', { name: /Search countries/i })).not.toBeInTheDocument();

    // Contenteditable element
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    editable.tabIndex = 0;
    document.body.appendChild(editable);
    try {
      editable.focus();
      fireEvent.keyDown(editable, { key: '/' });
      expect(screen.queryByRole('searchbox', { name: /Search countries/i })).not.toBeInTheDocument();
    } finally {
      editable.remove();
    }
  });

  it('opens and focuses search on Cmd+K and Ctrl+K even while focused in another field, and restores focus on Escape without closing the panel underneath', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    const { container } = render(<App repository={repo} />);

    // Open France panel and focus the notes textarea
    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    const panel = screen.getByRole('dialog', { name: 'France' });
    const notes = within(panel).getByLabelText(/Memories, notes/i);
    notes.focus();
    expect(notes).toHaveFocus();

    // Cmd+K opens search even from inside textarea
    fireEvent.keyDown(notes, { key: 'k', metaKey: true });
    const searchInput = screen.getByRole('searchbox', { name: /Search countries/i });
    expect(searchInput).toHaveFocus();

    // Pressing Escape closes ONLY search, restores focus to notes, and leaves France panel open
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('searchbox', { name: /Search countries/i })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();
    expect(notes).toHaveFocus();

    // Ctrl+K (uppercase K / Caps Lock) also works from inside textarea
    fireEvent.keyDown(notes, { key: 'K', ctrlKey: true });
    expect(screen.getByRole('searchbox', { name: /Search countries/i })).toHaveFocus();
  });

  it('re-focuses and selects existing query when Cmd/Ctrl+K is pressed while search is already open', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    render(<App repository={repo} />);

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const searchInput = screen.getByRole('searchbox', {
      name: /Search countries/i,
    }) as HTMLInputElement;
    await user.type(searchInput, 'Japan');

    // Move focus to the close button inside search
    const closeBtn = screen.getByRole('button', { name: 'Close search' });
    closeBtn.focus();
    expect(closeBtn).toHaveFocus();

    // Ctrl+K re-focuses and selects the input text
    fireEvent.keyDown(closeBtn, { key: 'k', ctrlKey: true });
    expect(searchInput).toHaveFocus();
    expect(searchInput.selectionStart).toBe(0);
    expect(searchInput.selectionEnd).toBe('Japan'.length);
  });

  it('returns focus to the search trigger button when opened via trigger click and dismissed with Escape', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    render(<App repository={repo} />);

    const trigger = screen.getByRole('button', { name: 'Search countries and territories' });
    await user.click(trigger);
    expect(screen.getByRole('searchbox', { name: /Search countries/i })).toHaveFocus();

    await user.keyboard('{Escape}');
    const restoredTrigger = screen.getByRole('button', {
      name: 'Search countries and territories',
    });
    expect(restoredTrigger).toHaveFocus();
  });

  it('does not open search while a modal dialog is open', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    repo.save({
      schemaVersion: 1,
      trips: [
        {
          id: 't-1',
          countryCodes: ['JPN'],
          startDate: { year: 2024 },
          notes: 'Tokyo',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      ],
      preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
    });

    const { container } = render(<App repository={repo} />);
    await user.click(container.querySelector('path[data-country-code="JPN"]')!);
    const panel = screen.getByRole('dialog', { name: 'Japan' });
    await user.click(within(panel).getByRole('button', { name: 'Delete' }));

    expect(container.querySelector('dialog[open]')).not.toBeNull();

    fireEvent.keyDown(window, { key: '/' });
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    expect(screen.queryByRole('searchbox', { name: /Search countries/i })).not.toBeInTheDocument();
  });

  it('renders an OS-appropriate keycap hint and exposes aria-keyshortcuts without altering the button accessible name', () => {
    const repo = createLocalStorageRepository(createMemoryStorage());

    // macOS
    Object.defineProperty(window.navigator, 'platform', {
      configurable: true,
      value: 'MacIntel',
    });
    const { unmount } = render(<App repository={repo} />);
    const macBtn = screen.getByRole('button', { name: 'Search countries and territories' });
    expect(macBtn).toHaveAttribute('aria-keyshortcuts', 'Meta+K Control+K /');
    expect(macBtn).toHaveAttribute('title', 'Search countries and territories (⌘K or /)');
    const macKbd = macBtn.querySelector('kbd.search-kbd');
    expect(macKbd).toHaveTextContent('⌘K');
    expect(macKbd).toHaveAttribute('aria-hidden', 'true');
    unmount();

    // Windows / Linux
    Object.defineProperty(window.navigator, 'platform', {
      configurable: true,
      value: 'Win32',
    });
    render(<App repository={repo} />);
    const winBtn = screen.getByRole('button', { name: 'Search countries and territories' });
    expect(winBtn).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K /');
    expect(winBtn).toHaveAttribute('title', 'Search countries and territories (Ctrl+K or /)');
    const winKbd = winBtn.querySelector('kbd.search-kbd');
    expect(winKbd).toHaveTextContent('Ctrl K');
    expect(winKbd).toHaveAttribute('aria-hidden', 'true');
  });
});
