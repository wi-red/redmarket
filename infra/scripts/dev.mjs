import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, realpathSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEV_PORT, DEV_SERVICES, DEV_UPSTREAM } from "./dev-services.mjs";

const root = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));
const caddyfile = path.join(root, "infra/caddy/Caddyfile.dev");
const composeArgs = [
  "compose",
  "--env-file",
  ".env",
  "-f",
  "infra/compose.yaml",
  "-f",
  "infra/compose.dev.yaml",
];
const minVersion = [2, 11];

const fail = (message) => {
  console.error(`pnpm dev : ${message}`);
  process.exit(1);
};

const isInside = (child, parent) => child === parent || child.startsWith(parent + path.sep);

const safePath = () =>
  (process.env.PATH ?? "")
    .split(path.delimiter)
    .filter((dir) => dir && path.isAbsolute(dir))
    .filter((dir) => {
      try {
        return !isInside(realpathSync(dir), root);
      } catch {
        return false;
      }
    });

const findCaddy = (dirs) => {
  for (const dir of dirs) {
    const candidate = path.join(dir, "caddy");
    try {
      accessSync(candidate, constants.X_OK);
      if (!statSync(candidate).isFile()) continue;
      const real = realpathSync(candidate);
      if (!isInside(real, root)) return real;
    } catch {}
  }
  return null;
};

const checkVersion = (caddy) => {
  const result = spawnSync(caddy, ["version"], { encoding: "utf8" });
  const match = /^v(\d+)\.(\d+)\.(\d+)/.exec(result.stdout ?? "");
  if (!match) fail(`version de caddy illisible (${caddy})`);
  const [major, minor] = [Number(match[1]), Number(match[2])];
  if (major < minVersion[0] || (major === minVersion[0] && minor < minVersion[1])) {
    fail(`caddy ${match[0]} trop ancien, version ${minVersion.join(".")} minimum requise`);
  }
  return match[0];
};

const checkPortFree = (port) =>
  new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });

const dirs = safePath();
const caddy = findCaddy(dirs);
if (!caddy) {
  fail("caddy introuvable hors du dépôt : l'installer avec le gestionnaire de paquets du système");
}
const version = checkVersion(caddy);
console.log(`caddy : ${caddy} (${version})`);

if (!existsSync(path.join(root, ".env"))) {
  fail("fichier .env absent : copier .env.example vers .env et renseigner des valeurs de dev");
}

if (!(await checkPortFree(DEV_PORT))) {
  fail(`le port ${DEV_PORT} est déjà occupé sur 127.0.0.1`);
}

const compose = spawnSync("docker", [...composeArgs, "up", "-d", "--wait", ...DEV_SERVICES], {
  cwd: root,
  stdio: "inherit",
});
if (compose.status !== 0) fail("échec du démarrage de la stack Docker de dev");

const migrate = spawnSync("pnpm", ["--filter", "@redmarket/api", "run", "migrate"], {
  cwd: root,
  stdio: "inherit",
});
if (migrate.status !== 0) fail("échec des migrations de la base de dev, apps non lancées");

const children = [];
let stopping = false;

const signalGroup = (child, signal) => {
  try {
    process.kill(-child.pid, signal);
  } catch {}
};

const groupAlive = (child) => {
  try {
    process.kill(-child.pid, 0);
    return true;
  } catch {
    return false;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const stop = async (code) => {
  if (stopping) return;
  stopping = true;
  for (const child of children) signalGroup(child, "SIGTERM");
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && children.some(groupAlive)) await sleep(100);
  for (const child of children) signalGroup(child, "SIGKILL");
  process.exit(code);
};

const run = (command, args, env) => {
  const child = spawn(command, args, { cwd: root, stdio: "inherit", env, detached: true });
  children.push(child);
  child.on("exit", (status, signal) => stop(signal ? 1 : (status ?? 1)));
  return child;
};

run(caddy, ["run", "--config", caddyfile, "--adapter", "caddyfile"], {
  PATH: dirs.join(path.delimiter),
  HOME: process.env.HOME,
  WEB_UPSTREAM: DEV_UPSTREAM,
});
run("pnpm", ["exec", "turbo", "run", "dev", "dev:jobs", "dev:scraper"], {
  ...process.env,
  TURBO_TELEMETRY_DISABLED: "1",
  NEXT_TELEMETRY_DISABLED: "1",
});

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
