import { describe, expect, it } from "vitest";
import {
  emailJobSchema,
  maintenanceJobSchema,
  scrapeDealsJobSchema,
  scrapeMerchantJobSchema,
} from "../src/payloads.ts";

describe("emailJobSchema", () => {
  it("accepte un email de vérification", () => {
    const job = emailJobSchema.parse({
      template: "verify_email",
      to: "Alice@Example.test",
      url: "https://redmarket.test:8443/verification?token=abc",
    });
    expect(job.to).toBe("alice@example.test");
  });

  it("refuse un lien non https", () => {
    expect(
      emailJobSchema.safeParse({ template: "verify_email", to: "a@b.test", url: "http://x.test/" })
        .success,
    ).toBe(false);
  });

  it("refuse un champ supplémentaire (aucune donnée utilisateur dans les emails)", () => {
    expect(
      emailJobSchema.safeParse({
        template: "email_taken",
        to: "a@b.test",
        name: "Mallory <script>",
      }).success,
    ).toBe(false);
  });

  it("refuse un modèle inconnu", () => {
    expect(emailJobSchema.safeParse({ template: "spam", to: "a@b.test" }).success).toBe(false);
  });

  it("refuse un destinataire invalide ou contenant un saut de ligne", () => {
    expect(
      emailJobSchema.safeParse({ template: "email_taken", to: "a@b.test\r\nBcc: x@y.test" })
        .success,
    ).toBe(false);
  });
});

describe("maintenanceJobSchema", () => {
  it("accepte une tâche connue seulement", () => {
    expect(maintenanceJobSchema.safeParse({ task: "purge_sessions" }).success).toBe(true);
    expect(maintenanceJobSchema.safeParse({ task: "drop_database" }).success).toBe(false);
  });
});

describe("payloads de scraping", () => {
  it("accepte un slug de marchand et refuse une URL", () => {
    expect(scrapeMerchantJobSchema.safeParse({ merchant: "ldlc" }).success).toBe(true);
    expect(scrapeMerchantJobSchema.safeParse({ merchant: "https://evil.test/" }).success).toBe(
      false,
    );
    expect(scrapeMerchantJobSchema.safeParse({ merchant: "ldlc", url: "x" }).success).toBe(false);
  });

  it("accepte un slug de source de deals", () => {
    expect(scrapeDealsJobSchema.safeParse({ source: "dealabs" }).success).toBe(true);
    expect(scrapeDealsJobSchema.safeParse({ source: "../x" }).success).toBe(false);
  });
});
