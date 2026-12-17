import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import type { SafeClient, SafeResponse } from "@redmarket/net";
import * as cheerio from "cheerio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MerchantAdapter } from "../src/adapters/types.ts";
import { clearRobotsCache } from "../src/fetcher.ts";
import { noPacer } from "../src/pacer.ts";
import { createCrawler, type StepResult } from "../src/run/crawler.ts";
import { integrationEnabled, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;
const tag = randomBytes(4).toString("hex");
const HOST = "www.example.test";
const log = { info: () => undefined, error: () => undefined };

const response = (body: string, status = 200): SafeResponse => ({
  status,
  url: `https://${HOST}/`,
  headers: new Headers(),
  body: new TextEncoder().encode(body),
  text: () => body,
});

const adapterFor = (slug: string): MerchantAdapter => ({
  slug,
  origin: `https://${HOST}`,
  hosts: [HOST],
  lists: [{ category: "gpu", url: `https://${HOST}/liste?page=1` }],
  skuFromUrl: (url) => /\/p\/([A-Za-z0-9]+)$/.exec(url)?.[1],
  parseList: (html) => {
    const $ = cheerio.load(html);
    return $("li[data-sku]")
      .map((_, element) => ({
        sku: $(element).attr("data-sku"),
        title: `ASUS GeForce RTX 5070 Test ${$(element).attr("data-sku")}`,
        url: `https://${HOST}/p/${$(element).attr("data-sku")}`,
        priceCents: 50000,
        currency: "EUR",
        availability: "in_stock",
      }))
      .get();
  },
  parseDetail: () => ({}),
});

const pageHtml = (slug: string, page: number, withNext: boolean, count = 3) => {
  const items = Array.from(
    { length: count },
    (_, index) => `<li data-sku="${slug}P${page}I${index}"></li>`,
  ).join("");
  const link = withNext ? `<a rel="next" href="/liste?page=${page + 1}">suivant</a>` : "";
  return `<ul>${items}</ul>${link}`;
};

run("parcours des pages de liste", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;
  const slugs: string[] = [];

  const merchant = async (name: string) => {
    const slug = `t${tag}${name}`;
    slugs.push(slug);
    await owner.query(
      "insert into merchant (slug, name, country, enabled) values ($1, 'Test', 'FR', true)",
      [slug],
    );
    return slug;
  };

  const cleanup = async () => {
    await owner.query(
      "delete from product where id in (select product_id from offer where merchant_id in (select id from merchant where slug = any($1)))",
      [slugs],
    );
    await owner.query(
      "delete from offer where merchant_id in (select id from merchant where slug = any($1))",
      [slugs],
    );
    await owner.query("delete from merchant where slug = any($1)", [slugs]);
  };

  afterAll(async () => {
    await cleanup();
    await ownerDb.close();
    await scraper.close();
  });
  beforeAll(() => undefined);

  const crawl = (
    slug: string,
    serve: (page: number) => string | null,
    requested: string[] = [],
  ) => {
    const client = {
      get: async (url: string) => {
        requested.push(url);
        if (url.endsWith("/robots.txt")) return response("User-agent: *\nDisallow: /compte\n");
        const page = Number(new URL(url).searchParams.get("page") ?? 1);
        const body = url.includes("/p/") ? "<html></html>" : serve(page);
        return body === null ? response("", 404) : response(body);
      },
      close: async () => undefined,
    } as unknown as SafeClient;
    clearRobotsCache();
    return createCrawler(adapterFor(slug), {
      db: scraper.db,
      client,
      log,
      pacer: noPacer,
      now: () => Date.now() + 24 * 3_600_000,
    });
  };

  const offers = async (slug: string) =>
    Number(
      (
        await owner.query(
          "select count(*)::int as n from offer where merchant_id = (select id from merchant where slug = $1)",
          [slug],
        )
      ).rows[0].n,
    );

  const listSteps = async (crawler: ReturnType<typeof crawl>, max = 120) => {
    const results: StepResult[] = [];
    for (let i = 0; i < max; i++) {
      const result = await crawler.step();
      results.push(result);
      if ((result.kind === "list" && result.finished) || result.kind === "error") break;
    }
    return results;
  };

  it("s'arrête quand il n'y a plus de lien suivant", async () => {
    const slug = await merchant("a");
    const crawler = crawl(slug, (page) => pageHtml(slug, page, page < 3));
    const results = await listSteps(crawler);
    const pages = results.flatMap((result) => (result.kind === "list" ? [result.page] : []));
    expect(pages).toEqual([1, 2, 3]);
    expect(await offers(slug)).toBe(9);
  });

  it("s'arrête sur une page vide ou introuvable", async () => {
    const slug = await merchant("b");
    const empty = crawl(slug, (page) => (page < 3 ? pageHtml(slug, page, true) : "<ul></ul>"));
    const results = await listSteps(empty);
    const last = results.at(-1);
    expect(last).toMatchObject({ kind: "list", page: 3, finished: true, offers: 0 });
    expect(await offers(slug)).toBe(6);

    const slugNotFound = await merchant("c");
    const missing = crawl(slugNotFound, (page) =>
      page < 2 ? pageHtml(slugNotFound, page, true) : null,
    );
    const stepsMissing = await listSteps(missing);
    expect(stepsMissing.at(-1)?.kind).toBe("error");
    expect(await offers(slugNotFound)).toBe(3);
    const status = await owner.query("select status from merchant where slug = $1", [slugNotFound]);
    expect(status.rows[0].status).toBe("ok");
  });

  it("s'arrête sur une page déjà vue", async () => {
    const slug = await merchant("d");
    const crawler = crawl(slug, (page) => pageHtml(slug, Math.min(page, 2), true));
    const results = await listSteps(crawler);
    const last = results.at(-1);
    expect(last).toMatchObject({ kind: "list", page: 3, finished: true });
    expect(await offers(slug)).toBe(6);
  });

  it("plafonne à 50 pages", async () => {
    const slug = await merchant("e");
    const requested: string[] = [];
    const crawler = crawl(slug, (page) => pageHtml(slug, page, true, 1), requested);
    const results = await listSteps(crawler, 400);
    const pages = results.flatMap((result) => (result.kind === "list" ? [result.page] : []));
    expect(Math.max(...pages)).toBe(50);
    expect(results.at(-1)).toMatchObject({ kind: "list", page: 50, finished: true });
    expect(requested.filter((url) => url.includes("/liste?page="))).toHaveLength(50);
    expect(await offers(slug)).toBe(50);
  });

  it("reprend un parcours interrompu au démarrage suivant", async () => {
    const slug = await merchant("g");
    const serve = (page: number) => pageHtml(slug, page, page < 4);
    const first = crawl(slug, serve);
    const firstKinds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const result = await first.step();
      firstKinds.push(result.kind === "list" ? `L${result.page}` : result.kind);
    }
    expect(firstKinds).toEqual(["L1", "detail", "detail", "L2", "detail"]);
    const restarted = crawl(slug, serve);
    const result = await restarted.step();
    expect(result).toMatchObject({ kind: "list", page: 1 });
  });

  it("ne relance pas une liste terminée depuis moins de 6 h après un redémarrage", async () => {
    const slug = await merchant("h");
    const serve = (page: number) => pageHtml(slug, page, page < 2);
    const first = crawl(slug, serve);
    await listSteps(first);
    const restarted = crawl(slug, serve);
    const result = await restarted.step();
    expect(result.kind).not.toBe("list");
  });

  it("alterne une page de liste pour deux fiches", async () => {
    const slug = await merchant("f");
    const crawler = crawl(slug, (page) => pageHtml(slug, page, page < 4));
    const kinds: string[] = [];
    for (let i = 0; i < 12; i++) {
      const result = await crawler.step();
      kinds.push(result.kind === "list" ? `L${result.page}` : result.kind);
      if (result.kind === "list" && result.finished) break;
    }
    expect(kinds).toEqual([
      "L1",
      "detail",
      "detail",
      "L2",
      "detail",
      "detail",
      "L3",
      "detail",
      "detail",
      "L4",
    ]);
  });
});
