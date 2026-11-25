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
| `turbo` 2.11.13 (dev) | Orchestration des tâches du monorepo, cache de build. Pas de script de build | Scripts pnpm récursifs (pas de cache ni de graphe de tâches) |
| `@biomejs/biome` 2.6.8 (dev) | Lint et format, règle `noRestrictedImports` pour `apps/web`. Pas de script de build. 2.6.9 écartée (moins de 24 h au 2026-11-25) | ESLint + Prettier (deux outils, plus de dépendances) |
| `typescript` 7.0.2 (dev) | Typage, compilateur natif TS 7. Pas de script de build. Compatibilité avec Next.js à vérifier en 1.6 (si Next exige l'API JS de TS 6, épingler `typescript` 6.x dans `apps/web` uniquement et le noter ici) | — |
