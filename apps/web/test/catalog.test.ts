import { describe, expect, it } from "vitest";
import {
  activeChips,
  apiQuery,
  type CategoryView,
  paramsOf,
  readSearchState,
  searchHref,
  specLines,
} from "../src/lib/catalog";

const psu: CategoryView = {
  slug: "psu",
  name: "Alimentations",
  group: "alimentation-boitier",
  productCount: 3,
  filters: [
    {
      kind: "range",
      key: "price",
      label: "Prix",
      unit: "€",
      paramMin: "min.price",
      paramMax: "max.price",
      min: 50,
      max: 200,
    },
    {
      kind: "choice",
      key: "certification",
      label: "Certification",
      param: "f.certification",
      options: [
        { value: "gold", label: "80+ Gold", count: 2 },
        { value: "bronze", label: "80+ Bronze", count: 1 },
      ],
    },
    { kind: "boolean", key: "igp", label: "Graphique intégré", param: "f.igp", count: 1 },
  ],
};

describe("état de recherche", () => {
  it("relit et reconstruit l'URL", () => {
    const url = "q=rtx&categorie=psu&tri=prix-croissant&page=2&f.certification=gold&min.price=50";
    const state = readSearchState(new URLSearchParams(url));
    expect(state.filters).toEqual({ "f.certification": ["gold"], "min.price": ["50"] });
    expect(searchHref(state)).toBe(
      "/recherche?q=rtx&categorie=psu&tri=prix-croissant&page=2&f.certification=gold&min.price=50",
    );
  });

  it("ignore les paramètres invalides", () => {
    const state = readSearchState(
      new URLSearchParams("categorie=../x&page=999&tri=zzz&f.a=<script>&bad=1&f.ok=v"),
    );
    expect(state.categorie).toBe("");
    expect(state.page).toBe(1);
    expect(state.tri).toBe("pertinence");
    expect(state.filters).toEqual({ "f.ok": ["v"] });
  });

  it("n'envoie à l'API que les filtres de la catégorie", () => {
    const state = readSearchState(
      new URLSearchParams("categorie=psu&f.certification=gold&f.inconnu=x"),
    );
    expect(paramsOf(psu).has("f.certification")).toBe(true);
    expect(apiQuery(state, psu)).toBe("category=psu&page=1&sort=relevance&f.certification=gold");
  });

  it("construit les puces supprimables", () => {
    const chips = activeChips(psu, {
      "f.certification": ["gold", "bronze"],
      "min.price": ["50"],
    });
    expect(chips.map((c) => c.label)).toEqual([
      "Prix : dès 50 €",
      "Certification : 80+ Gold",
      "Certification : 80+ Bronze",
    ]);
    expect(chips[1]?.remove).toEqual({ "f.certification": ["bronze"], "min.price": ["50"] });
  });
});

describe("libellés des caractéristiques", () => {
  it("réutilise les libellés des options", () => {
    expect(specLines(psu, { certification: "gold", igp: true, price: 5 })).toEqual([
      { label: "Certification", value: "80+ Gold" },
      { label: "Graphique intégré", value: "Oui" },
    ]);
  });
});
