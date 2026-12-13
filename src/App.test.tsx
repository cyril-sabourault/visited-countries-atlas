import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';
import { createLocalStorageRepository } from './storage/atlasStorage';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

afterEach(() => {
  cleanup();
});

describe('World Atlas Phase 1 E2E flows', () => {
  it('defaults to Anchored Popover with pinned footer, logs multi-visit trips, persists across reload, and unmarks on final delete', async () => {
    const user = userEvent.setup();
    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);

    const { container, unmount } = render(<App repository={repo} />);

    // HUD no longer includes panel-style quick buttons
    expect(screen.queryByRole('button', { name: 'Side Panel layout' })).not.toBeInTheDocument();

    // Click Japan (unvisited) -> opens Anchored Popover by default with pinned footer
    const japanPath = container.querySelector('path[data-country-code="JPN"]')!;
    expect(japanPath.getAttribute('data-visited')).toBe('false');

    await user.click(japanPath);

    expect(container.querySelector('.panel-popover')).not.toBeNull();
    expect(container.querySelector('.panel-popover .panel-footer')).not.toBeNull();

    const panel = screen.getByRole('dialog', { name: 'Japan' });
    expect(within(panel).getByRole('button', { name: 'Mark as visited' })).toBeInTheDocument();

    // Progressive date funnel: Year -> Month -> Day
    const yearInput = within(panel).getByLabelText(/Year/i);
    expect(within(panel).queryByLabelText(/Month/i)).not.toBeInTheDocument();
    await user.type(yearInput, '2024');
    await user.selectOptions(within(panel).getByLabelText(/Month/i), '10');
    await user.selectOptions(within(panel).getByLabelText(/Day/i), '12');

    await user.type(
      within(panel).getByLabelText(/Memories, notes/i),
      'Kyoto autumn leaves https://photos.example.com/kyoto',
    );
    await user.click(within(panel).getByRole('button', { name: 'Mark as visited' }));

    expect(japanPath.getAttribute('data-visited')).toBe('true');
    const albumLink = within(panel).getByRole('link', {
      name: 'https://photos.example.com/kyoto',
    });
    expect(albumLink).toHaveAttribute('target', '_blank');

    // Add second older trip (year-only)
    await user.click(within(panel).getByRole('button', { name: '+ Add trip' }));
    await user.type(within(panel).getByLabelText(/Year/i), '2019');
    await user.click(within(panel).getByRole('button', { name: 'Save trip' }));

    const tripDates = within(panel).getAllByText(/2024|2019/);
    expect(tripDates[0].textContent).toBe('Oct 12, 2024');
    expect(tripDates[1].textContent).toBe('2019');

    // Reload persistence
    unmount();
    const { container: reloadedContainer } = render(<App repository={repo} />);
    const reloadedJapan = reloadedContainer.querySelector('path[data-country-code="JPN"]')!;
    expect(reloadedJapan.getAttribute('data-visited')).toBe('true');
    expect(screen.getByText(/visited/i).textContent).toContain('1 visited · 2 trips');

    // Open Japan and delete both trips -> unmarks country
    await user.click(reloadedJapan);
    const japanPanel = screen.getByRole('dialog', { name: 'Japan' });
    const deleteButtons = within(japanPanel).getAllByRole('button', { name: 'Delete' });
    await user.click(deleteButtons[0]);
    await user.click(within(japanPanel).getByRole('button', { name: 'Delete trip' }));
    await user.click(within(japanPanel).getByRole('button', { name: 'Delete' }));
    expect(reloadedJapan.getAttribute('data-visited')).toBe('false');
  });

  it('supports Settings panel modes (Popover, Side Panel, Modal) and Show Antarctica toggle', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    // Antarctica hidden by default
    expect(container.querySelector('path[data-country-code="ATA"]')).toBeNull();

    // Open Settings -> Map Display -> Show Antarctica & verify Focus Split is removed
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });

    expect(within(settings).queryByLabelText(/Focus Split/i)).not.toBeInTheDocument();

    await user.click(within(settings).getByLabelText(/Show Antarctica/i));
    expect(container.querySelector('path[data-country-code="ATA"]')).not.toBeNull();

    await user.click(within(settings).getByLabelText(/Side Panel/i));
    await user.click(within(settings).getByRole('button', { name: 'Close Settings' }));

    await user.click(container.querySelector('path[data-country-code="BRA"]')!);
    expect(container.querySelector('.panel-side')).not.toBeNull();

    // Switch to Centered Modal via Settings
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const reopenedSettings = screen.getByRole('dialog', { name: 'Settings' });
    await user.click(within(reopenedSettings).getByLabelText(/Centered Modal/i));
    expect(container.querySelector('dialog.panel-modal')).not.toBeNull();
  });

  it('supports multi-country trips via Cmd/Ctrl+Click and via in-form destination picker (including Corsica, Sardinia, Sicily)', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    // Cmd+Click Corsica, Sardinia, and Sicily for one shared island-hopping trip
    const corsica = container.querySelector('path[data-country-code="FR-20R"]')!;
    const sardinia = container.querySelector('path[data-country-code="IT-88"]')!;
    const sicily = container.querySelector('path[data-country-code="IT-82"]')!;

    fireEvent.click(corsica, { metaKey: true });
    fireEvent.click(sardinia, { metaKey: true });
    fireEvent.click(sicily, { ctrlKey: true });

    const bar = screen.getByRole('region', { name: 'Multi-country trip selection' });
    expect(within(bar).getByText(/3 destinations selected/i)).toBeInTheDocument();

    await user.click(within(bar).getByRole('button', { name: 'Log trip (3)' }));

    const panel = screen.getByRole('dialog', { name: 'Multi-Country Trip (3)' });
    await user.type(within(panel).getByLabelText(/Year/i), '2025');
    await user.type(within(panel).getByLabelText(/Memories, notes/i), 'Mediterranean island loop');
    await user.click(within(panel).getByRole('button', { name: 'Save trip (3)' }));

    // All three islands are now visited, and France/Italy mainlands remain unvisited
    expect(corsica.getAttribute('data-visited')).toBe('true');
    expect(sardinia.getAttribute('data-visited')).toBe('true');
    expect(sicily.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="FRA"]')!.getAttribute('data-visited')).toBe('false');
    expect(container.querySelector('path[data-country-code="ITA"]')!.getAttribute('data-visited')).toBe('false');

    // All Trips drawer shows the shared trip once with all three islands
    await user.click(screen.getByRole('button', { name: /All Trips/i }));
    const drawer = screen.getByRole('dialog', { name: 'All Trips' });
    expect(within(drawer).getByText('Corsica · Sardinia · Sicily')).toBeInTheDocument();
  });

  it('finds split territories like Canary Islands via collapsible country search', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    render(<App repository={repo} />);

    await user.click(screen.getByRole('button', { name: 'Search countries and territories' }));
    await user.type(screen.getByPlaceholderText(/Find a country/i), 'Canary');
    await user.click(screen.getByRole('button', { name: /Canary Islands/i }));
    expect(screen.getByRole('dialog', { name: 'Canary Islands' })).toBeInTheDocument();
  });
});
