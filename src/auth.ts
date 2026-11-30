import "server-only";
import NextAuth from "next-auth";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { db } from "./lib/db/client";
import { accounts, sessions, users } from "./lib/db/schema";
import { buildAuthConfig } from "./lib/auth/config";
import { identityOnlyAdapter } from "./lib/auth/adapter";

const adapter = identityOnlyAdapter(DrizzleAdapter(db, {
  usersTable: users,
  accountsTable: accounts,
  sessionsTable: sessions,
}));
export const { handlers, auth, signIn, signOut } = NextAuth(buildAuthConfig(process.env, adapter));
