import Kakao from "next-auth/providers/kakao";
import type { NextAuthConfig } from "next-auth";
import type { Adapter } from "next-auth/adapters";
import { safeAuthDiagnostic } from "./diagnostics";

type Environment = Record<string, string | undefined>;
export function kakaoAvailable(env: Environment = process.env) {
  return Boolean(env.AUTH_SECRET?.trim() && (env.AUTH_KAKAO_ID?.trim() || env.KAKAO_REST_API_KEY?.trim()) && env.AUTH_KAKAO_SECRET?.trim() && env.POSTGRES_URL?.trim());
}

export function buildAuthConfig(env: Environment, adapter: Adapter): NextAuthConfig {
  return {
    adapter,
    secret: env.AUTH_SECRET,
    basePath: "/api/auth",
    trustHost: true,
    logger: { error(error) { console.error("[auth]", JSON.stringify(safeAuthDiagnostic(error))); } },
    session: { strategy: "database", maxAge: 30 * 24 * 60 * 60 },
    pages: { signIn: "/signin", error: "/signin" },
    providers: kakaoAvailable(env) ? [Kakao({
      clientId: env.AUTH_KAKAO_ID || env.KAKAO_REST_API_KEY,
      clientSecret: env.AUTH_KAKAO_SECRET,
      checks: ["state"],
      allowDangerousEmailAccountLinking: false,
    })] : [],
    callbacks: {
      session({ session, user }) {
        // Only the account identifier and display name are exposed to the browser.
        return { expires: session.expires, user: { id: user.id, name: user.name } };
      },
    },
  };
}
