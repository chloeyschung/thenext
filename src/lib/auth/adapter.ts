import type { Adapter } from "next-auth/adapters";

export function identityOnlyAdapter(adapter: Adapter): Adapter {
  return {
    ...adapter,
    async linkAccount(account) {
      const { userId, provider, providerAccountId, type } = account;
      await adapter.linkAccount!({ userId, provider, providerAccountId, type });
    },
  };
}
