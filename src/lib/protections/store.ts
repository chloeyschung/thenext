import "server-only";
import { sql } from "@vercel/postgres";
import type { Candidate } from "@/types/domain";

/** Additive options metadata. Legacy rows hold `{ kind, food }` or null and are never reinterpreted. */
export type SavedOptions = { step: "regions" } | { step: "restaurants"; region: string; food?: string } | Record<string, unknown>;

export const CACHE_SECONDS = 600; // Legacy cache migration only; saved results never expire.
export const LEASE_SECONDS = 180;
export const TMAP_CAP = 8;
/** Server-only opt-in budget; invalid/unapproved values fail back to the free-safe default. */
export function getTmapCap(value = process.env.TMAP_ROLLING_24H_CAP): number {
  return value && /^[1-9]\d*$/.test(value) && Number(value) <= 500 ? Number(value) : TMAP_CAP;
}
export const TMAP_SCOPE = "tmap:summary";
/** Region snapshots hold RankedCandidate[]; restaurant snapshots hold unrouted Candidate[]. */
export type SavedResult = { candidates: Candidate[]; computedAt: string; options?: SavedOptions | null };

export interface ProtectionStore {
  reserve(scope?: string): Promise<boolean>;
  read(room: string, fingerprint: string): Promise<SavedResult | null>;
  list(room: string): Promise<(SavedResult & { fingerprint: string })[]>;
  acquire(room: string, fingerprint: string, owner: string): Promise<boolean>;
  isOwner(room: string, owner: string): Promise<boolean>;
  publish(room: string, fingerprint: string, owner: string, value: SavedResult): Promise<boolean>;
  release(room: string, owner: string): Promise<void>;
}

/** PostgreSQL rechecks predicates under its row lock after contention.
 * Missing quota rows bootstrap EXHAUSTED: unknown prior usage never becomes free budget.
 * No refund, including HTTP errors, timeouts, malformed responses and crashes.
 */
export const protectionStore: ProtectionStore = {
  async reserve(scope = TMAP_SCOPE) {
    const cap = getTmapCap();
    await sql`INSERT INTO api_quota_windows (scope, reservations)
      VALUES (${scope}, array_fill(clock_timestamp(), ARRAY[${cap}::int])) ON CONFLICT DO NOTHING`;
    const result = await sql`UPDATE api_quota_windows SET reservations =
      ARRAY(SELECT stamp FROM unnest(reservations) stamp WHERE stamp > clock_timestamp() - interval '24 hours') || clock_timestamp()
      WHERE scope = ${scope} AND cardinality(ARRAY(
        SELECT stamp FROM unnest(reservations) stamp WHERE stamp > clock_timestamp() - interval '24 hours'
      )) < ${cap} RETURNING scope`;
    return result.rowCount === 1;
  },
  async read(room, fingerprint) {
    const result = await sql`SELECT payload, computed_at FROM saved_calculation_results
      WHERE room_key=${room} AND fingerprint=${fingerprint}`;
    const row = result.rows[0];
    return row ? { candidates: row.payload, computedAt: new Date(row.computed_at).toISOString() } : null;
  },
  async list(room) {
    const result = await sql`SELECT fingerprint, payload, computed_at, options FROM saved_calculation_results
      WHERE room_key=${room} ORDER BY computed_at DESC, fingerprint`;
    return result.rows.map(row => ({ fingerprint: row.fingerprint, candidates: row.payload,
      computedAt: new Date(row.computed_at).toISOString(), options: row.options }));
  },
  async acquire(room, _fingerprint, owner) {
    // Lease acquisition must never erase any previous result, including legacy payloads.
    const result = await sql`INSERT INTO calculation_cache (room_key, owner, lease_until)
      VALUES (${room}, ${owner}, clock_timestamp() + interval '180 seconds')
      ON CONFLICT (room_key) DO UPDATE SET owner=EXCLUDED.owner, lease_until=EXCLUDED.lease_until
      WHERE calculation_cache.owner IS NULL OR calculation_cache.lease_until <= clock_timestamp()
      RETURNING room_key`;
    return result.rowCount === 1;
  },
  async isOwner(room, owner) {
    // An outbound request must have at least 10 seconds left; bounded fetches use 8 seconds.
    const result = await sql`SELECT room_key FROM calculation_cache WHERE room_key=${room}
      AND owner=${owner} AND lease_until > clock_timestamp() + interval '10 seconds'`;
    return result.rowCount === 1;
  },
  async publish(room, fingerprint, owner, value) {
    // One atomic statement: fence the owner under the room lock before storing the result.
    const result = await sql`WITH held AS (
      UPDATE calculation_cache SET owner=NULL, lease_until=NULL
      WHERE room_key=${room} AND owner=${owner} AND lease_until > clock_timestamp()
      RETURNING room_key
    ) INSERT INTO saved_calculation_results (room_key, fingerprint, payload, computed_at, options)
      SELECT room_key, ${fingerprint}, ${JSON.stringify(value.candidates)}::jsonb, ${value.computedAt}::timestamptz,
        ${JSON.stringify(value.options ?? null)}::jsonb FROM held
      ON CONFLICT (room_key, fingerprint) DO UPDATE SET payload=EXCLUDED.payload, computed_at=EXCLUDED.computed_at, options=EXCLUDED.options
      RETURNING room_key`;
    return result.rowCount === 1;
  },
  async release(room, owner) {
    await sql`UPDATE calculation_cache SET owner=NULL, lease_until=NULL WHERE room_key=${room} AND owner=${owner}`;
  },
};
