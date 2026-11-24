# Déploiement RedMarket

Cible : un VPS Linux avec Docker Compose. À valider point par point avant chaque mise en ligne.

## Mode de déploiement
- [ ] Déploiement par pull manuel sur le serveur (`git pull` d'un tag vérifié, puis `docker compose build` et `up -d`).
- [ ] Aucun secret de production ni clé SSH du serveur dans GitHub : une compromission de la CI ne donne pas accès au serveur.

## Réseau et services
- [ ] Caddy est le seul service avec une directive `ports:` (80 et 443). Next, Fastify, api-jobs, scraper, alerts, PostgreSQL et les deux Redis n'en ont aucune. Docker contourne UFW : un port publié est exposé même si le pare-feu le bloque.
- [ ] Réseaux `edge`, `app`, `data` (`internal: true`) et `egress` conformes à docs/ARCHITECTURE.md §7. PostgreSQL et Redis seulement sur `data`, sans accès Internet.
- [ ] Les conteneurs `web` et `caddy` ont une IP fixe ; ce sont les deux seules IP de confiance de `trustProxy` dans Fastify.
- [ ] Caddy sans `trusted_proxies` : il remplace tout `X-Forwarded-For` reçu du client et supprime `x-rm-client-ip` et `x-middleware-subrequest` entrants.
- [ ] Caddy : API d'administration désactivée (`admin off`) ou jamais exposée.
- [ ] HSTS activé dans Caddy, redirection HTTP → HTTPS.
- [ ] `redis` (files) : mot de passe, ACL par service avec `-@dangerous`, `maxmemory` explicite, `maxmemory-policy noeviction`.
- [ ] `redis-ratelimit` : mot de passe, ACL, `maxmemory 64mb`, `allkeys-lru`.
- [ ] PostgreSQL : rôles `redmarket_api`, `redmarket_scraper`, `redmarket_alerts` (aucun DDL, aucun superuser), migrations par `redmarket_migrator` uniquement.
- [ ] IPv6 : si Docker ou l'hôte a IPv6, règles ip6tables vérifiées et aucun service exposé en IPv6 hors Caddy.
- [ ] `docker compose config` contrôlé par le script `infra/scripts/` (aussi exécuté en CI).

## Conteneurs
- [ ] Tous les conteneurs tournent avec un utilisateur non-root.
- [ ] `security_opt: no-new-privileges:true`, `read_only: true` quand possible, `cap_drop: [ALL]` sauf besoin justifié.
- [ ] Socket Docker jamais monté dans un conteneur.
- [ ] Images construites sans aucun secret (ni `ARG`, ni `COPY .env`), `.dockerignore` excluant `.env*`.
- [ ] Images de base épinglées par version et mises à jour par Dependabot.
- [ ] Healthchecks sur chaque service.
- [ ] Rotation des logs sur chaque service : `logging: {driver: json-file, options: {max-size: "10m", max-file: "5"}}`, pour une rétention effective d'environ 14 jours.

## Secrets
- [ ] Secrets uniquement dans un fichier `.env` sur le serveur, droits `600`, propriétaire l'utilisateur de déploiement.
- [ ] Jamais dans les images, le dépôt, `infra/`, les logs ni les variables de CI.
- [ ] Les mots de passe des rôles PostgreSQL et des utilisateurs Redis sont lus par `infra/postgres/init.sh` et par la génération des ACL Redis depuis l'environnement.
- [ ] `.env.example` à jour, sans valeur réelle, avec exactement les clés du schéma d'env.
- [ ] Rotation documentée pour BETTER_AUTH_SECRET, mots de passe BDD et Redis, clés OAuth, VAPID, SMTP, clés HMAC (IP, email), UNSUBSCRIBE_SECRET.

## Email et DNS
- [ ] SPF, DKIM (Resend) et DMARC `p=reject` sur le domaine d'envoi.
- [ ] Enregistrement DNS CAA limité à l'autorité utilisée par Caddy (Let's Encrypt ou ZeroSSL).

## Serveur
- [ ] SSH par clé uniquement (`PasswordAuthentication no`), `PermitRootLogin no`, utilisateur dédié avec sudo.
- [ ] Pare-feu (ufw ou nftables) limité à 80, 443 et SSH, en IPv4 et IPv6.
- [ ] Mises à jour de sécurité automatiques (unattended-upgrades ou équivalent).
- [ ] Protection anti-bruteforce SSH (fail2ban ou CrowdSec).
- [ ] Horloge synchronisée (NTP), journaux système conservés et tournants.

## Sauvegardes
- [ ] `pg_dump` planifié, chiffré (age ou gpg) avant de quitter le serveur.
- [ ] Stockage hors du serveur (autre fournisseur ou stockage objet), rétention 30 jours : une donnée supprimée disparaît des sauvegardes sous 30 jours.
- [ ] Test de restauration sur une base isolée, réalisé et daté à chaque mise en ligne majeure et au moins une fois par trimestre.
- [ ] Clé de déchiffrement conservée hors du serveur.

## Supervision
- [ ] Alerte en cas d'échec de sauvegarde, de certificat proche de l'expiration, de disque plein et de mémoire Redis proche de `maxmemory`.

## Application
- [ ] `NODE_ENV=production`, `APP_URL` en https, cookies `Secure` vérifiés dans le navigateur.
- [ ] Migrations appliquées par le service one-shot `migrate` avant le démarrage de l'API.
- [ ] En-têtes de sécurité vérifiés (CSP, HSTS, X-Content-Type-Options, frame-ancestors, Referrer-Policy), y compris sur les pages d'erreur.
- [ ] Rate limiting vérifié à travers Caddy (test XFF forgé, rotation IPv6 /64, deux clients distincts non bloqués l'un par l'autre).
- [ ] Filtre de log Caddy qui retire `token` des query strings.
- [ ] Logs sans secrets ni données personnelles brutes.
- [ ] Pages `/confidentialite` et `/mentions-legales` en ligne et à jour de la liste des sous-traitants.
