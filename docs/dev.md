# Environnement de développement

Référence : docs/ARCHITECTURE.md §7 (Dev et E2E).

## Prérequis
- Node 26 LTS et pnpm 12.23.0 (`corepack` ou installation directe).
- Après un clone : `git config core.hooksPath .githooks` (hook pre-commit gitleaks, qui échoue si gitleaks est absent).
- Docker en mode **rootless** avec le plugin compose. L'utilisateur n'est pas dans le groupe `docker` ; le contexte Docker pointe vers le socket rootless (`unix://$XDG_RUNTIME_DIR/docker.sock`).
- `gitleaks` (hook pre-commit).
- `caddy` ≥ 2.11, installé par le gestionnaire de paquets du système. Ne pas activer le service système fourni par le paquet : le Caddy de dev est lancé et arrêté par `pnpm dev`.
- `nss` (outils `certutil`), pour que Firefox puisse reconnaître la CA locale.
- Résolution du domaine de dev, à ajouter une fois dans `/etc/hosts` :

  ```
  127.0.0.1 redmarket.test
  ```

## Origines
| Environnement | URL | Caddy |
|---|---|---|
| Dev | `https://redmarket.test:8443` | Sur l'hôte, hors conteneur, écoute sur `127.0.0.1:8443` |
| E2E | `https://redmarket.test:8444` | En conteneur, écoute sur 8444, publié sur `127.0.0.1:8444` |

Les deux peuvent tourner en même temps. `APP_URL` vaut l'URL de l'environnement concerné.

## Lancer
- `pnpm dev` démarre PostgreSQL, les deux Redis et Mailpit (Docker rootless, ports liés à `127.0.0.1`), le Caddy de dev sur l'hôte, puis les applications en hot reload.
- Une fois les conteneurs sains, `pnpm dev` applique les migrations avec le rôle migrator (verrou consultatif PostgreSQL : des migrations simultanées s'attendent) ; si elles échouent, il s'arrête avec un message clair sans lancer les applications. Il lance ensuite Caddy, web, api et api-jobs (les emails de dev sont consommés et envoyés à Mailpit).
- SIGINT ou SIGTERM arrête Caddy et chaque application avec tout son groupe de processus (SIGKILL au bout de 10 s) : aucun processus orphelin ni port 3000, 3001 ou 8443 occupé.
- `pnpm dev` ne demande jamais sudo. Il échoue avec un message clair si `caddy` est absent ou trop ancien, ou si le port 8443 est occupé.
- Le Caddyfile de dev (`infra/caddy/Caddyfile.dev`) utilise `admin off`, `skip_install_trust`, `default_bind 127.0.0.1` et `auto_https disable_redirects` : pas d'API d'administration, pas d'installation automatique de la CA, écoute sur `127.0.0.1:8443` seulement, rien sur le port 80.
- `pnpm dev` utilise le `caddy` du système, jamais un binaire du dépôt ou de `node_modules`, et affiche son chemin et sa version.
- L'interface de Mailpit en dev demande les identifiants de dev définis dans `.env`.

## Protéger la clé de la CA (avant le premier `pnpm dev`)
Les agents de développement tournent avec le même utilisateur. Avant le premier lancement, qui crée la clé, ajouter à `permissions.deny` de la configuration de l'assistant :

```
"Read(~/.local/share/caddy/**)",
"Edit(~/.local/share/caddy/**)",
"Read(~/.local/share/docker/volumes/**)",
"Read(**/.env)",
"Read(**/.env.local)",
"Read(**/.env.*.local)",
"Read(**/.env.development)",
"Read(**/.env.production)",
"Read(**/.env.test)"
```

Ne pas utiliser `Read(./.env.*)` : un `deny` l'emporte sur un `allow` et bloquerait `.env.example`, dont les agents ont besoin. Seuls `.env` (à la racine, ignoré par git) et `.env.example` existent.

Ces règles ne couvrent pas une lecture par une commande Bash : activer le sandbox Bash de l'assistant de code avec une restriction de lecture sur ces chemins si la version le permet.

## Créer `.env`
Il n'y a pas de script pnpm pour cela : lancer directement `node infra/scripts/init-env.mjs .env`, qui crée `.env` depuis `.env.example` avec des valeurs de dev aléatoires (`node:crypto`, droits 600) et refuse d'écraser un fichier existant ; sans fichier cible, il refuse de s'exécuter (aucun secret n'est jamais affiché). OAuth, VAPID, `SMTP_USER`/`SMTP_PASSWORD` et `APP_DOMAIN` restent vides. La CI l'utilise pour un `.env` éphémère. `pnpm infra:up` démarre seulement PostgreSQL, les deux Redis et Mailpit.

## Arrêter et réinitialiser
- `pnpm dev:down` arrête la stack sans supprimer les volumes.
- Les rôles PostgreSQL et leurs mots de passe ne sont créés qu'au premier démarrage d'un volume vide : après un changement de mot de passe dans `.env`, supprimer les volumes de dev (`docker volume rm redmarket_postgres_data redmarket_redis_data`), ce qui efface les données de dev.
- Les mots de passe de `.env` sont en hexadécimal ou base64url (ils entrent dans des URL), par exemple `openssl rand -hex 32`.

## Faire confiance à la CA locale (une fois)
Au premier lancement de `pnpm dev`, Caddy crée sa CA locale dans son stockage par défaut, `~/.local/share/caddy/pki/authorities/local/`. On n'utilise pas `caddy trust` (il exige l'API d'administration, désactivée).

1. Importer le certificat racine dans le magasin du système :

   ```
   sudo trust anchor --store ~/.local/share/caddy/pki/authorities/local/root.crt
   ```

2. Vérifier : `trust list | grep -i caddy`.
3. Firefox, si besoin : Paramètres → Vie privée et sécurité → Certificats → Afficher les certificats → Autorités → Importer `root.crt`.

**N'importer que `root.crt`.** Le fichier `root.key` (et tout le reste de `~/.local/share/caddy/pki/`) est la clé privée de la CA : elle permettrait de signer un certificat pour n'importe quel site et d'intercepter tout le trafic HTTPS du poste. Elle n'est jamais lue, copiée, commitée ni montée dans un conteneur.

Ne jamais importer la CA du Caddy e2e (port 8444) dans le magasin de l'hôte : pour les essais manuels sur 8444, accepter l'avertissement dans un profil de navigateur dédié. Ce profil séparé évite aussi le mélange des cookies de dev et d'e2e, qui ne sont pas isolés par port.

En cas de doute sur cette clé : supprimer la CA de confiance (`sudo trust anchor --remove` sur `root.crt`), supprimer `~/.local/share/caddy/pki/`, relancer `pnpm dev` et réimporter le nouveau `root.crt`.

## Tests d'intégration et `pnpm dev`
- `pnpm test` peut tourner pendant `pnpm dev` : les tests de la file `notify.email` utilisent la base Redis logique 15 (la base 0 sert au dev), donc l'api-jobs de dev ne consomme pas leurs jobs et les tests ne lisent ni n'effacent aucune clé du dev. Le préfixe de file et les ACL sont inchangés.
- Les tests de `apps/api` échouent si un appel réseau vise un hôte non local (garde dans `apps/api/test/setup/no-external-network.ts`). La réponse Pwned Passwords de référence est enregistrée dans `apps/api/test/fixtures/`.

## Tests e2e
- `pnpm test:e2e` construit les images et lance `infra/compose.yaml` + `infra/compose.e2e.yaml`.
- En Docker rootless, RootlessKit masque l'IP source des connexions qui passent par un port publié. Playwright et les clients de test tournent donc dans des conteneurs sur le réseau `e2e-clients` (où seul Caddy les rejoint), à IP fixes (IPv4 et IPv6 ULA), sans passer par le port publié.
- Le port `127.0.0.1:8444` sert uniquement aux essais manuels depuis l'hôte. Les tests de rate limiting faits depuis l'hôte n'ont pas de valeur.
- Le conteneur Playwright reçoit seulement le `root.crt` de la CA e2e, en lecture seule, jamais la clé. `ignoreHTTPSErrors` n'est jamais utilisé.
- La CI GitHub Actions (Docker rootful) fait référence pour les tests de la chaîne d'IP.
