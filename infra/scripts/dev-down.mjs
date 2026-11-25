import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const result = spawnSync(
  "docker",
  [
    "compose",
    "--env-file",
    ".env",
    "-f",
    "infra/compose.yaml",
    "-f",
    "infra/compose.dev.yaml",
    "down",
  ],
  { cwd: root, stdio: "inherit" },
);
process.exit(result.status ?? 1);
