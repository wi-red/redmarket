import { describe, expect, it } from "vitest";
import { isHardwareDeal, parseDealabsFeed } from "../src/adapters/deals/dealabs.ts";
import { fixture } from "./helpers.ts";

const item = (title: string, link: string, extra = "") =>
  `<item><category><![CDATA[High-Tech]]></category>${extra}<title><![CDATA[${title}]]></title><link>${link}</link><pubDate>Thu, 17 Dec 2026 09:44:03 +0100</pubDate><guid>${link}</guid></item>`;

const feed = (...items: string[]) =>
  `<?xml version="1.0"?><rss xmlns:pepper="http://www.pepper.com/rss" version="2.0"><channel><title>Dealabs</title>${items.join("")}</channel></rss>`;

describe("flux Dealabs enregistré", () => {
  const deals = parseDealabsFeed(fixture("dealabs-rss.xml"));

  it("lit les deals avec permalien Dealabs sans paramètres", () => {
    expect(deals.length).toBeGreaterThanOrEqual(25);
    for (const deal of deals) {
      expect(deal.url).toMatch(/^https:\/\/www\.dealabs\.com\/[a-z0-9-]+\/[a-z0-9-]+$/);
      expect(deal.url).not.toContain("?");
      expect(deal.externalId).toMatch(/^\d+$/);
    }
  });

  it("prend le prix dans le champ du marchand", () => {
    const first = deals[0];
    expect(first?.priceCents).toBe(20950);
    expect(first?.merchantName).toBe("Fnac");
  });
});

describe("filtre matériel PC", () => {
  const make = (title: string, category = "High-Tech") => ({
    externalId: "1",
    title,
    url: "https://www.dealabs.com/bons-plans/x-1",
    priceCents: null,
    merchantName: null,
    category,
    publishedAt: new Date(),
  });

  it("garde composants et périphériques PC", () => {
    for (const title of [
      "Carte graphique MSI GeForce RTX 5070 Ti 16G - 799€",
      "AMD Ryzen 7 9800X3D (Vendeur Tiers)",
      "SSD interne Samsung 990 EVO Plus 2 To NVMe M.2",
      "Mémoire PC RAM 32 Go (2x16Go) DDR5 6400Mhz",
      'Écran PC gaming 27" 1440p 165 Hz',
      "Alimentation PC Corsair RM850e modulaire ATX 3.1",
    ]) {
      expect(isHardwareDeal(make(title)), title).toBe(true);
    }
    expect(isHardwareDeal(make("Souris gaming Logitech G502", "Consoles & Jeux vidéo"))).toBe(true);
  });

  it("écarte le reste du High-Tech", () => {
    for (const title of [
      "Smartphone Samsung Galaxy S25 128 Go",
      'TV LG OLED 55" 4K',
      "Forfait mobile 100 Go à 9,99€/mois",
      "Apple AirPods Pro 3",
      "Routeur Wi-Fi 7 Asus RT-BE55",
      "Tablette Samsung Galaxy Tab S10 FE",
      "Cyberpunk 2077 sur PC (Dématérialisé)",
    ]) {
      expect(isHardwareDeal(make(title)), title).toBe(false);
    }
    expect(isHardwareDeal(make("Carte graphique RTX 5070", "Maison & Habitat"))).toBe(false);
  });
});

describe("flux Dealabs synthétique", () => {
  it("garde les deals matériel et écarte les autres", () => {
    const deals = parseDealabsFeed(
      feed(
        item(
          "Carte graphique Gigabyte RTX 5070 - 549,99€",
          "https://www.dealabs.com/bons-plans/carte-5070-3000001",
          '<pepper:merchant name="LDLC" price="549,99€"/>',
        ),
        item("Aspirateur robot - 199€", "https://www.dealabs.com/bons-plans/aspirateur-3000002"),
      ),
    );
    expect(deals.filter(isHardwareDeal).map((deal) => deal.externalId)).toEqual(["3000001"]);
    expect(deals[0]?.priceCents).toBe(54999);
  });

  it("prix tiré du titre quand le champ manque", () => {
    const [deal] = parseDealabsFeed(
      feed(item("SSD NVMe 2 To à 119,90 €", "https://www.dealabs.com/bons-plans/ssd-3000003")),
    );
    expect(deal?.priceCents).toBe(11990);
  });

  it("n'accepte que des permaliens dealabs en https", () => {
    const deals = parseDealabsFeed(
      feed(
        item("RTX 5070", "https://evil.example/bons-plans/rtx-3000004"),
        item("RTX 5070", "http://www.dealabs.com/bons-plans/rtx-3000005"),
        item("RTX 5070", "javascript:alert(1)"),
      ),
    );
    expect(deals).toEqual([]);
  });

  it("neutralise balises, entités et caractères de contrôle du titre", () => {
    const [deal] = parseDealabsFeed(
      feed(
        item(
          "RTX 5070 &lt;script&gt;alert(1)&lt;/script&gt;‮ Tom &amp; Jerry",
          "https://www.dealabs.com/bons-plans/x-3000006",
        ),
      ),
    );
    expect(deal?.title).not.toMatch(/[<>\p{Cf}]/u);
    expect(deal?.title).toContain("Tom & Jerry");
  });

  it("ne développe pas les entités déclarées dans le document", () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY boom "AAAAAAAAAA">]><rss version="2.0"><channel><title>x</title><item><title>&boom; RTX 5070</title><link>https://www.dealabs.com/bons-plans/y-3000007</link><pubDate>Thu, 17 Dec 2026 09:44:03 +0100</pubDate><guid>https://www.dealabs.com/bons-plans/y-3000007</guid></item></channel></rss>`;
    const [deal] = parseDealabsFeed(xml);
    expect(deal?.title).not.toContain("AAAAAAAAAA");
  });

  it("renvoie une liste vide pour un document invalide", () => {
    expect(parseDealabsFeed("<html>pas du xml")).toEqual([]);
    expect(parseDealabsFeed("")).toEqual([]);
  });
});
