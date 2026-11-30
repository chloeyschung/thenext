import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { accounts, users } from "../db/schema";

export function createProfileStore(database: typeof db) {
  return {
    async get(userId: string) {
      const [user] = await database.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
      if (!user) return null;
      const identities = await database.select({ provider: accounts.provider }).from(accounts).where(eq(accounts.userId, userId));
      return { name: user.name, providers: identities.map(row => row.provider) };
    },
    async updateName(userId: string, name: string) {
      const [user] = await database.update(users).set({ name }).where(eq(users.id, userId)).returning({ name: users.name });
      return user ?? null;
    },
  };
}
export const profileStore = createProfileStore(db);
