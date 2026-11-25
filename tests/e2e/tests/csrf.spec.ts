import { expect, test } from "@playwright/test";
import { ORIGIN } from "../lib/clients.ts";
import { ECHO_PATH, parseEcho } from "../lib/echo.ts";

const post = (
  request: import("@playwright/test").APIRequestContext,
  headers: Record<string, string>,
) => request.post(ECHO_PATH, { headers, data: {}, failOnStatusCode: false });

test.describe("CSRF", () => {
  test("une requête cross-site est refusée", async ({ request }) => {
    expect((await post(request, { "sec-fetch-site": "cross-site", origin: ORIGIN })).status()).toBe(
      403,
    );
    expect((await post(request, { "sec-fetch-site": "same-site", origin: ORIGIN })).status()).toBe(
      403,
    );
    expect((await post(request, { "sec-fetch-site": "none" })).status()).toBe(403);
  });

  test("sans Sec-Fetch-Site, Origin est comparé à l'origine complète", async ({ request }) => {
    expect((await post(request, { origin: "https://evil.example" })).status()).toBe(403);
    expect((await post(request, { origin: "null" })).status()).toBe(403);
    expect((await post(request, { origin: "https://redmarket.test:8443" })).status()).toBe(403);
    expect((await post(request, { origin: "https://redmarket.test" })).status()).toBe(403);
    expect((await post(request, {})).status()).toBe(403);
    expect((await post(request, { origin: ORIGIN })).status()).toBe(200);
  });

  test("Origin et Sec-Fetch-Site arrivent jusqu'à Fastify", async ({ request }) => {
    const response = await post(request, { origin: ORIGIN, "sec-fetch-site": "same-origin" });
    expect(response.status()).toBe(200);
    const echo = parseEcho(await response.text());
    expect(echo.origin).toBe(ORIGIN);
    expect(echo.secFetchSite).toBe("same-origin");
  });

  test("un vrai navigateur envoie same-origin et passe", async ({ page }) => {
    await page.goto("/");
    const echo = await page.evaluate(async (path) => {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      return { status: response.status, text: await response.text() };
    }, ECHO_PATH);
    expect(echo.status).toBe(200);
    const parsed = parseEcho(echo.text);
    expect(parsed.secFetchSite).toBe("same-origin");
    expect(parsed.origin).toBe(ORIGIN);
  });

  test("un POST depuis une autre origine est refusé par Fastify", async ({ page }) => {
    await page.route("https://attacker.example/", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html><body>x</body></html>" }),
    );
    await page.goto("https://attacker.example/");
    const statuses: number[] = [];
    page.on("response", (response) => {
      if (response.url().endsWith(ECHO_PATH)) statuses.push(response.status());
    });
    await page.evaluate(
      ({ origin, path }) => {
        const form = document.createElement("form");
        form.method = "POST";
        form.action = `${origin}${path}`;
        form.enctype = "text/plain";
        document.body.append(form);
        form.submit();
      },
      { origin: ORIGIN, path: ECHO_PATH },
    );
    await expect.poll(() => statuses.length).toBeGreaterThan(0);
    expect(statuses).toEqual([403]);
  });
});
