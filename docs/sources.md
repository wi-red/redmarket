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
| Cdiscount | 2 | Retenu. JSON-LD (liste), vendeur tiers lu sur la fiche : une offre n'a pas de produit tant que la fiche n'est pas lue, les offres de vendeurs tiers sont écartées (`offer.marketplace`) |
| Infomax Paris | 2 | Retenu. Prix dans la page, EAN et MPN en JSON-LD sur la fiche, 12 produits par liste |
| 1fo Discount | 2 | Retenu. Prix dans la page, EAN et MPN en JSON-LD sur la fiche. robots.txt : `Content-Signal` sans interdiction pour notre usage (comparaison de prix) |
| PC21 | 2 | Retenu (partiel). Prix TTC dans la page, EAN et MPN en microdonnées sur la fiche ; catalogue de distributeur, beaucoup de références professionnelles ; listes « nouveautés » pour cartes graphiques et SSD |
## Exclus
| Source | Raison |
|---|---|
| Fnac, Darty, Boulanger, Carrefour, PcComponentes, Mindfactory, Amazon | Bloqués dès la première requête (403, Cloudflare, captcha) |
| Materiel.net | Doublon de LDLC |
| Grosbill | 403 dès la première requête (robots.txt), 1 requête réelle, abandonné |
| Cybertek | 403 dès la première requête (robots.txt), 1 requête réelle, abandonné |
| E.Leclerc | Place de marché : sur les 3 listes lues (120 cartes), aucune offre vendue par E.Leclerc, uniquement des vendeurs tiers (Topbiz, Leasi, etc.) |
| Electro Dépôt | Pas de rayon cartes graphiques ni processeurs ; le rayon disque dur interne compte 9 produits dont 4 SSD |
| Auchan | DataDome dès la première liste, abandonné |
| Back Market, Idealo, Config-Gamer | Hors sujet (reconditionné, comparateurs) |

## Lot 2 : sondage du 2026-12-17
| Marchand | Résultat | Requêtes réelles | Offres lues dans les fixtures |
|---|---|---|---|
| Cdiscount | retenu | 7 | 186 |
| Grosbill | exclu (bloqué, 403) | 1 | 0 |
| Cybertek | exclu (bloqué, 403) | 1 | 0 |
| Infomax Paris | retenu | 6 | 36 |
| 1fo Discount | retenu | 7 | 114 |
| PC21 | retenu (partiel) | 8 | 60 |
| E.Leclerc | exclu (place de marché) | 5 | 0 |
| Electro Dépôt | exclu (pas de composants) | 3 | 0 |
| Auchan | exclu (DataDome) | 2 | 0 |

## Détection des doublons
Pour chaque paire de marchands actifs ayant au moins 20 produits communs rapprochés par EAN (offres neuves, hors vendeurs tiers, vues depuis moins de 7 jours), si 90 % ou plus ont exactement le même prix, le marchand dont l'identifiant est le plus récent reçoit `merchant.duplicate_of_id` et n'est plus collecté. Le contrôle tourne toutes les 6 h dans le worker scraper et se journalise (`marchand doublon`). Commandes : `pnpm --filter @redmarket/scraper duplicates check|apply|list|restore <marchand>` ; `restore` lève le statut et empêche une nouvelle détection (`duplicate_released_at`).

## Pagination des listes
Chaque liste est parcourue page par page, au plus 50 pages, sur le même rythme (une requête toutes les 15 à 20 s par site) : une page de liste pour deux fiches ouvertes, de sorte que ni les listes ni les fiches jamais ouvertes ne sont affamées. Le parcours s'arrête sur une page vide, une page sans nouvelle offre, une erreur ou l'absence de lien suivant. Le lien suivant est lu dans la page (`rel="next"`, `li.next`, libellé « suivant », page active) ou, pour TopAchat, dans le paramètre `page_est_N`. LDLC et Rue du Commerce n'ont de prix que sur la page 1 (les pages suivantes les chargent en JavaScript) : leur pagination est désactivée.

## Catégories de composants (S2, 2026-12-17)
Treize catégories : gpu, cpu, motherboard, ram, ssd-nvme, ssd-sata, hdd, psu, case, cpu-air-cooler, aio-cooler, case-fan, thermal-paste, monitor. L'ancienne catégorie `ssd` est scindée (migration 0014) : un produit existant passe en `ssd-sata` si sa spec `interface` vaut `sata` (ou son `formFactor` vaut `2.5`), en `ssd-nvme` sinon. Sur une liste SSD, le titre décide (SATA ou 2,5 pouces donne SATA, NVMe ou PCIe donne NVMe, M.2 seul donne NVMe, rien donne NVMe). Les listes de refroidissement mixtes (catégorie de liste `cooler`) sont triées par titre en ventirad, watercooling AIO ou ventilateur ; les refroidisseurs et supports pour portable, les pâtes et accessoires sont écartés. La RAM, les ventilateurs et refroidisseurs pour portable (SO-DIMM compris) sont écartés.

| Catégorie | LDLC | TopAchat | Alternate | Rue du Commerce | Cdiscount | Infomax | 1fo Discount | PC21 |
|---|---|---|---|---|---|---|---|---|
| gpu, cpu, SSD | oui | oui | oui | oui | oui | oui | oui | oui |
| motherboard | oui | oui (4 sockets) | oui | oui | oui | oui | oui | non |
| ram | oui | oui (DDR4, DDR5) | oui | oui | oui | oui | oui | non |
| hdd | oui | oui | oui | non | non | oui | oui | non |
| psu | oui | oui | oui | oui | oui | non | oui | oui |
| case | oui | oui | oui | oui | non | oui | oui | non |
| cpu-air-cooler | oui | oui (liste mixte) | oui (liste mixte) | oui (liste mixte) | non | oui | non | non |
| aio-cooler | oui | oui (liste mixte) | oui | oui | non | oui | non | non |
| case-fan | non (prix absents du HTML) | oui (liste mixte) | oui | oui (liste mixte) | oui | oui | non | non |
| thermal-paste | oui | oui | non | non | non | non | non | non |
| monitor | oui | oui | non | non | non | oui (dalles IPS) | non | non |

Les cases « non » viennent d'un rayon non trouvé sans deviner d'URL, d'un rayon mêlé à des produits pour portable (Cdiscount refroidissement) ou de prix chargés en JavaScript (ventilateurs LDLC). Les listes qui n'ont pas été lues en conditions réelles (TopAchat 1700, 1851 et AM4, DDR4, 1fo SSD M.2 SATA, Infomax et autres pages 2 et suivantes) partagent le gabarit de la page lue ; une liste qui ne renvoie rien met le marchand en erreur sans le désactiver.

Les caractéristiques viennent du titre, du sous-titre de la liste et, à l'ouverture d'une fiche, des lignes de ses tableaux de caractéristiques (`tr`, listes `dt`/`dd`, blocs de caractéristiques 1fo), jamais enregistrées telles quelles : seules les valeurs reconnues par un schéma strict sont conservées, la valeur déjà connue l'emporte. Un champ absent signifie « non établi ». Le Wi-Fi n'est renseigné que s'il est mentionné (absence de mention ne vaut pas non).

Requêtes réelles de S2 : 87 sur 120 (sondage des rayons, une page de liste par catégorie et marchand, 6 fiches). Le parcours d'une liste est mémorisé par liste dans `list_crawl` : un parcours interrompu par un redémarrage repart au démarrage suivant, une liste terminée depuis moins de 6 h n'est pas relancée.
