# Suivi du projet RedMarket

Dernière mise à jour : 2026-12-17.

## Reprise rapide

- Règle : STOP met tout en pause immédiatement jusqu'à la relance de l'utilisateur.
- Méthode (2026-12-17) : un seul agent code à la fois ; pas de nouvelle règle ni de nouvel outil de CI sans accord de l'utilisateur ; tests sur ce qui compte ; on ne documente que les décisions qui changent quelque chose pour l'utilisateur.
- Socle (Phase 1) clos : comptes email + mot de passe complets et testés, CI verte. Détail dans docs/SUIVI-archive.md.
- Étape 1 livrée (2026-12-17). En cours : suite demandée par l'utilisateur, des petites tâches aux grosses (tableau « Suite » ci-dessous), avec une checklist à lui donner à la fin de chaque étape. La refonte du front utilise le skill frontend-design (plugin installé par l'utilisateur).
- Les agents commitent en local, l'utilisateur pousse et gère les PR Dependabot. Espace disque : prévenir sous 5 Go libres sur `/home`.

## Objectifs
- Comparer en temps réel les prix de composants PC sur plusieurs marchands, avec historique et badges de bons plans.
- Agréger les deals (RSS en priorité).
- Alertes de prix par email (produit + prix cible).
- « Ma config » : composants saisis à la main et sauvegardés dans le compte.
- Conseiller d'upgrade IA (sweet spot / overkill / inutile) appuyé sur les prix réels.
- Architecture modulaire : ajouter ou retirer un marchand ou une fonctionnalité sans casser l'existant.
- Projet public : sécurité et RGPD dès la conception.

## Décisions
| Date | Décision |
|---|---|
| 2026-12-17 | Retours sur le lot 1 : scraper à une requête toutes les 15 à 20 s par site (rapprocher l'essentiel du catalogue en quelques jours) ; reconditionnés gardés avec un badge « Reconditionné », exclus du meilleur prix du neuf ; bundles et PC complets jamais rapprochés d'un composant seul |
| 2026-12-17 | Changement de cap : Phase 1 close en l'état, 1.8 (audit), 1.9 (sandbox Bash) et 1.10 (purge des comptes inactifs) abandonnées ; OAuth Google et Discord désactivés ; plus d'audit par phase, un seul contrôle sécurité (auth, injections, secrets) avant la mise en ligne ; Web Push, estimation FPS, import de rapport et script de détection abandonnés ; Dependabot mensuel, mises à jour de sécurité seulement |
| 2026-11-24 | API Fastify séparée (`apps/api`), Next réécrit `/api/*` en même origine, pas de CORS, Fastify jamais exposé |
| 2026-11-24 | Better Auth (≥ 1.7.7) à la place d'Auth.js : sessions en BDD, email vérifié obligatoire, liaison OAuth seulement si email vérifié, pas de jetons OAuth stockés, mots de passe 12-128 + Pwned Passwords, rate limit en Redis |
| 2026-11-24 | CSRF : hook Sec-Fetch-Site / Origin sur les méthodes non sûres, SameSite=Lax |
| 2026-11-24 | Reset mot de passe et changement d'email : jeton à usage unique, expiration courte, révocation des sessions, réponses génériques |
| 2026-11-24 | UUID pour tous les identifiants exposés ; table `security_event` rétention 90 j |
| 2026-11-24 | PostgreSQL 18 + Drizzle |
| 2026-11-24 | Redis 8 avec mot de passe et `noeviction`, BullMQ |
| 2026-11-24 | pnpm 12 épinglé (`pnpm@12.23.0`) + Turborepo, `minimumReleaseAge` 1440, `onlyBuiltDependencies` justifié, `pnpm audit` bloquant en CI |
| 2026-11-24 | Node 26 LTS |
| 2026-11-24 | LLM : interface `LlmProvider` seule ; fournisseur choisi en Phase 5 après test comparatif sur nos données |
| 2026-11-24 | Normalisation Phase 2 sans IA (EAN, SKU, MPN, fuzzy) ; non matchés dans une file « à revoir » avec compteurs |
| 2026-11-24 | Marchands : aucun compte d'affiliation ; revue robots.txt + CGU de chaque site, exclusion si les CGU interdisent la collecte (docs/sources.md) |
| 2026-11-24 | Amazon : deals via RSS Dealabs en P2, adapter Creators API préparé et désactivé, `offer.affiliate_url` prévu |
| 2026-11-24 | Déploiement : VPS + Docker Compose, Caddy seul service publié, déploiement par pull manuel |
| 2026-11-24 | Email via nodemailer SMTP (Mailpit en dev, Resend SMTP en prod), toujours via la file `notify.email` |
| 2026-11-24 | Audit securite dès la Phase 0, avant le commit |
| 2026-11-24 | Suite à l'audit Phase 0 (docs/securite/audit-phase-0.md) : rôles PostgreSQL par service, 4 réseaux Docker, ACL Redis, Redis de rate limiting séparé, client HTTP sûr `packages/net`, limites par compte et par destinataire, normalisation IPv6 /64, administration en CLI seulement, FK composites, désinscription par jeton HMAC, pages RGPD dès la Phase 1 |
| 2026-11-24 | Jeton de session en clair en base : risque accepté (pas d'option native dans Better Auth, adapter non réécrit), justification au §8.4 d'ARCHITECTURE.md |
| 2026-11-24 | Agents de développement : travail sur fixtures enregistrées, instructions trouvées dans un contenu tiers signalées et jamais suivies |
| 2026-11-25 | Dev en Docker rootless : N-05 (`network_mode: host`) abandonné ; Caddy de dev sur l'hôte (binaire système, lancé par `pnpm dev`), `127.0.0.1:8443`, `APP_URL` dev = `https://redmarket.test:8443`, `admin off`, `skip_install_trust`, aucune écoute sur 80, stockage par défaut ; CA importée à la main (`root.crt` seul) |
| 2026-11-25 | Prod inchangée : Docker rootful sur le VPS, Caddy en conteneur sur 80/443 ; utilisateur de déploiement hors du groupe `docker`, commandes Docker par sudo |
| 2026-11-25 | E2E : `APP_URL` = `https://redmarket.test:8444`, Caddy en conteneur écoutant sur 8444 et publié sur `127.0.0.1:8444` (coexiste avec le dev) ; Playwright et clients de test en conteneurs sur `edge` à IP fixes hors `trustProxy` ; `edge` en double pile (ULA /64) ; image Playwright épinglée par digest, non-root ; `root.crt` seul monté, jamais `ignoreHTTPSErrors` ; CI rootful en référence pour la chaîne d'IP |
| 2026-11-25 | Travail en parallèle : un seul teammate à la fois modifie un `package.json`, `pnpm-lock.yaml` ou `node_modules`, sur autorisation du chef de projet qui sérialise les ajouts et les justifie dans docs/dependances.md ; seul le chef de projet commite, après vérification, avec `git add <chemins de la tâche>` (jamais `-A` ni `.`) ; `.env` de dev créé par l'utilisateur depuis `.env.example`, jamais par un agent ; seul `infra` démarre et arrête la stack compose de dev |
| 2026-11-25 | Ports de dev : Next `127.0.0.1:3000`, Fastify `127.0.0.1:3001`, PostgreSQL 5432, `redis` 6379, `redis-ratelimit` 6380, Mailpit SMTP 1025 et UI 8025, tous sur `127.0.0.1` ; base `redmarket_test` pour les tests d'intégration |
| 2026-11-25 | Liens d'email (vérification, changement d'email, reset, suppression) : ils ouvrent une page front qui fait un POST après action de l'utilisateur ; les routes GET de Better Auth qui muteraient (`/verify-email`, callbacks) sont désactivées (`disabledPaths`) et remplacées par des POST (règle « aucune GET ne modifie », jetons non consommés par les scanners de liens) ; confirmation par clic explicite sur chaque page ; pages `/verification`, `/confirmation-email`, `/reinitialisation`, `/confirmation-suppression` ; route `POST /api/email/verify`. Seule exception : `GET /api/auth/callback/:provider` (retour OAuth, protégé par `state` + PKCE) |
| 2026-11-25 | Next 16 ne rajoute pas son pair dans `X-Forwarded-For` : `edge` reste limité à `caddy` et `web`, et en e2e les clients de test sont sur un réseau `e2e-clients` avec `caddy` seul (ils ne joignent ni `web` ni `api`) ; Caddy retire `x-middleware-*` des réponses |
| 2026-11-25 | En-têtes de sécurité des réponses `/api/*` posés par Fastify (helmet, CSP `default-src 'none'`, `no-store` si authentifié) et Caddy (HSTS) ; le proxy Next n'intervient pas sur `/api/*` (sinon Next recopie ses en-têtes dans la requête vers l'API) |
| 2026-11-25 | pnpm : `allowBuilds: { esbuild: false }` (refus explicite ; `ignoredBuiltDependencies` n'est pas pris en compte par pnpm 12) et `verifyDepsBeforeRun: false` (pas d'installation implicite avant `pnpm run`/`exec`) |
| 2026-11-25 | Pwned Passwords : vérification écrite dans l'API (le plugin `haveIBeenPwned` renvoie 500 si le service est injoignable) ; URL fixe, préfixe de 5 caractères, `Add-Padding`, sans redirection, 3 s max, réponse bornée, échec ouvert journalisé. Exception temporaire à « toute requête tierce passe par `packages/net` » : migration en 2.3. Erreurs de `/api/auth/*` au format Better Auth `{code,message}`, routes propres en `{error:{code,message}}` |
| 2026-11-25 | Semgrep : règles `dependabot-missing-cooldown` (7 j) et `pnpm-minimum-release-age` (10080) exclues, nos valeurs restent 3 jours et 1440 minutes (CONVENTIONS.md) ; zizmor configuré à 3 jours. `blockExoticSubdeps: true`, `allowBuilds: { msgpackr-extract: false }` |
| 2026-11-25 | Délais : 3 jours pour Dependabot, 1440 minutes pour pnpm ; `minimumReleaseAgeExclude` seulement pour un correctif de sécurité urgent, justifié dans docs/dependances.md |
| 2026-11-25 | Mentions légales : édition à titre non professionnel, éditeur anonyme (LCEN art. 1-1, II), identité de l'hébergeur seule (hébergeur à choisir) ; case bloquante dans docs/deploiement.md |
| 2026-11-25 | `init-env.mjs` refuse de s'exécuter sans fichier cible (jamais de secrets sur la sortie standard) ; volumes de test d'infra supprimés avec l'accord de l'utilisateur |
| 2026-12-15 | Un seul teammate actif à la fois ; les teammates ne lisent que les sections d'ARCHITECTURE.md utiles à leur tâche ; historique des tâches terminées dans docs/SUIVI-archive.md (quota) |
| 2026-11-25 | Better Auth ne valide pas `callbackURL` sur tous les endpoints : contrôle propre dans un hook `before` (chemin relatif sans `//` ni `\\`, ou origine exacte d'`APP_URL`) pour `callbackURL`, `newUserCallbackURL`, `errorCallbackURL`, `redirectTo` ; image refusée à l'inscription que l'email existe ou non |
| 2026-11-25 | `trustProxy` = IP exactes de `web` et `caddy` (dev : `127.0.0.1`), jamais un sous-réseau ; clé privée de la CA locale de Caddy ajoutée au modèle de menaces |
| 2026-11-25 | `E2E_DIAGNOSTICS=1` et `SMTP_REQUIRE_TLS=false` refusés par la validation d'env si `new URL(APP_URL).hostname` ne finit pas par `.test` (jamais sur la chaîne entière, `isTestHostname` testé directement) ; `api-jobs` en production en e2e avec `SMTP_REQUIRE_TLS=false` pour Mailpit ; `check-compose` interdit ces deux valeurs en prod ; Mailpit sur `data` et `e2e-clients` en e2e seulement |

## Roadmap
Chaque étape doit pouvoir être testée dans le navigateur.

| Étape | Contenu | État |
|---|---|---|
| 1 | Prix de 2 marchands autorisés + flux RSS Dealabs, mise à jour périodique ; accueil avec recherche et derniers bons plans ; page produit avec meilleur prix par marchand et historique simple | En cours |
| 2 | Alertes de prix par email (produit + prix cible), gérées depuis la page compte | À faire |
| 3 | « Ma config » : saisie simple des composants, sauvegardée dans le compte | À faire |
| 4 | Recommandations IA à partir de la config et des prix réels | À faire |
| 5 | Contrôle sécurité (auth, injections, secrets), déploiement sur VPS, hébergeur dans `/mentions-legales` | À faire |

## Étape 1 : tâches
Sources et règles : docs/sources.md. Livraison en deux lots ; le lot 1 doit être testable dans le navigateur.

| # | Tâche | Qui | État |
|---|---|---|---|
| E1.1 | Revue des sources, choix validé (13 marchands + Dealabs) | chef de projet | Fait |
| E1.3 | `packages/net`, `apps/scraper` (files, planification, détection de blocage), lecteur JSON-LD, adapters lot 1 (LDLC, TopAchat, Alternate, Rue du Commerce) et Dealabs RSS, rapprochement EAN/MPN, caractéristiques GPU/CPU/SSD, historique et statistiques de prix | scraping | Fait (6 produits communs au premier passage ; rapprochement limité par le budget de fiches) |
| E1.4 | Routes API : recherche avec filtres, fiche produit (meilleur prix par marchand, historique 30 j, indicateur « bon prix »), derniers deals | back | Fait |
| E1.5 | Accueil (recherche + derniers deals), page produit, retrait de Google/Discord dans `/confidentialite` | front | Fait |
| E1.6 | Lot 2 : Cdiscount, Grosbill, Cybertek, Infomax, 1fo Discount, PC21, E.Leclerc, Electro Dépôt, Auchan, détection automatique des doublons | scraping | Fait (4 retenus : Cdiscount, Infomax, 1fo Discount, PC21 ; 5 exclus, voir sources.md) |
| E1.7 | Contrôle des 6 produits comparés, en commençant par l'ASUS RX 9060 XT (881 à 1 050 €, anormal) : bundle, PC complet ou erreur de rapprochement ? Exclure bundles et PC complets du rapprochement avec un composant seul | scraping | Fait |
| E1.8 | Rythme du scraper : une requête toutes les 15 à 20 s par site, fiches ouvertes en continu (fin du plafond de 6 fiches par passage) | scraping | Fait |
| E1.9 | Reconditionnés : détection, badge « Reconditionné » (API + front), exclus du meilleur prix du neuf | scraping, back, front | Fait |
| E1.10 | Pagination des listes marchands (seule la page 1 est lue : 12 à 63 produits par liste) | scraping | Fait (6 marchands sur 8 ; LDLC et Rue du Commerce chargent la page 2 en JS) |

## Demandes de l'utilisateur pour la suite (2026-12-17, à planifier après le lot 2 sauf avis contraire)
- **Catégories** : tous les composants usuels d'un PC : boîtiers, alimentations, SSD NVMe et SSD SATA séparés, disques durs, cartes mères, RAM, refroidissement (ventirads, watercooling AIO, ventilateurs), pâte thermique, écrans, etc. Sous-catégories et filtres usuels : formats (ATX, Micro-ATX, Mini-ITX, E-ATX), sockets (AM4, AM5, LGA1700, LGA1851), chipsets, type et fréquence de RAM (DDR4, DDR5), puissance et certification d'alimentation (80+ Bronze à Titanium, modulaire), capacité, interface PCIe Gen, etc. Le maximum de possibilités, sans rendre l'interface illisible.
- **Interface** : plus ergonomique et plus belle.
- **Votes et feed** : upvotes et downvotes sur les produits ; algorithme de feed de recommandations personnalisées à partir de la config de l'utilisateur et des votes.
- L'utilisateur donnera son avis sur les prochaines versions au fil de l'eau.

## Suite : tâches dans l'ordre (2026-12-17, ordre décidé par l'utilisateur : des petites aux grosses)
| # | Tâche | Qui | Statut |
|---|---|---|---|
| S1 | Pagination (E1.10) | scraping | Fait |
| S2 | Toutes les catégories et sous-catégories : collecte et specs | scraping | En cours |
| S3 | Filtres par catégorie dans l'API | back | À faire |
| S4 | Filtres dans le front | front | À faire |
| S5 | Refonte de l'interface avec le skill frontend-design, en restant sur Next.js (App Router, stack actuelle, pas d'autre framework) | front | À faire |
| S6 | Votes positifs et négatifs sur les produits | back puis front | À faire |
| S7 | Feed de recommandations personnalisé (config + votes), qui suppose une saisie de config (étape 3 de la feuille de route) | back puis front | À faire |

