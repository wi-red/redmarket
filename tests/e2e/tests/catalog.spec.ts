import { expect, test } from "@playwright/test";
import { awaitRateBudget, cspViolations, trackCspViolations, watchPage } from "../lib/browser.ts";

const euro = (amount: string) => new RegExp(`${amount}\\s*€`);

test.describe("catalogue", () => {
  test("accueil : bons plans en texte, lien externe sûr, prix barré", async ({ page }) => {
    await awaitRateBudget(page, 4);
    const problems = watchPage(page);
    await trackCspViolations(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Derniers bons plans" })).toBeVisible();
    await expect(page.getByText("Fixture : SSD 1 To en promotion")).toBeVisible();
    await expect(page.getByText("Fixture <script>alert(1)</script> bon plan")).toBeVisible();
    await expect(page.locator("main del")).toHaveText(euro("99,90"));
    const link = page.getByRole("link", { name: "Voir sur Dealabs" }).first();
    await expect(link).toHaveAttribute("href", /^https:\/\/www\.dealabs\.com\//);
    await expect(link).toHaveAttribute("target", "_blank");
    const rel = (await link.getAttribute("rel")) ?? "";
    for (const token of ["noopener", "noreferrer", "nofollow"]) expect(rel).toContain(token);
    await expect(page.locator("main script")).toHaveCount(0);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("recherche, résultats puis page produit avec offres et graphique", async ({ page }) => {
    await awaitRateBudget(page, 8);
    const problems = watchPage(page);
    await trackCspViolations(page);
    await page.goto("/");
    await page.getByRole("searchbox", { name: "Rechercher un composant" }).last().fill("rtx");
    await page.getByRole("button", { name: "Rechercher" }).last().click();
    await page.waitForURL("**/recherche?q=rtx");

    await expect(page.getByText("3 produits", { exact: true })).toBeVisible();
    await expect(page.getByText("Prix élevé")).toBeVisible();
    await expect(page.getByText("Bon prix")).toBeVisible();
    await expect(page.locator("main img")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /RTX 5090 <img/ })).toBeVisible();

    await page.getByRole("link", { name: "Fixture RTX 5070 12 Go" }).click();
    await page.waitForURL("**/produit/fixture-rtx-5070");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fixture RTX 5070 12 Go");
    await expect(page.getByText("Bon prix (−11,5 % vs moyenne 30 j)")).toBeVisible();
    await expect(page.getByRole("region", { name: "Meilleur prix" })).toContainText(euro("549,00"));

    await expect(page.getByText(/Reconditionné dès\s*449,00\s*€/)).toBeVisible();
    const rows = page.locator("table").first().locator("tbody tr");
    await expect(rows).toHaveCount(4);
    await expect(rows.filter({ hasText: "Reconditionné" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "Reconditionné" })).toContainText("Rue du Commerce");
    await expect(rows.nth(0)).toContainText("LDLC");
    await expect(rows.nth(0)).toContainText(euro("549,00"));
    await expect(rows.nth(0)).not.toContainText("Reconditionné");
    await expect(rows.nth(1)).toContainText("TopAchat");
    await expect(rows.nth(2)).toContainText("Alternate");
    await expect(rows.nth(2)).toContainText("Rupture");
    await expect(rows.nth(3)).toContainText("Rue du Commerce");
    await expect(rows.nth(3)).toContainText("Reconditionné");

    const offer = page.getByRole("link", { name: "Voir chez LDLC" });
    await expect(offer).toHaveAttribute("href", "https://www.ldlc.com/fiche/fixture-rtx-5070");
    await expect(offer).toHaveAttribute("target", "_blank");
    const rel = (await offer.getAttribute("rel")) ?? "";
    for (const token of ["noopener", "noreferrer", "nofollow"]) expect(rel).toContain(token);

    const chart = page.getByTestId("price-chart");
    await expect(chart).toBeVisible();
    await expect(chart.locator("path")).toHaveCount(2);
    expect(await chart.locator("circle").count()).toBeGreaterThan(10);
    await expect(page.getByRole("list", { name: "Légende" })).toContainText("LDLC");
    await expect(page.getByRole("list", { name: "Légende" })).toContainText("TopAchat");

    expect(await cspViolations(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("pagination et état vide reflétés dans l'URL", async ({ page }) => {
    await awaitRateBudget(page, 6);
    const problems = watchPage(page);
    await page.goto("/recherche?categorie=ssd-nvme");
    await expect(page.getByText("Page 1 sur 2")).toBeVisible();
    await page.getByRole("link", { name: "Page suivante" }).click();
    await page.waitForURL("**/recherche?categorie=ssd-nvme&page=2");
    await expect(page.getByText("Page 2 sur 2")).toBeVisible();

    await page.goto("/recherche?q=introuvable-xyz");
    await expect(page.getByText("Aucun produit ne correspond")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("filtres : catégorie, case cochée, URL, rechargement, puce supprimée", async ({ page }) => {
    await awaitRateBudget(page, 12);
    const problems = watchPage(page);
    await trackCspViolations(page);
    await page.goto("/");
    await page.getByRole("link", { name: /^Alimentations/ }).click();
    await page.waitForURL("**/recherche?categorie=psu");
    await expect(page.getByText("3 produits", { exact: true })).toBeVisible();

    await page.getByRole("checkbox", { name: /80\+ Gold/ }).click();
    await page.waitForURL("**/recherche?categorie=psu&f.certification=gold");
    await expect(page.getByText("2 produits", { exact: true })).toBeVisible();
    const chip = page.getByRole("button", { name: /Retirer le filtre Certification : 80\+ Gold/ });
    await expect(chip).toBeVisible();

    await page.reload();
    await expect(page.getByText("2 produits", { exact: true })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /80\+ Gold/ })).toBeChecked();
    await expect(chip).toBeVisible();

    await page.getByRole("link", { name: "Fixture Alim 750W Gold" }).click();
    await page.waitForURL("**/produit/fixture-psu-750-gold");
    await expect(page.locator("dt", { hasText: "Certification" })).toBeVisible();
    await expect(page.locator("dd", { hasText: "80+ Gold" })).toBeVisible();
    await page.goBack();

    await chip.click();
    await page.waitForURL("**/recherche?categorie=psu");
    await expect(page.getByText("3 produits", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Retirer le filtre/ })).toHaveCount(0);

    expect(await cspViolations(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("filtre de prix et Tout effacer", async ({ page }) => {
    await awaitRateBudget(page, 10);
    await page.goto("/recherche?categorie=psu");
    await expect(page.getByText("3 produits", { exact: true })).toBeVisible();
    await page.locator("#min-price").fill("100");
    await page.locator("#min-price").press("Enter");
    await page.waitForURL("**/recherche?categorie=psu&min.price=100");
    await expect(page.getByText(/^\d+ produits?$/)).toHaveText("1 produit");
    await page.getByRole("button", { name: "Tout effacer" }).click();
    await page.waitForURL("**/recherche?categorie=psu");
  });

  test("plage numérique, puis changement de catégorie remet les filtres à zéro", async ({
    page,
  }) => {
    await awaitRateBudget(page, 5);
    await page.goto("/recherche?categorie=gpu");
    await expect(page.getByText("4 produits", { exact: true })).toBeVisible();
    await page.locator("#min-memoryGb").fill("12");
    await page.locator("#min-memoryGb").press("Enter");
    await page.waitForURL("**/recherche?categorie=gpu&min.memoryGb=12");
    await expect(page.getByText("2 produits", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Processeurs/ }).click();
    await page.waitForURL("**/recherche?categorie=cpu");
  });

  test("recherche par mot sans catégorie, puis affinage par catégorie", async ({ page }) => {
    await awaitRateBudget(page, 4);
    await page.goto("/recherche?q=fixture");
    await expect(page.getByRole("heading", { name: /Résultats pour « fixture »/ })).toBeVisible();
    await page.getByRole("button", { name: /^Alimentations/ }).click();
    await page.waitForURL("**/recherche?q=fixture&categorie=psu");
    await expect(page.getByText("3 produits", { exact: true })).toBeVisible();
  });

  test("reconditionné : badge, ligne secondaire, meilleur prix neuf inchangé", async ({ page }) => {
    await awaitRateBudget(page, 6);
    await page.goto("/recherche?q=rtx+5070");
    const card = page.getByTestId("product-row").filter({ hasText: "Fixture RTX 5070 12 Go" });
    await expect(card).toContainText(/549,00\s*€/);
    await expect(card).toContainText(/Reconditionné dès\s*449,00\s*€/);

    await page.goto("/recherche?q=gtx");
    const only = page.getByTestId("product-row").filter({ hasText: "GTX 1660" });
    await expect(only).toContainText("Pas d'offre neuve");
    await expect(only).toContainText(/Reconditionné dès\s*129,00\s*€/);
    await expect(only).not.toContainText("marchand");
  });

  test("un produit inconnu affiche une page 404 propre", async ({ page }) => {
    await awaitRateBudget(page, 4);
    await page.goto("/produit/inconnu");
    await expect(page.getByRole("heading", { name: "Produit introuvable" })).toBeVisible();
    await page.goto("/produit/%3Cscript%3E");
    await expect(page.getByRole("heading", { name: "Produit introuvable" })).toBeVisible();
  });
});
