# Dépendances RedMarket

Règles :
- Pas de nouvelle dépendance sans raison notée ici.
- Versions verrouillées par `pnpm-lock.yaml`, installation `--frozen-lockfile` en CI.
- `minimumReleaseAge: 1440` (minutes) minimum dans `pnpm-workspace.yaml`.
- Les scripts de build (postinstall, install) sont bloqués par défaut. Un paquet n'entre dans `onlyBuiltDependencies` qu'avec une justification dans le tableau ci-dessous.

## onlyBuiltDependencies
| Paquet | Pourquoi il a besoin d'un script de build | Ajouté par | Date |
|---|---|---|---|
| (aucun pour l'instant) | | | |

## Dépendances notables
| Paquet | Usage | Alternative écartée |
|---|---|---|
| (rempli à partir de la Phase 1) | | |
