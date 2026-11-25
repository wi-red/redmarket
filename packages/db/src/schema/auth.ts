import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  char,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { citext, timestamptz } from "./columns.ts";

export const user = pgTable(
  "user",
  {
    id: uuid().primaryKey().defaultRandom(),
    email: citext().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    name: varchar({ length: 50 }).notNull(),
    image: text(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
    lastActiveAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    check("user_image_always_null", sql`${t.image} is null`),
    check("user_email_length", sql`length(${t.email}::text) <= 254`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: uuid().primaryKey().defaultRandom(),
    token: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamptz().notNull(),
    ipAddress: varchar({ length: 45 }),
    userAgent: varchar({ length: 512 }),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("session_user_id_idx").on(t.userId),
    index("session_expires_at_idx").on(t.expiresAt),
  ],
);

export const account = pgTable(
  "account",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    providerId: varchar({ length: 50 }).notNull(),
    accountId: varchar({ length: 255 }).notNull(),
    password: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamptz(),
    refreshTokenExpiresAt: timestamptz(),
    scope: text(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    unique("account_provider_account_unique").on(t.providerId, t.accountId),
    index("account_user_id_idx").on(t.userId),
    check(
      "account_oauth_tokens_always_null",
      sql`${t.accessToken} is null and ${t.refreshToken} is null and ${t.idToken} is null`,
    ),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: uuid().primaryKey().defaultRandom(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("verification_identifier_idx").on(t.identifier),
    index("verification_expires_at_idx").on(t.expiresAt),
  ],
);

export const emailTokenUse = pgTable(
  "email_token_use",
  {
    tokenFingerprint: char({ length: 64 }).primaryKey(),
    purpose: varchar({ length: 50 }).notNull(),
    usedAt: timestamptz().notNull().defaultNow(),
    expiresAt: timestamptz().notNull(),
  },
  (t) => [index("email_token_use_expires_at_idx").on(t.expiresAt)],
);

export const userSettings = pgTable("user_settings", {
  userId: uuid()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  emailNotifications: boolean().notNull().default(true),
  pushNotifications: boolean().notNull().default(false),
});

export const securityEventType = pgEnum("security_event_type", [
  "login_success",
  "login_failure",
  "password_reset_request",
  "password_reset",
  "password_change",
  "email_change",
  "email_verified",
  "oauth_link",
  "session_revoked",
  "account_deletion",
  "import_token_created",
  "password_check_unavailable",
]);

export const securityEvent = pgTable(
  "security_event",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    userId: uuid().references(() => user.id, { onDelete: "set null" }),
    type: securityEventType().notNull(),
    ipHash: varchar({ length: 64 }),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("security_event_user_created_idx").on(t.userId, t.createdAt),
    index("security_event_created_at_idx").on(t.createdAt),
  ],
);
