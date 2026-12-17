export const REQUIRED = ["DATABASE_URL_SCRAPER", "DATABASE_URL_MIGRATOR"];

export const integrationEnabled = () => REQUIRED.every((key) => Boolean(process.env[key]));

export function testUrl(variable: string): string | undefined {
  const source = process.env[variable];
  if (!source) return undefined;
  const url = new URL(source);
  url.pathname = "/redmarket_test";
  return url.toString();
}
