import { randomBytes } from "node:crypto";
import { expect, request as playwrightRequest, test } from "@playwright/test";
import { ORIGIN, SOURCES, sameOriginHeaders } from "../lib/clients.ts";
import { ECHO_PATH, parseEcho } from "../lib/echo.ts";
import { messageTextTo } from "../lib/mailpit.ts";

const SESSION_COOKIE = "__Secure-better-auth.session_token";
const suffix = `${Date.now()}-${randomBytes(4).toString("hex")}`;
const email = `e2e-${suffix}@example.test`;
const password = `Rm-${randomBytes(18).toString("hex")}`;

const signIn = (api: import("@playwright/test").APIRequestContext) =>
  api.post("/api/auth/sign-in/email", {
    headers: sameOriginHeaders(),
    data: { email, password },
    failOnStatusCode: false,
  });

test.describe
  .serial("parcours inscription, vérification, connexion, déconnexion", () => {
    test("request.ip égale l'IP de playwright", async ({ request }) => {
      const response = await request.get(ECHO_PATH);
      expect(response.status()).toBe(200);
      expect([SOURCES.playwright.ipv4, SOURCES.playwright.ipv6]).toContain(
        parseEcho(await response.text()).ip,
      );
    });

    test("inscription depuis l'interface", async ({ page }) => {
      await page.goto("/inscription");
      await page.getByLabel("Nom").fill("Testeur");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Mot de passe (12 caractères minimum)").fill(password);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Créer mon compte" }).click();
      await expect(page.getByText("un email de confirmation")).toBeVisible();
    });

    test("la connexion est refusée avant vérification de l'email", async ({ request }) => {
      const response = await signIn(request);
      expect(response.status()).toBeGreaterThanOrEqual(400);
      expect(response.status()).toBeLessThan(500);
      expect(response.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie")).toEqual(
        [],
      );
      const me = await request.get("/api/me", { failOnStatusCode: false });
      expect(me.status()).toBe(401);
    });

    test("le lien lu dans Mailpit vérifie l'email après action de l'utilisateur", async ({
      page,
    }) => {
      const { text } = await messageTextTo(email);
      const link = text.match(/https:\/\/redmarket\.test:8444\/verification\?token=[^\s]+/)?.[0];
      expect(link, "lien de vérification dans l'email").toBeTruthy();
      expect(link?.startsWith(`${ORIGIN}/verification?token=`)).toBe(true);

      let verifyCalls = 0;
      page.on("request", (req) => {
        if (req.url().endsWith("/api/email/verify")) verifyCalls += 1;
      });
      await page.goto(link as string);
      await page.waitForTimeout(1000);
      expect(verifyCalls, "aucune mutation à l'ouverture du lien").toBe(0);

      await page.getByRole("button", { name: "Confirmer mon adresse email" }).click();
      await expect(page.getByText("Adresse email vérifiée")).toBeVisible();
      expect(verifyCalls).toBe(1);
    });

    test("le lien de vérification est à usage unique", async ({ page }) => {
      const { text } = await messageTextTo(email);
      const link = text.match(/https:\/\/redmarket\.test:8444\/verification\?token=[^\s]+/)?.[0];
      await page.goto(link as string);
      await page.getByRole("button", { name: "Confirmer mon adresse email" }).click();
      await expect(page.getByText("invalide, expiré ou déjà utilisé")).toBeVisible();
    });

    test("connexion, attributs du cookie, session valide puis invalide après déconnexion", async ({
      page,
      context,
    }) => {
      await page.goto("/connexion");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Mot de passe", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Se connecter" }).click();
      await page.waitForURL("**/compte");
      await expect(page.getByText(email)).toBeVisible();

      const cookies = (await context.cookies(ORIGIN)).filter((c) => c.name.includes("session"));
      expect(cookies.map((c) => c.name)).toEqual([SESSION_COOKIE]);
      const cookie = cookies[0];
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.secure).toBe(true);
      expect(cookie?.sameSite).toBe("Lax");
      expect(cookie?.domain.startsWith(".")).toBe(false);
      const oldCookieValue = cookie?.value as string;

      const me = await page.request.get("/api/me");
      expect(me.status()).toBe(200);
      expect((await me.json()).user.email).toBe(email);

      await page.getByRole("button", { name: "Se déconnecter" }).click();
      await page.waitForURL("**/connexion");
      expect((await context.cookies(ORIGIN)).filter((c) => c.name === SESSION_COOKIE)).toEqual([]);

      const replay = await playwrightRequest.newContext({
        baseURL: ORIGIN,
        extraHTTPHeaders: { cookie: `${SESSION_COOKIE}=${oldCookieValue}` },
      });
      try {
        const refused = await replay.get("/api/me", { failOnStatusCode: false });
        expect(refused.status()).toBe(401);
      } finally {
        await replay.dispose();
      }
    });

    test("l'en-tête Set-Cookie brut de la connexion porte les bons attributs", async ({
      request,
    }) => {
      const response = await signIn(request);
      expect(response.status()).toBe(200);
      const raw = response
        .headersArray()
        .filter((h) => h.name.toLowerCase() === "set-cookie")
        .map((h) => h.value)
        .find((value) => value.startsWith(`${SESSION_COOKIE}=`));
      expect(raw, "Set-Cookie de session").toBeTruthy();
      const attributes = (raw as string)
        .split(";")
        .slice(1)
        .map((part) => part.trim().toLowerCase());
      expect(attributes).toContain("httponly");
      expect(attributes).toContain("secure");
      expect(attributes).toContain("samesite=lax");
      expect(attributes.some((a) => a.startsWith("domain"))).toBe(false);
      expect(attributes).toContain("path=/");
      const body = await response.text();
      expect(body).not.toMatch(/"token"/);
    });
  });
