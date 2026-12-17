export const REQUIRED = ["DATABASE_URL_SCRAPER", "DATABASE_URL_MIGRATOR"];

export const integrationEnabled = () => REQUIRED.every((key) => Boolean(process.env[key]));

export function testUrl(variable: string): string | undefined {
  const source = process.env[variable];
  if (!source) return undefined;
  const url = new URL(source);
  url.pathname = "/redmarket_test";
  return url.toString();
}

export function randomEan(): string {
  const digits = Array.from({ length: 12 }, () => Math.floor(Math.random() * 10));
  const sum = digits.reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 1 : 3), 0);
  return `${digits.join("")}${(10 - (sum % 10)) % 10}`;
}
