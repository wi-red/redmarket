import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

describe("parseEnv", () => {
  it("fournit les valeurs de dev par défaut", () => {
    const env = parseEnv({ NODE_ENV: "development" });
    expect(env.API_INTERNAL_URL).toBe("http://127.0.0.1:3001");
    expect(env.APP_URL).toBe("https://redmarket.test:8443");
  });

  it("refuse localhost pour l'API interne", () => {
    expect(() => parseEnv({ API_INTERNAL_URL: "http://localhost:3001" })).toThrow();
  });

  it("refuse localhost pour APP_URL", () => {
    expect(() => parseEnv({ APP_URL: "https://localhost:8443" })).toThrow();
  });

  it("refuse une URL avec chemin", () => {
    expect(() => parseEnv({ API_INTERNAL_URL: "http://127.0.0.1:3001/api" })).toThrow();
  });
});
