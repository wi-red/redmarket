import { z } from "zod";

const isDev = process.env.NODE_ENV !== "production";

const hostnameNotLocalhost = (value: string) => new URL(value).hostname !== "localhost";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z
    .url()
    .refine((value) => new URL(value).origin === value, "APP_URL doit être une origine sans chemin")
    .refine((value) => hostnameNotLocalhost(value), "localhost interdit")
    .refine((value) => isDev || value.startsWith("https://"), "https obligatoire en production"),
  API_INTERNAL_URL: z
    .url()
    .refine((value) => new URL(value).origin === value, "API_INTERNAL_URL doit être une origine")
    .refine((value) => hostnameNotLocalhost(value), "utiliser 127.0.0.1, jamais localhost"),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const withDefaults = isDev
    ? {
        APP_URL: "https://redmarket.test:8443",
        API_INTERNAL_URL: "http://127.0.0.1:3001",
        ...Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined)),
      }
    : source;
  return schema.parse(withDefaults);
}

export const loadEnv = () => parseEnv(process.env);
