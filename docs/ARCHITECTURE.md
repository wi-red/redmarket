# Architecture RedMarket

Document de référence fixé en Phase 0 (2026-11-24), corrigé après l'audit docs/securite/audit-phase-0.md. Toute modification de stack, d'arborescence ou de schéma est d'abord notée ici et dans la section Décisions de docs/SUIVI.md.

## 1. Vue d'ensemble

RedMarket compare les prix de composants PC, agrège des bons plans, déclenche des ordres d'achat (alertes de prix) et propose un conseiller d'upgrade IA.

Principes :
- **Modules découplés** : les workers communiquent avec l'API uniquement par la base de données (`packages/db`) et par des files BullMQ aux payloads typés et validés (`packages/queue`). Aucune app n'importe le code d'une autre app.
- **Le front ne touche jamais aux données directement** : `apps/web` n'importe jamais `packages/db` ni `packages/queue`. Il n'accède aux données que par `/api/*`. Une règle Biome `noRestrictedImports` et un contrôle CI le garantissent. Pas de Server Actions qui modifient des données ; les appels serveur de Next vers l'API ne font que de la lecture, transmettent le cookie de l'utilisateur et l'en-tête `X-Forwarded-For` reçu.
- **Adapters** : un marchand ou une source de deals = un fichier adapter + une ligne en base. Ajouter, retirer ou désactiver un marchand ne touche rien d'autre.
- **Même origine** : le navigateur ne parle qu'à un seul domaine. Next.js réécrit `/api/*` vers Fastify. Pas de CORS.
- **Données non fiables** : tout ce qui vient d'un site tiers, d'un flux RSS, d'un fichier importé, d'un utilisateur ou d'un LLM est validé par un schéma zod avant usage.
- **L'API fait foi** : aucune autorisation n'est décidée dans le middleware Next.

```mermaid
flowchart LR
  B[Navigateur] -->|HTTPS 443| C[Caddy]
  C --> W[Next.js web]
  W -->|rewrite /api/*| A[Fastify api]
  A --> P[(PostgreSQL)]
  A --> R[(Redis files)]
  A --> RL[(Redis rate limit)]
  J[api-jobs : emails, purges] --> R
  J --> P
  J -->|SMTP| N1[Resend]
  S[scraper] --> P
  S --> R
  S -->|HTTPS, client sûr, allowlist| M[Sites marchands / RSS]
  L[alerts] --> P
  L --> R
  L -->|HTTPS, client sûr, allowlist push| N2[Services Web Push]
```

Seul Caddy publie des ports (80, 443). Cloisonnement réseau détaillé au §7.

## 2. Stack définitive

| Domaine | Choix | Raison |
|---|---|---|
| Monorepo | pnpm 12 (`"packageManager": "pnpm@12.23.0"`) + Turborepo | Dépendances strictes, scripts de build bloqués par défaut, `minimumReleaseAge`, cache de build |
| Runtime | Node 26 LTS (`.nvmrc`, `engines`), TypeScript strict | Version installée localement, LTS |
| Validation | zod 4, partagé entre front, API et workers | Un seul langage de schéma |
| Front | Next.js (App Router), React 19, Tailwind CSS v4, shadcn/ui, Lucide, TanStack Query, Recharts (graphes shadcn) | Brief. Version de Next épinglée sur une version corrigée des avis de sécurité connus |
| API | Fastify 5, `fastify-type-provider-zod`, `@fastify/helmet`, `@fastify/rate-limit` (Redis rate limit), `@fastify/multipart` (P4), logger pino avec redaction | Léger, typé, testable via `inject` |
| Auth | Better Auth **≥ 1.7.7** (avis GHSA-965c-763c-88jm), adapter Drizzle, plugin `haveIBeenPwned` | Indépendant du framework, sessions en BDD |
| BDD | PostgreSQL 18, Drizzle ORM + drizzle-kit, extensions `pg_trgm` et `citext` | Typage, migrations SQL lisibles, recherche floue, emails insensibles à la casse |
| Files | Redis 8 `redis` (BullMQ : mot de passe, ACL, `maxmemory` explicite, `maxmemory-policy noeviction`) | `noeviction` requis par BullMQ |
| Rate limit | Redis 8 `redis-ratelimit` séparé (`maxmemory 64mb`, `allkeys-lru`, ACL) | Une saturation du rate limit ne bloque pas les files |
| HTTP sortant | `packages/net` : client HTTP sûr sur `undici` (§4.2), utilisé par le scraper et par alerts (Web Push) | Une seule implémentation de la protection SSRF |
| Scraping | `packages/net` + cheerio ; Crawlee/Playwright seulement si un adapter l'exige (justifié dans docs/dependances.md, conteneur séparé) ; RSS via fast-xml-parser (options au §4.3) | Minimum de dépendances |
| Normalisation | EAN → SKU marchand → MPN → fuzzy `pg_trgm` → file « à revoir » | Pas d'IA avant la Phase 5 |
| LLM | Interface `LlmProvider` (sorties validées par zod), fournisseur choisi en Phase 5 après test comparatif | Pas d'engagement prématuré |
| Email | nodemailer (SMTP) derrière la file `notify.email` : Mailpit en dev, SMTP Resend en prod | Une seule dépendance, envoi jamais dans le chemin d'une requête HTTP |
| Push | `web-push` (construction et chiffrement du message), envoi via `packages/net` | Standard Web Push, sans SSRF |
| Tests | Vitest (unitaires, intégration avec `fastify.inject` et BDD de test), Playwright (e2e à travers Caddy et Next) | |
| Qualité | Biome (lint + format, `noRestrictedImports`) | Un seul outil |
| Sécurité outillage | gitleaks en pre-commit et en CI, GitHub Actions, semgrep, `pnpm audit`, zizmor ou actionlint, Dependabot (§8.3 « Supply chain / CI ») | |
| Déploiement | VPS + Docker Compose, Caddy (TLS automatique, HSTS), déploiement par pull manuel sur le serveur | Voir docs/deploiement.md |

Configuration pnpm (`pnpm-workspace.yaml`) :
- `minimumReleaseAge: 1440` (minimum) ;
- `onlyBuiltDependencies` limité aux paquets qui en ont réellement besoin, chacun justifié dans docs/dependances.md ;
- `strictDepBuilds: true` : un script de build non approuvé fait échouer l'installation ;
- `trustPolicy: no-downgrade` (supporté par pnpm 12.23.0, actif) ;
- `engineStrict: true` et `saveExact: true` ;
- tous ces réglages dans `pnpm-workspace.yaml`, jamais dans `.npmrc`.

CI : `pnpm install --frozen-lockfile` puis `pnpm audit --audit-level=high`, échec sur toute vulnérabilité haute ou critique.

## 3. Arborescence et propriété

```
apps/
  web/                 Next.js                                     front
  api/                 Fastify                                     back
    src/plugins/       auth, csrf, rate-limit, helmet, client-ip, errors
    src/modules/<m>/   routes.ts, service.ts, repository.ts, schemas.ts
    src/jobs/          process api-jobs : envoi d'emails, purges planifiées
    src/admin/         commandes CLI d'administration (pnpm admin:…)
  scraper/             workers de collecte                         scraping
    src/adapters/merchants/<marchand>.ts
    src/adapters/deals/<source>.ts
    src/normalize/     rapprochement produits
    src/schedule/      planification par priorité
    test/fixtures/     pages et flux enregistrés
  alerts/              worker ordres + Web Push (P3)               alertes
packages/
  db/                  schéma Drizzle, migrations, client          back (seul à modifier le schéma)
  shared/              schémas zod/DTO communs, safeText, env      back
  queue/               noms de files, payloads zod, connexion      back
  net/                 client HTTP sûr (P2)                        scraping
  llm/                 interface LlmProvider (P2), impl (P5)       back puis ia
  hardware/            parseurs de rapports, score, goulots (P4)   back
  config/              tsconfig.{base,node,next}.json, biome.base.json (jamais biome.json : Biome le prendrait pour une seconde racine)   infra
infra/
  compose.yaml         base = production
  compose.dev.yaml     surcharge dev
  compose.e2e.yaml     surcharge tests e2e
  caddy/Caddyfile
  postgres/init.sh     rôles, extensions (mots de passe lus dans l'environnement)
  redis/               ACL (générées depuis l'environnement)
  scripts/             vérification de la config compose (CI)
scripts/detection/     scripts PowerShell et Python (P4)           back
tests/e2e/             Playwright inter-applications              infra
.github/ .githooks/ fichiers racine                                 infra
docs/                                                                chef de projet
```

Règles :
- Un teammate ne modifie que ses dossiers. Un besoin dans un dossier qui ne lui appartient pas passe par le chef de projet, qui le confie au propriétaire.
- Les fichiers partagés (schéma BDD, types communs, payloads de files, client HTTP sûr, compose) ont un seul propriétaire, indiqué ci-dessus.
- Module API type : `routes.ts` (déclaration + schémas zod d'entrée/sortie), `service.ts` (règles métier), `repository.ts` (accès Drizzle, toujours filtré par `user_id` pour les ressources utilisateur), `schemas.ts`.
- Aucun mot de passe ni secret dans `infra/` : tout est lu depuis l'environnement.

## 4. Flux de données

### 4.1 Files
Files BullMQ (préfixe `rm:q:`, instance `redis`) :
- `scrape.merchant` : collecte d'un lot d'offres pour un adapter. Priorité haute pour les produits visés par un ordre actif.
- `scrape.deals` : lecture d'une source de deals.
- `price.changed` : publié par le scraper quand le prix ou la disponibilité d'une offre change.
- `deal.created` : publié par le scraper pour chaque nouveau deal.
- `notify.email` : **tous** les emails (auth dès la Phase 1, alertes en Phase 3), consommés par `api-jobs`. Les jobs sont supprimés à la fin (`removeOnComplete`, `removeOnFail` borné) car ils contiennent une adresse email.
- `notify.push` : notifications Web Push, consommées par alerts (Phase 3).
- `maintenance` : purges planifiées (security_event > 90 j, `verification` expirées, sessions expirées, comptes non vérifiés > 7 j, comptes inactifs > 3 ans après préavis).

Chaîne : scraper → `offer` / `price_history` / `deal` → `price.changed` / `deal.created` → alerts → `order_match` → `notify.email` / `notify.push`.

Tous les consommateurs sont idempotents : BullMQ livre au moins une fois.

Les domaines, URLs de collecte et flux RSS sont déclarés dans le code de chaque adapter. Ils ne sont jamais lus depuis la base ni depuis une entrée utilisateur. **Les URLs présentes dans le contenu d'une source de deals ne sont jamais visitées par un worker.**

### 4.2 Client HTTP sûr (`packages/net`)
Utilisé pour toute requête sortante vers un tiers non fixe (sites marchands, flux, services Web Push).
- `undici.Agent` dont `connect.lookup` valide chaque adresse résolue **au moment de la connexion** (pas de résolution préalable séparée, donc pas de fenêtre de DNS rebinding).
- Plages refusées : `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `224.0.0.0/4`, `240.0.0.0/4`, `::/128`, `::1/128`, `fc00::/7`, `fe80::/10`, `::ffff:0:0/96` (contrôlée après démappage en IPv4), `64:ff9b::/96`, et les sous-réseaux Docker internes.
- `https:` seulement, port 443 seulement.
- Allowlist d'hôtes fournie par l'appelant (adapter ou liste des services push) ; `redirect: "manual"`, au plus 3 sauts, allowlist et validation d'IP à chaque saut. Le client Web Push refuse toute redirection.
- Variables `HTTP_PROXY` / `HTTPS_PROXY` ignorées.
- Timeouts de connexion et de lecture ; taille max comptée sur le flux **décodé** (après gzip/brotli), appliquée en streaming avec abandon dès le dépassement.
- User-Agent identifiable avec lien de contact (scraper).

### 4.3 Parsing de contenu tiers
- XML/RSS : fast-xml-parser à une version corrigée des avis connus, options `processEntities: false`, `htmlEntities: false`, `allowBooleanAttributes: false`, parsing seulement après le contrôle de taille, sortie validée par `z.strictObject`.
- HTML : cheerio, extraction d'une liste fermée de champs (prix, disponibilité, EAN/MPN, titre, lien).
- Tout texte tiers passe par la transformation zod commune `safeText` (`packages/shared`) avant insertion : normalisation NFC, suppression des caractères `\p{Cc}` et `\p{Cf}` (CR/LF, U+202E, caractères de largeur nulle), longueur maximale.
- Playwright, s'il devient nécessaire : conteneur séparé, sandbox Chromium active, réseau `egress` seulement, aucun accès au réseau `data` autre que la file. Cette exigence de sandbox concerne le scraping ; le Playwright des tests e2e suit le §7 E2E.

## 5. Authentification et sessions

L'authentification vit uniquement dans l'API (Better Auth monté sur `/api/auth/*` dans Fastify). Le front utilise le client Better Auth en même origine.

### 5.1 Configuration Better Auth
- Version ≥ 1.7.7, épinglée dans le lockfile.
- `database` : adapter Drizzle, identifiants UUID.
- `baseURL: APP_URL`, `trustedOrigins: [APP_URL]` sans joker, strictement dans chaque environnement (jamais `localhost` ni `http://`). `BETTER_AUTH_SECRET` distinct entre dev et e2e.
- `emailAndPassword` : `enabled`, `requireEmailVerification: true`, `minPasswordLength: 12`, `maxPasswordLength: 128`, `resetPasswordTokenExpiresIn: 1800`, `revokeSessionsOnPasswordReset: true`. Hash scrypt (défaut Better Auth).
- Plugin `haveIBeenPwned` : seul un préfixe de 5 caractères du SHA-1 part vers l'API Pwned Passwords (k-anonymity). Si le service est injoignable, l'inscription passe (la règle de longueur reste appliquée) et l'incident est journalisé.
- `verification.storeIdentifier: "hashed"` : identifiants de vérification et de reset stockés hachés.
- `emailVerification` : `sendOnSignUp: true`, expiration 1 h ; usage unique imposé par l'empreinte SHA-256 du jeton (ou son `jti` si la version le permet) stockée dans `email_token_use` et consommée à la première utilisation (hook), y compris pour le changement d'email.
- `user.changeEmail` : activé ; lien d'approbation envoyé à l'ancienne adresse, puis vérification de la nouvelle ; toutes les autres sessions sont révoquées après le changement.
- `user.deleteUser` : activé avec `sendDeleteAccountVerification` (confirmation par email obligatoire) ; pour un compte avec mot de passe, le mot de passe est aussi exigé ; session de moins de 10 min exigée pour cette action.
- `socialProviders` : Google et Discord, scope minimal (identité + email). `mapProfileToUser` ne copie pas l'image de profil.
- `account.accountLinking` : `enabled: true`, `trustedProviders: []`, `allowDifferentEmails: false`. Liaison à un compte existant seulement si le fournisseur garantit un email vérifié (`email_verified` Google, `verified` Discord).
- Pré-détournement de compte : si l'OAuth se lie à un compte email/mot de passe dont l'email n'a jamais été vérifié, le mot de passe existant est supprimé et toutes les sessions sont révoquées.
- Jetons OAuth : jamais stockés. Un hook `databaseHooks.account.create.before` / `update.before` met à null `accessToken`, `refreshToken`, `idToken`.
- `user.image` et `user.name` ne sont jamais acceptés tels quels en entrée : `image` est refusé par hook (colonne gardée vide), `name` est validé (zod 1-50 caractères, lettres, espaces, `-` et `'`, sans URL).
- `session` : `expiresIn` 7 j, `updateAge` 24 h, `cookieCache` désactivé, **durée de vie absolue 30 jours** (contrôlée dans `requireSession` à partir de `session.created_at`, la session est alors supprimée). Sessions uniquement en PostgreSQL (pas de `secondaryStorage`).
- `rateLimit` : activé, `customStorage` sur `redis-ratelimit` (préfixe `rm:rl:auth:`), règles renforcées sur sign-in, sign-up, reset, send-verification-email, change-email, delete-user.
- `advanced` : `useSecureCookies: true` dans tous les environnements (dev et e2e sont en https), cookies `httpOnly`, `Secure`, `SameSite=Lax`, sans attribut `Domain` (`crossSubDomainCookies` désactivé), préfixe `__Host-` si la configuration le permet, sinon `__Secure-` ; `ipAddress.ipAddressHeaders: ["x-rm-client-ip"]`.
- Plugin admin de Better Auth et champ `role` : absents (§5.9).
- Plugin `bearer` : jamais activé (il accepte le jeton de session brut, ce qui annulerait la justification du §8.4).

### 5.2 Parcours
- **Inscription** : `POST /api/auth/sign-up/email`. Un hook `hooks.before` sur `/sign-up/email` produit une réponse générique identique que l'email existe déjà ou non. Si l'email existe, un hash scrypt factice est calculé pour aligner le coût, et un mail « tentative d'inscription avec votre adresse » est mis en file pour le titulaire ; ce mail contient un lien de réinitialisation du mot de passe.
- **Vérification** : lien à usage unique → `emailVerified=true`. La connexion est refusée tant que l'email n'est pas vérifié. Les comptes non vérifiés sont purgés après 7 jours.
- **Connexion** : nouvelle session en base (nouveau jeton, pas de réutilisation d'un cookie existant) + cookie. Erreur générique en cas d'échec. Si l'email est inconnu, une vérification scrypt factice est calculée pour aligner le temps de réponse sur celui d'un email existant.
- **OAuth** : redirection avec `state` + PKCE, callback, liaison selon §5.1.
- **Mot de passe oublié** : `POST /api/auth/request-password-reset` → toujours la même réponse, le mail est mis en file ; jeton à usage unique, 30 min ; un reset réussi révoque toutes les sessions et fixe `emailVerified = true` (voie de récupération d'une victime de pré-détournement).
- **Changement de mot de passe** (connecté) : mot de passe actuel exigé ; un hook force `revokeOtherSessions: true` ; événement `password_change`.
- **Changement d'email** : voir §5.1. Vers une adresse déjà prise, la réponse est identique et un mail informatif est envoyé au titulaire de cette adresse.
- **Déconnexion** : suppression de la session en base + cookie expiré.
- **Suppression de compte** : voir §5.1, suppression en cascade, événement `account_deletion`.
- **Paramètres de redirection** (`callbackURL`, `newUserCallbackURL`, `errorCallbackURL`, `redirectTo`) : seules les URL de même origine sont acceptées (validation Better Auth par `trustedOrigins`, testée contre `https://evil`, `//evil`, `/\evil`, `https://app.evil`).

### 5.3 Emails
- Tous les emails passent par la file `notify.email` : l'API via sa fonction `sendMail`, alerts en publiant directement dans la file (payload défini dans `packages/queue`). Aucun envoi SMTP dans le chemin d'une requête HTTP.
- Les limites par destinataire (§5.7) sont appliquées par le consommateur unique de `notify.email` (process `api-jobs`), au moment de l'envoi : elles valent donc pour toutes les sources d'emails.
- Aucune donnée saisie par un utilisateur (nom, texte libre) n'apparaît dans un email. Les titres de produits ou de deals passent par `safeText`, et les modèles échappent tout contenu dynamique ; sujets construits par `safeText` (pas de CR/LF).
- Emails d'alerte : en-têtes `List-Unsubscribe` et `List-Unsubscribe-Post` (RFC 8058), lien de désinscription (§5.5).

### 5.4 Vérification côté API
- `preHandler` `requireSession` : `auth.api.getSession({ headers })`, sinon 401 ; contrôle de la durée de vie absolue ; `request.user` = utilisateur de la session.
- Chaque repository de ressource utilisateur filtre `user_id = request.user.id` ; une ressource d'un autre utilisateur répond 404.
- Les ressources enfants sont accédées par des routes imbriquées (`/api/profiles/:profileId/components/:id`) avec jointure sur le `user_id` du parent.
- Toute référence reçue en entrée vers une autre ressource utilisateur (par exemple `profile_id` d'une demande au conseiller) est vérifiée comme appartenant à l'utilisateur, et la base l'impose par FK composite (§6).

### 5.5 CSRF
Hook Fastify global sur POST, PUT, PATCH, DELETE, y compris `/api/auth/*` :
1. `Sec-Fetch-Site` présent : accepté seulement s'il vaut `same-origin` (`same-site`, `cross-site` et `none` refusés).
2. Absent : `Origin` doit être égal à l'origine complète de `APP_URL` (`new URL(APP_URL).origin`, port compris) ; `Origin: null` est refusé. Entre dev (8443) et e2e (8444), `Sec-Fetch-Site` vaut `same-site` : refusé.
3. Les deux absents : 403.

Aucune route GET ne modifie de données.

Exceptions, qui n'acceptent jamais le cookie de session et l'ignorent s'il est présent :
- routes du script de détection : jeton d'import dans `Authorization` uniquement (§5.8) ;
- `POST /api/unsubscribe` : jeton HMAC `(user_id, type, exp)` signé avec une clé dédiée (`UNSUBSCRIBE_SECRET`), compatible avec le désabonnement en un clic. Le `GET` correspondant affiche seulement une page de confirmation.

### 5.6 IP client et proxys
- Caddy n'a aucun `trusted_proxies` : il remplace tout `X-Forwarded-For` reçu du client par l'IP réelle. Il supprime aussi tout en-tête `x-rm-client-ip` et `x-middleware-subrequest` entrant.
- Next 16 ne rajoute pas son pair à la chaîne : il transmet tel quel le `X-Forwarded-For` posé par Caddy. Fastify reçoit donc `X-Forwarded-For: <client>` sur une connexion venant de `web`, et `request.ip` = cette valeur. Conséquence : quiconque joint `web` directement pourrait forger son IP ; seul Caddy doit donc pouvoir joindre `web` (réseau `edge` limité à `caddy` et `web` en prod comme en e2e). Les appels serveur de Next transmettent le `X-Forwarded-For` reçu. Caddy retire de la réponse `x-middleware-rewrite` (URL interne de l'API) et les autres en-têtes `x-middleware-*`.
- Caddy et `web` ont chacun une IP fixe. Fastify a `trustProxy: [IP de web, IP de Caddy]` : ces deux adresses exactes, jamais un sous-réseau ni un intervalle, et rien d'autre. `request.ip` = IP posée par Caddy, c'est-à-dire l'IP réelle du client.
- `trustProxy` est validé par le schéma d'env : 1 à 2 adresses IP littérales, refus de `/`, `-`, `true`, `false` et des noms d'hôte ; en production, refus de `127.0.0.1`. Le script de vérification compose contrôle que ces adresses sont exactement celles de `caddy` et `web`. Les IP fixes sont hors de l'`ip_range` dynamique des réseaux, jamais la passerelle (`.1`) ni l'adresse RootlessKit.
- La normalisation de l'IP est testée dans les deux sens : deux adresses du même /64 donnent la même clé, deux /64 voisins deux clés distinctes ; IPv4 mappée, `fe80::` et `::1` traités (tests du plugin `client-ip`).
- Caddy joint `web` par son IPv4 fixe (amont déclaré par adresse, pas par nom), pour que l'entrée de Caddy dans `X-Forwarded-For` soit toujours l'IP présente dans `trustProxy`, même sur un réseau `edge` en double pile.
- Dev : Caddy tourne sur l'hôte, hors conteneur (§7 Dev), et joint Next sur `127.0.0.1:3000` ; la rewrite Next vise Fastify sur `127.0.0.1` (jamais `localhost`, qui peut résoudre en `::1`) ; `trustProxy` = `127.0.0.1` exactement. Tout processus local peut joindre Next ou Fastify directement et forger `X-Forwarded-For` : risque limité au poste de dev (§8.4). La chaîne d'IP fait foi en e2e et en CI.
- E2E : les clients de test (Playwright et clients HTTP) sont des conteneurs du réseau `e2e-clients`, où seul `caddy` les rejoint, à IP fixes, IPv4 et IPv6, distinctes de celles de `web` et de Caddy et jamais présentes dans `trustProxy` (§7 E2E). Ils passent par Caddy comme un vrai client, ce qui contourne le masquage de l'IP source par RootlessKit.
- Le plugin `client-ip` supprime tout `x-rm-client-ip` entrant, normalise l'IP (IPv4 mappée `::ffff:a.b.c.d` → IPv4 ; IPv6 → préfixe /64) et repose `x-rm-client-ip` avant de passer la requête à Better Auth. Better Auth et `@fastify/rate-limit` utilisent cette même clé.
- Échec fermé : si `x-rm-client-ip` est absent ou vide sur `/api/auth/*`, réponse 400.

### 5.7 Rate limiting
- Par IP normalisée (§5.6), compteurs dans `redis-ratelimit` : Better Auth sur `/api/auth/*`, `@fastify/rate-limit` sur le reste (création d'ordres, endpoints IA, import, recherche).
- Par cible, clé `HMAC(email normalisé)` avec TTL, compteurs dans l'instance `redis` (`noeviction`, jamais évincés ; leur nombre est borné car une clé n'est créée que lors d'un envoi réel ou d'un échec sur un compte existant) :
  - emails : au plus 3 par destinataire et par heure, 10 par jour, tous types confondus (vérification, reset, tentative d'inscription, changement d'email, suppression de compte, alertes) ; au-delà, l'email n'est pas envoyé et la réponse HTTP reste identique ;
  - connexion : au plus 10 échecs par compte en 15 minutes, puis délai progressif, avec la même réponse générique.
- Échec fermé : si `redis-ratelimit` est indisponible, `/api/auth/*` répond 503.

### 5.8 Jetons d'import (Phase 4)
- 32 octets aléatoires, stockés hachés (SHA-256), usage unique, 15 min, scope « import de config » seulement, rate limit dédié, événement `import_token_created`.
- Consommation atomique : `UPDATE hardware_import_token SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`. Le `user_id` vient uniquement du jeton, jamais du corps de la requête.
- Le jeton est saisi par l'utilisateur à l'invite du script ou passé dans `Authorization`, jamais dans une URL. Le script est statique (aucun script personnalisé par utilisateur), publié dans le dépôt, avec sa somme SHA-256 affichée sur le site.
- Payload validé par zod, tailles bornées.

### 5.9 Administration
- Jusqu'à nouvel ordre, l'administration (file « à revoir », activation des marchands, résolution manuelle) passe uniquement par des commandes CLI (`pnpm admin:…`, `apps/api/src/admin/`) exécutées sur le serveur. Aucune route HTTP d'administration.
- Si une interface web d'administration est ajoutée plus tard : plugin admin de Better Auth, champ `role` en `input: false`, 2FA obligatoire, routes `/api/admin/*` avec un preHandler `requireAdmin`, actions tracées dans `security_event`. Décision à prendre et auditer avant implémentation.

## 6. Schéma de base de données

Conventions :
- Identifiants exposés aux utilisateurs en UUID (`gen_random_uuid()` ou Better Auth en UUID).
- Tables de référence (`category`, `merchant`, `deal_source`) : `smallint` interne, exposées uniquement par `slug`. L'API n'accepte que des slugs et vérifie leur existence.
- `bigserial` réservé aux tables internes jamais exposées (`price_history`, `normalization_stats`, `security_event`, `llm_usage`).
- Prix en centimes (`integer`), devise `char(3)`, dates `timestamptz`.
- Toute table liée à un utilisateur a `user_id uuid not null references user(id) on delete cascade`, ou est rattachée par une FK en cascade à une table qui l'a. Exceptions : `security_event.user_id` et `llm_usage.user_id` en `on delete set null`.
- Toutes les FK déclarent explicitement leur comportement `on delete`.
- Les champs texte venant de l'extérieur ont une longueur maximale en base et dans le schéma zod.
- Recherche : `%` et `_` échappés dans les `ILIKE`, longueur de requête bornée.

### Auth et compte (Phase 1)
| Table | Colonnes principales | Notes |
|---|---|---|
| `user` | id uuid, email citext unique, email_verified, name varchar(50), image (toujours null), created_at, updated_at, last_active_at | Better Auth. zod `trim().toLowerCase()` sur l'email |
| `session` | id uuid, token unique, user_id (cascade), expires_at, ip_address, user_agent, created_at | Better Auth. Jeton en clair : risque accepté (§8.4) |
| `account` | id uuid, user_id (cascade), provider_id, account_id, password (hash, credential seulement), access_token/refresh_token/id_token toujours null | unique (provider_id, account_id) |
| `verification` | id uuid, identifier (haché), value, expires_at | Purge des lignes expirées |
| `email_token_use` | token_fingerprint (SHA-256 du jeton, ou `jti`) PK, purpose, used_at, expires_at | Usage unique des liens de vérification et de changement d'email |
| `user_settings` | user_id PK (cascade), email_notifications bool, push_notifications bool | |
| `security_event` | id bigserial, user_id nullable (set null), type, ip_hash, created_at | Types : login_success, login_failure, password_reset_request, password_reset, password_change, email_change, email_verified, oauth_link, session_revoked, account_deletion, import_token_created. `ip_hash` = HMAC-SHA256 tronqué avec une clé serveur. Aucun email, mot de passe ni jeton. Purge à 90 j. Index (user_id, created_at) |

### Catalogue et deals (tables créées en Phase 1, alimentées en Phase 2)
| Table | Colonnes principales | Notes |
|---|---|---|
| `category` | id smallint, slug unique, name, specs_schema_version | cpu, gpu, ram, motherboard, ssd, hdd, psu, case, cooler, monitor |
| `product` | id uuid, category_id, brand, model, slug unique, specs jsonb, created_at, updated_at | `specs` validé par le schéma zod de la catégorie. Index GIN trigram sur `brand || ' ' || model` |
| `product_identifier` | product_id (cascade), type (ean, mpn), value | unique (type, value) |
| `merchant` | id smallint, slug unique, name, country char(2), enabled, status (ok, error, disabled), last_success_at, last_error varchar(500) | `enabled` = interrupteur de configuration |
| `offer` | id uuid, merchant_id, merchant_sku, product_id nullable (set null), url, affiliate_url nullable, title varchar(300), price_cents, currency, availability (in_stock, out_of_stock, preorder, unknown), last_seen_at, match_status (matched, pending_review, rejected), match_method (ean, sku, mpn, fuzzy, manual, llm), match_confidence real | unique (merchant_id, merchant_sku). `url` et `affiliate_url` : https et domaine déclaré par l'adapter |
| `price_history` | id bigserial, offer_id (cascade), price_cents, availability, recorded_at | index (offer_id, recorded_at). Un point à chaque changement + un point par jour. Partitionnement mensuel si le volume l'exige |
| `product_price_stats` | product_id PK (cascade), best_price_cents, best_offer_id (set null), avg_30d_cents, min_30d_cents, updated_at | Alimente les badges « -X % vs moyenne 30 j » |
| `match_review` | id uuid, offer_id unique (cascade), candidates jsonb, reason varchar(500), status (open, resolved), created_at, resolved_at | File « à revoir », traitée par CLI (§5.9) |
| `normalization_stats` | id bigserial, day date, method, count | unique (day, method). Compteur pour décider en Phase 5 si l'IA est utile |
| `deal_source` | id smallint, slug unique, name, kind (rss, api), enabled, status, last_success_at | |
| `deal` | id uuid, source_id, external_id, title varchar(300), url, price_cents nullable, previous_price_cents nullable, merchant_id nullable, product_id nullable (set null), published_at, expires_at nullable | unique (source_id, external_id). `url` = permalien de la source, au domaine déclaré par l'adapter de la source (par exemple `www.dealabs.com`), jamais le lien marchand sortant. Titre = contenu utilisateur tiers, traité par `safeText` |

### Ordres et notifications (Phase 3)
| Table | Colonnes principales | Notes |
|---|---|---|
| `buy_order` | id uuid, user_id (cascade), kind (product, criteria), product_id nullable (cascade), category_id nullable, criteria jsonb, max_price_cents, merchant_ids smallint[] nullable, active, cooldown_hours, last_triggered_at, created_at | `criteria` validé par un schéma zod par catégorie. Contrainte : product_id requis si kind = product, category_id + criteria si kind = criteria. `merchant_ids` validés côté service (pas de FK sur un tableau). Nombre d'ordres actifs plafonné par utilisateur |
| `order_match` | id uuid, order_id (cascade), offer_id nullable (cascade), deal_id nullable (cascade), price_cents, matched_at, email_sent_at, push_sent_at | `check (num_nonnulls(offer_id, deal_id) = 1)` ; index unique partiel `(order_id, offer_id, price_cents) where offer_id is not null` ; index unique partiel `(order_id, deal_id) where deal_id is not null` (deux deals distincts au même prix restent deux correspondances). Envoi idempotent : `UPDATE … SET email_sent_at = now() WHERE id = $1 AND email_sent_at IS NULL RETURNING id` avant chaque envoi (idem push) |
| `push_subscription` | id uuid, user_id (cascade), endpoint varchar(1024) unique, p256dh, auth, created_at | Validation zod : `https:`, port absent ou 443, hôte dans l'allowlist codée en dur (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`, `web.push.apple.com`), `p256dh` et `auth` en base64url de longueur fixe. Upsert sur `endpoint` qui ne change jamais `user_id` (un endpoint déjà lié à un autre utilisateur est refusé). Supprimée si le service push répond 404/410 |

### Profil PC (Phase 4)
| Table | Colonnes principales | Notes |
|---|---|---|
| `pc_profile` | id uuid, user_id (cascade), name varchar(100), source (manual, report, script, webgl), resolution, score jsonb, created_at, updated_at | `unique (id, user_id)` pour les FK composites |
| `pc_component` | id uuid, profile_id, user_id, role (cpu, gpu, ram, motherboard, storage, psu), product_id nullable (set null), raw_label varchar(200), quantity, specs jsonb | FK composite `(profile_id, user_id) references pc_profile(id, user_id) on delete cascade` |
| `hardware_import_token` | id uuid, user_id (cascade), token_hash unique, expires_at, used_at | |

Les rapports HWiNFO, CPU-Z et Speccy sont parsés en mémoire et jamais stockés ni journalisés.

### Conseiller IA (Phase 5)
| Table | Colonnes principales | Notes |
|---|---|---|
| `advisor_request` | id uuid, user_id, profile_id, usages jsonb, budget_cents, provider, model, status, created_at | FK composite `(profile_id, user_id) references pc_profile(id, user_id) on delete cascade` : impossible de référencer le profil d'un autre utilisateur |
| `advisor_recommendation` | id uuid, request_id (cascade), product_id (cascade), offer_id nullable (set null), verdict (sweet_spot, overkill, useless), reasoning varchar(2000), price_cents | `product_id` et `offer_id` doivent appartenir aux candidats fournis au modèle ; `price_cents` relu en base. `reasoning` affiché en texte, jamais en HTML |
| `llm_usage` | id bigserial, user_id nullable (set null), purpose, input_tokens, output_tokens, cost_cents, created_at | Quotas par utilisateur et plafond mensuel global |

### Rôles PostgreSQL
- `postgres` (superuser) : utilisé seulement par `init.sh` au premier démarrage (création des rôles, de la base, de `pg_trgm` et `citext`). Les mots de passe des rôles sont lus dans l'environnement (`POSTGRES_*_PASSWORD`), jamais écrits dans `infra/`.
- `redmarket_migrator` : propriétaire du schéma, utilisé uniquement par le service one-shot `migrate`.
- `redmarket_api` (API et api-jobs) : DML sur les tables dont l'API a besoin.
- `redmarket_scraper` : écriture sur `offer`, `price_history`, `deal`, `match_review`, `normalization_stats`, colonnes de statut de `merchant` et `deal_source` ; lecture sur `product`, `product_identifier`, `category`, `merchant`, `deal_source`, et sur `buy_order` (colonnes de ciblage, sans `user_id`) via une vue pour la priorité ; **aucun accès** à `user`, `session`, `account`, `verification`, `security_event`.
- `redmarket_alerts` : lecture sur `buy_order`, `user_settings`, `push_subscription`, `offer`, `deal`, `product`, et sur `user` (colonnes `id`, `email` seulement) ; `UPDATE (last_triggered_at)` sur `buy_order` ; écriture sur `order_match` et suppression dans `push_subscription`.
- Aucun rôle applicatif n'a de droit DDL ni superuser. Droits accordés explicitement table par table dans les migrations.
- Les droits de chaque service sur les files (publication, consommation) sont portés par les ACL Redis (§7).

## 7. Environnements et cloisonnement

### Réseaux (prod et e2e)
| Réseau | Services | Notes |
|---|---|---|
| `edge` | caddy, web (jamais d'autre service, y compris en e2e) | Seul réseau avec ports publiés (Caddy 80/443 en prod, `127.0.0.1:8444` en e2e). Caddy à IP fixe pour `trustProxy`, `ip_range` dynamique hors des IP fixes. En prod, double pile si l'hôte a IPv6 et un AAAA (docs/deploiement.md), sinon publication IPv4 seulement |
| `e2e-clients` (e2e seulement) | caddy, Playwright et clients de test, Mailpit (API) | Double pile (ULA /64), IP fixes des clients hors `trustProxy`, `ip_range` dynamique hors des IP fixes. Les clients ne joignent ni `web` ni `api` |
| `app` | web, api | `web` à IP fixe pour `trustProxy` |
| `data` (`internal: true`) | api, api-jobs, scraper, alerts, migrate, postgres, redis, redis-ratelimit | Aucun accès Internet ; PostgreSQL et Redis seulement ici |
| `egress` | api, api-jobs, scraper, alerts | Sortie Internet : Pwned Passwords et OAuth (api), SMTP (api-jobs), sites et flux (scraper), services push (alerts) |

### Redis
- `redis` (files et compteurs par cible) : mot de passe, ACL par service (`api`, `api-jobs`, `scraper`, `alerts`) avec `-@dangerous` (pas de `FLUSHALL`, `CONFIG`, `MODULE`, `DEBUG`), `maxmemory` explicite, `noeviction`, supervision de la mémoire.
- `redis-ratelimit` (compteurs par IP uniquement) : mot de passe, ACL, `maxmemory 64mb`, `allkeys-lru`. Utilisé seulement par l'API.
- ACL par motif de clés : `api` sur `rm:q:notify.email:*` (publication) et `rm:acct:*` (verrouillage par compte) ; `api-jobs` sur `rm:q:notify.email:*`, `rm:q:maintenance:*` et `rm:mail:*` (quotas par destinataire) ; `scraper` sur `rm:q:scrape.merchant:*`, `rm:q:scrape.deals:*`, `rm:q:price.changed:*`, `rm:q:deal.created:*` ; `alerts` sur `rm:q:price.changed:*`, `rm:q:deal.created:*`, `rm:q:notify.email:*`, `rm:q:notify.push:*`. Commandes `+@all -@dangerous` plus `INFO` et `CLIENT SETNAME`/`SETINFO` (scripts Lua `EVAL`/`EVALSHA` permis, limités aux clés autorisées), `resetchannels` ; utilisateur `default` désactivé, `CONFIG`, `FLUSHALL`, `KEYS`, `MODULE` interdits.

### Dev
- `pnpm dev` lance `docker compose -f infra/compose.yaml -f infra/compose.dev.yaml up -d --wait` puis `turbo dev` (web, api, api-jobs, scraper, alerts en hot reload sur l'hôte).
- Next et Fastify écoutent sur `127.0.0.1` ; PostgreSQL, Redis et Mailpit (Docker rootless) publient leurs ports sur `127.0.0.1` uniquement. `trustProxy` en dev = `127.0.0.1` exactement.
- Docker tourne en mode rootless sur le poste de dev (contexte rootless, utilisateur hors du groupe `docker`). En rootless, `network_mode: host` ne donne pas accès au loopback de l'hôte et les ports inférieurs à 1024 ne sont pas publiables : la correction N-05 (Caddy en conteneur `network_mode: host`) est abandonnée.
- Écart assumé avec « dev proche de la prod » : Caddy de dev hors conteneur. Il est compensé par l'e2e (Caddy en conteneur) et par la CI rootful.
- **Caddy de dev sur l'hôte, hors conteneur** : binaire du système (Caddy ≥ 2.11, installé par le gestionnaire de paquets), lancé et arrêté par `pnpm dev` avec `infra/caddy/Caddyfile.dev`. Il écoute sur `127.0.0.1:8443` seulement, sert `https://redmarket.test:8443` (`APP_URL` de dev) avec sa CA interne (`tls internal`) et proxifie vers Next sur `127.0.0.1:3000`. Mêmes blocs que la prod (en-têtes de sécurité, HSTS, suppression de `x-rm-client-ip` et `x-middleware-subrequest`, remplacement de `X-Forwarded-For`, filtre de log), importés d'un fichier commun.
- Options globales du Caddyfile de dev : `admin off`, `skip_install_trust` (Caddy n'essaie jamais d'installer sa CA ni de demander sudo), `default_bind 127.0.0.1` (un nom de site seul ferait écouter Caddy sur toutes les interfaces), `https_port 8443`, `auto_https disable_redirects` et aucun bloc `http://` (aucune écoute sur 80, même si le binaire a `cap_net_bind_service`), stockage par défaut (`~/.local/share/caddy`). Vérifié à l'exécution par `ss -ltnp` : seul `127.0.0.1:8443` pour caddy, rien sur 80, 443 ni 2019.
- `pnpm dev` ne demande jamais sudo ; il échoue avec un message clair si `caddy` est absent ou trop ancien, ou si le port 8443 est occupé. Il résout `caddy` hors du dépôt (`node_modules/.bin` retiré du `PATH`, chemin réel hors de la racine du dépôt), affiche chemin et version, lance `caddy run` (jamais `start` ni `stop`) et l'arrête par signal. Le service système de Caddy fourni par le paquet n'est pas activé.
- Next n'accepte que l'hôte `redmarket.test:8443` en dev (`allowedDevOrigins: ["redmarket.test"]`, sans joker) et Fastify n'accepte que l'hôte amont attendu, contre le DNS rebinding depuis le navigateur. Mailpit de dev protégé par `MP_UI_AUTH` (identifiants de dev dans `.env`).
- La CA locale est importée une fois par le développeur (`root.crt` seulement), procédure dans docs/dev.md. La clé privée de la CA ne doit jamais être lue, copiée ni montée dans un conteneur (§8.1).
- `redmarket.test` est résolu vers `127.0.0.1` par `/etc/hosts` (ajouté par le développeur).
- `compose.dev.yaml` rend le réseau `data` non interne (un réseau interne ne peut pas publier de ports) ; les ports restent liés à `127.0.0.1`. `pnpm dev` ne démarre que `postgres`, `redis`, `redis-ratelimit` et `mailpit` en conteneurs ; les apps tournent sur l'hôte. La base `redmarket_test` n'existe qu'en dev (`POSTGRES_CREATE_TEST_DB=1`).
- Projets Compose : `redmarket` (dev) et `redmarket-e2e` (e2e).
- Plan d'adresses : `edge` 172.29.10.0/24 (`caddy` .10, `web` .11, IPv4 seulement), `app` 172.29.20.0/24 (`web` .11), `e2e-clients` 172.29.11.0/24 et fd7a:3c1e:5b9d:11::/64 (`caddy` .10/::10, `playwright` .20, clients .21 à .24), `ip_range` dynamiques en .128/25 (et ::1:0/112). `TRUST_PROXY` prod et e2e : `172.29.20.11,172.29.10.10`.

### E2E
`compose.yaml` + `compose.e2e.yaml`, applications construites en images, Mailpit. Fonctionne à l'identique en Docker rootless (poste de dev) et rootful (CI GitHub Actions) ; **la CI fait référence pour les tests de la chaîne d'IP**.
- Aucune sortie externe en e2e : les réseaux `app` et `egress` sont `internal: true` (`compose.e2e.yaml` seulement ; la prod ne change pas), donc `api` et `api-jobs` n'ont aucune route vers Internet. Pwned Passwords est injoignable : l'échec ouvert est immédiat. `infra/scripts/check-compose.mjs` vérifie que tout réseau de `api` et `api-jobs` est `internal` en e2e et que `egress` ne l'est pas en prod.
- Origine unique `https://redmarket.test:8444` (`APP_URL` e2e). Caddy e2e, en conteneur, écoute sur 8444 dans le conteneur et est publié sur `127.0.0.1:8444` seulement, pour les essais manuels depuis l'hôte : l'origine est identique côté Playwright et côté hôte. Le dev (8443) et l'e2e (8444) peuvent tourner en même temps.
- Caddy e2e utilise `caddy/Caddyfile.e2e`, qui importe les blocs communs : `admin off`, `skip_install_trust`, `auto_https disable_redirects`, `https_port 8444`, `tls internal`. Le script `infra/scripts/` vérifie que le Caddyfile de prod ne contient ni `tls internal`, ni `local_certs`, ni `admin` actif.
- Caddy porte l'alias réseau `redmarket.test` sur `e2e-clients`. Chaque client de test fixe sa famille d'adresses (`extra_hosts` vers l'IPv4 ou l'IPv6 fixe de Caddy, ou `--host-resolver-rules` pour Chromium) et chaque test vérifie d'abord que `request.ip` vaut exactement l'IP attendue du client.
- Mailpit sur `data` (SMTP) et `e2e-clients` (API, lue par Playwright) en e2e seulement, jamais publié ; aucun Mailpit en prod (contrôlé par le script).
- Les clients de test ne contournent pas Caddy : `web` et `api` sont injoignables depuis `e2e-clients` (testé).
- RootlessKit masque l'IP source des connexions publiées : les tests ne passent donc jamais par le port publié. Playwright et les clients de test tournent dans des conteneurs sur `e2e-clients`, à IP fixes, distinctes de celles de `web` et de Caddy et jamais dans `trustProxy` (§5.6).
- `e2e-clients` est en double pile (sous-réseau IPv6 ULA /64) : au moins deux clients IPv4 d'adresses distinctes (compteurs séparés) et au moins deux clients IPv6 d'adresses différentes dans le même /64 (compteur partagé).
- Image dérivée de l'image Playwright épinglée par digest (ajout de `libnss3-tools` au build), exécutée avec un utilisateur non-root, `no-new-privileges`, `cap_drop: [ALL]`, `read_only` avec tmpfs, sans `privileged`, `SYS_ADMIN`, `seccomp=unconfined` ni `ipc: host` (mémoire partagée par `shm_size`), aucun montage sensible, aucun accès à `data`.
- Sandbox Chromium : `chromiumSandbox: false` assumé en e2e (comportement par défaut de Playwright ; le sandbox exigerait `SYS_ADMIN` ou un profil seccomp dédié), justifié au §8.4. Le §3 (sandbox active) concerne le scraping.
- Export de la CA : un service one-shot `ca-export` (image Caddy épinglée, `network_mode: none`, `read_only`, `cap_drop: [ALL]`) monte le volume de données de Caddy en `:ro` et un volume dédié `e2e_ca_public` en écriture, y copie uniquement `pki/authorities/local/root.crt`, puis s'arrête. Playwright et les clients de test montent seulement `e2e_ca_public` en `:ro` et dépendent de `ca-export` (`service_completed_successfully`). Jamais le volume de données de Caddy, même en `:ro`, ni un sous-répertoire de `pki/`.
- Confiance : au démarrage, en non-root, `certutil -d sql:$HOME/.pki/nssdb -A -t C,, -n rm-e2e -i <root.crt>` pour Chromium (qui ignore `NODE_EXTRA_CA_CERTS` et le magasin système) et `NODE_EXTRA_CA_CERTS` pour les clients Node. Jamais `ignoreHTTPSErrors` ni de drapeau `--ignore-certificate-errors*` (contrôle par grep en CI). Un test vérifie qu'aucun fichier `*.key` n'existe dans le conteneur Playwright.
- La CA e2e est jetable (`down -v` en fin d'exécution) et n'est jamais importée dans le magasin de l'hôte.

### Prod
`compose.yaml` seul. Caddy est le seul service avec `ports:` (80, 443). Conteneurs non-root, `read_only` quand possible, `no-new-privileges`, `cap_drop: [ALL]`, healthchecks, rotation des logs (`json-file`, `max-size`, `max-file`). Checklist serveur dans docs/deploiement.md. Un script `infra/scripts/` vérifie en CI la sortie de `docker compose config` (un seul service avec `ports:`, `data` en `internal: true`).

## 8. Modèle de menaces

### 8.1 Actifs et données sensibles
| Donnée | Sensibilité | Où | Protection |
|---|---|---|---|
| Emails des utilisateurs | Personnelle | `user`, jobs `notify.email` (temporaires) | Accès propriétaire seulement, jamais en logs, jobs supprimés après envoi, export et suppression RGPD |
| Hash de mots de passe | Critique | `account.password` | scrypt, jamais renvoyé par l'API ni exporté, jamais journalisé, illisible par les rôles scraper et alerts |
| Jetons de session | Critique | `session.token` (en clair, §8.4), cookie | Cookie httpOnly/Secure/SameSite=Lax sans `Domain`, expiration 7 j glissants et 30 j absolus, révocation |
| Jetons de vérification et de reset | Critique | `verification` (identifiants hachés), `email_token_use` | Usage unique, expiration courte, retirés des logs Caddy, `Referrer-Policy: no-referrer` sur les pages qui les reçoivent |
| Jetons d'import | Critique | `hardware_import_token` (haché) | Usage unique atomique, 15 min, jamais en URL |
| Jetons OAuth | Non stockés | — | Mis à null par hook |
| Abonnements push | Personnelle | `push_subscription` | Accès propriétaire, allowlist d'hôtes, suppression sur 404/410 |
| Ordres d'achat, profils PC, demandes au conseiller | Personnelle (intentions, matériel) | tables P3-P5 | Contrôle de propriété, FK composites, UUID, cascade |
| Contenu des rapports importés | Personnelle (nom de machine, utilisateur Windows, numéros de série, MAC) | Mémoire seulement | Extraction d'une liste fermée de champs matériels, jamais stocké ni journalisé |
| IP | Personnelle | `session.ip_address`, `security_event.ip_hash`, logs | HMAC dans les événements, logs tournants (14 j), purge |
| Secrets (BETTER_AUTH_SECRET, mots de passe BDD et Redis, SMTP, OAuth, VAPID, clé HMAC IP, clé HMAC email, UNSUBSCRIBE_SECRET, futures clés LLM/Amazon) | Critique | `.env` serveur (600) | Jamais dans le code, `infra/`, les images, les logs, les commits ni les secrets GitHub ; gitleaks |
| Sauvegardes PostgreSQL | Critique | Hors serveur | Chiffrées, rétention 30 j, test de restauration |
| Clé privée de la CA locale de Caddy (dev et e2e) | Critique (permet de signer un certificat pour n'importe quel site, donc d'intercepter tout le trafic HTTPS du poste qui fait confiance à la CA) | `~/.local/share/caddy/pki/` sur le poste de dev ; volume du Caddy e2e | Jamais lue, copiée, commitée ni montée dans un conteneur (y compris par les agents de développement) ; seul `root.crt` est importé dans le magasin de confiance ou monté en lecture seule dans le conteneur Playwright ; CA e2e jetable |
| Réputation d'envoi email | Métier | Compte Resend, domaine | Limites par destinataire, SPF/DKIM/DMARC, désinscription en un clic |
| Relation avec les marchands | Métier | — | Respect robots.txt et CGU, fréquence raisonnable |

### 8.2 Attaquants considérés
- Visiteur anonyme ou bot (bruteforce, énumération, email bombing, spam d'inscriptions, scraping de notre API), y compris avec un bloc IPv6 entier ou un botnet.
- Utilisateur connecté malveillant (IDOR, références vers les ressources d'autrui, abus de quotas, upload piégé, endpoint push malveillant).
- Site tiers malveillant ou compromis (CSRF, contenu scrapé ou RSS piégé, redirections, DNS rebinding).
- Auteur de contenu sur une source de deals (Dealabs : titres et liens arbitraires).
- Contenu tiers ciblant le LLM de l'application (injection de prompt).
- **Contenu tiers ciblant les agents de développement** (teammates IA qui lisent des pages, flux ou fichiers pendant le développement).
- Compromission de la chaîne d'approvisionnement (paquet npm, action GitHub, PR externe sur le dépôt public).
- Accès réseau au VPS (services exposés, SSH).
- Exécution de code dans un worker exposé à du contenu hostile (scraper), qui chercherait à rebondir.

### 8.3 Surfaces d'attaque et mesures
| Surface | Menaces | Mesures prévues | Phase / test |
|---|---|---|---|
| `/api/auth/*` | Bruteforce, credential stuffing distribué, énumération d'emails (réponse et temps), spam d'inscriptions | Rate limit par IP normalisée /64 et par compte (§5.7), échec fermé si IP absente ou Redis indisponible, réponses génériques (inscription, reset, connexion, changement d'email), hash factice, emails en file, email vérifié obligatoire, mots de passe 12-128 + Pwned Passwords, purge des non vérifiés, `security_event` | P1 : tests d'énumération (structure et temps), rotation dans un /64, 11e échec freiné |
| Envoi d'emails | Email bombing d'une victime, suspension du compte SMTP, relais de phishing, injection d'en-têtes | limites de 3/h et 10/j par destinataire appliquées par `api-jobs`, consommateur unique de `notify.email`, aucune donnée utilisateur dans les emails, `safeText` sur sujets et contenus, SPF/DKIM/DMARC | P1 : 4e email en 1 h non envoyé ; contenu sans `name` |
| Liaison OAuth | Prise de compte par email non vérifié, pré-détournement, liaison d'une autre identité | `trustedProviders: []`, `allowDifferentEmails: false`, liaison seulement si email vérifié par le fournisseur, suppression du mot de passe non vérifié et révocation des sessions à la liaison, `state` + PKCE | P1 : test |
| Reset, changement de mot de passe et d'email | Vol ou rejeu de jeton, sessions persistantes après compromission | Jetons à usage unique (identifiants hachés, `jti` consommé), 30 min pour le reset, révocation de toutes les sessions après reset, des autres sessions après changement de mot de passe ou d'email, approbation par l'ancienne adresse | P1 : liens rejoués refusés, révocations vérifiées |
| Suppression de compte | Suppression par cookie volé | Confirmation par email, mot de passe pour les comptes credential, session de moins de 10 min | P1 : test |
| Redirections d'auth | Open redirect vers une fausse page de connexion | Paramètres de redirection limités à la même origine, `trustedOrigins` sans joker, Better Auth ≥ 1.7.7 | P1 : tests `https://evil`, `//evil`, `/\evil`, `https://app.evil` |
| Sessions | Vol de cookie, fixation, session éternelle | httpOnly, Secure, SameSite=Lax, sans `Domain`, `__Host-`/`__Secure-`, nouveau jeton à la connexion, `cookieCache` off, durée absolue 30 j, révocation en base | P1 : cookie différent avant/après connexion, session invalide après déconnexion |
| IP client | Contournement du rate limit par `X-Forwarded-For` ou `x-rm-client-ip` forgé, rotation IPv6 | Caddy remplace XFF et supprime `x-rm-client-ip`, `trustProxy` limité aux IP fixes de `web` et de Caddy, normalisation /64, `x-rm-client-ip` reposé par l'API | P1 : e2e XFF forgé, `x-rm-client-ip` forgé, rotation /64, deux clients d'IP distinctes gardent des compteurs séparés |
| API de modification | CSRF | Hook Sec-Fetch-Site / Origin sur toutes les méthodes non sûres y compris `/api/auth/*`, `same-site` et `Origin: null` refusés, SameSite=Lax, aucune mutation en GET, exceptions limitées et sans cookie (§5.5) | P1 : tests à travers les rewrites |
| API ressources utilisateur | IDOR, référence vers la ressource d'autrui, énumération d'identifiants | `requireSession`, filtre `user_id`, routes imbriquées, FK composites, UUID, 404 sur ressource étrangère | P1-P5 : test IDOR par module |
| Front accédant aux données | Contournement de l'API par un Server Component ou une Server Action | `apps/web` n'importe jamais `packages/db` ni `packages/queue` (Biome + CI), pas de Server Actions mutantes | P1 : règle d'import testée |
| Entrées API | Injection, payloads énormes | zod sur body, query, params ; limite de taille de body ; Drizzle / requêtes paramétrées uniquement ; `ILIKE` échappé | Toutes |
| Contenu scrapé et RSS | XSS stocké, liens `javascript:` / `data:`, caractères de contrôle et bidirectionnels, XXE, bombe XML, pollution de prototype | Validation zod et `safeText` avant insertion, aucun HTML stocké, rendu texte React (pas de `dangerouslySetInnerHTML`), URLs https au domaine de l'adapter, `rel="noopener noreferrer nofollow"`, options fast-xml-parser du §4.3, `z.strictObject`, taille max avant parsing | P2 : fixtures piégées |
| Sources de deals (Dealabs) | Lien de phishing ou titre trompeur publié par un internaute, SSRF si un lien était suivi | `deal.url` = permalien de la source uniquement, liens du contenu jamais visités, titre en `safeText` | P2 : test |
| Scrapers (sortant) | SSRF, redirection hors domaine, DNS rebinding, bombe gzip, surcharge des sites | Client HTTP sûr du §4.2, robots.txt, backoff exponentiel, UA identifiable, adapter désactivable, aucune URL fournie par un utilisateur | P2 : rebinding simulé, IPv4 mappée, redirection vers IP privée, bombe gzip |
| Web Push (sortant) | SSRF via un endpoint fourni par l'utilisateur, scan du réseau interne, oracle 404/410, fuite de l'IP serveur | Validation zod de l'endpoint (https, 443, allowlist d'hôtes), envoi via le client HTTP sûr sans redirection, upsert qui ne change jamais `user_id`, clic de notification vers une URL de même origine construite par le service worker à partir d'un identifiant | P3 : endpoint interne, IP privée ou hôte hors allowlist refusé à l'enregistrement et à l'envoi |
| Recherche produit | Requêtes coûteuses, déni de service | Longueur max de la requête, pagination bornée, index trigram, `ILIKE` échappé, rate limit | P2 |
| Ordres et notifications | Spam d'emails/push, doublons, abus de création | Rate limit création d'ordres et envoi, plafond d'ordres actifs, cooldown, dédoublonnage en base (index uniques partiels), envoi idempotent | P3 : retries sans doublon |
| Désinscription | CSRF par GET, désabonnement de n'importe qui | `POST /api/unsubscribe` avec jeton HMAC signé et expirant, GET en lecture seule, en-têtes RFC 8058 | P3 : jeton falsifié ou expiré refusé |
| Import de rapports | Fichier piégé, DoS de parsing, fuite de données personnelles | `@fastify/multipart` `limits: {files: 1, fileSize: <fixée en 4.1>, fields: 0, parts: 2}`, texte UTF-8/UTF-16 vérifié, parseurs sans `eval` ni exécution, timeouts, liste fermée de champs extraits, contenu jamais stocké ni journalisé (y compris dans les erreurs) | P4 : fixtures piégées, absence du contenu dans les logs |
| Script de détection | Vol/rejeu de jeton, double consommation, collecte excessive, script altéré | Jeton haché, consommation atomique, 15 min, jamais en URL, `user_id` tiré du jeton ; script statique lisible, somme SHA-256 publiée, affichage et confirmation avant envoi, matériel seulement | P4 |
| Détection WebGL | Données de fingerprinting | Collecte du seul renderer GPU, avec consentement explicite | P4 |
| LLM de l'application | Injection de prompt via contenu scrapé ou saisie, identifiants ou prix inventés, coûts, fuite de données personnelles | Contenu tiers délimité et marqué comme données, instructions système fixes, sortie validée par zod qui n'accepte que des identifiants de la liste de candidats, prix relus en base, compatibilité (socket, alimentation) calculée par le code, sortie affichée en texte, rate limit, quotas par utilisateur et plafond mensuel global, aucun email ni identifiant utilisateur dans les prompts | P5 |
| Agents de développement (teammates IA) | Injection de prompt via une page, un flux, un fichier ou un dépôt tiers lu pendant le développement : exfiltration de secrets, modification malveillante du code, désactivation d'une protection | Les teammates travaillent sur des fixtures enregistrées, pas sur des pages ou flux tiers en direct (seule exception : lecture de robots.txt et CGU en tâche 2.1) ; toute instruction trouvée dans un contenu tiers est signalée au chef de projet, jamais suivie ; les fixtures sont des données (jamais lues comme des instructions) et sont relues avant commit ; le `.env` local ne contient que des valeurs de dev ; permissions de l'assistant de code du projet dans la configuration de l'assistant (refus de lecture de `.env`, `.env.local`, la configuration locale de l'assistant, `~/.ssh/**`, accès web soumis à confirmation, refus de `git push`), complétées par l'utilisateur (R-01, R-20) : refus de lecture des fichiers d'env à tous les niveaux (`**/.env`, `**/.env.local`, `**/.env.*.local`, `**/.env.development`, `**/.env.production`, `**/.env.test`, jamais `.env.*` qui bloquerait `.env.example`), refus de lecture et d'écriture de `~/.local/share/caddy/**`, refus de lecture de `~/.local/share/docker/volumes/**` ; seuls `.env` (racine, ignoré par git) et `.env.example` existent ; ces règles ne couvrent pas les commandes Bash, sandbox Bash non activé (risque résiduel au §8.4, tâche 1.9) ; relecture et tests de chaque livrable ; secrets absents du dépôt ; pas de push sans accord | Toutes les phases |
| Front | XSS, clickjacking, sniffing, fuite de referrer, proxy d'images, contournement du middleware | CSP avec nonce (`script-src 'nonce-…' 'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`, `connect-src 'self'`, `worker-src 'self'`), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (et `no-referrer` sur les pages à jeton), `Permissions-Policy` restrictive ; JSON-LD éventuel avec `<` échappé en `\u003c` ; `images.unoptimized: true` ou `remotePatterns` vide ; aucune autorisation dans le middleware, `x-middleware-subrequest` supprimé par Caddy ; Next épinglé à une version corrigée | P1 : en-têtes vérifiés aussi sur 404, 500 et `/api/*` |
| Infra Docker | PostgreSQL/Redis exposés, Docker contournant UFW, rebond depuis un worker compromis | Aucun `ports:` hors Caddy en prod, `127.0.0.1` en dev, réseaux du §7 (`data` interne), rôles PostgreSQL par service, ACL Redis par service, conteneurs non-root, `no-new-privileges`, socket Docker jamais monté | P1 : vérification de `docker compose config` en CI, Redis refuse sans auth |
| Poste de dev et e2e | Processus local qui joint Next ou Fastify sur `127.0.0.1` et forge `X-Forwarded-For` ; vol de la clé de la CA locale (interception HTTPS de tout le poste) ; image Playwright compromise ; masquage de l'IP source par RootlessKit qui fausserait les tests | Docker rootless, services liés à `127.0.0.1`, `trustProxy` de dev = `127.0.0.1` exactement ; `skip_install_trust`, import de `root.crt` seul, clé jamais lue ni montée ; image Playwright épinglée par digest, non-root, sans privilèges ; tests de la chaîne d'IP depuis des conteneurs sur `e2e-clients`, sans accès à `web` ni `api` (jamais par le port publié), CI rootful en référence | P1 : 1.2, 1.7 |
| Serveur | Bruteforce SSH, failles OS, perte de données, accès Docker équivalent root | Checklist docs/deploiement.md (utilisateur de déploiement hors du groupe `docker`, sudo) | Avant mise en ligne |
| Logs | Fuite de secrets, de jetons ou de données personnelles | Redaction pino (cookie, authorization, set-cookie, password, token, email), pas de body d'auth ni de contenu importé en log, filtre Caddy qui retire `token` des query strings, rotation 14 j | P1 |
| Supply chain / CI | Paquet malveillant, script postinstall, PR externe malveillante, action compromise, secret commité | `minimumReleaseAge: 1440`, `strictDepBuilds`, `onlyBuiltDependencies` justifié, `trustPolicy: no-downgrade` si disponible, lockfile figé, `pnpm audit` bloquant, semgrep ; workflows sans `pull_request_target` ni `workflow_run` sur du code de fork, `permissions: {}` au niveau du workflow puis minimales par job, `persist-credentials: false`, actions épinglées par SHA, zizmor ou actionlint ; gitleaks local et CI (`fetch-depth: 0`) ; Dependabot avec `cooldown` 3 jours ; protection de branche et CODEOWNERS sur `.github/`, `infra/`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` ; secret scanning avec push protection ; aucun secret de prod dans GitHub, déploiement par pull manuel | P1 |
| RGPD | Sur-collecte, impossibilité d'exercer ses droits | §8.5 | P1 et chaque phase |

### 8.4 Risques résiduels acceptés
- **Jeton de session en clair dans `session.token`** : Better Auth (≥ 1.7.7) ne propose pas encore nativement le stockage haché des jetons de session (option `session.storeTokenHash` proposée en amont, non publiée). On ne réécrit pas l'adapter. Justification : PostgreSQL n'est jamais exposé (réseau `data` interne, aucun port publié) ; seuls les rôles `redmarket_api` et `redmarket_migrator` lisent la table `session` ; les sauvegardes sont chiffrées avant de quitter le serveur ; la durée de vie est bornée (7 j glissants, 30 j absolus). Le cookie est signé avec `BETTER_AUTH_SECRET`, donc une ligne de base seule ne suffit pas à forger un cookie : à vérifier en tâche 1.5. Cette justification suppose que le plugin `bearer` n'est jamais activé. L'option native sera activée dès sa publication.
- Pwned Passwords injoignable : inscription autorisée (longueur 12 minimum maintenue), incident journalisé.
- `redis-ratelimit` en `allkeys-lru` : sous une attaque massive, des compteurs **par IP** peuvent être évincés. Atténué par la normalisation /64 et par les limites par compte et par destinataire, stockées dans l'instance `redis` en `noeviction`, qui ne sont jamais évincées.
- Dev : `trustProxy` = `127.0.0.1` et services sur le loopback ; un processus local peut forger `X-Forwarded-For` vers Next ou Fastify. Acceptable sur un poste de dev ; jamais en e2e, en CI ni en prod.
- Dev : DNS rebinding depuis une page ouverte dans le navigateur de dev vers Mailpit, Next ou Fastify sur `127.0.0.1`. Atténué par le contrôle de l'en-tête `Host` (Next et Fastify) et l'authentification de Mailpit (§7 Dev).
- Dev : la clé privée de la CA locale (`~/.local/share/caddy/pki/`), les volumes Docker rootless (`~/.local/share/docker/volumes/`, dont la CA e2e) et les fichiers `.env` sont lisibles par tout processus de l'utilisateur. Les règles `deny` de la configuration de l'assistant bloquent les outils Read et Edit des agents, mais **le sandbox Bash n'est pas activé : une commande Bash d'un agent (`cat`, `cp`, script) peut encore lire ces chemins**. Risque accepté pour l'instant, atténué par les règles de CONVENTIONS.md (instructions tierces jamais suivies, fixtures relues), la relecture de chaque livrable et l'absence de push sans accord. Activation du sandbox Bash à tester (tâche 1.9) sans casser Docker rootless ni pnpm. La CA n'a pas de contrainte de nom (R-18, optionnel) ; en cas de doute, procédure de révocation de docs/dev.md.
- E2E : Chromium sans sandbox (`chromiumSandbox: false`). Acceptable : navigation limitée à `https://redmarket.test:8444`, conteneur non-root, `cap_drop: [ALL]`, `no-new-privileges`, `read_only`, aucun montage sensible, aucun accès à `data`.
- Un navigateur très ancien sans `Sec-Fetch-Site` ni `Origin` sur une mutation est refusé : acceptable.
- Les sites marchands peuvent changer leurs CGU : revue de docs/sources.md à chaque ajout de marchand et périodiquement.

### 8.5 Traitements RGPD
| Traitement | Données | Base légale | Durée | Destinataires / sous-traitants |
|---|---|---|---|---|
| Compte et authentification | Email, hash de mot de passe, sessions, IP de session | Contrat | Durée du compte ; comptes non vérifiés 7 j ; comptes inactifs 3 ans puis suppression après email de préavis | Hébergeur du VPS ; Google et Discord (si OAuth) ; Pwned Passwords (préfixe de hash uniquement) |
| Emails transactionnels | Email | Contrat | Le temps de l'envoi | Resend |
| Sécurité du service | `security_event` (IP hachée) | Intérêt légitime | 90 j | — |
| Ordres et alertes | Ordres, abonnements push, email | Contrat | Durée du compte | Resend, services Web Push (Google, Mozilla, Microsoft, Apple) |
| Profil PC | Configuration matérielle | Contrat | Durée du compte | — |
| Conseiller IA (P5) | Profil matériel, usages, budget (sans email ni identifiant) | Contrat | Durée du compte | Fournisseur LLM retenu en P5 |
| Sauvegardes | Toute la base | Intérêt légitime | 30 j ; une donnée supprimée disparaît des sauvegardes sous 30 j | Stockage hors serveur |

- Pages `/confidentialite` et `/mentions-legales` dès la Phase 1, liées depuis l'inscription.
- Export JSON : compte, paramètres, ordres, profils, abonnements push (endpoint tronqué), demandes au conseiller ; jamais de hash de mot de passe, de jeton, ni d'`ip_hash`.
- Suppression : cascade sur toutes les tables utilisateur, `security_event` et `llm_usage` anonymisés (`set null`).
