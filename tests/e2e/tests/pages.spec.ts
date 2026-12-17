import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { messageTextTo } from "../lib/mailpit.ts";

const PUBLIC_PATHS = [
  "/",
  "/connexion",
  "/inscription",
  "/mot-de-passe-oublie",
  "/confidentialite",
  "/mentions-legales",
  "/verification?token=x",
  "/reinitialisation?token=x",
];

const headerValues = (headers: { name: string; value: string }[], name: string) =>
  headers.filter((h) => h.name.toLowerCase() === name).map((h) => h.value);

const directive = (csp: string, name: string) =>
  csp
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `)) ?? "";

const FORM_PAGES = ["/connexion", "/inscription", "/reinitialisation?token=x"];
const SUBMIT = "main form button[type='submit']";

const decoded = (value: string) => {
  try {
    return decodeURIComponent(value.replaceAll("+", " "));
  } catch {
    return value;
  }
};

const leaks = (urls: string[], secrets: string[]) =>
  urls.filter((url) =>
    secrets.some((secret) => url.includes(secret) || decoded(url).includes(secret)),
  );

const fillForm = async (page: Page) => {
  const token = randomBytes(8).toString("hex");
  const byType: Record<string, string> = {
    password: `Rm-${randomBytes(12).toString("hex")}`,
    email: `u${token}@example.test`,
    text: `nom${token}`,
  };
  const inputs = page.locator("main form input");
  const count = await inputs.count();
  for (let index = 0; index < count; index += 1) {
    const input = inputs.nth(index);
    const type = (await input.getAttribute("type")) ?? "text";
    if (type === "checkbox") await input.check();
    else await input.fill(byType[type] ?? byType.text ?? "");
  }
  return Object.values(byType);
};

const trackRequests = (page: Page) => {
  const urls: string[] = [];
  const documents: string[] = [];
  page.on("request", (request) => {
    urls.push(request.url());
    if (request.isNavigationRequest()) documents.push(`${request.method()} ${request.url()}`);
  });
  return { urls, documents };
};

const noScriptsBeforeRelease = async (page: Page) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  return release;
};

test.describe("JavaScript désactivé", () => {
  test.use({ javaScriptEnabled: false });

  for (const path of [...FORM_PAGES, "/mot-de-passe-oublie"]) {
    test(`${path} : method post, bouton désactivé, noscript`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("main form")).toHaveAttribute("method", "post");
      await expect(page.locator(SUBMIT)).toBeDisabled();
      await expect(page.locator("noscript")).toHaveCount(1);
    });
  }

  for (const path of FORM_PAGES) {
    test(`${path} : clic et Entrée n'envoient rien`, async ({ page }) => {
      const { urls, documents } = trackRequests(page);
      await page.goto(path);
      const before = page.url();
      const secrets = await fillForm(page);
      await page.locator(SUBMIT).click({ force: true });
      await page.locator("main form input").first().press("Enter");
      await page.waitForTimeout(1000);
      expect(page.url()).toBe(before);
      expect(documents).toHaveLength(1);
      expect(leaks([...urls, page.url()], secrets)).toEqual([]);
    });

    test(`${path} : envoi natif forcé, method post seul`, async ({ page }) => {
      await page.route("**/*", async (route) => {
        if (route.request().resourceType() !== "document") return route.continue();
        const response = await route.fetch();
        const body = (await response.text()).replaceAll(' disabled=""', "");
        await route.fulfill({ response, body });
      });
      const { urls } = trackRequests(page);
      await page.goto(path);
      await expect(page.locator(SUBMIT)).toBeEnabled();
      const secrets = await fillForm(page);
      const posted = page.waitForRequest(
        (request) => request.isNavigationRequest() && request.method() === "POST",
      );
      await page.locator("main form input").first().press("Enter");
      const request = await posted;
      expect(leaks([request.url()], secrets)).toEqual([]);
      await page.waitForLoadState("load");
      expect(leaks([...urls, page.url()], secrets)).toEqual([]);
    });
  }
});

test.describe("envoi avant hydratation, JavaScript actif", () => {
  for (const path of FORM_PAGES) {
    test(`${path} : clic et Entrée bloqués, formulaire utilisable ensuite`, async ({ page }) => {
      const release = await noScriptsBeforeRelease(page);
      try {
        const { urls, documents } = trackRequests(page);
        await page.goto(path, { waitUntil: "commit" });
        await page.locator("main form").waitFor();
        await expect(page.locator("main form")).toHaveAttribute("method", "post");
        await expect(page.locator(SUBMIT)).toBeDisabled();
        const before = page.url();
        const secrets = await fillForm(page);
        await page.locator(SUBMIT).click({ force: true });
        await page.locator("main form input").first().press("Enter");
        await page.waitForTimeout(1000);
        expect(page.url()).toBe(before);
        expect(documents).toHaveLength(1);
        expect(leaks([...urls, page.url()], secrets)).toEqual([]);

        release();
        await expect(page.locator(SUBMIT)).toBeEnabled();
        if (path === "/connexion") {
          await page.locator(SUBMIT).click();
          await expect(page.getByText("Connexion impossible")).toBeVisible();
        }
      } finally {
        release();
      }
    });

    test(`${path} : envoi natif forcé, method post seul`, async ({ page }) => {
      const release = await noScriptsBeforeRelease(page);
      try {
        const { urls } = trackRequests(page);
        await page.goto(path, { waitUntil: "commit" });
        await page.locator("main form").waitFor();
        const secrets = await fillForm(page);
        const posted = page.waitForRequest(
          (request) => request.isNavigationRequest() && request.method() === "POST",
        );
        await page.evaluate(() => {
          const form = document.querySelector("main form") as HTMLFormElement;
          form.querySelector("button[type='submit']")?.removeAttribute("disabled");
          HTMLFormElement.prototype.submit.call(form);
        });
        const request = await posted;
        expect(leaks([request.url()], secrets)).toEqual([]);
        release();
        await page.waitForLoadState("load");
        expect(leaks([...urls, page.url()], secrets)).toEqual([]);
      } finally {
        release();
      }
    });
  }
});

test.describe("en-têtes de sécurité", () => {
  const pages = [
    { path: "/", referrer: "strict-origin-when-cross-origin" },
    { path: "/inscription", referrer: "strict-origin-when-cross-origin" },
    { path: "/verification?token=x", referrer: "no-referrer" },
    { path: "/page-qui-n-existe-pas", referrer: "strict-origin-when-cross-origin" },
  ];

  for (const { path, referrer } of pages) {
    test(`${path}`, async ({ request }) => {
      const response = await request.get(path, { failOnStatusCode: false });
      const headers = response.headersArray();
      const csp = headerValues(headers, "content-security-policy");
      expect(csp).toHaveLength(1);
      expect(directive(csp[0] as string, "script-src")).not.toContain("'unsafe-eval'");
      expect(directive(csp[0] as string, "script-src")).not.toContain("'unsafe-inline'");
      expect(directive(csp[0] as string, "style-src")).not.toContain("'unsafe-inline'");
      expect(headerValues(headers, "x-content-type-options")).toEqual(["nosniff"]);
      expect(headerValues(headers, "referrer-policy")).toEqual([referrer]);
      expect(headerValues(headers, "permissions-policy")).toHaveLength(1);
      expect(headerValues(headers, "strict-transport-security")).toHaveLength(1);
      expect(headerValues(headers, "x-powered-by")).toEqual([]);
      expect(headerValues(headers, "server")).toEqual([]);
    });
  }

  test("la page inexistante répond 404", async ({ request }) => {
    const response = await request.get("/page-qui-n-existe-pas", { failOnStatusCode: false });
    expect(response.status()).toBe(404);
  });

  test("/api/me", async ({ request }) => {
    const response = await request.get("/api/me", { failOnStatusCode: false });
    const headers = response.headersArray();
    expect(response.status()).toBe(401);
    expect(headerValues(headers, "x-content-type-options")).toEqual(["nosniff"]);
    expect(headerValues(headers, "strict-transport-security")).toHaveLength(1);
    expect(headerValues(headers, "x-powered-by")).toEqual([]);
    expect(headerValues(headers, "server")).toEqual([]);
  });
});

const watch = (page: Page) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(`console ${message.type()} : ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror : ${error.message}`));
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText === "net::ERR_ABORTED") return;
    problems.push(`requête échouée : ${request.url()}`);
  });
  return problems;
};

const violations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __csp: string[] }).__csp ?? []);

test("aucune violation de CSP ni erreur console sur les pages publiques", async ({ page }) => {
  const problems = watch(page);
  await page.addInitScript(() => {
    const store: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = store;
    document.addEventListener("securitypolicyviolation", (event) => {
      store.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  for (const path of PUBLIC_PATHS) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await violations(page), `violations CSP sur ${path}`).toEqual([]);
  }
  expect(problems).toEqual([]);
});

test.describe
  .serial("compte connecté", () => {
    const suffix = `${Date.now()}-${randomBytes(4).toString("hex")}`;
    const email = `e2e-pages-${suffix}@example.test`;
    const password = `Rm-${randomBytes(18).toString("hex")}`;
    const newPassword = `Rm-${randomBytes(18).toString("hex")}`;

    const linkTo = async (pattern: RegExp) => {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        const { text } = await messageTextTo(email);
        const link = text.match(pattern)?.[0];
        if (link) return link;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      throw new Error(`lien introuvable : ${pattern}`);
    };

    test("inscription et vérification", async ({ page }) => {
      await page.goto("/inscription");
      await page.getByLabel("Nom").fill("Testeur");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Mot de passe (12 caractères minimum)").fill(password);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Créer mon compte" }).click();
      await expect(page.getByText("un email de confirmation")).toBeVisible();
      await page.goto(await linkTo(/https:\/\/redmarket\.test:8444\/verification\?token=[^\s]+/));
      await page.getByRole("button", { name: "Confirmer mon adresse email" }).click();
      await expect(page.getByText("Adresse email vérifiée")).toBeVisible();
    });

    test("changement de mot de passe, export, suppression confirmée par email", async ({
      page,
    }) => {
      const problems = watch(page);
      await page.goto("/connexion");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Mot de passe", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Se connecter" }).click();
      await page.waitForURL("**/compte");
      await expect(page.getByText(email)).toBeVisible();

      await page.getByLabel("Mot de passe actuel").fill(password);
      await page.getByLabel("Nouveau mot de passe").fill(newPassword);
      await page.getByRole("button", { name: "Changer de mot de passe" }).click();
      await expect(page.getByText("Mot de passe modifié")).toBeVisible();

      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Exporter mes données" }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe("redmarket-export.json");
      await expect(page.getByText("Export téléchargé.")).toBeVisible();

      await page.getByLabel("Mot de passe (si votre compte en a un)").fill(newPassword);
      await page.getByRole("button", { name: "Supprimer mon compte" }).click();
      await expect(page.getByText("Un email de confirmation vous a été envoyé")).toBeVisible();

      await page.goto(
        await linkTo(/https:\/\/redmarket\.test:8444\/confirmation-suppression\?token=[^\s]+/),
      );
      await page.getByLabel("Mot de passe", { exact: true }).fill(newPassword);
      await page.getByRole("button", { name: "Confirmer la suppression" }).click();
      await page.waitForURL("**/compte-supprime");
      expect(problems).toEqual([]);

      const me = await page.request.get("/api/me", { failOnStatusCode: false });
      expect(me.status()).toBe(401);
    });
  });
