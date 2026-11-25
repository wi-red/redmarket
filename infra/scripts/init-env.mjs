import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const target = process.argv[2] ? path.resolve(process.argv[2]) : null;
const hex = (bytes) => randomBytes(bytes).toString("hex");

if (target && existsSync(target)) {
  console.error(`init-env : ${target} existe déjà, rien n'a été modifié`);
  process.exit(1);
}

const generated = (key) => {
  if (/^(GOOGLE|DISCORD)_/.test(key) || key.startsWith("VAPID_") || key.startsWith("SMTP_")) {
    return null;
  }
  if (/_PASSWORD$/.test(key)) return hex(24);
  if (/(_SECRET|_HMAC_KEY)$/.test(key)) return hex(32);
  if (key === "MP_UI_AUTH") return `dev:${hex(16)}`;
  return null;
};

const lines = readFileSync(path.join(root, ".env.example"), "utf8").split("\n");
const values = new Map();
const output = lines.map((line) => {
  const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
  if (!match) return line;
  const [, key, current] = match;
  const value = current === "" ? (generated(key) ?? "") : current;
  values.set(key, value);
  return `${key}=${value}`;
});

const final = output.map((line) => {
  const match = /^(DATABASE_URL_([A-Z]+))=(.*)$/.exec(line);
  if (!match) return line;
  const password = values.get(`POSTGRES_${match[2]}_PASSWORD`);
  return password ? `${match[1]}=${match[3].replace("change-me", password)}` : line;
});

const content = final.join("\n");
if (target) {
  writeFileSync(target, content, { mode: 0o600, flag: "wx" });
  console.error(`init-env : ${target} créé avec des valeurs de dev aléatoires`);
} else {
  process.stdout.write(content);
}
