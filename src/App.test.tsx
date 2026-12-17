import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';
import { getProjectedWorldMap } from './map/worldData';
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
  it('logs multi-visit trips, persists across reload, and confirms every deletion via Yes/No red modal', async () => {
    const user = userEvent.setup();
    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);

    const { container, unmount } = render(<App repository={repo} />);

    // HUD does not include panel-style quick buttons
    expect(screen.queryByRole('button', { name: 'Side Panel layout' })).not.toBeInTheDocument();

    // Click Japan (unvisited) -> opens Anchored Popover by default with pinned footer
    const japanPath = container.querySelector('path[data-country-code="JPN"]')!;
    expect(japanPath.getAttribute('data-visited')).toBe('false');

    await user.click(japanPath);

    expect(container.querySelector('.panel-popover')).not.toBeNull();
    expect(container.querySelector('.panel-popover .panel-footer')).not.toBeNull();

    const panel = screen.getByRole('dialog', { name: 'Japan' });

    // Progressive date funnel: Year -> Month -> Day
    await user.type(within(panel).getByLabelText(/Year/i), '2024');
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

    // Reload persistence — counter lives inside the opened All Trips panel
    unmount();
    const { container: reloadedContainer } = render(<App repository={repo} />);
    const reloadedJapan = reloadedContainer.querySelector('path[data-country-code="JPN"]')!;
    expect(reloadedJapan.getAttribute('data-visited')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'All Trips' }));
    const reloadedAllTrips = screen.getByRole('dialog', { name: 'All Trips' });
    expect(
      reloadedAllTrips.querySelector('.memory-count')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('1 country visited, 2 trips');
    await user.click(within(reloadedAllTrips).getByRole('button', { name: 'Close All Trips drawer' }));

    // Open Japan and test Yes/No delete confirmation modal
    await user.click(reloadedJapan);
    const japanPanel = screen.getByRole('dialog', { name: 'Japan' });

    // Click Delete -> click "No" keeps trip intact
    await user.click(within(japanPanel).getAllByRole('button', { name: 'Delete' })[0]);
    const confirmModal = reloadedContainer.querySelector('dialog.confirm-modal') as HTMLElement;
    expect(confirmModal).toBeTruthy();
    const yesBtn = within(confirmModal).getByRole('button', { name: 'Yes' });
    expect(yesBtn.className).toContain('btn-danger-confirm');
    await user.click(within(confirmModal).getByRole('button', { name: 'No' }));
    expect(within(japanPanel).getAllByRole('button', { name: 'Delete' })).toHaveLength(2);

    // Delete both trips confirming "Yes" -> unmarks Japan
    await user.click(within(japanPanel).getAllByRole('button', { name: 'Delete' })[0]);
    await user.click(
      within(reloadedContainer.querySelector('dialog.confirm-modal') as HTMLElement).getByRole(
        'button',
        { name: 'Yes' },
      ),
    );

    await user.click(within(japanPanel).getByRole('button', { name: 'Delete' }));
    await user.click(
      within(reloadedContainer.querySelector('dialog.confirm-modal') as HTMLElement).getByRole(
        'button',
        { name: 'Yes' },
      ),
    );
    expect(reloadedJapan.getAttribute('data-visited')).toBe('false');
  });

  it('adds destinations to an open trip by clicking directly on the map while "+ Add destination" is active', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    // Open France form
    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    const panel = screen.getByRole('dialog', { name: 'France' });

    // Activate "+ Add destination" and click Spain directly on the map
    await user.click(within(panel).getByRole('button', { name: '+ Add destination' }));
    await user.click(container.querySelector('path[data-country-code="ESP"]')!);

    // Should stay in France's trip form with Spain added (NOT open a separate Spain panel!)
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();
    expect(within(panel).getByText('Spain')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Save trip (2)' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Save trip (2)' }));
    expect(container.querySelector('path[data-country-code="FRA"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="ESP"]')!.getAttribute('data-visited')).toBe('true');
  });

  it('renders stopover city routes with distinct colors per route and displays routes when selecting any stopover country', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    // Log Trip 1 in China: Shanghai -> Guilin -> Guangzhou -> Shenzhen -> Hong Kong
    await user.click(container.querySelector('path[data-country-code="CHN"]')!);
    const panel = screen.getByRole('dialog', { name: 'China' });

    await user.type(within(panel).getByLabelText(/Year/i), '2024');
    await user.selectOptions(within(panel).getByLabelText(/Month/i), '4');

    const stopInput = within(panel).getByLabelText(/Add a stopover city/i);
    for (const city of ['Shanghai', 'Guilin', 'Guangzhou', 'Shenzhen', 'Hong Kong']) {
      await user.type(stopInput, city);
      await user.click(within(panel).getByRole('button', { name: new RegExp(`^${city}`, 'i') }));
    }

    // Adding Hong Kong stopover automatically adds Hong Kong to the trip's destinations
    expect(within(panel).getByRole('button', { name: 'Save trip (2)' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Save trip (2)' }));

    // Both China and Hong Kong are marked visited
    expect(container.querySelector('path[data-country-code="CHN"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="HKG"]')!.getAttribute('data-visited')).toBe('true');

    // Log Trip 2 in China: Beijing -> Xi'an
    await user.click(within(panel).getByRole('button', { name: '+ Add trip' }));
    await user.type(within(panel).getByLabelText(/Year/i), '2025');
    await user.selectOptions(within(panel).getByLabelText(/Month/i), '9');

    const stopInput2 = within(panel).getByLabelText(/Add a stopover city/i);
    await user.type(stopInput2, 'Beijing');
    await user.click(within(panel).getByRole('button', { name: /^Beijing/i }));
    await user.type(stopInput2, "Xi'an");
    await user.click(within(panel).getByRole('button', { name: /^Xi'an/i }));

    await user.click(within(panel).getByRole('button', { name: 'Save trip' }));

    // Selecting China displays both routes with DISTINCT colors and all stopover dots
    const chinaRoutes = Array.from(container.querySelectorAll('.trip-route-group'));
    expect(chinaRoutes).toHaveLength(2);
    const colors = chinaRoutes.map((el) => el.getAttribute('data-route-color'));
    expect(colors[0]).toBeTruthy();
    expect(colors[1]).toBeTruthy();
    expect(colors[0]).not.toBe(colors[1]);

    expect(container.querySelector('[data-stopover-name="Shanghai"]')).not.toBeNull();
    expect(container.querySelector('[data-stopover-name="Guilin"]')).not.toBeNull();
    expect(container.querySelector('[data-stopover-name="Hong Kong"]')).not.toBeNull();

    // Selecting Hong Kong (a territory where a stopover is located) ALSO shows Trip 1's route!
    await user.click(container.querySelector('path[data-country-code="HKG"]')!);
    const hkRoutes = Array.from(container.querySelectorAll('.trip-route-group'));
    expect(hkRoutes).toHaveLength(1);
    expect(container.querySelector('[data-stopover-name="Shanghai"]')).not.toBeNull();
    expect(container.querySelector('[data-stopover-name="Hong Kong"]')).not.toBeNull();
  });

  it('displays All Trips as a vertical timeline with large years, only months with trips, grouped by start month for overlapping trips', async () => {
    const user = userEvent.setup();
    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);

    // Seed trips across 2025 & 2024 including an overlapping Mar->Apr trip
    repo.save({
      schemaVersion: 1,
      trips: [
        {
          id: 't-mar-overlap',
          countryCodes: ['JPN'],
          startDate: { year: 2025, month: 3, day: 25 },
          endDate: { year: 2025, month: 4, day: 5 },
          notes: 'Cherry blossoms spanning March into April',
          createdAt: '2025-03-25T00:00:00Z',
          updatedAt: '2025-03-25T00:00:00Z',
        },
        {
          id: 't-oct-2025',
          countryCodes: ['PRT'],
          startDate: { year: 2025, month: 10, day: 2 },
          notes: 'Lisbon & Porto',
          createdAt: '2025-10-02T00:00:00Z',
          updatedAt: '2025-10-02T00:00:00Z',
        },
        {
          id: 't-jun-2024',
          countryCodes: ['ITA'],
          startDate: { year: 2024, month: 6 },
          notes: 'Rome',
          createdAt: '2024-06-01T00:00:00Z',
          updatedAt: '2024-06-01T00:00:00Z',
        },
      ],
      preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
    });

    render(<App repository={repo} />);

    await user.click(screen.getByRole('button', { name: /All Trips/i }));
    const drawer = screen.getByRole('dialog', { name: 'All Trips' });

    // No 'Chronological Log' eyebrow in header; counter replaces memory-count inside the panel with bold numbers
    expect(within(drawer).queryByText('Chronological Log')).not.toBeInTheDocument();
    const summaryCounter = drawer.querySelector('.memory-count.timeline-summary-counter')!;
    expect(summaryCounter.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '3 countries visited, 3 trips',
    );
    expect(
      Array.from(summaryCounter.querySelectorAll('strong')).map((el) => el.textContent),
    ).toEqual(['3', '3']);

    const yearHeadings = Array.from(drawer.querySelectorAll('.timeline-year-heading')).map(
      (el) => el.textContent,
    );
    expect(yearHeadings).toEqual(['2025', '2024']);

    // Sort segmented control sits in .timeline-stage aligned with the first year heading and stays fixed on sort toggle
    const sortGroup = drawer.querySelector('.timeline-stage > .sort-segmented.timeline-sort-aligned');
    expect(sortGroup).not.toBeNull();
    await user.click(within(drawer).getByRole('button', { name: 'Oldest' }));
    expect(
      Array.from(drawer.querySelectorAll('.timeline-year-heading')).map((el) => el.textContent),
    ).toEqual(['2024', '2025']);
    expect(drawer.querySelector('.timeline-stage > .sort-segmented.timeline-sort-aligned')).toBe(
      sortGroup,
    );

    await user.click(within(drawer).getByRole('button', { name: 'Newest' }));
    expect(
      Array.from(drawer.querySelectorAll('.timeline-year-heading')).map((el) => el.textContent),
    ).toEqual(['2025', '2024']);

    // Only months with trips appear (October & March in 2025, June in 2024 — NO April, NO empty months!)
    const monthHeadings = Array.from(drawer.querySelectorAll('.timeline-month-heading')).map(
      (el) => el.textContent,
    );
    expect(monthHeadings).toEqual(['October', 'March', 'June']);
  });

  it('supports Settings panel modes (Popover & Side Panel, without Centered Modal), header mode switch icons preserving edits, and Show Antarctica toggle', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    expect(container.querySelector('path[data-country-code="ATA"]')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });

    // Centered Modal style is removed
    expect(within(settings).queryByLabelText(/Centered Modal/i)).not.toBeInTheDocument();

    await user.click(within(settings).getByLabelText(/Show Antarctica/i));
    expect(container.querySelector('path[data-country-code="ATA"]')).not.toBeNull();
    await user.click(within(settings).getByRole('button', { name: 'Close Settings' }));

    // Open Brazil in default Anchored Popover, type a note, and dock as Side Panel via header icon
    await user.click(container.querySelector('path[data-country-code="BRA"]')!);
    expect(container.querySelector('.panel-popover')).not.toBeNull();
    await user.type(screen.getByLabelText(/Memories, notes/i), 'Rio carnival');

    await user.click(screen.getByRole('button', { name: 'Dock as side panel' }));
    expect(container.querySelector('.panel-side')).not.toBeNull();
    expect(container.querySelector('.panel-drag-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: /Move Brazil panel/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Memories, notes/i)).toHaveValue('Rio carnival');

    // Switch back to Anchored Popover via Side Panel header icon -> drag handle returns
    await user.click(screen.getByRole('button', { name: 'Switch to anchored popover' }));
    expect(container.querySelector('.panel-popover')).not.toBeNull();
    expect(container.querySelector('.panel-drag-bar')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Move Brazil panel/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Memories, notes/i)).toHaveValue('Rio carnival');
  });

  it('supports multi-country trips via Cmd/Ctrl+Click (Corsica, Sardinia, Sicily)', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    const corsica = container.querySelector('path[data-country-code="FR-20R"]')!;
    const sardinia = container.querySelector('path[data-country-code="IT-88"]')!;
    const sicily = container.querySelector('path[data-country-code="IT-82"]')!;

    fireEvent.click(corsica, { metaKey: true });
    fireEvent.click(sardinia, { metaKey: true });
    fireEvent.click(sicily, { ctrlKey: true });

    const bar = screen.getByRole('region', { name: 'Multi-country trip selection' });
    await user.click(within(bar).getByRole('button', { name: 'Log trip (3)' }));

    const panel = screen.getByRole('dialog', { name: 'Multi-Country Trip (3)' });
    await user.type(within(panel).getByLabelText(/Year/i), '2025');
    await user.click(within(panel).getByRole('button', { name: 'Save trip (3)' }));

    expect(corsica.getAttribute('data-visited')).toBe('true');
    expect(sardinia.getAttribute('data-visited')).toBe('true');
    expect(sicily.getAttribute('data-visited')).toBe('true');
  });

  it('allows dragging the country panel from its top 6-dot grip handle via pointer and arrow keys', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    await user.click(container.querySelector('path[data-country-code="FRA"]')!);

    const popover = container.querySelector('.panel-popover') as HTMLElement;
    expect(popover).not.toBeNull();

    const handle = screen.getByRole('button', { name: /Move France panel/i });
    expect(handle).toBeInTheDocument();

    // Drag via pointer events (MouseEvent carries button/clientX/clientY cleanly in jsdom)
    fireEvent(
      handle,
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }),
    );
    fireEvent(
      window,
      new MouseEvent('pointermove', { bubbles: true, clientX: 220, clientY: 180 }),
    );
    expect(popover.className).toContain('is-dragging');
    expect(popover.className).toContain('is-dragged');
    const movedLeft = parseInt(popover.style.left, 10);
    const movedTop = parseInt(popover.style.top, 10);
    expect(movedLeft).toBeGreaterThan(0);
    expect(movedTop).toBeGreaterThan(0);

    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 220, clientY: 180 }));
    expect(popover.className).not.toContain('is-dragging');

    // Keyboard movement via arrow keys on the focused grip handle
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(parseInt(popover.style.left, 10)).toBe(movedLeft + 20);

    // Dragging upward into the header area stops at the side panels' top offset (72px)
    fireEvent(
      handle,
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 200 }),
    );
    fireEvent(
      window,
      new MouseEvent('pointermove', { bubbles: true, clientX: 200, clientY: 10 }),
    );
    expect(parseInt(popover.style.top, 10)).toBe(72);
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 200, clientY: 10 }));

    // Keyboard ArrowUp also cannot move the popover above the 72px header boundary
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(parseInt(popover.style.top, 10)).toBe(72);
  });

  it('loads curated sample showcase trips from Settings (with multi-country trips, routes, and varied date formats)', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });

    await user.click(within(settings).getByRole('button', { name: 'Load sample trips' }));

    // Highlights visited countries including multi-country & split territories
    expect(container.querySelector('path[data-country-code="CHN"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="HKG"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="FR-20R"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="EC-W"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="ISL"]')!.getAttribute('data-visited')).toBe('true');

    // Selecting China shows 2 distinct colored stopover routes
    await user.click(container.querySelector('path[data-country-code="CHN"]')!);
    const chinaRoutes = Array.from(container.querySelectorAll('.trip-route-group'));
    expect(chinaRoutes).toHaveLength(2);
    expect(chinaRoutes[0].getAttribute('data-route-color')).not.toBe(
      chinaRoutes[1].getAttribute('data-route-color'),
    );

    // All Trips vertical timeline shows multiple years + Date not set section
    await user.click(screen.getByRole('button', { name: 'All Trips' }));
    const drawer = screen.getByRole('dialog', { name: 'All Trips' });
    expect(within(drawer).getByText('2026')).toBeInTheDocument();
    expect(within(drawer).getByText('2025')).toBeInTheDocument();
    expect(within(drawer).getByRole('heading', { name: 'Date not set' })).toBeInTheDocument();
  });

  it('collapses and expands the Anchored Popover, preserves collapsed state while switching countries, and resets to expanded on close or mode switch', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    const popover = container.querySelector('.panel-popover') as HTMLElement;
    const notesInput = within(popover).getByLabelText(/Memories, notes/i);
    await user.type(notesInput, 'Paris cafes');

    const collapseBtn = within(popover).getByRole('button', { name: 'Collapse France panel' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    await user.click(collapseBtn);

    expect(popover.getAttribute('data-collapsed')).toBe('true');
    expect(popover.querySelector('.trip-form-shell')).toHaveAttribute('hidden');

    // Expanding France restores form state
    const expandBtn = within(popover).getByRole('button', { name: 'Expand France panel' });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    await user.click(expandBtn);

    expect(popover.getAttribute('data-collapsed')).toBe('false');
    expect(within(popover).getByLabelText(/Memories, notes/i)).toHaveValue('Paris cafes');

    // Collapse France, then switch directly to Italy while open -> Italy stays collapsed
    await user.click(within(popover).getByRole('button', { name: 'Collapse France panel' }));
    await user.click(container.querySelector('path[data-country-code="ITA"]')!);
    const italyPopover = container.querySelector('.panel-popover') as HTMLElement;
    expect(italyPopover.getAttribute('data-collapsed')).toBe('true');

    // Switching from collapsed Popover to Side Panel and back to Popover opens Popover expanded
    await user.click(within(italyPopover).getByRole('button', { name: 'Dock as side panel' }));
    expect(container.querySelector('.panel-side')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Switch to anchored popover' }));
    expect(container.querySelector('.panel-popover')?.getAttribute('data-collapsed')).toBe('false');

    // Collapse Italy, deliberately close it, then open Spain -> Spain opens expanded
    await user.click(screen.getByRole('button', { name: 'Collapse Italy panel' }));
    expect(container.querySelector('.panel-popover')?.getAttribute('data-collapsed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Close Italy panel' }));
    await user.click(container.querySelector('path[data-country-code="ESP"]')!);
    expect(container.querySelector('.panel-popover')?.getAttribute('data-collapsed')).toBe('false');
  });

  it('closes Anchored Popover on single ocean click (guarding dirty edits), switches on another country click, and stays open on pan/zoom', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);
    const svg = container.querySelector('svg.map-svg')!;
    const sphere = container.querySelector('path.map-sphere')!;

    // Open popover for France
    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();

    // Clicking zoom button (HUD) keeps popover open
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();

    // Dragging (panning > 5px) over ocean keeps popover open
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 50 }));
    fireEvent(sphere, new MouseEvent('click', { bubbles: true, clientX: 120, clientY: 90 }));
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();

    // Clicking another country switches popover to Spain
    await user.click(container.querySelector('path[data-country-code="ESP"]')!);
    expect(screen.getByRole('dialog', { name: 'Spain' })).toBeInTheDocument();

    // Single click on empty ocean closes clean popover
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 50 }));
    fireEvent(sphere, new MouseEvent('click', { bubbles: true, clientX: 51, clientY: 50 }));
    expect(screen.queryByRole('dialog', { name: 'Spain' })).not.toBeInTheDocument();

    // Re-open, type unsaved notes, single click ocean -> shows Unsaved changes guard instead of closing
    await user.click(container.querySelector('path[data-country-code="ESP"]')!);
    const spainPanel = screen.getByRole('dialog', { name: 'Spain' });
    await user.type(within(spainPanel).getByLabelText(/Memories, notes/i), 'Unsaved draft');

    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 50 }));
    fireEvent(sphere, new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 50 }));
    expect(screen.getByRole('dialog', { name: 'Spain' })).toBeInTheDocument();
    expect(within(spainPanel).getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('exports and imports trips as JSON from Settings (with validation and overwrite confirmation)', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });

    // Export disabled when 0 trips
    expect(within(settings).getByRole('button', { name: 'Export JSON' })).toBeDisabled();

    // Import invalid JSON shows error alert
    const fileInput = within(settings).getByLabelText('Import trips JSON file') as HTMLInputElement;
    const badFile = new File(['{not json'], 'bad.json', { type: 'application/json' });
    await user.upload(fileInput, badFile);
    expect(await within(settings).findByRole('alert')).toHaveTextContent(/not valid JSON/i);

    // Import valid JSON populates map & enables Export JSON
    const payload = JSON.stringify({
      schemaVersion: 1,
      trips: [
        {
          id: 'imp-1',
          countryCodes: ['JPN', 'KOR'],
          startDate: { year: 2024, month: 5 },
          notes: 'Tokyo & Seoul',
          createdAt: '2024-05-01T00:00:00Z',
          updatedAt: '2024-05-01T00:00:00Z',
        },
      ],
    });
    const goodFile = new File([payload], 'trips.json', { type: 'application/json' });
    await user.upload(fileInput, goodFile);

    expect(await within(settings).findByRole('status')).toHaveTextContent(/Imported 1 trip/i);
    expect(container.querySelector('path[data-country-code="JPN"]')!.getAttribute('data-visited')).toBe('true');
    expect(container.querySelector('path[data-country-code="KOR"]')!.getAttribute('data-visited')).toBe('true');
    expect(within(settings).getByRole('button', { name: 'Export JSON' })).toBeEnabled();
  });

  it('toggles between Flat 2D Map and 3D Globe in Settings and persists across reload', async () => {
    const user = userEvent.setup();
    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);

    const { container, unmount } = render(<App repository={repo} />);

    // Defaults to flat 2D map (Antarctica off by default; checkbox enabled under Flat 2D)
    expect(container.querySelector('.map-stage')?.getAttribute('data-projection')).toBe('flat');
    expect(container.querySelector('.map-globe-sphere')).toBeNull();
    expect(container.querySelector('path[data-country-code="ATA"]')).toBeNull();

    // Switch to 3D Globe in Settings -> Show Antarctica checkbox disables & Antarctica is always included on the globe
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });
    const antarcticaCheckbox = within(settings).getByLabelText(/Show Antarctica/i);
    expect(antarcticaCheckbox).toBeEnabled();
    expect(antarcticaCheckbox).not.toBeChecked();

    await user.click(within(settings).getByLabelText(/3D Globe/i));

    expect(container.querySelector('.map-stage')?.getAttribute('data-projection')).toBe('globe');
    expect(container.querySelector('.map-globe-sphere')).not.toBeNull();
    expect(container.querySelector('.map-graticule')).not.toBeNull();
    expect(antarcticaCheckbox).toBeDisabled();

    // Antarctica is searchable in 3D Globe mode even while 2D Show Antarctica is unchecked
    await user.click(screen.getByRole('button', { name: 'Close Settings' }));
    await user.click(screen.getByRole('button', { name: 'Search countries and territories' }));
    await user.type(screen.getByRole('searchbox', { name: /Search countries/i }), 'Antarctica');
    const searchList = screen.getByRole('list', { name: 'Matching countries' });
    expect(within(searchList).getByRole('button', { name: /Antarctica/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Countries on the front hemisphere (e.g., France) remain clickable on the 3D globe
    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();

    // Persists 3D Globe preference across reload
    unmount();
    const { container: reloadedContainer } = render(<App repository={repo} />);
    expect(reloadedContainer.querySelector('.map-stage')?.getAttribute('data-projection')).toBe('globe');
    expect(reloadedContainer.querySelector('.map-globe-sphere')).not.toBeNull();
  });

  it('centers a country when double-clicked on the map', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const { container } = render(<App repository={repo} />);
    const mainGroup = container.querySelector('svg.map-svg > g')!;
    const initialTransform = mainGroup.getAttribute('transform');

    const japanPath = container.querySelector('path[data-country-code="JPN"]')!;
    await user.dblClick(japanPath);

    // Wait briefly for rAF animation to complete or advance
    await new Promise((r) => setTimeout(r, 40));
    expect(mainGroup.getAttribute('transform')).not.toBe(initialTransform);
  });

  it('keeps the Side Panel open when zooming or panning the map', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    repo.save({
      schemaVersion: 1,
      trips: [],
      preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
    });

    const { container } = render(<App repository={repo} />);

    // Open France in Side Panel
    await user.click(container.querySelector('path[data-country-code="FRA"]')!);
    expect(container.querySelector('.panel-side')).not.toBeNull();
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();

    // Wheel-zoom on the flat map -> Side Panel stays open
    const svg = container.querySelector('svg.map-svg')!;
    fireEvent.wheel(svg, { deltaY: -120 });
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();

    // Switch to 3D Globe, wheel-zoom and drag-spin -> Side Panel stays open
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Settings' })).getByLabelText(/3D Globe/i));
    await user.click(screen.getByRole('button', { name: 'Close Settings' }));

    fireEvent.wheel(svg, { deltaY: -120 });
    svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 300, clientY: 300 }));
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 340, clientY: 310 }));
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 340, clientY: 310 }));

    expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();
  });

  it('smoothly zooms onto an unvisited country, shifts center for Side Panel, and zooms out to fit cross-country stopover itineraries', async () => {
    const user = userEvent.setup();
    const parseScale = (transformAttr: string | null): number => {
      const m = transformAttr?.match(/scale\(([^)]+)\)/);
      return m ? Number(m[1]) : 1;
    };
    const parseTranslateX = (transformAttr: string | null): number => {
      const m = transformAttr?.match(/translate\(([^,]+),/);
      return m ? Number(m[1]) : 0;
    };

    // 1. Unvisited France in Popover mode -> zooms in significantly
    const repoPopover = createLocalStorageRepository(createMemoryStorage());
    const { container: c1, unmount: u1 } = render(<App repository={repoPopover} />);
    await user.click(c1.querySelector('path[data-country-code="FRA"]')!);
    await new Promise((r) => setTimeout(r, 980));
    const popoverTransform = c1.querySelector('svg.map-svg > g')!.getAttribute('transform');
    const unvisitedScale = parseScale(popoverTransform);
    const popoverTx = parseTranslateX(popoverTransform);
    expect(unvisitedScale).toBeGreaterThan(2.5);
    u1();

    // 2. Unvisited France in Side Panel mode -> actual rendered center X shifts left into available view
    const repoSide = createLocalStorageRepository(createMemoryStorage());
    repoSide.save({
      schemaVersion: 1,
      trips: [],
      preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
    });
    const { container: c2, unmount: u2 } = render(<App repository={repoSide} />);
    await user.click(c2.querySelector('path[data-country-code="FRA"]')!);
    await new Promise((r) => setTimeout(r, 980));
    const sideTransform = c2.querySelector('svg.map-svg > g')!.getAttribute('transform');
    const sideScale = parseScale(sideTransform);
    const sideTx = parseTranslateX(sideTransform);
    const fra = getProjectedWorldMap(false).byCode.get('FRA')!;
    const fraCenterX = (fra.bounds[0][0] + fra.bounds[1][0]) / 2;
    const renderedCenterPopover = fraCenterX * unvisitedScale + popoverTx;
    const renderedCenterSide = fraCenterX * sideScale + sideTx;
    expect(renderedCenterSide).toBeLessThan(renderedCenterPopover - 100);

    // Opening All Trips on the left while Side Panel is open on the right smoothly glides
    // France back toward the middle gap between both panels
    await user.click(screen.getByRole('button', { name: 'All Trips' }));
    await new Promise((r) => setTimeout(r, 760));
    const both2dTransform = c2.querySelector('svg.map-svg > g')!.getAttribute('transform');
    const renderedCenterBoth2d =
      fraCenterX * parseScale(both2dTransform) + parseTranslateX(both2dTransform);
    expect(renderedCenterBoth2d).toBeGreaterThan(renderedCenterSide + 120);
    u2();

    // 3. Visited France with same-country stopovers only (Paris -> Lyon) -> frames whole France, not just the two cities
    const repoDomestic = createLocalStorageRepository(createMemoryStorage());
    repoDomestic.save({
      schemaVersion: 1,
      trips: [
        {
          id: 'france-domestic',
          countryCodes: ['FRA'],
          notes: 'Paris to Lyon',
          stopovers: [
            { id: 'd1', name: 'Paris', countryCode: 'FRA', lon: 2.3522, lat: 48.8566 },
            { id: 'd2', name: 'Lyon', countryCode: 'FRA', lon: 4.8357, lat: 45.764 },
          ],
          createdAt: '2025-01-01T00:00:00Z',
          updatedAt: '2025-01-01T00:00:00Z',
        },
      ],
      preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
    });
    const { container: cDomestic, unmount: uDomestic } = render(<App repository={repoDomestic} />);
    await user.click(cDomestic.querySelector('path[data-country-code="FRA"]')!);
    await new Promise((r) => setTimeout(r, 980));
    const domesticScale = parseScale(
      cDomestic.querySelector('svg.map-svg > g')!.getAttribute('transform'),
    );
    expect(domesticScale).toBeCloseTo(unvisitedScale, 1);
    uDomestic();

    // 4. Visited France with cross-country border stopovers (Strasbourg FRA -> Stuttgart DEU)
    // frames all of France + Germany (not just the tight 120km hop between the two cities)
    const repoItinerary = createLocalStorageRepository(createMemoryStorage());
    repoItinerary.save({
      schemaVersion: 1,
      trips: [
        {
          id: 'fra-deu-trip',
          countryCodes: ['FRA', 'DEU'],
          notes: 'Rhine border hop',
          stopovers: [
            { id: 's1', name: 'Strasbourg', countryCode: 'FRA', lon: 7.7521, lat: 48.5734 },
            { id: 's2', name: 'Stuttgart', countryCode: 'DEU', lon: 9.1829, lat: 48.7758 },
          ],
          createdAt: '2025-01-01T00:00:00Z',
          updatedAt: '2025-01-01T00:00:00Z',
        },
      ],
      preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
    });
    const { container: c3 } = render(<App repository={repoItinerary} />);
    await user.click(c3.querySelector('path[data-country-code="FRA"]')!);
    await new Promise((r) => setTimeout(r, 980));
    const itineraryScale = parseScale(c3.querySelector('svg.map-svg > g')!.getAttribute('transform'));
    // Because both full countries (FRA + DEU) are framed, scale is wider (smaller) than France alone
    expect(itineraryScale).toBeLessThan(unvisitedScale);
  }, 15000);

  it('shifts the 3D globe left beside the Side Panel on desktop and upward on narrow mobile screens', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    const parseTranslate = (attr: string | null): [number, number] => {
      const m = attr?.match(/translate\(([^,]+),\s*([^)]+)\)/);
      return m ? [Number(m[1]), Number(m[2])] : [0, 0];
    };
    const parseScale = (attr: string | null): number => {
      const m = attr?.match(/scale\(([^)]+)\)/);
      return m ? Number(m[1]) : 1;
    };

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'globe' },
      });

      const { container } = render(<App repository={repo} />);
      const group = container.querySelector('svg.map-svg > g')!;

      // Open France in Side Panel on desktop -> globe shifts left (offsetX < 0, offsetY === 0)
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      await new Promise((r) => setTimeout(r, 980));

      const desktopAttr = group.getAttribute('transform');
      const [dtx, dty] = parseTranslate(desktopAttr);
      const dk = parseScale(desktopAttr);
      const map = getProjectedWorldMap(false);
      const desktopOffsetX = dtx - (map.width / 2) * (1 - dk);
      const desktopOffsetY = dty - (map.height / 2) * (1 - dk);
      expect(desktopOffsetX).toBeLessThan(-100);
      expect(Math.abs(desktopOffsetY)).toBeLessThan(1);

      // Open All Trips on the left too -> globe glides to center in the space between both panels
      await user.click(screen.getByRole('button', { name: /All Trips/i }));
      await new Promise((r) => setTimeout(r, 760));

      const bothAttr = group.getAttribute('transform');
      const [btx, bty] = parseTranslate(bothAttr);
      const bk = parseScale(bothAttr);
      const bothOffsetX = btx - (map.width / 2) * (1 - bk);
      const bothOffsetY = bty - (map.height / 2) * (1 - bk);
      expect(Math.abs(bothOffsetX)).toBeLessThan(25);
      expect(Math.abs(bothOffsetY)).toBeLessThan(1);

      // Close Side Panel (only All Trips remains on the left) -> globe glides right
      const franceDialog = screen.getByRole('dialog', { name: 'France' });
      await user.click(within(franceDialog).getByRole('button', { name: /Close/i }));
      await new Promise((r) => setTimeout(r, 760));

      const leftOnlyAttr = group.getAttribute('transform');
      const [ltx] = parseTranslate(leftOnlyAttr);
      const lk = parseScale(leftOnlyAttr);
      const leftOnlyOffsetX = ltx - (map.width / 2) * (1 - lk);
      expect(leftOnlyOffsetX).toBeGreaterThan(100);

      // Re-open France and resize to narrow mobile screen -> globe shifts upward (offsetX === 0, offsetY < 0)
      await user.click(screen.getByRole('button', { name: 'All Trips' }));
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      await new Promise((r) => setTimeout(r, 980));
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
      fireEvent(window, new Event('resize'));
      await new Promise((r) => setTimeout(r, 760));

      const mobileAttr = group.getAttribute('transform');
      const [mtx, mty] = parseTranslate(mobileAttr);
      const mk = parseScale(mobileAttr);
      const mobileOffsetX = mtx - (map.width / 2) * (1 - mk);
      const mobileOffsetY = mty - (map.height / 2) * (1 - mk);
      expect(Math.abs(mobileOffsetX)).toBeLessThan(1);
      expect(mobileOffsetY).toBeLessThan(-100);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  }, 15000);

  it('enforces collapsible Side Panel on small widths (disabling Anchored Popover) and glides the map dynamically on collapse/expand', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    const parseTranslateY = (attr: string | null): number => {
      const m = attr?.match(/translate\([^,]+,\s*([^)]+)\)/);
      return m ? Number(m[1]) : 0;
    };

    try {
      // Desktop: Side Panel does NOT show a Collapse chevron
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
      const desktopRepo = createLocalStorageRepository(createMemoryStorage());
      desktopRepo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
      });
      const { container: desktopContainer, unmount: unmountDesktop } = render(
        <App repository={desktopRepo} />,
      );
      await user.click(desktopContainer.querySelector('path[data-country-code="FRA"]')!);
      const desktopPanel = screen.getByRole('dialog', { name: 'France' });
      expect(
        within(desktopPanel).queryByRole('button', { name: 'Collapse France panel' }),
      ).not.toBeInTheDocument();
      unmountDesktop();

      // Mobile (< 640px): even with saved preference 'popover', renders Side Panel with Collapse icon
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
      const mobileRepo = createLocalStorageRepository(createMemoryStorage());
      mobileRepo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
      });
      const { container: mobileContainer } = render(<App repository={mobileRepo} />);

      // Settings hides Anchored Popover radio on small width
      await user.click(screen.getByRole('button', { name: 'Settings' }));
      const settings = screen.getByRole('dialog', { name: 'Settings' });
      expect(within(settings).queryByLabelText(/Anchored Popover/i)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Settings' }));

      // Click France -> opens as .panel-side (not .panel-popover), no mode-switch icon, HAS Collapse chevron
      await user.click(mobileContainer.querySelector('path[data-country-code="FRA"]')!);
      await new Promise((r) => setTimeout(r, 980));

      expect(mobileContainer.querySelector('.panel-side')).not.toBeNull();
      expect(mobileContainer.querySelector('.panel-popover')).toBeNull();

      const mobilePanel = screen.getByRole('dialog', { name: 'France' });
      expect(
        within(mobilePanel).queryByRole('button', { name: /Switch to anchored popover/i }),
      ).not.toBeInTheDocument();

      // Type a note, measure expanded Y & tight mobile 2D zoom (> desktop 18x cap), collapse panel -> header remains & 2D map glides down into freed space
      await user.type(within(mobilePanel).getByLabelText(/Memories, notes/i), 'Nice coast');
      const group = mobileContainer.querySelector('svg.map-svg > g')!;
      const expandedTransform = group.getAttribute('transform');
      const expandedTy = parseTranslateY(expandedTransform);
      const mobileFlatK = Number(expandedTransform?.match(/scale\(([^)]+)\)/)?.[1] ?? 1);
      expect(mobileFlatK).toBeGreaterThan(20);

      await user.click(within(mobilePanel).getByRole('button', { name: 'Collapse France panel' }));
      expect(mobilePanel.getAttribute('data-collapsed')).toBe('true');
      expect(mobilePanel.querySelector('.panel-collapse-region')).toHaveClass('is-collapsed');
      expect(within(mobilePanel).getByLabelText(/Memories, notes/i)).not.toBeVisible();

      await new Promise((r) => setTimeout(r, 760));
      const collapsedTy = parseTranslateY(group.getAttribute('transform'));
      expect(collapsedTy).toBeGreaterThan(expandedTy + 100);

      // Expand again -> form state preserved, collapse region uncollapses, & map glides back up above the expanded panel
      await user.click(within(mobilePanel).getByRole('button', { name: 'Expand France panel' }));
      expect(within(mobilePanel).getByLabelText(/Memories, notes/i)).toHaveValue('Nice coast');
      await waitFor(() => {
        expect(mobilePanel.querySelector('.panel-collapse-region')).not.toHaveClass('is-collapsed');
      });
      await new Promise((r) => setTimeout(r, 760));
      const reExpandedTy = parseTranslateY(group.getAttribute('transform'));
      expect(reExpandedTy).toBeLessThan(collapsedTy - 100);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });

  it('supports two-finger pinch-to-zoom on the 3D globe', async () => {
    const repo = createLocalStorageRepository(createMemoryStorage());
    repo.save({
      schemaVersion: 1,
      trips: [],
      preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'globe' },
    });

    const { container } = render(<App repository={repo} />);
    const svg = container.querySelector('svg.map-svg')!;
    const group = container.querySelector('svg.map-svg > g')!;

    const parseScale = (attr: string | null): number => {
      const m = attr?.match(/scale\(([^)]+)\)/);
      return m ? Number(m[1]) : 1;
    };
    const makeTouchPointer = (type: string, pointerId: number, clientX: number, clientY: number) => {
      const evt = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
      Object.defineProperty(evt, 'pointerId', { value: pointerId });
      Object.defineProperty(evt, 'pointerType', { value: 'touch' });
      return evt;
    };

    const initialScale = parseScale(group.getAttribute('transform'));

    // Two fingers start 100px apart, then spread to 200px apart -> scale doubles (~2x)
    svg.dispatchEvent(makeTouchPointer('pointerdown', 1, 200, 300));
    svg.dispatchEvent(makeTouchPointer('pointerdown', 2, 300, 300));
    window.dispatchEvent(makeTouchPointer('pointermove', 1, 150, 300));
    window.dispatchEvent(makeTouchPointer('pointermove', 2, 350, 300));

    let zoomedInScale = initialScale;
    await waitFor(() => {
      zoomedInScale = parseScale(group.getAttribute('transform'));
      expect(zoomedInScale).toBeGreaterThan(initialScale * 1.7);
    });

    // Pinch fingers closer together (50px apart) -> zooms out cleanly
    window.dispatchEvent(makeTouchPointer('pointermove', 1, 225, 300));
    window.dispatchEvent(makeTouchPointer('pointermove', 2, 275, 300));
    await waitFor(() => {
      const zoomedOutScale = parseScale(group.getAttribute('transform'));
      expect(zoomedOutScale).toBeLessThan(zoomedInScale);
    });

    // Lift both fingers cleanly
    window.dispatchEvent(makeTouchPointer('pointerup', 1, 225, 300));
    window.dispatchEvent(makeTouchPointer('pointerup', 2, 275, 300));
  });

  it('frames mainland Russia and places its popover without counting the far top-left antimeridian sliver', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());

    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

    try {
      const { container } = render(<App repository={repo} />);
      const group = container.querySelector('svg.map-svg > g')!;
      const parseTransform = (attr: string | null) => {
        const tm = attr?.match(/translate\(([^,]+),\s*([^)]+)\)/);
        const sm = attr?.match(/scale\(([^)]+)\)/);
        return {
          tx: tm ? Number(tm[1]) : 0,
          ty: tm ? Number(tm[2]) : 0,
          k: sm ? Number(sm[1]) : 1,
        };
      };

      const rusPath = container.querySelector('path[data-country-code="RUS"]')!;
      await user.click(rusPath);
      await new Promise((r) => setTimeout(r, 980));

      const afterClick = parseTransform(group.getAttribute('transform'));
      const map = getProjectedWorldMap(false);
      const rus = map.byCode.get('RUS')!;
      const rusMainlandCenterX = (rus.primaryBounds[0][0] + rus.primaryBounds[1][0]) / 2;

      // Zoomed onto mainland Russia (~2x) instead of stretched across the whole world (~0.9x)
      expect(afterClick.k).toBeGreaterThan(1.6);
      // Mainland Russia's horizontal center lands near the horizontal center of the 1200px viewBox
      const projectedCenterX = rusMainlandCenterX * afterClick.k + afterClick.tx;
      expect(Math.abs(projectedCenterX - map.width / 2)).toBeLessThan(35);

      // Anchored Popover opens cleanly positioned without overlapping the full-width top strip
      const popover = screen.getByRole('dialog', { name: 'Russia' });
      expect(popover).toBeInTheDocument();
      const placement = popover.getAttribute('data-placement');
      expect(['bottom', 'left', 'right', 'top']).toContain(placement);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });

  it('dynamically adapts 3D globe zoom level on small-width devices when collapsing and expanding the side panel', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

    const parseScale = (attr: string | null): number => {
      const m = attr?.match(/scale\(([^)]+)\)/);
      return m ? Number(m[1]) : 1;
    };

    try {
      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'globe' },
      });

      const { container } = render(<App repository={repo} />);
      const group = container.querySelector('svg.map-svg > g')!;

      // Select France -> opens expanded mobile bottom-sheet Side Panel & settles focus zoom
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      await new Promise((r) => setTimeout(r, 980));

      const panel = screen.getByRole('dialog', { name: 'France' });
      const expandedScale = parseScale(group.getAttribute('transform'));
      // On small-width screens, 3D globe zooms much tighter onto France (scale factor > 6x vs old ~1.5x)
      expect(expandedScale).toBeGreaterThan(6);

      // Collapse panel -> globe smoothly zooms in to fill the newly available height
      await user.click(within(panel).getByRole('button', { name: 'Collapse France panel' }));
      await new Promise((r) => setTimeout(r, 760));
      const collapsedScale = parseScale(group.getAttribute('transform'));
      expect(collapsedScale).toBeGreaterThan(expandedScale * 1.65);

      // Expand panel again -> globe smoothly zooms back out to fit above the expanded panel
      await user.click(within(panel).getByRole('button', { name: 'Expand France panel' }));
      await new Promise((r) => setTimeout(r, 760));
      const reExpandedScale = parseScale(group.getAttribute('transform'));
      expect(reExpandedScale).toBeCloseTo(expandedScale, 1);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  }, 15000);

  it('places All Trips in the top-left HUD pill, docks Settings on the right, and applies upmost search & settings stacking classes', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

    try {
      const repo = createLocalStorageRepository(createMemoryStorage());
      const { container } = render(<App repository={repo} />);

      // Top-left HUD pill shows brand + divider + All Trips trigger (no top-bar counter)
      const topLeftHud = container.querySelector('.hud-top-left') as HTMLElement;
      expect(topLeftHud).not.toBeNull();
      expect(within(topLeftHud).getByText('Atlas')).toBeInTheDocument();
      expect(topLeftHud.querySelector('.hud-divider')).not.toBeNull();
      expect(within(topLeftHud).getByRole('button', { name: 'All Trips' })).toBeInTheDocument();
      expect(container.querySelector('.hud-counter')).toBeNull();

      // Top-right HUD no longer contains All Trips
      const topRightHud = container.querySelector('.hud-top-right') as HTMLElement;
      expect(within(topRightHud).queryByRole('button', { name: 'All Trips' })).not.toBeInTheDocument();

      // Settings drawer opens on the right (.drawer-right) and carries .drawer-settings so it stacks above trip panels
      await user.click(screen.getByRole('button', { name: 'Settings' }));
      const settingsDialog = screen.getByRole('dialog', { name: 'Settings' });
      expect(settingsDialog).toHaveClass('drawer-right');
      expect(settingsDialog).toHaveClass('drawer-settings');
      await user.click(screen.getByRole('button', { name: 'Close Settings' }));

      // Small-width exclusivity & collapse lifecycle:
      // - Collapse France -> opening/closing Settings preserves collapsed state
      // - Switching to Germany while France is collapsed keeps Germany collapsed
      // - Opening All Trips closes Country Panel, so opening Italy afterwards starts expanded
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      const franceMobilePanel = screen.getByRole('dialog', { name: 'France' });
      expect(franceMobilePanel.getAttribute('data-collapsed')).toBe('false');
      await user.click(within(franceMobilePanel).getByRole('button', { name: 'Collapse France panel' }));
      expect(franceMobilePanel.getAttribute('data-collapsed')).toBe('true');

      await user.click(screen.getByRole('button', { name: 'Settings' }));
      expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'France' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'France' }).getAttribute('data-collapsed')).toBe('true');

      await user.click(container.querySelector('path[data-country-code="DEU"]')!);
      expect(screen.getByRole('dialog', { name: 'Germany' }).getAttribute('data-collapsed')).toBe('true');

      await user.click(screen.getByRole('button', { name: 'All Trips' }));
      expect(screen.getByRole('dialog', { name: 'All Trips' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Germany' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Settings' }));
      expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'All Trips' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'All Trips' })).toBeInTheDocument();

      await user.click(container.querySelector('path[data-country-code="ITA"]')!);
      const italyMobilePanel = screen.getByRole('dialog', { name: 'Italy' });
      expect(italyMobilePanel.getAttribute('data-collapsed')).toBe('false');
      expect(screen.queryByRole('dialog', { name: 'All Trips' })).not.toBeInTheDocument();
      await user.click(within(italyMobilePanel).getByRole('button', { name: /Close/i }));

      // Multi-select bar on small screens relies on responsive CSS full-width-to-HUD rules (no inline left/maxWidth override)
      fireEvent.click(container.querySelector('path[data-country-code="ESP"]')!, { metaKey: true });
      const mobileMultiBar = screen.getByRole('region', { name: 'Multi-country trip selection' });
      expect(mobileMultiBar.style.left).toBe('');
      expect(mobileMultiBar.style.maxWidth).toBe('');
      await user.click(within(mobileMultiBar).getByRole('button', { name: 'Clear' }));

      // Expanding search marks both .search-shell (.is-open) and .hud-top-right (.is-search-open) for upmost z-index & mobile centering
      await user.click(screen.getByRole('button', { name: 'Search countries and territories' }));
      expect(container.querySelector('.search-shell')).toHaveClass('is-open');
      expect(container.querySelector('.hud-top-right')).toHaveClass('is-search-open');

      await user.keyboard('{Escape}');
      expect(container.querySelector('.search-shell')).not.toHaveClass('is-open');
      expect(container.querySelector('.hud-top-right')).not.toHaveClass('is-search-open');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });

  it('adapts the bottom-right zoom HUD to the viewable map as desktop and mobile panels open, collapse, drag, and close', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    try {
      // 1. Desktop (1280x800): Side Panel shifts zoom HUD left; closing/switching restores it
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

      const desktopRepo = createLocalStorageRepository(createMemoryStorage());
      desktopRepo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
      });

      const { container: desktopContainer, unmount: unmountDesktop } = render(
        <App repository={desktopRepo} />,
      );
      const desktopHud = desktopContainer.querySelector('.hud-bottom-right') as HTMLElement;
      expect(desktopHud).not.toHaveClass('is-adapted');

      // Open France in Side Panel -> HUD adapts to sit left of the 410px right panel (410 + 20 + 20 = 450px)
      await user.click(desktopContainer.querySelector('path[data-country-code="FRA"]')!);
      expect(desktopHud).toHaveClass('is-adapted');
      expect(desktopHud.style.getPropertyValue('--hud-target-end')).toBe('450px');
      expect(desktopHud.style.getPropertyValue('--hud-target-bottom')).toBe('20px');

      // Opening All Trips drawer on the left keeps HUD anchored cleanly to the right edge of the middle viewable strip
      await user.click(screen.getByRole('button', { name: 'All Trips' }));
      expect(desktopHud).toHaveClass('is-adapted');
      expect(desktopHud.style.getPropertyValue('--hud-target-end')).toBe('450px');

      // Opening Settings on the right shifts BOTH the right Side Panel left beside Settings (406px) AND the zoom HUD left of the shifted Side Panel (856px)
      await user.click(screen.getByRole('button', { name: 'Settings' }));
      const franceDialog = screen.getByRole('dialog', { name: 'France' });
      expect(franceDialog).toHaveClass('is-shifted');
      expect(franceDialog.style.getPropertyValue('--panel-shift-x')).toBe('406px');
      expect(desktopHud).toHaveClass('is-adapted');
      expect(desktopHud.style.getPropertyValue('--hud-target-end')).toBe('856px');

      // Closing France Side Panel while Settings stays open on the right -> plays right slide-out animation (.is-closing)
      // while immediately freeing HUD to sit left of Settings (390 + 20 + 20 = 430px)
      await user.click(within(franceDialog).getByRole('button', { name: /Close/i }));
      expect(screen.queryByRole('dialog', { name: 'France' })).not.toBeInTheDocument();
      const closingSidePanel = desktopContainer.querySelector('.panel-side.is-closing') as HTMLElement;
      expect(closingSidePanel).not.toBeNull();
      expect(closingSidePanel).toHaveAttribute('aria-hidden', 'true');
      fireEvent.animationEnd(closingSidePanel);
      expect(desktopContainer.querySelector('.panel-side.is-closing')).toBeNull();
      expect(desktopHud).toHaveClass('is-adapted');
      expect(desktopHud.style.getPropertyValue('--hud-target-end')).toBe('430px');

      // Closing Settings restores HUD to default bottom-right
      await user.click(screen.getByRole('button', { name: 'Close Settings' }));
      expect(desktopHud).not.toHaveClass('is-adapted');

      // Switch to Anchored Popover, open France, drag popover over the bottom-right corner -> HUD dodges it
      await user.click(desktopContainer.querySelector('path[data-country-code="FRA"]')!);
      await user.click(screen.getByRole('button', { name: 'Switch to anchored popover' }));

      const handle = screen.getByRole('button', { name: /Move France panel/i });
      fireEvent(
        handle,
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0 }),
      );
      fireEvent(
        window,
        new MouseEvent('pointermove', { bubbles: true, clientX: 880, clientY: 360 }),
      );
      fireEvent(
        window,
        new MouseEvent('pointerup', { bubbles: true, clientX: 880, clientY: 360 }),
      );
      expect(desktopHud).toHaveClass('is-adapted');
      expect(parseInt(desktopHud.style.getPropertyValue('--hud-target-end'), 10)).toBeGreaterThan(
        350,
      );

      // Drag popover away to the top-left -> HUD returns to default bottom-right
      fireEvent(
        handle,
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0 }),
      );
      fireEvent(
        window,
        new MouseEvent('pointermove', { bubbles: true, clientX: 40, clientY: 90 }),
      );
      fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 40, clientY: 90 }));
      expect(desktopHud).not.toHaveClass('is-adapted');

      unmountDesktop();

      // 2. Mobile (390x844): HUD floats at default bottom-right when closed, above bottom-sheet when open, and glides down on collapse
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

      const mobileRepo = createLocalStorageRepository(createMemoryStorage());
      const { container: mobileContainer } = render(<App repository={mobileRepo} />);
      const mobileHud = mobileContainer.querySelector('.hud-bottom-right') as HTMLElement;
      expect(mobileHud).not.toHaveClass('is-adapted');

      // Open France -> mobile bottom-sheet opens expanded (~46% height = 388px) -> HUD sits 12px above (400px)
      await user.click(mobileContainer.querySelector('path[data-country-code="FRA"]')!);
      expect(mobileHud).toHaveClass('is-adapted');
      const expandedBottom = parseInt(mobileHud.style.getPropertyValue('--hud-target-bottom'), 10);
      expect(expandedBottom).toBeGreaterThan(350);

      // Collapse mobile bottom-sheet -> HUD glides down to sit 12px above the collapsed header (76 + 12 = 88px)
      const mobilePanel = screen.getByRole('dialog', { name: 'France' });
      await user.click(within(mobilePanel).getByRole('button', { name: 'Collapse France panel' }));
      expect(mobileHud).toHaveClass('is-adapted');
      expect(mobileHud.style.getPropertyValue('--hud-target-bottom')).toBe('88px');

      // Close mobile bottom-sheet -> HUD returns to default bottom-right
      await user.click(within(mobilePanel).getByRole('button', { name: /Close/i }));
      expect(mobileHud).not.toHaveClass('is-adapted');
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });

  it('uses the viewable map for reset view, HUD zoom, double-click centering, pick banner, multi-select bar, hover pill, and popover placement', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    const parseTransform = (attr: string | null) => {
      const tm = attr?.match(/translate\(([^,]+),\s*([^)]+)\)/);
      const sm = attr?.match(/scale\(([^)]+)\)/);
      return {
        tx: tm ? Number(tm[1]) : 0,
        ty: tm ? Number(tm[2]) : 0,
        k: sm ? Number(sm[1]) : 1,
      };
    };

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });

      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
      });

      const { container } = render(<App repository={repo} />);
      const map = getProjectedWorldMap(false);
      const group = container.querySelector('svg.map-svg > g')!;

      // Open France in right Side Panel (occupies right 430px -> viewable width = 1010px, centerX = 505px)
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      await new Promise((r) => setTimeout(r, 980));

      // 1. Reset world view fits and centers the world inside the 0..1010 viewable map
      await user.click(screen.getByRole('button', { name: 'Reset world view' }));
      await new Promise((r) => setTimeout(r, 920));
      const resetT = parseTransform(group.getAttribute('transform'));
      expect(resetT.k).toBeLessThan(1);
      const worldCenterAfterReset = map.width * 0.51 * resetT.k + resetT.tx;
      // Full SVG center is map.width / 2 (600); viewable center is shifted left (~421)
      expect(worldCenterAfterReset).toBeLessThan(map.width / 2 - 120);

      // 2. Zoom In (+) keeps the viewable map center fixed (does not drift toward the hidden right panel)
      await user.click(screen.getByRole('button', { name: 'Zoom in' }));
      await new Promise((r) => setTimeout(r, 560));
      const zoomedT = parseTransform(group.getAttribute('transform'));
      expect(zoomedT.k).toBeGreaterThan(resetT.k * 1.4);
      const worldCenterAfterZoom = map.width * 0.51 * zoomedT.k + zoomedT.tx;
      expect(Math.abs(worldCenterAfterZoom - worldCenterAfterReset)).toBeLessThan(15);

      // 3. Double-clicking Japan centers Japan inside the viewable map (left of the Side Panel)
      const japanPath = container.querySelector('path[data-country-code="JPN"]')!;
      await user.dblClick(japanPath);
      await new Promise((r) => setTimeout(r, 560));
      const dblT = parseTransform(group.getAttribute('transform'));
      const jpn = map.byCode.get('JPN')!;
      const jpnCenterX = (jpn.bounds[0][0] + jpn.bounds[1][0]) / 2;
      const renderedJpnX = jpnCenterX * dblT.k + dblT.tx;
      expect(renderedJpnX).toBeLessThan(map.width / 2 - 120);

      // 4. Map pick banner centers horizontally inside the viewable map (left ~ 505px, not 50% / 720px)
      const japanDialog = screen.getByRole('dialog', { name: 'Japan' });
      await user.click(within(japanDialog).getByRole('button', { name: '+ Add destination' }));
      const pickBanner = container.querySelector('.map-pick-banner') as HTMLElement;
      expect(pickBanner).not.toBeNull();
      expect(parseInt(pickBanner.style.left, 10)).toBe(505);

      // 5. Hover pill near the right Side Panel clamps inside the viewable map (< 1010 - 200)
      fireEvent(
        japanPath,
        new MouseEvent('pointermove', { bubbles: true, clientX: 980, clientY: 400 }),
      );
      const hoverPill = container.querySelector('.map-hover-pill') as HTMLElement;
      expect(hoverPill).not.toBeNull();
      expect(parseInt(hoverPill.style.left, 10)).toBeLessThanOrEqual(798);

      // Close Side Panel, open All Trips on the left (x = 20..410 -> viewable x = 410..1440)
      await user.click(within(japanDialog).getByRole('button', { name: /Close/i }));
      await user.click(screen.getByRole('button', { name: 'All Trips' }));

      // 6. Multi-select bar centers inside the viewable map right of the left drawer (left > 720px)
      fireEvent.click(container.querySelector('path[data-country-code="ESP"]')!, { metaKey: true });
      const multiBar = screen.getByRole('region', { name: 'Multi-country trip selection' });
      expect(parseInt(multiBar.style.left, 10)).toBeGreaterThan(800);
      await user.click(within(multiBar).getByRole('button', { name: 'Clear' }));

      // 7. Anchored Popover stays clear of the right Settings drawer (right <= 1030 - 16 = 1014px)
      //    and clear of the left All Trips drawer (left >= 410 + 16 = 426px)
      await user.click(screen.getByRole('button', { name: 'Settings' }));
      await user.click(
        within(screen.getByRole('dialog', { name: 'Settings' })).getByLabelText(/Anchored Popover/i),
      );
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      const popover = container.querySelector('.panel-popover') as HTMLElement;
      expect(popover).not.toBeNull();
      expect(parseInt(popover.style.left, 10) + 390).toBeLessThanOrEqual(1014);

      await user.click(screen.getByRole('button', { name: 'All Trips' }));
      await user.click(container.querySelector('path[data-country-code="FRA"]')!);
      const popoverWithLeftDrawer = container.querySelector('.panel-popover') as HTMLElement;
      expect(popoverWithLeftDrawer).not.toBeNull();
      expect(parseInt(popoverWithLeftDrawer.style.left, 10)).toBeGreaterThanOrEqual(426);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  }, 15000);

  it('anticipates the final 3D globe country landing bounds so the Anchored Popover opens without jumping on click or search', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });

      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'globe' },
      });

      const { container } = render(<App repository={repo} />);

      // No temporary debug switch in the HUD
      expect(
        screen.queryByRole('group', { name: /3D globe popover framing mode/i }),
      ).not.toBeInTheDocument();

      // 1. Searching a country already visible on the front hemisphere (France) must not let the
      // pre-animation passive sync effect clobber the anticipated landing bounds before spin ends
      await user.click(screen.getByRole('button', { name: 'Search countries and territories' }));
      await user.type(screen.getByRole('searchbox', { name: /Search countries/i }), 'France');
      await user.click(
        within(screen.getByRole('list', { name: 'Matching countries' })).getByRole('button', {
          name: /^France$/i,
        }),
      );

      const francePopover = container.querySelector('.panel-popover') as HTMLElement;
      expect(francePopover).not.toBeNull();
      const franceInitialLeft = francePopover.style.left;
      const franceInitialTop = francePopover.style.top;
      const franceInitialPlacement = francePopover.getAttribute('data-placement');
      expect(franceInitialLeft).toMatch(/^\d+px$/);

      await new Promise((r) => setTimeout(r, 80));
      expect(francePopover.style.left).toBe(franceInitialLeft);
      expect(francePopover.style.top).toBe(franceInitialTop);
      expect(francePopover.getAttribute('data-placement')).toBe(franceInitialPlacement);

      await new Promise((r) => setTimeout(r, 950));
      expect(francePopover.style.left).toBe(franceInitialLeft);
      expect(francePopover.style.top).toBe(franceInitialTop);
      expect(francePopover.getAttribute('data-placement')).toBe(franceInitialPlacement);

      // 2. Searching a distant country (Japan) immediately places the popover at its final settled spot
      await user.click(screen.getByRole('button', { name: 'Search countries and territories' }));
      await user.type(screen.getByRole('searchbox', { name: /Search countries/i }), 'Japan');
      await user.click(
        within(screen.getByRole('list', { name: 'Matching countries' })).getByRole('button', {
          name: /^Japan/i,
        }),
      );

      const searchPopover = container.querySelector('.panel-popover') as HTMLElement;
      expect(searchPopover).not.toBeNull();
      const searchInitialLeft = searchPopover.style.left;
      const searchInitialTop = searchPopover.style.top;
      const searchInitialPlacement = searchPopover.getAttribute('data-placement');
      expect(searchInitialLeft).toMatch(/^\d+px$/);

      await new Promise((r) => setTimeout(r, 80));
      expect(searchPopover.style.left).toBe(searchInitialLeft);
      expect(searchPopover.style.top).toBe(searchInitialTop);
      expect(searchPopover.getAttribute('data-placement')).toBe(searchInitialPlacement);

      await new Promise((r) => setTimeout(r, 950));
      expect(searchPopover.style.left).toBe(searchInitialLeft);
      expect(searchPopover.style.top).toBe(searchInitialTop);
      expect(searchPopover.getAttribute('data-placement')).toBe(searchInitialPlacement);

      // 3. Clicking a visible country on the 3D globe also places the popover directly at its final spot
      const koreaPath = container.querySelector('path[data-country-code="KOR"]')!;
      await user.click(koreaPath);
      const clickPopover = container.querySelector('.panel-popover') as HTMLElement;
      expect(clickPopover).not.toBeNull();
      const clickInitialLeft = clickPopover.style.left;
      const clickInitialTop = clickPopover.style.top;

      await new Promise((r) => setTimeout(r, 980));
      expect(clickPopover.style.left).toBe(clickInitialLeft);
      expect(clickPopover.style.top).toBe(clickInitialTop);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  }, 15000);

  it('zooms toward the mouse cursor on the 3D globe when wheel-scrolling', async () => {
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 640 });

      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'globe' },
      });

      const { container } = render(<App repository={repo} />);
      const svg = container.querySelector('svg.map-svg')!;
      const group = container.querySelector('svg.map-svg > g')!;

      const parseScale = (attr: string | null): number => {
        const m = attr?.match(/scale\(([^)]+)\)/);
        return m ? Number(m[1]) : 1;
      };

      const franceBefore = container.querySelector('path[data-country-code="FRA"]')!.getAttribute('d');
      const scaleBefore = parseScale(group.getAttribute('transform'));

      // Wheel zoom IN with cursor offset to the upper-right of the globe center (740, 240 vs center 600, 320)
      fireEvent(
        svg,
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -220,
          clientX: 740,
          clientY: 240,
        }),
      );
      await waitFor(() => {
        const scaleAfter = parseScale(group.getAttribute('transform'));
        const franceAfter = container.querySelector('path[data-country-code="FRA"]')!.getAttribute('d');
        // Scale increased AND globe rotated toward the cursor (changing the projected country path)
        expect(scaleAfter).toBeGreaterThan(scaleBefore * 1.25);
        expect(franceAfter).not.toBe(franceBefore);
      });
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });

  it('positions the Anchored Popover outside all countries of related multi-country trips (in both 2D and 3D Globe)', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    const parseTransform = (attr: string | null) => {
      const tm = attr?.match(/translate\(([^,]+),\s*([^)]+)\)/);
      const sm = attr?.match(/scale\(([^)]+)\)/);
      return {
        tx: tm ? Number(tm[1]) : 0,
        ty: tm ? Number(tm[2]) : 0,
        k: sm ? Number(sm[1]) : 1,
      };
    };

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });

      // Two separate trips touching Italy: Trip 1 (ITA + CHE) and Trip 2 (ITA + AUT).
      // Clicking Italy must avoid covering companion countries from ALL related trips (CHE & AUT too)!
      const sharedTrips = [
        {
          id: 'alps-west',
          countryCodes: ['ITA', 'CHE'],
          notes: 'Swiss Alps rail trip',
          createdAt: '2025-05-01T00:00:00Z',
          updatedAt: '2025-05-01T00:00:00Z',
        },
        {
          id: 'alps-east',
          countryCodes: ['ITA', 'AUT'],
          notes: 'Dolomites to Tyrol',
          createdAt: '2024-06-01T00:00:00Z',
          updatedAt: '2024-06-01T00:00:00Z',
        },
      ];

      // 1. Flat 2D mode
      const repo2d = createLocalStorageRepository(createMemoryStorage());
      repo2d.save({
        schemaVersion: 1,
        trips: sharedTrips,
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
      });
      const { container: c2d, unmount: u2d } = render(<App repository={repo2d} />);
      await user.click(c2d.querySelector('path[data-country-code="ITA"]')!);
      await new Promise((r) => setTimeout(r, 980));

      const pop2d = c2d.querySelector('.panel-popover') as HTMLElement;
      expect(pop2d).not.toBeNull();
      const pop2dLeft = parseInt(pop2d.style.left, 10);
      const pop2dRight = pop2dLeft + 390;
      const pop2dTop = parseInt(pop2d.style.top, 10);
      const pop2dBottom = pop2dTop + 480;

      // Compute screen bounds of all 3 related countries (ITA, CHE, AUT) under the settled 2D transform
      const map = getProjectedWorldMap(false);
      const t = parseTransform(c2d.querySelector('svg.map-svg > g')!.getAttribute('transform'));
      const fitScale = Math.min(1440 / map.width, 900 / map.height);
      const offsetX = (1440 - map.width * fitScale) / 2;
      const offsetY = (900 - map.height * fitScale) / 2;

      for (const code of ['ITA', 'CHE', 'AUT']) {
        const [[x0, y0], [x1, y1]] = map.byCode.get(code)!.bounds;
        const left = offsetX + (x0 * t.k + t.tx) * fitScale;
        const right = offsetX + (x1 * t.k + t.tx) * fitScale;
        const top = offsetY + (y0 * t.k + t.ty) * fitScale;
        const bottom = offsetY + (y1 * t.k + t.ty) * fitScale;

        const overlapW = Math.min(pop2dRight, right) - Math.max(pop2dLeft, left);
        const overlapH = Math.min(pop2dBottom, bottom) - Math.max(pop2dTop, top);
        expect(
          overlapW > 0 && overlapH > 0,
          `Popover overlapped related trip country ${code} in 2D`,
        ).toBe(false);
      }
      u2d();

      // 2. 3D Globe mode: anticipated popover placement stays stable and avoids companion countries
      const repo3d = createLocalStorageRepository(createMemoryStorage());
      repo3d.save({
        schemaVersion: 1,
        trips: sharedTrips,
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'globe' },
      });
      const { container: c3d } = render(<App repository={repo3d} />);
      await user.click(c3d.querySelector('path[data-country-code="ITA"]')!);
      const pop3d = c3d.querySelector('.panel-popover') as HTMLElement;
      expect(pop3d).not.toBeNull();
      const initialLeft3d = pop3d.style.left;
      const initialTop3d = pop3d.style.top;

      await new Promise((r) => setTimeout(r, 980));
      // Anticipated multi-country bounds match settled bounds cleanly (no jump!)
      expect(pop3d.style.left).toBe(initialLeft3d);
      expect(pop3d.style.top).toBe(initialTop3d);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  }, 15000);

  it('scales stopover city labels bigger on small-width screens so they remain legible in CSS pixels', async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;

    const parseScale = (attr: string | null): number => {
      const m = attr?.match(/scale\(([^)]+)\)/);
      return m ? Number(m[1]) : 1;
    };

    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [
          {
            id: 'china-route',
            countryCodes: ['CHN'],
            notes: 'Shanghai to Guilin',
            stopovers: [
              { id: 's1', name: 'Shanghai', countryCode: 'CHN', lon: 121.4737, lat: 31.2304 },
              { id: 's2', name: 'Guilin', countryCode: 'CHN', lon: 110.2902, lat: 25.2736 },
            ],
            createdAt: '2025-04-01T00:00:00Z',
            updatedAt: '2025-04-01T00:00:00Z',
          },
        ],
        preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
      });

      const { container } = render(<App repository={repo} />);
      await user.click(container.querySelector('path[data-country-code="CHN"]')!);
      await new Promise((r) => setTimeout(r, 980));

      const getLabelSvgFontSize = () =>
        Number(
          container
            .querySelector('[data-stopover-name="Shanghai"] .trip-route-label')!
            .getAttribute('font-size'),
        );

      const desktopSvgFontSize = getLabelSvgFontSize();

      // Resize to a narrow mobile viewport (390x844) -> SVG font-size scales up to compensate for fitScale
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
      fireEvent(window, new Event('resize'));

      await waitFor(() => {
        expect(getLabelSvgFontSize()).toBeGreaterThan(desktopSvgFontSize * 2);
      });

      const map = getProjectedWorldMap(false);
      const mobileFitScale = Math.min(390 / map.width, 844 / map.height);
      const mobileK = parseScale(container.querySelector('svg.map-svg > g')!.getAttribute('transform'));
      const renderedCssPx = getLabelSvgFontSize() * mobileK * mobileFitScale;
      expect(renderedCssPx).toBeGreaterThanOrEqual(12);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });

  it('rotates the 3D globe responsively when dragging with a finger on small-width screens', async () => {
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

    const makeTouchPointer = (type: string, pointerId: number, clientX: number, clientY: number) => {
      const evt = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
      Object.defineProperty(evt, 'pointerId', { value: pointerId });
      Object.defineProperty(evt, 'pointerType', { value: 'touch' });
      return evt;
    };

    const getFirstPathX = (el: Element | null): number => {
      const d = el?.getAttribute('d') ?? '';
      const m = d.match(/M\s*(-?\d+(?:\.\d+)?)/);
      return m ? Number(m[1]) : Number.NaN;
    };

    try {
      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'globe' },
      });

      const { container } = render(<App repository={repo} />);
      const svg = container.querySelector('svg.map-svg')!;
      const beforeX = getFirstPathX(container.querySelector('path[data-country-code="FRA"]'));
      expect(Number.isFinite(beforeX)).toBe(true);

      // Drag finger 120px right across the 390px phone screen (initial step crosses 4px drag threshold)
      svg.dispatchEvent(makeTouchPointer('pointerdown', 1, 100, 300));
      window.dispatchEvent(makeTouchPointer('pointermove', 1, 108, 300));
      window.dispatchEvent(makeTouchPointer('pointermove', 1, 228, 300));

      await waitFor(() => {
        const afterX = getFirstPathX(container.querySelector('path[data-country-code="FRA"]'));
        // At ~0.251 deg/px over 120px (~30 deg), France shifts ~100+ SVG units (vs ~30 units uncompensated)
        expect(afterX - beforeX).toBeGreaterThan(80);
      });

      window.dispatchEvent(makeTouchPointer('pointerup', 1, 228, 300));
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origHeight });
    }
  });
});
