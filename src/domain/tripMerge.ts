import type { PartialDate, TripRecord } from './types';

export type SignInSyncClassification = 'in-sync' | 'upload-local' | 'load-cloud' | 'conflict';

function formatPartialDateKey(date?: PartialDate): string {
  if (!date) return '';
  const m = date.month !== undefined ? String(date.month).padStart(2, '0') : '';
  const d = date.day !== undefined ? String(date.day).padStart(2, '0') : '';
  return `${date.year}-${m}-${d}`;
}

/**
 * Produces a deterministic content fingerprint of a TripRecord (excluding `id` and timestamps)
 * so duplicate trips entered manually offline under different UUIDs can be recognized cleanly.
 */
export function tripContentSignature(trip: TripRecord): string {
  const codes = [...trip.countryCodes].sort().join(',');
  const start = formatPartialDateKey(trip.startDate);
  const end = formatPartialDateKey(trip.endDate);
  const notes = trip.notes.trim();
  const stopovers = (trip.stopovers ?? [])
    .map(
      (s) =>
        `${s.name.trim().toLowerCase()}|${s.countryCode}|${s.lon.toFixed(3)}|${s.lat.toFixed(3)}`,
    )
    .join(';');

  return `${codes}||${start}||${end}||${notes}||${stopovers}`;
}

/**
 * Returns true if the local and cloud trip collections represent different data.
 * Equal sets of content signatures (matching counts per signature) are treated as in-sync.
 */
export function haveTripsDiverged(
  localTrips: TripRecord[],
  cloudTrips: TripRecord[],
): boolean {
  if (localTrips.length !== cloudTrips.length) return true;
  if (localTrips.length === 0) return false;

  const counts = new Map<string, number>();
  for (const trip of cloudTrips) {
    const sig = tripContentSignature(trip);
    counts.set(sig, (counts.get(sig) ?? 0) + 1);
  }

  for (const trip of localTrips) {
    const sig = tripContentSignature(trip);
    const remaining = counts.get(sig) ?? 0;
    if (remaining <= 0) return true;
    counts.set(sig, remaining - 1);
  }

  return false;
}

/**
 * Determines the sign-in reconciliation path:
 * - `'in-sync'`: both empty or identical content
 * - `'upload-local'`: first-time account (0 cloud trips) with local trips to migrate silently
 * - `'load-cloud'`: returning account (cloud trips exist) with 0 local trips to load silently
 * - `'conflict'`: both local and cloud have non-empty, diverged trips (prompt user)
 */
export function classifySignInSync(
  localTrips: TripRecord[],
  cloudTrips: TripRecord[],
): SignInSyncClassification {
  if (localTrips.length === 0 && cloudTrips.length === 0) return 'in-sync';
  if (cloudTrips.length === 0 && localTrips.length > 0) return 'upload-local';
  if (localTrips.length === 0 && cloudTrips.length > 0) return 'load-cloud';
  return haveTripsDiverged(localTrips, cloudTrips) ? 'conflict' : 'in-sync';
}

function parseTimestamp(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Merges local and cloud trips:
 * 1. Same trip ID -> keeps the record with the newer `updatedAt` timestamp (tie -> cloud wins).
 * 2. Different trip ID with identical content signature -> skips the duplicate local copy.
 * 3. Unique local trips -> appended alongside all cloud trips.
 */
export function mergeTrips(
  localTrips: TripRecord[],
  cloudTrips: TripRecord[],
): TripRecord[] {
  const byId = new Map<string, TripRecord>();
  const signatures = new Set<string>();

  for (const cloudTrip of cloudTrips) {
    byId.set(cloudTrip.id, cloudTrip);
    signatures.add(tripContentSignature(cloudTrip));
  }

  for (const localTrip of localTrips) {
    const existing = byId.get(localTrip.id);
    if (existing) {
      if (parseTimestamp(localTrip.updatedAt) > parseTimestamp(existing.updatedAt)) {
        byId.set(localTrip.id, localTrip);
        signatures.add(tripContentSignature(localTrip));
      }
      continue;
    }

    const sig = tripContentSignature(localTrip);
    if (signatures.has(sig)) {
      continue;
    }

    byId.set(localTrip.id, localTrip);
    signatures.add(sig);
  }

  return Array.from(byId.values());
}
