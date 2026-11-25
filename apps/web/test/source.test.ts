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

describe("sources de apps/web", () => {
  it("n'utilisent jamais dangerouslySetInnerHTML", () => {
    const offenders = sources.filter((p) =>
      readFileSync(p, "utf8").includes("dangerouslySetInnerHTML"),
    );
    expect(offenders).toEqual([]);
  });

  it("n'utilisent aucune Server Action", () => {
    const offenders = sources.filter((p) => /["']use server["']/.test(readFileSync(p, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("n'importent ni packages/db ni packages/queue", () => {
    const offenders = sources.filter((p) =>
      /@redmarket\/(db|queue)|packages\/(db|queue)/.test(readFileSync(p, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("ne décident aucune autorisation dans le proxy", () => {
    const middleware = readFileSync(join(root, "proxy.ts"), "utf8");
    expect(middleware).not.toMatch(/getSession|cookies|redirect|auth/i);
  });
});
