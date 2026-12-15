import { randomBytes } from "node:crypto";
import type { Database } from "@redmarket/db";
import { account, emailTokenUse, session, user, userSettings, verification } from "@redmarket/db";
import type { ApiEnv } from "@redmarket/shared";
import { displayNameSchema } from "@redmarket/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { and, eq, ne } from "drizzle-orm";

import type { Redis } from "ioredis";
import { hmacHex, normalizeEmail } from "../lib/hmac.ts";
import { clearLoginFailures, isAccountLocked, recordLoginFailure } from "./lockout.ts";
import type { SendMail } from "./mail.ts";
import { checkPassword } from "./pwned.ts";
import type { RecordSecurityEvent } from "./security-events.ts";
import { createAuthRateLimitStorage } from "./storage.ts";
import { decodeTokenPayload, tokenFingerprint, verifySignedToken } from "./token.ts";

export const AUTH_BASE_PATH = "/api/auth";

export const AUTH_RATE_RULES = {
  "/sign-in/email": { window: 900, max: 20 },
  "/sign-up/email": { window: 3600, max: 5 },
  "/request-password-reset": { window: 3600, max: 5 },
  "/reset-password": { window: 3600, max: 10 },
  "/send-verification-email": { window: 3600, max: 5 },
  "/change-email": { window: 3600, max: 5 },
  "/change-password": { window: 3600, max: 10 },
  "/delete-user": { window: 3600, max: 5 },
} as const;

const FRESH_SESSION_SECONDS = 600;
export const SESSION_ABSOLUTE_MS = 30 * 24 * 3600 * 1000;
const SAFE_NAME_FALLBACK = "Utilisateur";

export type AuthDeps = {
  env: ApiEnv;
  db: Database;
  rateLimitRedis: Redis;
  countersRedis: Redis;
  sendMail: SendMail;
  recordEvent: RecordSecurityEvent;
  log: { warn: (message: string) => void; error: (message: string) => void };
  fetchImpl?: typeof fetch;
};

const REDIRECT_PARAMS = [
  "callbackURL",
  "newUserCallbackURL",
  "errorCallbackURL",
  "redirectTo",
] as const;

function hasForbiddenChar(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f || char === "\\") {
      return true;
    }
  }
  return false;
}

export function isSafeRedirect(value: unknown, appOrigin: string): boolean {
  if (value === undefined || value === null || value === "") {
    return true;
  }
  if (typeof value !== "string" || value.length > 2048 || hasForbiddenChar(value)) {
    return false;
  }
  if (value.startsWith("/")) {
    return !value.startsWith("//");
  }
  try {
    return new URL(value).origin === appOrigin;
  } catch {
    return false;
  }
}

export function sanitizeProfileName(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .normalize("NFC")
    .replace(/[^\p{L} '-]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 50)
    .trim();
  const parsed = displayNameSchema.safeParse(cleaned);
  return parsed.success ? parsed.data : SAFE_NAME_FALLBACK;
}

function clientIpOf(
  ctx: { request?: Request; headers?: Headers } | null | undefined,
): string | undefined {
  return (
    ctx?.request?.headers.get("x-rm-client-ip") ?? ctx?.headers?.get("x-rm-client-ip") ?? undefined
  );
}

function genericInvalidLogin(): never {
  throw APIError.from("UNAUTHORIZED", {
    code: "INVALID_EMAIL_OR_PASSWORD",
    message: "Invalid email or password",
  });
}

export function createAuth(deps: AuthDeps) {
  const { env, db, countersRedis, sendMail, recordEvent, log } = deps;
  const origin = env.APP_URL;
  const link = (path: string, token: string) =>
    `${origin}${path}?token=${encodeURIComponent(token)}`;
  const accountKey = (email: string) => hmacHex(env.EMAIL_HMAC_KEY, normalizeEmail(email));

  const trySend = async (job: Parameters<SendMail>[0]) => {
    try {
      await sendMail(job);
    } catch {
      log.error("publication de l'email impossible");
    }
  };

  const screenPassword = async (password: string, ip: string | undefined) => {
    let cause = "network";
    const result = await checkPassword(password, {
      fetchImpl: deps.fetchImpl,
      onUnavailable: (value) => {
        cause = value;
      },
    });
    if (result === "unavailable") {
      log.warn(`pwned passwords indisponible (${cause}) : inscription autorisée`);
      await recordEvent({ type: "password_check_unavailable", ip });
    }
    return result;
  };

  const hasProvider = (id?: string, secret?: string) => Boolean(id && secret);

  const socialProviders = {
    ...(hasProvider(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET)
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID as string,
            clientSecret: env.GOOGLE_CLIENT_SECRET as string,
            scope: ["openid", "email", "profile"],
            mapProfileToUser: (profile: { name?: string }) => ({
              name: sanitizeProfileName(profile.name),
            }),
          },
        }
      : {}),
    ...(hasProvider(env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET)
      ? {
          discord: {
            clientId: env.DISCORD_CLIENT_ID as string,
            clientSecret: env.DISCORD_CLIENT_SECRET as string,
            scope: ["identify", "email"],
            mapProfileToUser: (profile: { global_name?: string | null; username?: string }) => ({
              name: sanitizeProfileName(profile.global_name ?? profile.username),
            }),
          },
        }
      : {}),
  };

  const auth = betterAuth({
    appName: "RedMarket",
    baseURL: origin,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [origin],
    telemetry: { enabled: false },
    logger: {
      level: "error",
      log: (level, message) => {
        if (level === "error") {
          log.error(String(message).slice(0, 200));
        }
      },
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 1800,
      revokeSessionsOnPasswordReset: true,
      autoSignIn: false,
      sendResetPassword: async ({ user: target, token }) => {
        await trySend({
          template: "reset_password",
          to: target.email,
          url: link("/reinitialisation", token),
        });
      },
      onPasswordReset: async ({ user: target }) => {
        await db.update(user).set({ emailVerified: true }).where(eq(user.id, target.id));
        await recordEvent({ type: "password_reset", userId: target.id });
      },
      onExistingUserSignUp: async ({ user: target }) => {
        const context = await auth.$context;
        const token = randomBytes(24).toString("base64url");
        await context.internalAdapter.createVerificationValue({
          value: target.id,
          identifier: `reset-password:${token}`,
          expiresAt: new Date(Date.now() + 1_800_000),
        });
        await trySend({
          template: "signup_attempt",
          to: target.email,
          url: link("/reinitialisation", token),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: 3600,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user: target, token }) => {
        const payload = decodeTokenPayload(token);
        if (payload?.requestType === "change-email-verification") {
          await trySend({
            template: "change_email_confirm",
            to: target.email,
            url: link("/confirmation-email", token),
          });
          return;
        }
        await trySend({
          template: "verify_email",
          to: target.email,
          url: link("/verification", token),
        });
      },
      afterEmailVerification: async (target) => {
        await recordEvent({ type: "email_verified", userId: target.id });
      },
    },
    verification: { storeIdentifier: "hashed" },
    user: {
      changeEmail: {
        enabled: true,
        updateEmailWithoutVerification: false,
        sendChangeEmailConfirmation: async ({ user: target, token }) => {
          await trySend({
            template: "change_email_approve",
            to: target.email,
            url: link("/confirmation-email", token),
          });
        },
      },
      deleteUser: {
        enabled: true,
        deleteTokenExpiresIn: 3600,
        sendDeleteAccountVerification: async ({ user: target, token }) => {
          await trySend({
            template: "delete_account",
            to: target.email,
            url: link("/confirmation-suppression", token),
          });
        },
        afterDelete: async () => {
          await recordEvent({ type: "account_deletion", userId: null });
        },
      },
    },
    socialProviders,
    account: {
      accountLinking: { enabled: true, trustedProviders: [], allowDifferentEmails: false },
      updateAccountOnSignIn: false,
    },
    session: {
      expiresIn: 7 * 24 * 3600,
      updateAge: 24 * 3600,
      freshAge: FRESH_SESSION_SECONDS,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: AUTH_RATE_RULES,
      customStorage: createAuthRateLimitStorage(deps.rateLimitRedis),
    },
    advanced: {
      useSecureCookies: true,
      ipAddress: { ipAddressHeaders: ["x-rm-client-ip"], ipv6Subnet: 64 },
      database: { generateId: "uuid" },
      defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
      crossSubDomainCookies: { enabled: false },
    },
    onAPIError: { errorURL: `${origin}/connexion` },
    disabledPaths: [
      "/verify-email",
      "/delete-user/callback",
      "/update-user",
      "/link-social",
      "/unlink-account",
      "/list-accounts",
      "/get-access-token",
      "/refresh-token",
      "/account-info",
      "/verify-password",
      "/revoke-session",
      "/revoke-sessions",
      "/update-session",
      "/ok",
      "/error",
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (target) => ({
            data: { ...target, image: null, name: sanitizeProfileName(target.name) },
          }),
          after: async (target) => {
            await db.insert(userSettings).values({ userId: target.id }).onConflictDoNothing();
          },
        },
        update: {
          before: async (target) => {
            const data: Record<string, unknown> = { ...target, image: null };
            if (typeof target.name === "string") {
              data.name = sanitizeProfileName(target.name);
            }
            return { data };
          },
        },
      },
      account: {
        create: {
          before: async (target) => {
            const data = { ...target, accessToken: null, refreshToken: null, idToken: null };
            if (target.providerId !== "credential") {
              const owner = (
                await db.select().from(user).where(eq(user.id, target.userId)).limit(1)
              )[0];
              const credential = (
                await db
                  .select({ id: account.id })
                  .from(account)
                  .where(
                    and(eq(account.userId, target.userId), eq(account.providerId, "credential")),
                  )
                  .limit(1)
              )[0];
              if (owner && !owner.emailVerified && credential) {
                await db.delete(account).where(eq(account.id, credential.id));
                await db.delete(session).where(eq(session.userId, target.userId));
                await recordEvent({ type: "session_revoked", userId: target.userId });
              }
            }
            return { data };
          },
          after: async (target) => {
            if (target.providerId !== "credential") {
              await recordEvent({ type: "oauth_link", userId: target.userId });
            }
          },
        },
        update: {
          before: async (target) => ({
            data: { ...target, accessToken: null, refreshToken: null, idToken: null },
          }),
        },
      },
      session: {
        create: {
          after: async (target) => {
            await db
              .update(user)
              .set({ lastActiveAt: new Date() })
              .where(eq(user.id, target.userId));
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const body = (ctx.body ?? {}) as Record<string, unknown>;
        const query = (ctx.query ?? {}) as Record<string, unknown>;

        for (const name of REDIRECT_PARAMS) {
          if (!isSafeRedirect(body[name], origin) || !isSafeRedirect(query[name], origin)) {
            throw APIError.from("FORBIDDEN", {
              code: "INVALID_REDIRECT_URL",
              message: "Invalid redirect URL",
            });
          }
        }

        if (ctx.path === "/sign-up/email") {
          if (displayNameSchema.safeParse(body.name).success === false) {
            throw APIError.from("BAD_REQUEST", { code: "INVALID_NAME", message: "Invalid name" });
          }
          if (
            typeof body.password === "string" &&
            (await screenPassword(body.password, clientIpOf(ctx))) === "compromised"
          ) {
            throw APIError.from("BAD_REQUEST", {
              code: "PASSWORD_COMPROMISED",
              message:
                "The password you entered has been compromised. Please choose a different password.",
            });
          }
          if (body.image !== undefined && body.image !== null && body.image !== "") {
            throw APIError.from("BAD_REQUEST", { code: "INVALID_INPUT", message: "Invalid input" });
          }
        }

        if (ctx.path === "/change-password" || ctx.path === "/reset-password") {
          const candidate = body.newPassword;
          if (
            typeof candidate === "string" &&
            (await screenPassword(candidate, clientIpOf(ctx))) === "compromised"
          ) {
            throw APIError.from("BAD_REQUEST", {
              code: "PASSWORD_COMPROMISED",
              message:
                "The password you entered has been compromised. Please choose a different password.",
            });
          }
          if (ctx.path === "/change-password") {
            return { context: { body: { ...body, revokeOtherSessions: true } } };
          }
        }

        if (ctx.path === "/sign-in/email" && typeof body.email === "string") {
          if (await isAccountLocked(countersRedis, accountKey(body.email))) {
            await ctx.context.password.hash(String(body.password ?? ""));
            await recordEvent({ type: "login_failure", ip: clientIpOf(ctx) });
            genericInvalidLogin();
          }
        }

        if (ctx.path === "/verify-email") {
          const token = String((ctx.query as { token?: string } | undefined)?.token ?? "");
          const payload = verifySignedToken(ctx.context.secret, token);
          if (payload) {
            const expiresAt = new Date(
              (payload.exp ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
            );
            const inserted = await db
              .insert(emailTokenUse)
              .values({
                tokenFingerprint: tokenFingerprint(token),
                purpose: payload.requestType ?? "verify_email",
                expiresAt,
              })
              .onConflictDoNothing()
              .returning({ fingerprint: emailTokenUse.tokenFingerprint });
            if (inserted.length === 0) {
              throw APIError.from("BAD_REQUEST", {
                code: "INVALID_TOKEN",
                message: "Invalid token",
              });
            }
          }
        }

        if (ctx.path === "/delete-user") {
          const current = await getSessionUser(ctx);
          if (!current) {
            return;
          }
          const credential = (await ctx.context.internalAdapter.findAccounts(current.userId)).find(
            (item) => item.providerId === "credential" && item.password,
          );
          if (credential && typeof body.password !== "string") {
            throw APIError.from("BAD_REQUEST", {
              code: "PASSWORD_REQUIRED",
              message: "Password required",
            });
          }
          if (
            !body.token &&
            Date.now() - current.createdAt.getTime() > FRESH_SESSION_SECONDS * 1000
          ) {
            throw APIError.from("BAD_REQUEST", {
              code: "SESSION_EXPIRED",
              message: "Session expired",
            });
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const returned = ctx.context.returned;
        const failed = isAPIError(returned);
        const ip = clientIpOf(ctx);
        const body = (ctx.body ?? {}) as Record<string, unknown>;

        if (ctx.path === "/sign-in/email" && typeof body.email === "string") {
          const key = accountKey(body.email);
          const found = await ctx.context.internalAdapter.findUserByEmail(
            normalizeEmail(body.email),
          );
          if (failed && returned.statusCode === 401) {
            if (found) {
              await recordLoginFailure(countersRedis, key);
            }
            await recordEvent({ type: "login_failure", userId: found?.user.id ?? null, ip });
          } else if (!failed && found) {
            await clearLoginFailures(countersRedis, key);
            await recordEvent({ type: "login_success", userId: found.user.id, ip });
          }
        }

        if (ctx.path === "/request-password-reset" && !failed && typeof body.email === "string") {
          const found = await ctx.context.internalAdapter.findUserByEmail(
            normalizeEmail(body.email),
          );
          await recordEvent({ type: "password_reset_request", userId: found?.user.id ?? null, ip });
        }

        if (ctx.path === "/change-password" && !failed) {
          const current = await getSessionUser(ctx);
          await recordEvent({ type: "password_change", userId: current?.userId ?? null, ip });
        }

        if (ctx.path === "/change-email" && !failed && typeof body.newEmail === "string") {
          const target = await ctx.context.internalAdapter.findUserByEmail(
            normalizeEmail(body.newEmail),
          );
          if (target) {
            await trySend({ template: "email_taken", to: target.user.email });
          }
        }

        if (ctx.path === "/get-session" && !failed && returned && typeof returned === "object") {
          const current = returned as { session?: { id: string; createdAt: string | Date } };
          if (
            current.session &&
            Date.now() - new Date(current.session.createdAt).getTime() > SESSION_ABSOLUTE_MS
          ) {
            await db.delete(session).where(eq(session.id, current.session.id));
            return ctx.json(null);
          }
        }

        if (ctx.path === "/sign-out" && !failed) {
          await recordEvent({ type: "session_revoked", ip });
        }

        if (ctx.path === "/revoke-other-sessions" && !failed) {
          await recordEvent({ type: "session_revoked", ip });
        }
      }),
    },
  });

  async function getSessionUser(ctx: {
    request?: Request;
    headers?: Headers;
  }): Promise<{ userId: string; createdAt: Date } | undefined> {
    const headers = ctx.request?.headers ?? ctx.headers;
    if (!headers) {
      return undefined;
    }
    const current = await auth.api.getSession({ headers });
    if (!current) {
      return undefined;
    }
    return { userId: current.user.id, createdAt: new Date(current.session.createdAt) };
  }

  return auth;
}

export type Auth = ReturnType<typeof createAuth>;

export async function revokeOtherSessions(db: Database, userId: string, keepToken?: string) {
  await db
    .delete(session)
    .where(
      keepToken
        ? and(eq(session.userId, userId), ne(session.token, keepToken))
        : eq(session.userId, userId),
    );
}
