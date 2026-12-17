import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = new URL("../src", import.meta.url).pathname;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sources = files(root).filter((path) => /\.(ts|tsx)$/.test(path));
const secureForm = join(root, "components/ui/secure-form.tsx");
const searchForm = join(root, "components/ui/search-form.tsx");
const button = join(root, "components/ui/button.tsx");
const read = (path: string) => readFileSync(path, "utf8");

describe("formulaires de apps/web", () => {
  it("utilisent SecureForm, jamais un <form> natif", () => {
    const offenders = sources.filter(
      (p) => p !== secureForm && p !== searchForm && /<form[\s>]/.test(read(p)),
    );
    expect(offenders).toEqual([]);
  });

  it("SecureForm envoie en POST et signale que JavaScript est nécessaire", () => {
    const source = read(secureForm);
    expect(source).toMatch(/method="post"/);
    expect(source).toMatch(/<noscript>/);
  });

  it("chaque SecureForm a un bouton d'envoi Button, protégé avant hydratation", () => {
    const offenders = sources.filter((p) => {
      const source = read(p);
      return /<SecureForm[\s>]/.test(source) && !/<Button[^>]*type="submit"/.test(source);
    });
    expect(offenders).toEqual([]);
  });

  it('SecureForm impose method="post" après les props reçues', () => {
    const source = read(secureForm);
    expect(source.indexOf("{...props}")).toBeGreaterThan(-1);
    expect(source.indexOf("{...props}")).toBeLessThan(source.indexOf('method="post"'));
  });

  it("le formulaire de recherche est en GET et ne contient aucun mot de passe", () => {
    const source = read(searchForm);
    expect(source).toMatch(/method="get"/);
    expect(source).not.toMatch(/password/i);
  });

  it("n'utilisent aucun bouton d'envoi natif", () => {
    const offenders = sources.filter(
      (p) => p !== button && /<(button|input)[^>]*type=["']submit["']/.test(read(p)),
    );
    expect(offenders).toEqual([]);
  });

  it("Button désactive les boutons d'envoi tant que le composant n'est pas hydraté", () => {
    const source = read(button);
    expect(source).toMatch(/useHydrated\(\)/);
    expect(source).toMatch(/type === "submit" && !hydrated/);
  });
});
