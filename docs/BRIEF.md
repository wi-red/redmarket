# Brief projet RedMarket

## Vision
Application web de comparaison de prix de composants PC en temps réel, avec agrégateur de bons plans, alertes de prix intelligentes et conseiller d'upgrade propulsé par l'IA.

Le projet va évoluer : je demanderai régulièrement d'ajouter, retirer ou modifier des fonctionnalités. L'architecture doit être modulaire, découplée et documentée pour que ces changements ne cassent pas l'existant.

## Stack proposée (à valider en Phase 0)
Monorepo TypeScript pour garder un seul langage :
- Frontend : Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Lucide, TanStack Query
- API : NestJS ou routes API Next.js, à arbitrer
- Workers de scraping : Node.js + Playwright/Crawlee + BullMQ + Redis
- Base de données : PostgreSQL + Drizzle ou Prisma
- Auth : Better Auth (email/mot de passe + OAuth Google et Discord), à la place d'Auth.js (décision Phase 0, voir docs/ARCHITECTURE.md)
- IA : API LLM avec sorties structurées JSON
- Notifications : Resend (email) + Web Push
- Environnement local : Docker Compose (PostgreSQL, Redis)

Si une variante est plus adaptée, propose-la avec ses avantages avant d'initialiser quoi que ce soit.

## Modules fonctionnels

### 1. Scraping et agrégation de deals
- Architecture en adapters : un fichier par marchand, ajout ou désactivation d'un marchand sans toucher au reste.
- Marchands prévus dans la structure : Amazon (FR/DE/ES), Cdiscount, LDLC, TopAchat, Materiel.net, Rue du Commerce, Grosbill, Alternate, Caseking.
- Sources de bons plans : Dealabs, FNK Hardware, Cowcotland, Comptoir du Hardware (RSS en priorité).
- Normalisation : regrouper le même produit vendu sur plusieurs sites sous une fiche unique (EAN, SKU, référence constructeur, IA en dernier recours), avec historique des prix.
- Mises à jour par workers asynchrones (BullMQ), plus fréquentes sur les produits suivis par des alertes.

### 2. Profil PC et diagnostic matériel
- Récupération de la config (CPU, GPU, RAM, carte mère, stockage, résolution) par :
  1. saisie manuelle assistée (autocomplétion sur la base produits) ;
  2. import d'un rapport HWiNFO, CPU-Z ou Speccy ;
  3. script de détection open source et lisible (PowerShell et Python), sans binaire, qui montre à l'utilisateur ce qu'il envoie et ne collecte que du matériel, via un token à usage unique ;
  4. détection navigateur (WebGL) en complément.
- Profil : config sauvegardée, score global, détection des goulots d'étranglement.
- Estimation de FPS (1080p/1440p/4K) sur les jeux populaires : phase ultérieure, la source de données de benchmark reste à définir.

### 3. Conseiller IA
- L'utilisateur choisit ses usages (gaming 1440p compétitif, montage 4K, IA locale, bureautique, jeux précis) et son budget.
- Pour chaque upgrade envisagé, l'IA classe et explique :
  - ✅ Sweet spot : meilleur rapport perf/prix pour son besoin
  - ⚠️ Overkill : surdimensionné par rapport à sa config, son écran ou ses jeux
  - ❌ Inutile ou bridé : bottleneck, incompatibilité de socket ou d'alimentation
- Les recommandations s'appuient sur les meilleurs prix actuels de la base.

### 4. Comptes et ordres d'achat
- Ordre sur un produit précis : « Ryzen 7 9800X3D à moins de 450 € ».
- Ordre par critères : « n'importe quel SSD NVMe PCIe 4.0 1 To minimum à moins de 65 € ».
- Dès qu'un prix ou un deal remplit un ordre, un worker envoie un email et une notification push.

## Règles de scraping
- Priorité aux API officielles, flux d'affiliation et RSS quand ils existent (par exemple l'API partenaire d'Amazon plutôt que le scraping de ses pages).
- Respect du robots.txt et des CGU de chaque site ; un adapter peut être désactivé par configuration.
- Fréquence raisonnable, cache, backoff exponentiel en cas d'erreur, User-Agent identifiable.
- Pas de contournement de captcha, d'anti-bot ni de rotation de proxies.
- Résilience : retries, logs clairs, adapter marqué en erreur si ses sélecteurs ne fonctionnent plus.

## Sécurité
- Secrets dans .env (jamais commité), avec un .env.example à jour.
- Validation de toutes les entrées, rate limiting sur l'API, mots de passe gérés par la librairie d'auth.

## UI/UX
Thème sombre type « hardware enthusiast », très réactif : graphiques d'historique de prix, badges de deals (« -25 % vs prix moyen 30 j »), tableau de bord clair.

## Déroulé attendu
- Phase 0 (toi seul, sans teammates) : architecture des dossiers, schéma de base de données (tables principales et relations), choix de stack définitifs, découpage des phases en tâches. Tout va dans docs/ARCHITECTURE.md et docs/SUIVI.md. Ensuite tu attends ma validation.
- Phase 1 : monorepo, Docker Compose (PostgreSQL + Redis), schéma BDD, auth, squelettes front et API.
- Phase 2 : scraping MVP avec 2 ou 3 marchands et 1 source de deals, normalisation, historique des prix, pages produit.
- Phase 3 : ordres d'achat et notifications.
- Phase 4 : profil PC (saisie manuelle et import de rapport d'abord, script ensuite).
- Phase 5 : conseiller IA.
- Ensuite : autres marchands, estimation de FPS, nouvelles fonctionnalités à ma demande.

Je valide à la fin de chaque phase avant que tu lances la suivante.

## Organisation de l'équipe
Chaque teammate possède un dossier, et personne ne modifie le dossier d'un autre :
- back : API, base de données, auth
- front : application Next.js
- scraping : workers et adapters
- alertes et ia : à créer à partir des phases 3 et 5
Les fichiers partagés (schéma BDD, types communs, docker-compose) sont modifiés par un seul teammate désigné par toi.
