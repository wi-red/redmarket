import { describe, expect, it } from "vitest";
import { cleanText, safeText } from "../src/safe-text.ts";

describe("cleanText", () => {
  it("retire CR et LF", () => {
    expect(cleanText("Titre\r\nBcc: x@y.z")).toBe("TitreBcc: x@y.z");
  });

  it("retire U+202E (inversion bidirectionnelle)", () => {
    expect(cleanText("abc‮def")).toBe("abcdef");
  });

  it("retire les caractères de largeur nulle", () => {
    expect(cleanText("a​b‌c‍d⁠e﻿f")).toBe("abcdef");
  });

  it("retire les caractères de contrôle", () => {
    expect(cleanText("a\u0000b\u0007c\u007Fd\u009Be")).toBe("abcde");
  });

  it("remplace les séparateurs de ligne Unicode par une espace", () => {
    expect(cleanText("a b c")).toBe("a b c");
  });

  it("normalise en NFC", () => {
    expect(cleanText("é")).toBe("é");
  });

  it("normalise en NFC même quand le retrait d'un caractère invisible permet une composition", () => {
    expect(cleanText("e‍́")).toBe("é");
  });

  it("réduit les espaces multiples et rogne", () => {
    expect(cleanText("  RTX   4070  ")).toBe("RTX 4070");
  });

  it("garde les caractères légitimes", () => {
    expect(cleanText("Ryzen 7 7800X3D - 8 cœurs 🔥")).toBe("Ryzen 7 7800X3D - 8 cœurs 🔥");
  });
});

describe("safeText", () => {
  const schema = safeText({ max: 10 });

  it("accepte et nettoie", () => {
    expect(schema.parse("ab\ncd")).toBe("abcd");
  });

  it("refuse une chaîne vide après nettoyage", () => {
    expect(schema.safeParse("​‮").success).toBe(false);
  });

  it("refuse au-delà de la longueur maximale", () => {
    expect(schema.safeParse("a".repeat(11)).success).toBe(false);
  });

  it("refuse une entrée démesurée avant tout traitement", () => {
    expect(schema.safeParse("a".repeat(1000)).success).toBe(false);
  });

  it("autorise la chaîne vide avec min: 0", () => {
    expect(safeText({ max: 10, min: 0 }).parse("")).toBe("");
  });
});
