# RedMarket

Comparateur de prix de composants PC en temps réel : historique des prix, bons plans, alertes d'achat par email et Web Push, profil PC et conseiller d'upgrade IA.

Projet personnel conçu **sécurité d'abord** : modèle de menaces écrit avant la première ligne de code, audit de sécurité à la fin de chaque phase (celui de la Phase 1 reste à faire), défenses vérifiées par des tests automatisés.

> **État : en développement, Phase 1 (socle) en cours.** L'authentification, l'API, la base de données et l'infrastructure fonctionnent et sont testées. Le scraping, les alertes, le profil PC et le conseiller IA arrivent dans les phases 2 à 5 ([roadmap](#roadmap)).

## Ce qui fonctionne aujourd'hui

- Inscription, vérification d'email, connexion, déconnexion, mot de passe oublié, changement d'email et de mot de passe, export et suppression du compte (RGPD).
- API Fastify derrière Next.js et Caddy, base PostgreSQL avec un rôle par service, files Redis/BullMQ pour l'envoi d'emails.
- Environnements dev, e2e et prod en Docker Compose, CI GitHub Actions.
- **273 tests** unitaires et d'intégration (sur PostgreSQL et Redis réels) et **53 tests e2e** Playwright qui passent par toute la chaîne Caddy → Next → Fastify.

## Sécurité

Le modèle de menaces complet (actifs, attaquants, surfaces d'attaque, risques résiduels acceptés) est dans [docs/ARCHITECTURE.md §8](docs/ARCHITECTURE.md). Les audits sont dans [docs/securite/](docs/securite/) : celui de la Phase 0 est terminé, **celui de fin de Phase 1 (tâche 1.8) reste à faire**. Le code actuel n'a donc pas encore passé son audit de phase.

| Menace | Mesure | Vérifiée par |
|---|---|---|
| CSRF | Contrôle `Sec-Fetch-Site` / `Origin` sur toutes les méthodes non sûres, cookies `SameSite=Lax`, aucune requête GET ne modifie de données | Tests d'intégration + e2e cross-site |
| Énumération de comptes | Réponses identiques (statut, corps, timing) qu'un email existe ou non ; emails envoyés hors du chemin de requête | Test de timing sur 30 requêtes |
| Brute force | Rate limiting Redis par IP (agrégée par /64 en IPv6), par compte et par destinataire ; Redis dédié, échec fermé (503) | Tests e2e avec IP réelles et `X-Forwarded-For` forgé |
| Usurpation d'IP | `trustProxy` limité aux IP exactes de Caddy et Next, en-têtes clients écrasés par Caddy | Tests e2e IPv4/IPv6 |
| Open redirect | Validation de tous les paramètres de redirection (`//evil`, `/\evil`, origine voisine…) | Tests d'intégration |
| Mots de passe compromis | 12 à 128 caractères, vérification Have I Been Pwned (k-anonymat, préfixe de 5 caractères) | Tests unitaires |
| Vol de jetons | Jetons à usage unique, hachés en base, révocation des sessions au reset | Tests de rejeu |
| IDOR | Chaque requête vérifie que la ressource appartient à l'utilisateur, clés étrangères composites | Tests d'intégration |
| Compromission d'un service | Un rôle PostgreSQL par service (le scraper ne lit pas les tables de comptes), ACL Redis, 4 réseaux Docker dont un interne, conteneurs non-root avec `cap_drop` et `no-new-privileges`, seul Caddy est exposé | Script `check:compose`, tests de droits SQL |
| XSS / injection de contenu | CSP avec nonce, aucun `dangerouslySetInnerHTML`, entrées validées par zod, requêtes SQL paramétrées par l'ORM, nettoyage des caractères de contrôle | Tests unitaires, lint |
| Chaîne d'approvisionnement | Lockfile figé, délai minimum de 24 h avant d'installer une nouvelle version, scripts de build refusés par défaut, actions GitHub épinglées par SHA, `pnpm audit` bloquant | CI |
| Fuite de secrets | gitleaks en pre-commit et en CI sur tout l'historique, `.env` jamais commité | Hook + CI |

Outils d'analyse en CI : semgrep, gitleaks, zizmor et actionlint (workflows), `pnpm audit`.

## Architecture

```
navigateur ──HTTPS──▶ Caddy ──▶ Next.js (apps/web) ──/api/*──▶ Fastify (apps/api)
                                                                │
                               réseau interne "data" ◀──────────┤
                               PostgreSQL · Redis (files) · Redis (rate limit)
                                                                │
                                                   api-jobs ◀───┘ (emails via BullMQ)
```

| Dossier | Rôle |
|---|---|
| `apps/web` | Next.js 16 (App Router), React 19, Tailwind v4 |
| `apps/api` | Fastify 5, Better Auth, worker `api-jobs` |
| `packages/db` | Schéma Drizzle, migrations, rôles PostgreSQL |
| `packages/queue` | Files BullMQ avec payloads validés par zod |
| `packages/shared` | Validation de l'environnement, nettoyage de texte |
| `infra` | Docker Compose (dev, e2e, prod), Caddy, init PostgreSQL et Redis, scripts de vérification |

Stack : TypeScript strict, Node 26, pnpm + Turborepo, PostgreSQL 18, Redis 8, Vitest, Playwright, Biome.

## Lancer le projet

Prérequis et détails dans [docs/dev.md](docs/dev.md) : Node 26, pnpm 12.23.0, Docker rootless, `caddy` ≥ 2.11, `gitleaks`, et la ligne `127.0.0.1 redmarket.test` dans `/etc/hosts`.

```bash
pnpm install --frozen-lockfile
git config core.hooksPath .githooks
node infra/scripts/init-env.mjs .env
pnpm dev
```

L'application est servie sur `https://redmarket.test:8443`.

```bash
pnpm lint && pnpm typecheck
pnpm test
pnpm test:e2e
```

## Roadmap

| Phase | Contenu | État |
|---|---|---|
| 0 | Architecture, schéma, modèle de menaces, audit | Terminée |
| 1 | Socle : monorepo, infra, auth, squelettes front et API, outillage sécurité | En cours (restent quelques vérifications, la purge des comptes inactifs et l'audit de sécurité de fin de phase) |
| 2 | Scraping (2-3 marchands + flux RSS Dealabs), normalisation, historique des prix | À faire |
| 3 | Ordres d'achat et notifications | À faire |
| 4 | Profil PC (saisie, import de rapports, script de détection) | À faire |
| 5 | Conseiller IA, avec protections contre l'injection de prompt | À faire |

Le suivi détaillé, les décisions et leurs justifications sont dans [docs/SUIVI.md](docs/SUIVI.md).

