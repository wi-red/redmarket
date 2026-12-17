import { describe, expect, it } from "vitest";
import { merchantAdapters } from "../src/adapters/merchants/index.ts";
import { detectBlock, detectEmptyPageChallenge } from "../src/block.ts";
import { fixture } from "./helpers.ts";

const CLOUDFLARE =
  "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>__cf_chl_opt</body></html>";
const DATADOME =
  '<html><body><script src="https://ct.captcha-delivery.com/c.js"></script></body></html>';

describe("détection de blocage", () => {
  it.each([403, 429])("statut %i", (status) => {
    expect(detectBlock(status, "")).toMatchObject({ blocked: true });
  });

  it("page de challenge Cloudflare", () => {
    expect(detectBlock(200, CLOUDFLARE)).toEqual({ blocked: true, reason: "challenge Cloudflare" });
  });

  it("page de challenge DataDome", () => {
    expect(detectBlock(200, DATADOME)).toEqual({ blocked: true, reason: "challenge DataDome" });
  });

  it("captcha sur une page sans offre", () => {
    expect(detectEmptyPageChallenge('<div class="g-recaptcha"></div>')).toMatchObject({
      blocked: true,
    });
  });

  it("aucune page enregistrée n'est prise pour un blocage", () => {
    for (const adapter of Object.values(merchantAdapters)) {
      for (const list of adapter.lists) {
        const html = fixture(`${adapter.slug}-${list.category}.html`);
        expect(detectBlock(200, html)).toEqual({ blocked: false });
      }
    }
  });
});
