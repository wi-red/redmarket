import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEV_SERVICES } from "./dev-services.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

const exampleKeys = readFileSync(path.join(root, ".env.example"), "utf8")
  .split("\n")
  .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
  .filter(Boolean);

const dummyEnv = {
  PATH: process.env.PATH ?? "",
  HOME: process.env.HOME ?? "",
  XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? "",
  ...Object.fromEntries(exampleKeys.map((key) => [key, "dummy"])),
  MP_UI_AUTH: "user:dummy",
  APP_DOMAIN: "example.org",
  APP_URL: "https://example.org",
  SMTP_PORT: "587",
};

const loadConfig = (...files) => {
  const args = ["compose", "--project-directory", "infra"];
  for (const file of files) args.push("-f", `infra/${file}`);
  args.push("config", "--format", "json");
  const result = spawnSync("docker", args, { cwd: root, env: dummyEnv, encoding: "utf8" });
  if (result.status !== 0) {
    errors.push(`docker compose config (${files.join(" + ")}) : ${result.stderr.trim()}`);
    return null;
  }
  return JSON.parse(result.stdout);
};

const read = (file) => readFileSync(path.join(root, "infra", file), "utf8");
const stripComments = (text) => text.replace(/^\s*#.*$/gm, "");

const publishedPorts = (config) =>
  Object.entries(config.services).filter(([, service]) => (service.ports ?? []).length > 0);

const networkNames = (service) =>
  Array.isArray(service.networks) ? service.networks : Object.keys(service.networks ?? {});

const inRange = (address, cidr) => {
  const [base, bits] = cidr.split("/");
  const family = net.isIPv6(base) ? "ipv6" : "ipv4";
  const list = new net.BlockList();
  list.addSubnet(base, Number(bits), family);
  return list.check(address, family);
};

const checkHardening = (config, label, exempt = {}) => {
  for (const [name, service] of Object.entries(config.services)) {
    if (exempt[name] === "all") continue;
    const user = String(service.user ?? "");
    check(
      user !== "" && user !== "0" && !user.startsWith("0:") && !user.startsWith("root"),
      `${label}/${name} : utilisateur non-root requis`,
    );
    check(
      (service.security_opt ?? []).includes("no-new-privileges:true"),
      `${label}/${name} : no-new-privileges manquant`,
    );
    check((service.cap_drop ?? []).includes("ALL"), `${label}/${name} : cap_drop ALL manquant`);
    check(!service.privileged, `${label}/${name} : privileged interdit`);
    check(!service.cap_add, `${label}/${name} : cap_add interdit`);
    check(service.pid !== "host" && service.ipc !== "host", `${label}/${name} : pid/ipc host`);
    check(
      !(service.security_opt ?? []).some((opt) => opt.includes("unconfined")),
      `${label}/${name} : profil unconfined interdit`,
    );
    check(
      (service.volumes ?? []).every((volume) => !String(volume.source).includes("docker.sock")),
      `${label}/${name} : socket Docker monté`,
    );
    check(service.logging?.driver === "json-file", `${label}/${name} : logging json-file requis`);
    check(
      service.logging?.options?.["max-size"] && service.logging?.options?.["max-file"],
      `${label}/${name} : rotation des logs manquante`,
    );
    if (!exempt[name]) {
      check(service.healthcheck?.test, `${label}/${name} : healthcheck manquant`);
    }
  }
};

const trustProxyOf = (config) =>
  String(config.services.api.environment?.TRUST_PROXY ?? "")
    .split(",")
    .map((value) => value.trim());

const checkTrustProxy = (config, label) => {
  const web = config.services.web;
  const caddy = config.services.caddy;
  const webApp = web.networks?.app?.ipv4_address;
  const caddyEdge = caddy.networks?.edge?.ipv4_address;
  check(webApp && caddyEdge, `${label} : IP fixes de web (app) et caddy (edge) requises`);
  const trusted = trustProxyOf(config);
  check(
    trusted.length === 2 && trusted.includes(webApp) && trusted.includes(caddyEdge),
    `${label} : TRUST_PROXY doit valoir exactement ${webApp},${caddyEdge} (valeur : ${trusted.join(",")})`,
  );
  check(
    trusted.every((value) => net.isIP(value) !== 0),
    `${label} : TRUST_PROXY ne contient pas que des IP littérales`,
  );
  check(
    config.services.caddy.environment?.WEB_UPSTREAM === `${web.networks?.edge?.ipv4_address}:3000`,
    `${label} : l'amont de Caddy doit être l'IPv4 fixe de web sur edge`,
  );
  for (const [networkName, ips] of [
    ["edge", [webApp && web.networks?.edge?.ipv4_address, caddyEdge]],
    ["app", [webApp]],
  ]) {
    const network = config.networks[networkName];
    const ranges = (network.ipam?.config ?? []).filter((entry) => entry.ip_range);
    check(ranges.length > 0, `${label} : ip_range manquant sur ${networkName}`);
    for (const ip of ips.filter(Boolean)) {
      for (const entry of ranges) {
        if (net.isIPv4(ip) && net.isIPv4(entry.ip_range.split("/")[0])) {
          check(
            !inRange(ip, entry.ip_range),
            `${label} : ${ip} est dans l'ip_range dynamique de ${networkName}`,
          );
          check(
            inRange(ip, entry.subnet),
            `${label} : ${ip} hors du sous-réseau de ${networkName}`,
          );
        }
      }
    }
  }
};

const prod = loadConfig("compose.yaml");
if (prod) {
  for (const [name, service] of Object.entries(prod.services)) {
    check(
      service.environment?.SMTP_REQUIRE_TLS !== "false",
      `prod/${name} : SMTP_REQUIRE_TLS=false interdit`,
    );
  }
}
if (prod) {
  const ports = publishedPorts(prod).map(([name]) => name);
  check(
    ports.length === 1 && ports[0] === "caddy",
    `prod : seul caddy publie des ports (trouvé : ${ports.join(", ") || "aucun"})`,
  );
  check(prod.networks.data?.internal === true, "prod : le réseau data doit être internal");
  check(
    prod.networks.egress?.internal !== true,
    "prod : le réseau egress ne doit pas être internal",
  );
  check(!prod.services.mailpit, "prod : aucun mailpit");
  const edgeOnly = Object.entries(prod.services)
    .filter(([, service]) => networkNames(service).includes("edge"))
    .map(([name]) => name)
    .sort();
  check(edgeOnly.join(",") === "caddy,web", `prod : edge réservé à caddy et web (${edgeOnly})`);
  for (const name of ["postgres", "redis", "redis-ratelimit"]) {
    check(
      networkNames(prod.services[name]).join(",") === "data",
      `prod : ${name} doit être uniquement sur data`,
    );
  }
  check(!networkNames(prod.services.api).includes("edge"), "prod : api ne doit pas être sur edge");
  checkHardening(prod, "prod", { migrate: true });
  checkTrustProxy(prod, "prod");
  check(
    prod.services.redis.environment?.REDIS_API_PASSWORD,
    "prod : mot de passe Redis attendu dans l'environnement",
  );
}

if (prod) {
  for (const [name, service] of Object.entries(prod.services)) {
    check(
      !("E2E_DIAGNOSTICS" in (service.environment ?? {})),
      `compose.yaml : ${name} ne doit jamais définir E2E_DIAGNOSTICS`,
    );
  }
}

const dev = loadConfig("compose.yaml", "compose.dev.yaml");
if (dev) {
  for (const [name, service] of publishedPorts(dev).filter(([name]) =>
    DEV_SERVICES.includes(name),
  )) {
    for (const port of service.ports) {
      check(
        port.host_ip === "127.0.0.1",
        `dev : ${name} publie sur ${port.host_ip ?? "toutes les interfaces"}`,
      );
    }
  }
  check(
    DEV_SERVICES.every((name) => dev.services[name]),
    "dev : DEV_SERVICES référence un service inexistant",
  );
  check(
    !DEV_SERVICES.some((name) => ["caddy", "web", "api", "api-jobs", "migrate"].includes(name)),
    "dev : aucun Caddy en conteneur ni application dans DEV_SERVICES",
  );
}

const e2e = loadConfig("compose.yaml", "compose.e2e.yaml");
if (e2e) {
  const ports = publishedPorts(e2e);
  check(
    ports.length === 1 &&
      ports[0][0] === "caddy" &&
      ports[0][1].ports.length === 1 &&
      ports[0][1].ports[0].host_ip === "127.0.0.1" &&
      String(ports[0][1].ports[0].published) === "8444",
    "e2e : seul caddy publie, sur 127.0.0.1:8444",
  );
  checkTrustProxy(e2e, "e2e");
  check(!e2e.services.scraper, "e2e : le service scraper ne doit jamais démarrer");
  check(
    /^ {2}scraper:\n {4}profiles: \["never"\]/m.test(read("compose.e2e.yaml")),
    "e2e : compose.e2e.yaml doit mettre scraper dans le profil never",
  );
  check(
    e2e.services["api-jobs"]?.environment?.NODE_ENV === "production",
    "e2e : api-jobs doit tourner en NODE_ENV production",
  );
  check(
    e2e.services.api.environment?.E2E_DIAGNOSTICS === "1",
    "e2e : E2E_DIAGNOSTICS=1 attendu sur api",
  );
  const mailpit = e2e.services.mailpit;
  check(
    mailpit && networkNames(mailpit).sort().join(",") === "data,e2e-clients",
    "e2e : mailpit sur data et e2e-clients",
  );
  for (const name of ["api", "api-jobs", "web", "postgres", "redis", "redis-ratelimit"]) {
    check(
      !networkNames(e2e.services[name]).includes("e2e-clients"),
      `e2e : ${name} ne doit pas être joignable depuis e2e-clients`,
    );
  }
  check(
    networkNames(e2e.services.caddy).sort().join(",") === "e2e-clients,edge",
    "e2e : caddy sur edge et e2e-clients",
  );
  check(
    e2e.services.caddy.networks?.["e2e-clients"]?.aliases?.includes("redmarket.test"),
    "e2e : alias redmarket.test absent sur caddy (e2e-clients)",
  );
  check(
    e2e.networks["e2e-clients"]?.enable_ipv6 === true,
    "e2e : e2e-clients doit être en double pile",
  );
  check(e2e.networks["e2e-clients"]?.internal === true, "e2e : e2e-clients doit être internal");
  for (const name of ["api", "api-jobs"]) {
    for (const network of networkNames(e2e.services[name])) {
      check(
        e2e.networks[network]?.internal === true,
        `e2e : ${name} ne doit avoir aucune sortie externe (réseau ${network} non internal)`,
      );
    }
  }
  const clientCaddy = e2e.services.caddy.networks["e2e-clients"];

  const exportService = e2e.services["ca-export"];
  check(exportService?.network_mode === "none", "e2e : ca-export doit avoir network_mode none");
  check(exportService?.read_only === true, "e2e : ca-export doit être read_only");
  check(
    exportService?.volumes?.some((v) => v.source === "caddy_data" && v.read_only === true),
    "e2e : ca-export monte caddy_data en lecture seule",
  );

  const clientNames = ["playwright", "client-a", "client-b", "client-c", "client-d"];
  const trusted = trustProxyOf(e2e);
  const v4 = [];
  const v6 = [];
  const edgeRanges = (e2e.networks["e2e-clients"].ipam?.config ?? []).filter(
    (entry) => entry.ip_range,
  );
  for (const name of clientNames) {
    const service = e2e.services[name];
    check(service, `e2e : service ${name} manquant`);
    if (!service) continue;
    const edge = service.networks?.["e2e-clients"] ?? {};
    check(
      edge.ipv4_address && edge.ipv6_address,
      `e2e : ${name} doit avoir une IPv4 et une IPv6 fixes`,
    );
    for (const ip of [edge.ipv4_address, edge.ipv6_address].filter(Boolean)) {
      check(!trusted.includes(ip), `e2e : ${name} (${ip}) est dans TRUST_PROXY`);
      for (const entry of edgeRanges) {
        if (net.isIP(ip) === (net.isIPv6(entry.ip_range.split("/")[0]) ? 6 : 4)) {
          check(
            !inRange(ip, entry.ip_range),
            `e2e : ${name} (${ip}) est dans l'ip_range dynamique`,
          );
        }
      }
    }
    v4.push(edge.ipv4_address);
    v6.push(edge.ipv6_address);
    check(
      networkNames(service).join(",") === "e2e-clients",
      `e2e : ${name} doit être uniquement sur e2e-clients (ni edge, ni data)`,
    );
    check(
      service.volumes?.some((v) => v.source === "e2e_ca_public" && v.read_only === true),
      `e2e : ${name} doit monter e2e_ca_public en lecture seule`,
    );
    check(
      !service.volumes?.some((v) => v.source === "caddy_data" || v.source === "caddy_config"),
      `e2e : ${name} ne doit pas monter les données de Caddy`,
    );
    const hosts = service.extra_hosts;
    const entries = Array.isArray(hosts)
      ? hosts
      : Object.entries(hosts ?? {}).map(([host, ip]) => `${host}=${ip}`);
    const wanted = ["client-c", "client-d"].includes(name)
      ? clientCaddy.ipv6_address
      : clientCaddy.ipv4_address;
    check(
      entries.includes(`redmarket.test=${wanted}`),
      `e2e : ${name} doit fixer redmarket.test sur ${wanted}`,
    );
  }
  check(new Set(v4).size >= 2, "e2e : au moins deux IPv4 de clients distinctes");
  const prefixes = new Set(v6.filter(Boolean).map((ip) => ip.split(":").slice(0, 4).join(":")));
  check(
    new Set(v6).size >= 2 && prefixes.size === 1,
    "e2e : au moins deux IPv6 distinctes dans le même /64",
  );
  checkHardening(e2e, "e2e", {
    migrate: true,
    "ca-export": true,
    ...Object.fromEntries(clientNames.map((n) => [n, true])),
  });
  for (const name of [...clientNames, "ca-export"]) {
    const service = e2e.services[name];
    if (!service) continue;
    check(service.read_only === true, `e2e : ${name} doit être read_only`);
    check((service.cap_drop ?? []).includes("ALL"), `e2e : ${name} doit avoir cap_drop ALL`);
    check(!service.privileged && !service.cap_add, `e2e : ${name} ne doit pas être privilégié`);
    check(service.ipc !== "host", `e2e : ${name} ne doit pas utiliser ipc host`);
    check(
      (service.security_opt ?? []).includes("no-new-privileges:true"),
      `e2e : ${name} doit avoir no-new-privileges`,
    );
  }
}

const caddyfile = (name) => stripComments(read(`caddy/${name}`));
const prodCaddy = `${caddyfile("Caddyfile")}\n${caddyfile("common.caddy")}`;
check(!/tls\s+internal/.test(prodCaddy), "Caddyfile de prod : tls internal interdit");
check(!/local_certs/.test(prodCaddy), "Caddyfile de prod : local_certs interdit");
check(/^\s*admin\s+off\s*$/m.test(prodCaddy), "Caddyfile de prod : admin off requis");
check(!/^\s*admin\s+(?!off\b)/m.test(prodCaddy), "Caddyfile de prod : admin actif");
check(
  !/disable_redirects/.test(prodCaddy),
  "Caddyfile de prod : la redirection HTTP vers HTTPS doit rester active",
);

const devCaddy = caddyfile("Caddyfile.dev");
for (const directive of [
  /^\s*admin\s+off\s*$/m,
  /^\s*skip_install_trust\s*$/m,
  /^\s*default_bind\s+127\.0\.0\.1\s*$/m,
  /^\s*https_port\s+8443\s*$/m,
  /^\s*auto_https\s+disable_redirects\s*$/m,
  /^https:\/\/redmarket\.test:8443\s*\{/m,
  /tls\s+internal/,
]) {
  check(directive.test(devCaddy), `Caddyfile.dev : directive manquante ${directive}`);
}
check(!/http:\/\//.test(devCaddy), "Caddyfile.dev : aucun bloc http://");
check(!/(^|\s)(:80|:443)\b/.test(devCaddy), "Caddyfile.dev : aucune écoute sur 80 ou 443");

const e2eCaddy = caddyfile("Caddyfile.e2e");
for (const directive of [
  /^\s*admin\s+off\s*$/m,
  /^\s*skip_install_trust\s*$/m,
  /^\s*https_port\s+8444\s*$/m,
  /^\s*auto_https\s+disable_redirects\s*$/m,
  /tls\s+internal/,
]) {
  check(directive.test(e2eCaddy), `Caddyfile.e2e : directive manquante ${directive}`);
}

const allCaddy = ["Caddyfile", "Caddyfile.dev", "Caddyfile.e2e", "common.caddy"]
  .map(caddyfile)
  .join("\n");
check(!/trusted_proxies/.test(allCaddy), "Caddy : trusted_proxies interdit");
const common = caddyfile("common.caddy");
for (const directive of [
  /Strict-Transport-Security/,
  /request_header\s+-x-rm-client-ip/,
  /request_header\s+-x-middleware-subrequest/,
  /header_up\s+X-Forwarded-For\s+\{remote_host\}/,
  /delete\s+token/,
]) {
  check(directive.test(common), `common.caddy : directive manquante ${directive}`);
}

const forbidden = /ignoreHTTPSErrors|--ignore-certificate-errors/;
const scan = (dir) => {
  for (const entry of readdirSync(dir)) {
    if (["node_modules", ".git", ".next", "dist", ".turbo"].includes(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      scan(full);
    } else if (
      /\.(ts|tsx|js|mjs|cjs|json|ya?ml|sh)$/.test(entry) &&
      full !== fileURLToPath(import.meta.url)
    ) {
      check(
        !forbidden.test(readFileSync(full, "utf8")),
        `${path.relative(root, full)} : contournement TLS interdit`,
      );
    }
  }
};
for (const dir of ["infra", "tests", "apps", "packages"]) {
  try {
    scan(path.join(root, dir));
  } catch {}
}

if (errors.length > 0) {
  for (const message of errors) console.error(`ERREUR ${message}`);
  console.error(`${errors.length} erreur(s)`);
  process.exit(1);
}
console.log("check-compose : OK");
