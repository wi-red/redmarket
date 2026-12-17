export function parsePriceCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") {
    return Number.isFinite(input) && input > 0 ? Math.round(input * 100) : null;
  }
  const cleaned = input.replace(/[\s  ]/g, "").replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let normalized: string;
  if (lastComma > lastDot) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > lastComma && lastComma !== -1) {
    normalized = cleaned.replace(/,/g, "");
  } else if (lastDot !== -1 && cleaned.length - lastDot === 4 && cleaned.indexOf(".") !== lastDot) {
    normalized = cleaned.replace(/\./g, "");
  } else {
    normalized = cleaned;
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
}

export function availabilityFrom(text: string | null | undefined) {
  const value = (text ?? "").toLowerCase();
  if (/outofstock|rupture|indisponible|épuisé|soldout|momentanément|plus disponible/.test(value)) {
    return "out_of_stock" as const;
  }
  if (/instock|in_stock|en stock|disponible|dispo\b|stock limité|limitedavailability/.test(value)) {
    return "in_stock" as const;
  }
  if (/preorder|backorder|précommande|pre-order|presale/.test(value)) return "preorder" as const;
  return "unknown" as const;
}
