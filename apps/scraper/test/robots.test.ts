import { describe, expect, it } from "vitest";
import { isAllowed, parseRobots } from "../src/robots.ts";

const TEXT = `
User-agent: *
Disallow: /panier
Disallow: /*?sort=
Allow: /panier/info$
Disallow: /compte # commentaire

User-agent: RedMarket
Disallow: /interdit/
`;

describe("robots.txt", () => {
  it("applique le groupe du robot quand il existe", () => {
    const rules = parseRobots(TEXT);
    expect(isAllowed(rules, "/interdit/x")).toBe(false);
    expect(isAllowed(rules, "/panier")).toBe(true);
  });

  it("applique le groupe générique, jokers et priorité du plus long motif", () => {
    const rules = parseRobots(TEXT.replace("User-agent: RedMarket", "User-agent: autre"));
    expect(isAllowed(rules, "/panier/x")).toBe(false);
    expect(isAllowed(rules, "/panier/info")).toBe(true);
    expect(isAllowed(rules, "/liste?sort=prix")).toBe(false);
    expect(isAllowed(rules, "/compte")).toBe(false);
    expect(isAllowed(rules, "/carte-graphique/")).toBe(true);
  });

  it("autorise tout sans règle", () => {
    expect(isAllowed(parseRobots(""), "/n-importe-quoi")).toBe(true);
  });
});
