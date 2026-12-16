import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';
import type {
  AuthUser,
  SyncedAtlasPreferences,
  SyncStatus,
  TripRecord,
} from './domain/types';
import { createLocalStorageRepository } from './storage/atlasStorage';
import type { CloudSubscriptionHandlers, CloudSyncAdapter } from './storage/cloudSync';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

function makeTrip(overrides: Partial<TripRecord> = {}): TripRecord {
  return {
    id: 'trip-1',
    countryCodes: ['JPN'],
    startDate: { year: 2024, month: 10 },
    notes: 'Kyoto autumn',
    createdAt: '2024-10-15T10:00:00.000Z',
    updatedAt: '2024-10-15T10:00:00.000Z',
    ...overrides,
  };
}

interface MockCloudController {
  adapter: CloudSyncAdapter;
  getCloudTrips: (uid: string) => TripRecord[];
  getCloudSettings: (uid: string) => SyncedAtlasPreferences | null;
  isAccountDeleted: (uid: string) => boolean;
  pushRemoteTrips: (uid: string, trips: TripRecord[]) => void;
  pushRemoteStatus: (uid: string, status: SyncStatus) => void;
}

function createMockCloudSync(options: {
  signInUser: AuthUser;
  initialCloudTrips?: Record<string, TripRecord[]>;
  initialCloudSettings?: Record<string, SyncedAtlasPreferences>;
}): MockCloudController {
  let currentUser: AuthUser | null = null;
  const authListeners = new Set<(user: AuthUser | null) => void>();
  const dataListeners = new Map<string, Set<CloudSubscriptionHandlers>>();
  const cloudTrips = new Map<string, Map<string, TripRecord>>();
  const cloudSettings = new Map<string, SyncedAtlasPreferences>();
  const deletedAccounts = new Set<string>();

  for (const [uid, list] of Object.entries(options.initialCloudTrips ?? {})) {
    const map = new Map<string, TripRecord>();
    for (const t of list) map.set(t.id, t);
    cloudTrips.set(uid, map);
  }
  for (const [uid, prefs] of Object.entries(options.initialCloudSettings ?? {})) {
    cloudSettings.set(uid, prefs);
  }

  const getTripsArray = (uid: string): TripRecord[] =>
    Array.from(cloudTrips.get(uid)?.values() ?? []);

  const notifyAuth = () => {
    for (const cb of authListeners) cb(currentUser);
  };

  const notifyTrips = (uid: string) => {
    const list = getTripsArray(uid);
    for (const h of dataListeners.get(uid) ?? []) {
      h.onTrips(list);
      h.onSyncStatus('synced');
    }
  };

  const adapter: CloudSyncAdapter = {
    isAvailable: true,
    onAuthStateChanged(cb) {
      authListeners.add(cb);
      cb(currentUser);
      return () => {
        authListeners.delete(cb);
      };
    },
    async signInWithGoogle() {
      currentUser = options.signInUser;
      notifyAuth();
      return currentUser;
    },
    async signOut() {
      currentUser = null;
      notifyAuth();
    },
    async fetchUserSnapshot(uid) {
      return {
        trips: getTripsArray(uid),
        settings: cloudSettings.get(uid) ?? null,
      };
    },
    subscribeToUserData(uid, handlers) {
      let set = dataListeners.get(uid);
      if (!set) {
        set = new Set();
        dataListeners.set(uid, set);
      }
      set.add(handlers);
      return () => {
        set?.delete(handlers);
      };
    },
    async upsertTrip(uid, trip) {
      let map = cloudTrips.get(uid);
      if (!map) {
        map = new Map();
        cloudTrips.set(uid, map);
      }
      map.set(trip.id, trip);
      notifyTrips(uid);
    },
    async deleteTrip(uid, tripId) {
      cloudTrips.get(uid)?.delete(tripId);
      notifyTrips(uid);
    },
    async replaceAllTrips(uid, nextTrips) {
      const map = new Map<string, TripRecord>();
      for (const t of nextTrips) map.set(t.id, t);
      cloudTrips.set(uid, map);
      notifyTrips(uid);
    },
    async mergeTripsIntoCloud(uid, mergedTrips) {
      let map = cloudTrips.get(uid);
      if (!map) {
        map = new Map();
        cloudTrips.set(uid, map);
      }
      for (const t of mergedTrips) map.set(t.id, t);
    },
    async saveSyncedSettings(uid, settings) {
      cloudSettings.set(uid, settings);
    },
    async deleteAccountAndData(uid) {
      cloudTrips.delete(uid);
      cloudSettings.delete(uid);
      deletedAccounts.add(uid);
      currentUser = null;
      notifyAuth();
    },
  };

  return {
    adapter,
    getCloudTrips: getTripsArray,
    getCloudSettings: (uid) => cloudSettings.get(uid) ?? null,
    isAccountDeleted: (uid) => deletedAccounts.has(uid),
    pushRemoteTrips: (uid, trips) => {
      const map = new Map<string, TripRecord>();
      for (const t of trips) map.set(t.id, t);
      cloudTrips.set(uid, map);
      notifyTrips(uid);
    },
    pushRemoteStatus: (uid, status) => {
      for (const h of dataListeners.get(uid) ?? []) {
        h.onSyncStatus(status);
      }
    },
  };
}

const ALICE: AuthUser = {
  uid: 'uid-alice',
  displayName: 'Alice Explorer',
  email: 'alice@example.com',
  photoURL: 'https://lh3.googleusercontent.com/alice.png',
};

afterEach(() => {
  cleanup();
});

describe('Phase 2: Google Sign-In, Cloud Sync, Conflict Resolution & Account Lifecycle', () => {
  it('migrates local trips silently on first-time sign-in, swaps HUD to circular avatar with initial fallback, and clears local cache on sign-out', async () => {
    const user = userEvent.setup();
    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);
    const localJapan = makeTrip({ id: 'local-jpn', countryCodes: ['JPN'] });
    repo.save({
      schemaVersion: 1,
      trips: [localJapan],
      preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
    });

    const mock = createMockCloudSync({ signInUser: ALICE });
    const { container } = render(<App repository={repo} cloudSync={mock.adapter} />);

    // Signed-out HUD shows [All Trips | Sign in | Settings gear]
    const signInBtn = screen.getByRole('button', { name: 'Sign in' });
    expect(signInBtn).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();

    // Sign in -> first-time account silently uploads local trips & collapses HUD into Avatar
    await user.click(signInBtn);

    await waitFor(() => {
      expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(1);
    });
    expect(mock.getCloudTrips(ALICE.uid)[0].id).toBe('local-jpn');
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();

    // Local trip cache cleared after migration, while per-device panelMode is preserved
    const afterMigrationLocal = repo.load().data;
    expect(afterMigrationLocal.trips).toHaveLength(0);
    expect(afterMigrationLocal.preferences.panelMode).toBe('side-panel');

    // Circular avatar renders photo and falls back to initial "A" if image fails to load
    const avatarBtn = screen.getByRole('button', { name: 'Settings' });
    const avatarImg = avatarBtn.querySelector('img');
    expect(avatarImg).not.toBeNull();
    fireEvent.error(avatarImg!);
    expect(within(avatarBtn).getByText('A')).toBeInTheDocument();

    // Clicking the circular avatar opens Settings with Account info and without the 'Synced' badge
    await user.click(avatarBtn);
    const settings = screen.getByRole('dialog', { name: 'Settings' });
    expect(within(settings).getByText('Alice Explorer')).toBeInTheDocument();
    expect(within(settings).getByText('alice@example.com')).toBeInTheDocument();
    expect(within(settings).queryByText('Synced')).not.toBeInTheDocument();
    expect(within(settings).getByText('Synced to account')).toBeInTheDocument();
    expect(within(settings).getAllByText('This device only').length).toBeGreaterThanOrEqual(2);

    // Live remote snapshot updates map & offline status immediately
    const remoteFrance = makeTrip({ id: 'remote-fra', countryCodes: ['FRA'], notes: 'Lyon' });
    act(() => {
      mock.pushRemoteTrips(ALICE.uid, [localJapan, remoteFrance]);
      mock.pushRemoteStatus(ALICE.uid, 'offline');
    });
    expect(container.querySelector('path[data-country-code="FRA"]')?.getAttribute('data-visited')).toBe('true');
    expect(within(settings).getByText('Offline — changes saved locally')).toBeInTheDocument();

    // Sign out clears trips cleanly and restores [Sign in] + empty anonymous atlas, keeping panelMode
    await user.click(within(settings).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    });
    expect(container.querySelector('path[data-country-code="JPN"]')?.getAttribute('data-visited')).toBe('false');
    expect(repo.load().data.trips).toHaveLength(0);
    expect(repo.load().data.preferences.panelMode).toBe('side-panel');
  });

  it('loads cloud trips & synced map settings silently on returning sign-in while keeping per-device panelMode', async () => {
    const user = userEvent.setup();
    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);
    repo.save({
      schemaVersion: 1,
      trips: [],
      preferences: { panelMode: 'side-panel', showAntarctica: false, mapProjection: 'flat' },
    });

    const cloudTrip = makeTrip({ id: 'cloud-ita', countryCodes: ['ITA'], notes: 'Rome' });
    const mock = createMockCloudSync({
      signInUser: ALICE,
      initialCloudTrips: { [ALICE.uid]: [cloudTrip] },
      initialCloudSettings: {
        [ALICE.uid]: { mapProjection: 'globe', showAntarctica: true },
      },
    });

    const { container } = render(<App repository={repo} cloudSync={mock.adapter} />);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(container.querySelector('path[data-country-code="ITA"]')?.getAttribute('data-visited')).toBe('true');
    });

    // Open Settings and verify synced map display updated while panelMode stayed side-panel
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const settings = screen.getByRole('dialog', { name: 'Settings' });
    expect(within(settings).getByLabelText(/3D Globe/i)).toBeChecked();
    expect(within(settings).getByLabelText(/Show Antarctica/i)).toBeChecked();
    expect(within(settings).getByLabelText(/Side Panel/i)).toBeChecked();
  });

  it('shows Interactive Conflict Dialog when both local and cloud trips exist and supports Merge, Keep Cloud, Replace Cloud, and Cancel', async () => {
    const user = userEvent.setup();
    const localJapan = makeTrip({ id: 'local-jpn', countryCodes: ['JPN'], notes: 'Tokyo' });
    const localDupItaly = makeTrip({ id: 'local-dup-ita', countryCodes: ['ITA'], notes: 'Rome' });
    const cloudItaly = makeTrip({ id: 'cloud-ita', countryCodes: ['ITA'], notes: 'Rome' });
    const cloudSpain = makeTrip({ id: 'cloud-esp', countryCodes: ['ESP'], notes: 'Madrid' });

    // 1. Test Cancel sign-in preserves untouched local trips
    {
      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [localJapan],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
      });
      const mock = createMockCloudSync({
        signInUser: ALICE,
        initialCloudTrips: { [ALICE.uid]: [cloudItaly] },
      });

      const { container, unmount } = render(<App repository={repo} cloudSync={mock.adapter} />);
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      const conflictDialog = await screen.findByRole('dialog', {
        name: /Trips found on this device and in your account/i,
      });
      await user.click(within(conflictDialog).getByRole('button', { name: 'Cancel sign-in' }));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
      });
      expect(container.querySelector('path[data-country-code="JPN"]')?.getAttribute('data-visited')).toBe('true');
      expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(1);
      unmount();
    }

    // 2. Test Merge both (deduplicates Italy and combines Japan + Italy + Spain = 3 trips)
    {
      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [localJapan, localDupItaly],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
      });
      const mock = createMockCloudSync({
        signInUser: ALICE,
        initialCloudTrips: { [ALICE.uid]: [cloudItaly, cloudSpain] },
      });

      const { unmount } = render(<App repository={repo} cloudSync={mock.adapter} />);
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      const conflictDialog = await screen.findByRole('dialog', {
        name: /Trips found on this device and in your account/i,
      });
      expect(conflictDialog.textContent).toContain('3 trips total');
      await user.click(within(conflictDialog).getByRole('button', { name: /Merge both/i }));

      await waitFor(() => {
        expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(3);
      });
      unmount();
    }

    // 3. Test Keep cloud trips (discards local trips)
    {
      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [localJapan],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
      });
      const mock = createMockCloudSync({
        signInUser: ALICE,
        initialCloudTrips: { [ALICE.uid]: [cloudItaly] },
      });

      const { container, unmount } = render(<App repository={repo} cloudSync={mock.adapter} />);
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      const conflictDialog = await screen.findByRole('dialog', {
        name: /Trips found on this device and in your account/i,
      });
      await user.click(within(conflictDialog).getByRole('button', { name: /Keep cloud trips/i }));

      await waitFor(() => {
        expect(container.querySelector('path[data-country-code="ITA"]')?.getAttribute('data-visited')).toBe('true');
      });
      expect(container.querySelector('path[data-country-code="JPN"]')?.getAttribute('data-visited')).toBe('false');
      expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(1);
      unmount();
    }

    // 4. Test Replace cloud with local
    {
      const repo = createLocalStorageRepository(createMemoryStorage());
      repo.save({
        schemaVersion: 1,
        trips: [localJapan],
        preferences: { panelMode: 'popover', showAntarctica: false, mapProjection: 'flat' },
      });
      const mock = createMockCloudSync({
        signInUser: ALICE,
        initialCloudTrips: { [ALICE.uid]: [cloudItaly, cloudSpain] },
      });

      const { unmount } = render(<App repository={repo} cloudSync={mock.adapter} />);
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      const conflictDialog = await screen.findByRole('dialog', {
        name: /Trips found on this device and in your account/i,
      });
      await user.click(
        within(conflictDialog).getByRole('button', { name: /Replace cloud with local/i }),
      );

      await waitFor(() => {
        expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(1);
      });
      expect(mock.getCloudTrips(ALICE.uid)[0].id).toBe('local-jpn');
      unmount();
    }
  });

  it('shows Delete account only when logged in, moves Clear all trips to Danger Zone, hides Demo Data for logged-in users with trips, and places Sign out inline', async () => {
    const user = userEvent.setup();
    const repo = createLocalStorageRepository(createMemoryStorage());
    const cloudTrip = makeTrip({ id: 'cloud-jpn', countryCodes: ['JPN'] });
    const mock = createMockCloudSync({
      signInUser: ALICE,
      initialCloudTrips: { [ALICE.uid]: [cloudTrip] },
    });

    const { container } = render(<App repository={repo} cloudSync={mock.adapter} />);

    // Signed out with 0 trips: Demo Data is shown; Danger Zone (Clear all trips & Delete account) is hidden
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    let settings = screen.getByRole('dialog', { name: 'Settings' });
    expect(within(settings).getByText('Demo Data')).toBeInTheDocument();
    expect(within(settings).queryByRole('button', { name: 'Clear all trips' })).not.toBeInTheDocument();
    expect(within(settings).queryByRole('button', { name: 'Delete account' })).not.toBeInTheDocument();
    expect(within(settings).queryByText('Danger Zone')).not.toBeInTheDocument();
    await user.click(within(settings).getByRole('button', { name: 'Close Settings' }));

    // Sign in with 1 cloud trip
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => {
      expect(container.querySelector('path[data-country-code="JPN"]')?.getAttribute('data-visited')).toBe('true');
    });

    // Signed in with >= 1 trip:
    // - Account card places identity & Sign out action inline with text label + icon fallback
    // - Demo Data section is hidden
    // - Both Clear all trips and Delete account live in the very last section (Danger Zone)
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    settings = screen.getByRole('dialog', { name: 'Settings' });
    const accountCard = settings.querySelector('.settings-account-card.is-signed-in') as HTMLElement;
    expect(accountCard).toBeTruthy();
    expect(within(accountCard).queryByRole('button', { name: 'Delete account' })).not.toBeInTheDocument();
    const signOutBtn = within(accountCard).getByRole('button', { name: 'Sign out' });
    expect(signOutBtn.querySelector('.settings-signout-label')?.textContent).toBe('Sign out');
    expect(signOutBtn.querySelector('svg.settings-signout-icon')).toBeTruthy();

    expect(within(settings).queryByText('Demo Data')).not.toBeInTheDocument();
    expect(within(settings).queryByRole('button', { name: 'Load sample trips' })).not.toBeInTheDocument();

    const sections = settings.querySelectorAll('.panel-body > section.settings-section');
    const lastSection = sections[sections.length - 1] as HTMLElement;
    expect(lastSection).toHaveClass('settings-danger-section');
    expect(within(lastSection).getByText('Danger Zone')).toBeInTheDocument();
    const clearAllBtn = within(lastSection).getByRole('button', { name: 'Clear all trips' });
    const deleteBtn = within(lastSection).getByRole('button', { name: 'Delete account' });

    // Clear all trips from Danger Zone requires danger confirmation modal
    await user.click(clearAllBtn);
    let confirmModal = container.querySelector('dialog.confirm-modal') as HTMLElement;
    expect(confirmModal).toBeTruthy();
    expect(confirmModal).toHaveClass('is-danger');
    expect(confirmModal.textContent).toContain('Clear all trips?');
    await user.click(within(confirmModal).getByRole('button', { name: 'Clear all trips' }));

    await waitFor(() => {
      expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(0);
    });
    // Now logged in with 0 trips: Demo Data reappears and Clear all trips disappears while Delete account stays
    expect(within(settings).getByText('Demo Data')).toBeInTheDocument();
    expect(within(lastSection).queryByRole('button', { name: 'Clear all trips' })).not.toBeInTheDocument();
    expect(within(lastSection).getByRole('button', { name: 'Delete account' })).toBeInTheDocument();

    // Clicking Delete account opens a danger confirmation popup; Cancel keeps the account intact
    await user.click(deleteBtn);
    confirmModal = container.querySelector('dialog.confirm-modal') as HTMLElement;
    expect(confirmModal).toBeTruthy();
    expect(confirmModal).toHaveClass('is-danger');
    expect(confirmModal.textContent).toContain('Delete account & cloud data?');
    expect(confirmModal.textContent).toContain('cannot be undone');
    await user.click(within(confirmModal).getByRole('button', { name: 'Cancel' }));
    expect(container.querySelector('dialog.confirm-modal')).toBeNull();
    expect(mock.isAccountDeleted(ALICE.uid)).toBe(false);

    // Confirming permanently deletes account and cloud data, and hides Danger Zone
    await user.click(deleteBtn);
    confirmModal = container.querySelector('dialog.confirm-modal') as HTMLElement;
    await user.click(within(confirmModal).getByRole('button', { name: 'Delete permanently' }));

    await waitFor(() => {
      expect(mock.isAccountDeleted(ALICE.uid)).toBe(true);
    });
    expect(mock.getCloudTrips(ALICE.uid)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(container.querySelector('path[data-country-code="JPN"]')?.getAttribute('data-visited')).toBe('false');
    expect(within(settings).queryByRole('button', { name: 'Delete account' })).not.toBeInTheDocument();
    expect(within(settings).queryByText('Danger Zone')).not.toBeInTheDocument();
  });
});
