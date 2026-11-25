import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const errors = [];
const check = (condition, message) => {
  if (!condition) errors.push(message);
};

const workflowDir = path.join(root, ".github/workflows");
const files = existsSync(workflowDir)
  ? readdirSync(workflowDir).filter((name) => /\.ya?ml$/.test(name))
  : [];
check(files.length > 0, "aucun workflow dans .github/workflows");

for (const file of files) {
  const text = readFileSync(path.join(workflowDir, file), "utf8");
  const lines = text.split("\n");
  const label = `.github/workflows/${file}`;

  check(
    /^permissions:\s*\{\}\s*$/m.test(text),
    `${label} : permissions: {} requis au niveau du workflow`,
  );
  check(
    !/^\s*(pull_request_target|workflow_run)\s*:/m.test(text),
    `${label} : pull_request_target et workflow_run interdits`,
  );

  const jobsIndex = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  const jobNames = lines
    .slice(jobsIndex + 1)
    .filter((line) => /^ {2}[A-Za-z0-9_-]+:\s*$/.test(line));
  const jobPermissions = lines.filter((line) => /^ {4}permissions:\s*$/.test(line));
  check(
    jobNames.length > 0 && jobNames.length === jobPermissions.length,
    `${label} : chaque job doit déclarer ses permissions`,
  );

  lines.forEach((line, index) => {
    const uses = /^\s*(?:-\s*)?uses:\s*(\S+)/.exec(line);
    if (uses && !uses[1].startsWith("./")) {
      check(
        /@[0-9a-f]{40}$/.test(uses[1]),
        `${label}:${index + 1} : action non épinglée par SHA (${uses[1]})`,
      );
      if (uses[1].startsWith("actions/checkout@")) {
        let persisted = false;
        for (let next = index + 1; next < lines.length; next += 1) {
          if (/^\s*-\s/.test(lines[next])) break;
          if (/^\s*persist-credentials:\s*false\s*$/.test(lines[next])) persisted = true;
        }
        check(persisted, `${label}:${index + 1} : persist-credentials: false requis`);
      }
    }
  });
  check(!/_DIGEST\b/.test(text), `${label} : digest d'image à renseigner`);
}

const dependabotPath = path.join(root, ".github/dependabot.yml");
if (existsSync(dependabotPath)) {
  const text = readFileSync(dependabotPath, "utf8");
  const ecosystems = [...text.matchAll(/package-ecosystem:\s*(\S+)/g)].map((match) => match[1]);
  for (const wanted of ["npm", "github-actions", "docker", "docker-compose"]) {
    check(ecosystems.includes(wanted), `dependabot.yml : écosystème ${wanted} manquant`);
  }
  const cooldowns = [...text.matchAll(/default-days:\s*(\d+)/g)].map((match) => Number(match[1]));
  check(
    cooldowns.length === ecosystems.length && cooldowns.every((days) => days >= 3),
    "dependabot.yml : cooldown d'au moins 3 jours requis pour chaque écosystème",
  );
} else {
  errors.push(".github/dependabot.yml manquant");
}

const codeownersPath = path.join(root, ".github/CODEOWNERS");
if (existsSync(codeownersPath)) {
  const text = readFileSync(codeownersPath, "utf8");
  for (const protectedPath of ["/.github/", "/infra/", "/pnpm-workspace.yaml", "/pnpm-lock.yaml"]) {
    check(
      text.split("\n").some((line) => line.startsWith(`${protectedPath} `)),
      `CODEOWNERS : ${protectedPath} manquant`,
    );
  }
} else {
  errors.push(".github/CODEOWNERS manquant");
}

const hookPath = path.join(root, ".githooks/pre-commit");
check(
  existsSync(hookPath) && /gitleaks/.test(readFileSync(hookPath, "utf8")),
  ".githooks/pre-commit doit appeler gitleaks",
);

if (errors.length > 0) {
  for (const message of errors) console.error(`ERREUR ${message}`);
  console.error(`${errors.length} erreur(s)`);
  process.exit(1);
}
console.log("check-workflows : OK");
