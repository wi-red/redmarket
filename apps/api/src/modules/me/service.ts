import type { ExportResponse, MeResponse } from "@redmarket/shared";
import type { MeRepository } from "./repository.ts";

export function createMeService(repository: MeRepository) {
  async function toMe(
    userId: string,
  ): Promise<(MeResponse & { hasPassword: boolean }) | undefined> {
    const [account, settings, hasPassword] = await Promise.all([
      repository.findUser(userId),
      repository.findSettings(userId),
      repository.hasPassword(userId),
    ]);
    if (!account) {
      return undefined;
    }
    return {
      user: {
        id: account.id,
        email: account.email,
        emailVerified: account.emailVerified,
        name: account.name,
        createdAt: account.createdAt.toISOString(),
      },
      settings: {
        emailNotifications: settings?.emailNotifications ?? true,
        pushNotifications: settings?.pushNotifications ?? false,
      },
      hasPassword,
    };
  }

  return {
    getMe: toMe,
    async updateSettings(
      userId: string,
      values: { emailNotifications?: boolean; pushNotifications?: boolean },
    ) {
      const defined = Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== undefined),
      );
      if (Object.keys(defined).length > 0) {
        await repository.upsertSettings(userId, defined);
      }
      return toMe(userId);
    },
    async exportData(userId: string): Promise<ExportResponse | undefined> {
      const me = await toMe(userId);
      if (!me) {
        return undefined;
      }
      const [accounts, sessions] = await Promise.all([
        repository.listAccounts(userId),
        repository.listSessions(userId),
      ]);
      return {
        exportedAt: new Date().toISOString(),
        user: me.user,
        settings: me.settings,
        accounts: accounts.map((item) => ({
          providerId: item.providerId,
          createdAt: item.createdAt.toISOString(),
        })),
        sessions: sessions.map((item) => ({
          createdAt: item.createdAt.toISOString(),
          expiresAt: item.expiresAt.toISOString(),
          userAgent: item.userAgent,
        })),
        orders: [],
        profiles: [],
        pushSubscriptions: [],
        advisorRequests: [],
      };
    },
  };
}

export type MeService = ReturnType<typeof createMeService>;
