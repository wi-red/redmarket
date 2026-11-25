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
| `next` 16.4.6 (web) | Front App Router, rewrites `/api/*`, middleware d'en-têtes. Aucun avis connu au 2026-11-25 (`pnpm audit` propre). `sharp` optionnel non utilisé (`images.unoptimized`) | — |
| `react`, `react-dom` 19.3.1 (web) | Rendu | — |
| `better-auth` 1.7.27 (web, api) | Client d'auth en même origine (web), serveur (api). ≥ 1.7.7 ; 1.7.28 écartée (moins de 24 h) | Auth.js (décision Phase 0) |
| `@tanstack/react-query` 5.108.4 (web) | Cache des appels `/api/*` | fetch nu |
| `lucide-react` 1.78.0 (web) | Icônes | — |
| `clsx` 2.1.1, `tailwind-merge` 3.7.1 (web) | Helper `cn()` des composants | — |
| `zod` 4.6.7 (web, shared) | Validation (env, formulaires, entrées API) | — |
| `tailwindcss`, `@tailwindcss/postcss` 4.3.5, `postcss` 8.5.33 (web, dev) | Styles Tailwind v4 | — |
| `vitest` 5.1.1 (dev) | Tests unitaires et d'intégration | Jest |
| `@types/node` 26.6.6, `@types/react`, `@types/react-dom` 19.3.0 (dev) | Types | — |
| Composants d'interface | Écrits à la main dans le style shadcn (Button, Input, Label, Card, Alert), sans le paquet `shadcn` ni radix-ui | `shadcn` + radix (plus de dépendances) |
| `typescript` 7.0.2 (dev) | Typage, compilateur natif TS 7. Pas de script de build. Compatibilité avec Next.js à vérifier en 1.6 (si Next exige l'API JS de TS 6, épingler `typescript` 6.x dans `apps/web` uniquement et le noter ici) | — |
