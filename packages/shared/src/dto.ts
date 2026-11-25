import { z } from "zod";
import { uuidSchema } from "./common.ts";

export const userDtoSchema = z.object({
  id: uuidSchema,
  email: z.string(),
  emailVerified: z.boolean(),
  name: z.string(),
  createdAt: z.string(),
});

export const userSettingsDtoSchema = z.object({
  emailNotifications: z.boolean(),
  pushNotifications: z.boolean(),
});

export const meResponseSchema = z.object({
  user: userDtoSchema,
  settings: userSettingsDtoSchema,
});

export const updateSettingsSchema = z.strictObject({
  emailNotifications: z.boolean().optional(),
  pushNotifications: z.boolean().optional(),
});

export const exportResponseSchema = z.object({
  exportedAt: z.string(),
  user: userDtoSchema,
  settings: userSettingsDtoSchema,
  accounts: z.array(z.object({ providerId: z.string(), createdAt: z.string() })),
  sessions: z.array(
    z.object({
      createdAt: z.string(),
      expiresAt: z.string(),
      userAgent: z.string().nullable(),
    }),
  ),
  orders: z.array(z.unknown()),
  profiles: z.array(z.unknown()),
  pushSubscriptions: z.array(z.unknown()),
  advisorRequests: z.array(z.unknown()),
});

export type UserDto = z.infer<typeof userDtoSchema>;
export type UserSettingsDto = z.infer<typeof userSettingsDtoSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
export type ExportResponse = z.infer<typeof exportResponseSchema>;
