# Dépendances RedMarket

Règles :
- Pas de nouvelle dépendance sans raison notée ici.
- Versions verrouillées par `pnpm-lock.yaml`, installation `--frozen-lockfile` en CI.
- `minimumReleaseAge: 1440` (minutes) dans `pnpm-workspace.yaml`, `cooldown` de 3 jours pour Dependabot (décision du 2026-11-25, malgré les 7 jours recommandés par semgrep et zizmor, dont les règles sont exclues ou configurées en conséquence).
- `minimumReleaseAgeExclude` est réservé aux correctifs de sécurité urgents : chaque entrée (paquet et version exacte) est justifiée ici (avis de sécurité, date, raison de l'urgence) et retirée dès que la version a plus de 24 h. Liste actuelle : aucune.
- Les scripts de build (postinstall, install) sont bloqués par défaut. Un paquet n'entre dans `onlyBuiltDependencies` qu'avec une justification dans le tableau ci-dessous.
- `allowBuilds: { esbuild: false }` : refus explicite du `postinstall` d'esbuild (dépendance de drizzle-kit et de vitest), qui ne fait que valider le binaire déjà fourni par le paquet optionnel `@esbuild/<plateforme>`. Avec `strictDepBuilds`, pnpm 12 exige qu'un script de build soit autorisé ou refusé explicitement ; `ignoredBuiltDependencies` n'est pas pris en compte par pnpm 12.23.0.
- `allowBuilds: { msgpackr-extract: false }` : dépendance optionnelle de bullmq (via msgpackr) dont le script `install` choisit un binaire natif précompilé ; refusé, msgpackr utilise alors son implémentation JavaScript (plus lente, suffisante pour nos volumes de files).
- `blockExoticSubdeps: true` : une sous-dépendance ne peut pas venir d'une source « exotique » (dépôt git, URL d'archive), seulement du registre.
- `verifyDepsBeforeRun: false` : par défaut, pnpm 12 vérifie avant chaque `pnpm run` ou `pnpm exec` que `node_modules` correspond au lockfile et lance une installation implicite sinon. Cette installation modifierait `node_modules` (voire le lockfile) en dehors de toute décision explicite : pendant le développement à plusieurs agents, elle casse la règle « un seul teammate à la fois touche `node_modules` », et en général elle exécute une résolution sans `--frozen-lockfile` à l'insu de l'utilisateur. Toute installation est donc explicite : `pnpm install --frozen-lockfile` (CI, après un pull) ou `pnpm add` sur décision tracée ici. Contrepartie : un script peut tourner sur un `node_modules` périmé ; la CI part toujours d'une installation figée, et en local on relance `pnpm install --frozen-lockfile` après un changement de lockfile.

## onlyBuiltDependencies
| Paquet | Pourquoi il a besoin d'un script de build | Ajouté par | Date |
|---|---|---|---|
| (aucun pour l'instant) | | | |

## Dépendances notables
| Paquet | Usage | Alternative écartée |
|---|---|---|
| `turbo` 2.11.13 (dev) | Orchestration des tâches du monorepo, cache de build. Pas de script de build | Scripts pnpm récursifs (pas de cache ni de graphe de tâches) |
| `@biomejs/biome` 2.6.8 (dev) | Lint et format, règle `noRestrictedImports` pour `apps/web`. Pas de script de build. 2.6.9 écartée (moins de 24 h au 2026-11-25) | ESLint + Prettier (deux outils, plus de dépendances) |
| `next` 16.4.6 (web) | Front App Router, rewrites `/api/*`, middleware d'en-têtes. Aucun avis connu au 2026-11-25 (`pnpm audit` propre). `sharp` optionnel non utilisé (`images.unoptimized`) | — |
| `react`, `react-dom` 19.3.1 (web) | Rendu | — |
| `better-auth` 1.7.27 (web, api) | Client d'auth en même origine (web), serveur (api). ≥ 1.7.7 ; 1.7.28 écartée (moins de 24 h) | Auth.js (décision Phase 0) |
| `@tanstack/react-query` 5.108.4 (web) | Cache des appels `/api/*` | fetch nu |
| `lucide-react` 1.78.0 (web) | Icônes | — |
| `clsx` 2.1.1, `tailwind-merge` 3.7.1 (web) | Helper `cn()` des composants | — |
| `zod` 4.6.7 (web, shared) | Validation (env, formulaires, entrées API) | — |
| `tailwindcss`, `@tailwindcss/postcss` 4.3.5, `postcss` 8.5.33 (web, dev) | Styles Tailwind v4 | — |
| `vitest` 5.1.1 (dev) | Tests unitaires et d'intégration | Jest |
| `@types/node` 26.6.6, `@types/react`, `@types/react-dom` 19.3.0 (dev) | Types | — |
| Composants d'interface | Écrits à la main dans le style shadcn (Button, Input, Label, Card, Alert), sans le paquet `shadcn` ni radix-ui | `shadcn` + radix (plus de dépendances) |
| Images Docker (épinglées par digest, mises à jour par Dependabot) | `postgres:18-trixie`, `redis:8-alpine` (8.12.0), `caddy:2.11-alpine` (2.11.9), `axllent/mailpit` v1.34.0, `mcr.microsoft.com/playwright:v1.65.1-noble` (garder `@playwright/test` 1.65.1 aligné) | — |
| Images d'outils de CI (épinglées par digest) | gitleaks v8.30.1, semgrep 1.186.0, actionlint 1.7.12, zizmor 1.33.1, exécutées en conteneur, dépôt en lecture seule, sans réseau sauf semgrep (registre de règles, `--metrics off`) | Actions GitHub tierces (plus de surface) |
| Alerte modérée acceptée | esbuild ≤ 0.24.2 (GHSA-67mh-4wv8-2f99, serveur de dev d'esbuild) via drizzle-kit et better-auth : outil de dev jamais lancé en mode serveur ; sous le seuil `high` de la CI ; à revoir à chaque mise à jour de drizzle-kit | `overrides` d'esbuild (risque de casse) |
| `fastify` 5.12.8, `@fastify/helmet` 13.2.0, `@fastify/rate-limit` 11.3.0, `fastify-type-provider-zod` 7.0.0 (api) | Serveur HTTP de l'API, en-têtes, limites de débit, schémas zod. pino est fourni par fastify. `fastify-plugin` remplacé par un helper de quelques lignes | Express |
| `ioredis` 6.1.0 (api, queue) | Client Redis (rate limit, compteurs par cible, files) | `redis` (node-redis) |
| `bullmq` 6.7.8 (queue) | Files `notify.email`, `maintenance` (puis scraping, alertes). 6.7.9 et 6.7.10 écartées (moins de 24 h) | — |
| `nodemailer` 10.6.1, `@types/nodemailer` 8.0.2 (api) | Envoi SMTP par `api-jobs` uniquement | SDK Resend (SMTP suffit) |
| Plugin `haveIBeenPwned` de Better Auth | Non utilisé : vérification écrite dans l'API (le plugin renvoie 500 si le service est injoignable) | — |
| `drizzle-orm` 0.45.4, `pg` 8.23.1 (db) | ORM et pilote PostgreSQL (peers de l'adapter Drizzle de Better Auth) | — |
| `drizzle-kit` 0.31.11, `@types/pg` 8.23.1 (db, dev) | Génération des migrations SQL ; esbuild refusé au build (son postinstall ne fait que valider le binaire) | Migrations écrites à la main |
| `@playwright/test` 1.65.1 (e2e, dev) | Tests de bout en bout à travers Caddy, Next et Fastify ; version alignée sur l'image `mcr.microsoft.com/playwright:v1.65.1-noble` épinglée par digest (navigateurs fournis par l'image, aucun téléchargement ni script de build) | Cypress |
| `typescript` 7.0.2 (dev) | Typage, compilateur natif TS 7. Pas de script de build. Compatibilité avec Next.js à vérifier en 1.6 (si Next exige l'API JS de TS 6, épingler `typescript` 6.x dans `apps/web` uniquement et le noter ici) | — |
| `undici` 8.14.1 (net) | `Agent` avec `connect.lookup` pour valider l'IP à la connexion et `fetch` à redirections manuelles ; le `fetch` global de Node n'expose pas ce point d'accrochage | `fetch` natif (pas de contrôle d'IP à la connexion) |
| `cheerio` 1.2.0 (scraper) | Extraction d'une liste fermée de champs dans le HTML des marchands (repli quand le JSON-LD manque) et lecture des scripts JSON-LD | Expressions régulières sur du HTML |
| `fast-xml-parser` 5.12.1 (scraper) | Lecture du flux RSS Dealabs, `processEntities: false`, `htmlEntities: false`, sortie validée par zod. Aucun avis connu à l'installation | `DOMParser` indisponible côté Node ; parseur maison |
| Alerte modérée acceptée | css-what (GHSA-4x64-245j-54h4 et avis de pile d'appels) via cheerio : les sélecteurs CSS sont tous écrits dans notre code, jamais issus du contenu tiers ; sous le seuil `high` de la CI ; à revoir à chaque mise à jour de cheerio | Remplacer cheerio par un parseur maison |
