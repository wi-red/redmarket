# Revue sécurité : environnement de dev rootless et e2e

Auditeur : agent `securite`. Date : 2026-11-25. Périmètre : modifications de CONVENTIONS.md, docs/ARCHITECTURE.md (§5.6, §7, §8.1, §8.3, §8.4), docs/deploiement.md, docs/SUIVI.md (1.2, 1.7, décisions, prérequis) et nouveau docs/dev.md. Remplace le point N-05 de docs/securite/audit-phase-0.md.

## Résumé
Les trois décisions de l'utilisateur sont transcrites fidèlement et de façon cohérente dans les cinq documents. Il ne reste aucune trace de l'ancienne conception (`network_mode: host`, `https://localhost`, `127.0.0.1:443`) en dehors des décisions et de l'audit de la Phase 0. docs/dev.md ne contient aucun nom d'utilisateur, chemin personnel ni nom de machine. Le principe de la chaîne d'IP en e2e tient : clients en conteneurs sur `edge`, IP fixes hors `trustProxy`, Caddy vers `web` en IPv4 fixe, CI rootful en référence.

Bilan : 0 critique, 1 haute, 9 moyennes, 9 basses.
- La haute (R-01) : la règle qui protège la clé privée de la CA locale reste déclarative. Les agents, qui tournent avec le même utilisateur, peuvent la lire.
- Les moyennes : des points de mise en œuvre que les documents doivent fixer avant la tâche 1.2.

Aucune instruction n'a été trouvée dans un contenu tiers. Aucun site tiers n'a été visité.

## Constats

| ID | Sévérité | Fichier et section | Problème | Correction proposée |
|---|---|---|---|---|
| R-01 | Haute | configuration de l'assistant ; ARCHITECTURE.md §8.1, §8.3 ; CONVENTIONS.md | La clé `~/.local/share/caddy/pki/authorities/local/root.key` (actif critique) est lisible par tout processus de l'utilisateur, y compris les agents. `settings.json` ne la refuse pas. Un agent victime d'une injection de prompt pourrait la lire puis l'exfiltrer. `root.crt` étant de confiance sur le poste, l'attaquant pourrait alors intercepter tout le HTTPS du poste (jusqu'au vol de jetons GitHub, donc une attaque de la chaîne d'approvisionnement du dépôt public). | L'utilisateur, et lui seul (comme pour N-08), ajoute à `permissions.deny` : `Read(~/.local/share/caddy/**)`, `Edit(~/.local/share/caddy/**)` et `Read(~/.local/share/docker/volumes/**)`. Il complète au passage `Read(./.env.*)`. Ces règles ne couvrent pas `cat` par Bash : activer le sandbox Bash avec une restriction de lecture si la version de l'assistant de code le permet, sinon consigner le risque résiduel au §8.4. À faire avant le premier `pnpm dev`, qui crée la clé. |
| R-02 | Moyenne | ARCHITECTURE.md §7 Dev ; SUIVI.md 1.2 | Une adresse de site `https://redmarket.test:8443` fait écouter Caddy sur toutes les interfaces. `/etc/hosts` ne limite pas le bind. Certains paquets donnent `cap_net_bind_service` à Caddy. | `default_bind 127.0.0.1`, `https_port 8443`, `auto_https disable_redirects`, aucun bloc `http://`. Critère 1.2 : `ss -ltnp` ne montre que `127.0.0.1:8443` pour caddy (rien sur 80, 443 ni 2019). |
| R-03 | Moyenne | ARCHITECTURE.md §7 E2E ; SUIVI.md 1.7 | « Seul `root.crt` monté » ne dit pas comment. Le volume de données de Caddy contient aussi `root.key` et `intermediate.key`. | Service `ca-export` (image Caddy épinglée, `network_mode: none`, `read_only`, `cap_drop: [ALL]`) qui copie seulement `root.crt` dans un volume `e2e_ca_public`, monté en `:ro` par les clients, avec `service_completed_successfully` et `down -v`. Le test vérifie qu'il n'y a aucun `*.key` dans le conteneur Playwright. Ne jamais importer la CA e2e sur l'hôte. |
| R-04 | Moyenne | ARCHITECTURE.md §7 E2E ; SUIVI.md 1.7 | Chromium sous Linux ignore `NODE_EXTRA_CA_CERTS` et ne lit que la base NSS de l'utilisateur. Sans procédure écrite, le repli probable est `ignoreHTTPSErrors`. | Image dérivée avec `libnss3-tools`, `certutil -d sql:$HOME/.pki/nssdb -A -t C,, -n rm-e2e -i root.crt` au démarrage en non-root, `NODE_EXTRA_CA_CERTS` pour Node, drapeaux `--ignore-certificate-errors*` interdits (grep en CI). |
| R-05 | Moyenne | ARCHITECTURE.md §7 E2E, §3 ; SUIVI.md 1.7 | Sandbox Chromium non tranché : non-root sans `SYS_ADMIN` le fait échouer avec le seccomp par défaut, et Playwright lance déjà Chromium avec `--no-sandbox` par défaut. | Trancher : `chromiumSandbox: false` assumé et justifié au §8.4 (navigation limitée à l'origine e2e, non-root, `cap_drop: [ALL]`, `no-new-privileges`, `read_only` + tmpfs, aucun montage sensible, aucun accès à `data`). Préciser que la règle du §3 ne concerne que le scraping. |
| R-06 | Moyenne | ARCHITECTURE.md §7 E2E ; SUIVI.md 1.7 | En double pile, `redmarket.test` résout en A et en AAAA (Happy Eyeballs) : la famille d'adresses des clients n'est pas maîtrisée. | Chaque client fixe sa famille (`extra_hosts` vers l'IPv4 ou l'IPv6 fixe de Caddy, ou `--host-resolver-rules`) et vérifie d'abord que `request.ip` vaut exactement l'IP attendue. |
| R-07 | Moyenne | SUIVI.md 1.5, 1.7 ; ARCHITECTURE.md §5.6 | La normalisation /64 n'est testée que dans un sens : une troncature en /48 ou une clé constante passerait. | Tests unitaires et d'intégration du plugin `client-ip` en 1.5 : deux /64 voisins donnent deux clés distinctes ; IPv4 mappée, `fe80::` et `::1` traités. |
| R-08 | Moyenne | deploiement.md « Réseau » | « Double pile **ou** `userland-proxy` désactivé » est inexact : sans IPv6 sur `edge`, `docker-proxy` relaie les clients IPv6 avec l'IP de la passerelle. | Si l'hôte a IPv6 et un AAAA : `edge` en `enable_ipv6`, `ip6tables` actif, `"userland-proxy": false`. Sinon : publication IPv4 seulement et pas d'AAAA. Test avec une IPv6 externe. Aligner le §7 « Réseaux ». |
| R-09 | Moyenne | ARCHITECTURE.md §5.6 ; SUIVI.md 1.4, 1.5 | Rien n'empêche une mauvaise valeur de `trustProxy` venue de l'environnement (`true`, un sous-réseau, un nom). | Schéma d'env : 1 à 2 IP littérales, refus de `/`, `-`, `true` et des noms ; en production, refus de `127.0.0.1`. Test 1.5 : chaque valeur invalide fait échouer le démarrage. |
| R-10 | Moyenne | SUIVI.md 1.2 ; ARCHITECTURE.md §7 E2E | La configuration du Caddy e2e n'est pas décrite (risque d'`admin` actif ou de `tls internal` dans le Caddyfile de prod). | `caddy/Caddyfile.e2e` (`admin off`, `skip_install_trust`, `auto_https disable_redirects`, `https_port 8444`, `tls internal`) ; le script vérifie que le Caddyfile de prod n'a ni `tls internal`, ni `local_certs`, ni `admin` actif. |
| R-11 | Basse | SUIVI.md 1.7 | Les clients de test sur `edge` peuvent joindre `web:3000` en direct ; le contournement de Caddy n'est pas testé. | Critère 1.7 : un appel direct à `web` avec un XFF forgé donne `request.ip` = IP réelle ; Fastify est injoignable depuis `edge`. Option : pas de sortie Internet pour les clients. |
| R-12 | Basse | SUIVI.md 1.2 | IP fixes sans plage réservée : l'IPAM dynamique peut les attribuer à un autre conteneur. | `ip_range` sur `edge` et `app`, hors des IP fixes ; jamais `.1` ni l'adresse RootlessKit ; le script vérifie la correspondance `trustProxy` ↔ IP de `caddy` et `web`. |
| R-13 | Basse | ARCHITECTURE.md §7 E2E | Le réseau de Mailpit en e2e n'est pas précisé. | Mailpit sur `data` (SMTP) et `edge` (API) en e2e seulement, jamais publié ; aucun Mailpit en prod (script). |
| R-14 | Basse | docs/dev.md ; SUIVI.md 1.2 | pnpm met `node_modules/.bin` en tête du `PATH` : un binaire `caddy` venu d'une dépendance serait exécuté. | Résoudre `caddy` hors du dépôt, afficher chemin et version, `caddy run` (pas `start` ni `stop`), arrêt par signal. |
| R-15 | Basse | ARCHITECTURE.md §5.1 ; docs/dev.md | Les cookies ne sont pas isolés par port ; `useSecureCookies` seulement « en production » ; tentation d'ajouter `localhost` aux origines. | `useSecureCookies: true` partout, `BETTER_AUTH_SECRET` distinct entre dev et e2e, comparaison CSRF sur l'origine complète avec le port, `allowedDevOrigins: ["redmarket.test"]` en dev seulement, `trustedOrigins = [APP_URL]` strict ; test POST 8444 → 8443 refusé ; profil de navigateur séparé pour l'e2e. |
| R-16 | Basse | ARCHITECTURE.md §8.4 ; docs/dev.md | DNS rebinding depuis le navigateur de dev vers Mailpit (`127.0.0.1:8025`), Next ou Fastify. | Consigner au §8.4 ; Next et Fastify refusent un `Host` inattendu en dev ; Mailpit avec `MP_UI_AUTH`. |
| R-17 | Basse | deploiement.md « Serveur » | Un sudo `NOPASSWD` rend la règle inopérante. | Sudo avec mot de passe, journalisation sudo, socket Docker `root:root 660`, groupe `docker` vide (`getent group docker`). |
| R-18 | Basse | ARCHITECTURE.md §8.1 ; docs/dev.md | La CA locale est une racine sans contrainte de nom. | Optionnel : racine générée avec `nameConstraints` (`permitted;DNS:redmarket.test`) et fournie à Caddy ; sinon garder la procédure de révocation. |
| R-19 | Basse | ARCHITECTURE.md §8.3 ; audit-phase-0.md ; §7 Dev | §8.3 dit les permissions de l'assistant de code « proposées », alors qu'elles sont déjà écrites dans la configuration de l'assistant. N-05 n'est pas marqué remplacé. L'écart « dev proche de la prod » n'est pas noté. | Mettre à jour §8.3 ; noter N-05 remplacé dans audit-phase-0.md ; une phrase au §7 Dev sur l'écart compensé par l'e2e et la CI. |

## Points vérifiés sans constat
- Bind 127.0.0.1 en rootless : RootlessKit ouvre le socket côté hôte sur l'adresse demandée.
- Chaîne d'IP en dev : les deux sauts viennent de `127.0.0.1`, seule IP de confiance. La rewrite Next → Fastify doit viser `127.0.0.1` et non `localhost` (qui peut résoudre en `::1`).
- Chaîne d'IP en e2e : IP de confiance exactes ; `::ffff:a.b.c.d` géré par proxy-addr.
- Port 2019 : `admin off` en dev et en prod ; e2e couvert par R-10.
- `skip_install_trust` et import manuel de `root.crt` seul, avec procédure de révocation : corrects.
- docs/dev.md : aucune donnée personnelle.

## Verdict
Aucun critique ; décisions correctement transcrites. R-01 (haute) dépend d'une modification de la configuration de l'assistant que seul l'utilisateur peut faire, avant la tâche 1.1 et au plus tard avant le premier `pnpm dev`. Les moyennes R-02 à R-10 doivent être intégrées aux documents avant la tâche 1.2.

**La tâche 1.1 peut être lancée une fois R-01 corrigé.**

## Suivi des corrections (chef de projet, 2026-11-25)
| ID | État |
|---|---|
| R-01 | Corrigé : documentation (ARCHITECTURE.md §8.3, §8.4 ; docs/dev.md) et règles `deny` de la configuration de l'assistant appliquées par l'utilisateur avec les règles de R-20. Sandbox Bash non activé : risque résiduel au §8.4, test prévu en tâche 1.9 |
| R-02 à R-10 | Intégrés : ARCHITECTURE.md §3, §5.6, §7, §8.4 ; SUIVI.md 1.2, 1.4, 1.5, 1.7 ; deploiement.md |
| R-11 à R-17, R-19 | Intégrés dans les mêmes documents |
| R-18 | Optionnel, non retenu pour l'instant : procédure de révocation conservée (docs/dev.md) ; à reconsidérer si besoin |

## Contre-vérification (securite, 2026-11-25)
16 constats corrigés, R-01 partiel (côté utilisateur), R-18 non retenu (accepté). Un nouveau point :

| ID | Sévérité | Problème | Correction | État |
|---|---|---|---|---|
| R-20 | Moyenne | La règle `Read(./.env.*)` proposée en R-01 bloque aussi `.env.example` (un `deny` l'emporte sur un `allow`), nécessaire en 1.1 et 1.5 ; `Read(./.env)` ne couvre pas les sous-dossiers | `Read(**/.env)`, `Read(**/.env.local)`, `Read(**/.env.*.local)`, `Read(**/.env.development)`, `Read(**/.env.production)`, `Read(**/.env.test)` (jamais `.env.*`, qui bloquerait `.env.example`) ; seuls `.env` (racine) et `.env.example` existent | Corrigé dans docs/dev.md, SUIVI.md, ARCHITECTURE.md §8.3 |

Verdict : aucun critique. Seule haute restante : R-01, à appliquer par l'utilisateur dans la configuration de l'assistant avec les règles de R-20. Le changement peut être commité ; la tâche 1.1 peut être lancée dès que R-01 est appliqué.
