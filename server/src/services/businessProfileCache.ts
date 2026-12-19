import { BusinessProfile } from '../models/BusinessProfile.js';

const PROFILE_TTL_MS = 60_000;

let cachedProfile: Record<string, unknown> | null | undefined;
let cacheExpiresAt = 0;

/**
 * Return the DEFAULT business profile using a short-lived in-memory cache so
 * high-frequency dashboard and settings reads avoid redundant DB round-trips.
 */
export async function getCachedBusinessProfile(): Promise<Record<string, unknown> | null> {
  const now = Date.now();
  if (cachedProfile !== undefined && now < cacheExpiresAt) {
    return cachedProfile;
  }

  const profile = await BusinessProfile.findOne({ key: 'DEFAULT' }).lean();
  cachedProfile = (profile as Record<string, unknown> | null) ?? null;
  cacheExpiresAt = now + PROFILE_TTL_MS;
  return cachedProfile;
}

/**
 * Clear the cached business profile immediately after any write or sequence increment.
 */
export function invalidateBusinessProfileCache(): void {
  cachedProfile = undefined;
  cacheExpiresAt = 0;
}
