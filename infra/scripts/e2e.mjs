import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const project = "redmarket-e2e";
const base = [
  "compose",
  "-p",
  project,
  "--env-file",
  ".env",
  "-f",
  "infra/compose.yaml",
  "-f",
  "infra/compose.e2e.yaml",
];

const docker = (args, options = {}) =>
  spawnSync("docker", [...base, ...args], { cwd: root, stdio: "inherit", ...options });

if (!existsSync(path.join(root, ".env"))) {
  console.error("test:e2e : fichier .env absent");
  process.exit(1);
}

const diagnose = () => {
  console.error("test:e2e : diagnostic");
  docker(["ps", "-a"]);
  docker(["logs", "--no-color", "--tail", "100", "web", "api", "api-jobs", "caddy"]);
};

let code = 1;
try {
  if (docker(["build"]).status !== 0) throw new Error("build");
  if (docker(["up", "-d", "--wait"]).status !== 0) {
    diagnose();
    throw new Error("up");
  }
  const seed = docker(
    [
      "exec",
      "-T",
      "postgres",
      "sh",
      "-c",
      'PGPASSWORD="$POSTGRES_PASSWORD" psql -U postgres -d redmarket -v ON_ERROR_STOP=1 -q',
    ],
    {
      input: readFileSync(path.join(root, "tests/e2e/fixtures/catalog.sql")),
      stdio: ["pipe", "inherit", "inherit"],
    },
  );
  if (seed.status !== 0) throw new Error("fixtures");
  const run = docker([
    "exec",
    "-T",
    "-w",
    "/work/tests/e2e",
    "playwright",
    "node",
    "node_modules/@playwright/test/cli.js",
    "test",
    ...process.argv.slice(2),
  ]);
  code = run.status ?? 1;
  if (code !== 0) diagnose();
} catch (error) {
  console.error(`test:e2e : échec (${error.message})`);
} finally {
  docker(["down", "-v", "--remove-orphans"]);
}
process.exit(code);
