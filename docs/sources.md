# Sources de données RedMarket

## Règles (décision de l'utilisateur, 2026-12-17)
- Pages publiques uniquement, sans compte ; une requête toutes les 15 à 20 s au plus par site (décision du 2026-12-17, remplace « quelques requêtes par heure ») ; User-Agent honnête avec lien vers le dépôt ; robots.txt respecté.
- Aucun contournement de protection (captcha, anti-robot, Cloudflare, DataDome) : un site qui bloque est désactivé automatiquement et abandonné.
- Les CGU ne sont plus un critère d'exclusion.
- Flux d'affiliation préféré au scraping quand il existe.
- Pas de doublons : si deux sites affichent les mêmes prix (même groupe), un seul est collecté.
- Collecte limitée à : prix, disponibilité, EAN/MPN, titre, caractéristiques utiles (puce, socket, capacité…), lien vers la fiche. Pas d'images en masse ni d'avis.
- Données tierces non fiables : validées, `safeText`, affichées en texte. Les URLs présentes dans un deal ne sont jamais visitées.

## Sources retenues (tests du 2026-12-17, une à deux requêtes par site)
| Source | Lot | Constat |
|---|---|---|
| LDLC | 1 | Accessible, prix en JSON-LD. Couvre aussi Materiel.net (19 produits communs sur 19 au même prix) |
| TopAchat | 1 | Accessible, prix dans la page |
| Alternate.fr | 1 | Accessible, prix dans la page |
| Rue du Commerce | 1 | Accessible, prix en JSON-LD, différents de LDLC ; programme Awin avec base produits (compte éditeur à créer par l'utilisateur) |
| Dealabs (RSS) | 1 | Flux RSS public |
| Cdiscount | 2 | Accessible, JSON-LD, beaucoup de vendeurs tiers |
| Grosbill | 2 | Accessible ; même plateforme que Cybertek mais prix différents |
| Cybertek | 2 | Accessible |
| Infomax Paris | 2 | Accessible, prix dans la page |
| 1fo Discount | 2 | Accessible, prix dans la page |
| PC21, E.Leclerc, Electro Dépôt | 2 | Accueil accessible, pages produits à vérifier |
| Auchan | 2 | Accessible mais DataDome : sera abandonné au premier blocage |

## Exclus
| Source | Raison |
|---|---|
| Fnac, Darty, Boulanger, Carrefour, PcComponentes, Mindfactory, Amazon | Bloqués dès la première requête (403, Cloudflare, captcha) |
| Materiel.net | Doublon de LDLC |
| Back Market, Idealo, Config-Gamer | Hors sujet (reconditionné, comparateurs) |
