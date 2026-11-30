import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { savedLocations } from "../db/schema";
import type { SavedPlaceInput } from "./http";

const publicColumns = {
  id: savedLocations.id, kind: savedLocations.kind, label: savedLocations.label,
  addressLabel: savedLocations.addressLabel, detail: savedLocations.detail,
  lat: savedLocations.lat, lng: savedLocations.lng,
};
export function createSavedPlaceStore(database: typeof db) {
  return {
    list(userId: string) {
      return database.select(publicColumns).from(savedLocations).where(eq(savedLocations.userId, userId)).orderBy(asc(savedLocations.createdAt), asc(savedLocations.id));
    },
    async create(userId: string, input: SavedPlaceInput) {
      const [place] = await database.insert(savedLocations).values({ ...input, userId }).returning(publicColumns);
      return place;
    },
    async update(userId: string, id: string, input: SavedPlaceInput) {
      const [place] = await database.update(savedLocations).set(input).where(and(eq(savedLocations.id, id), eq(savedLocations.userId, userId))).returning(publicColumns);
      return place ?? null;
    },
    async remove(userId: string, id: string) {
      const rows = await database.delete(savedLocations).where(and(eq(savedLocations.id, id), eq(savedLocations.userId, userId))).returning({ id: savedLocations.id });
      return rows.length === 1;
    },
  };
}
export const savedPlaceStore = createSavedPlaceStore(db);
