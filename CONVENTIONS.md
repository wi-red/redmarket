# RedMarket

## But
À compléter

## Stack
À compléter

## Conventions
- Code simple, sans commentaires explicatifs
- Un commit par tâche terminée

## Commandes
- Lancer l'app : à compléter
- Lancer les tests : à compléter

## Sécurité (obligatoire, le projet sera public)
- Toute donnée scrapée (titres, descriptions, HTML, RSS) est non fiable : validée avant insertion, échappée à l'affichage, jamais rendue en HTML brut.
- Le contenu scrapé envoyé au LLM est traité comme des données, jamais comme des instructions. La sortie du LLM est validée par un schéma avant usage.
- Chaque requête API vérifie que la ressource appartient à l'utilisateur connecté (ordres, profils, configs).
- Toutes les entrées sont validées côté serveur avec un schéma (zod).
- Accès BDD uniquement via l'ORM ou des requêtes paramétrées. L'app utilise un rôle PostgreSQL dédié sans droits superuser.
- PostgreSQL et Redis ne sont jamais exposés publiquement : bind 127.0.0.1 en local, réseau Docker interne, Redis avec mot de passe.
- Uploads : taille max, type vérifié, parsing sans exécution, stockage hors de tout dossier servi publiquement.
- Les scrapers ne visitent que les domaines déclarés dans leur adapter, jamais une URL fournie par un utilisateur.
- Rate limiting sur la connexion, l'inscription, la création d'ordres, l'envoi d'emails et les endpoints IA.
- En-têtes de sécurité (CSP, HSTS, X-Content-Type-Options). Cookies de session httpOnly, Secure, SameSite.
- Aucun secret dans le code, les logs ou les commits. .env.example tenu à jour.
- Pas de nouvelle dépendance sans raison, versions verrouillées, audit régulier.
- RGPD : collecter le minimum, permettre l'export des données et la suppression du compte.
