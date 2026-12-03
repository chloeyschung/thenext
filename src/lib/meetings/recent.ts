// Browser-only convenience history. Never import or associate it with an account.
export const RECENT_ROOMS_KEY = "thenext.recent-rooms.v1";
const MAX_AGE = 30 * 86400000;
const MAX_ROOMS = 20;
export type RecentRoom = { slug: string; name: string | null; visitedAt: number; planId?: string };
type StorageLike = Pick<Storage, "getItem" | "setItem">;
function browserStorage(): StorageLike | undefined {
  try { return typeof window === "undefined" ? undefined : window.localStorage; } catch { return undefined; }
}
function validRoom(value: unknown): value is RecentRoom {
  if (!value || typeof value !== "object") return false;
  const room = value as RecentRoom;
  return typeof room.slug === "string" && /^[A-Za-z0-9]{8,12}$/.test(room.slug)
    && (room.name === null || (typeof room.name === "string" && room.name.length <= 100))
    && (room.planId === undefined || (typeof room.planId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(room.planId)))
    && typeof room.visitedAt === "number" && Number.isFinite(room.visitedAt);
}
export function readRecentRooms(storage = browserStorage(), now = Date.now()): RecentRoom[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_ROOMS_KEY);
    const values: unknown = raw && raw.length <= 65536 ? JSON.parse(raw) : [];
    const seen = new Set<string>();
    const rooms = (Array.isArray(values) ? values : []).filter(validRoom)
      .filter(room => room.visitedAt <= now && room.visitedAt > now - MAX_AGE)
      .sort((a, b) => b.visitedAt - a.visitedAt)
      .filter(room => { if (seen.has(room.slug)) return false; seen.add(room.slug); return true; })
      .slice(0, MAX_ROOMS).map(({ slug, name, visitedAt, planId }) => ({ slug, name, visitedAt, ...(planId ? { planId } : {}) }));
    // Prune expired/invalid fields rather than retaining private extra data.
    storage.setItem(RECENT_ROOMS_KEY, JSON.stringify(rooms));
    return rooms;
  } catch { return []; }
}
export function rememberRoom(room: { slug: string; name: string | null; planId?: string }, storage = browserStorage(), now = Date.now()): boolean {
  const entry = { slug: room.slug, name: room.name, visitedAt: now, ...(room.planId !== undefined ? { planId: room.planId } : {}) };
  if (!storage || !validRoom(entry)) return false;
  try {
    const rooms = readRecentRooms(storage, now).filter(item => item.slug !== room.slug);
    storage.setItem(RECENT_ROOMS_KEY, JSON.stringify([entry, ...rooms].slice(0, MAX_ROOMS)));
    return true;
  } catch { return false; }
}
