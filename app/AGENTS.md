# Krona — Guide Agent (`app/`)

## Périmètre & économie de tokens
- **Ne scanne pas `test/` ni `scripts/`** (ni `.next/`, `node_modules/`, `.krona-cloud/`) sauf demande explicite.
- Valide uniquement par `npm run build` (pas de navigateur/headless sur `localhost`).

## Architecture exacte de `app/src/`
- `src/app/` : routes (`page.tsx`, `operations/page.tsx`, `investments/page.tsx`, `layout.tsx`, `globals.css`) et `api/` (`bank/{connect,callback,sync,disconnect,cleanup,recategorize}`, `categorize`, `logos`, `market/{news,portfolio,price-at-date,search}`, `sync`, `transactions/[id]`).
- `src/components/` : providers (`FinanceProvider`, `PeriodProvider`, `SettingsProvider`), `SettingsModal`, `wireframe/` (`TopNavbar`, `BankMenuPopover`, `ScrollContainer`), vues `home/`, `operations/`, `investments/`, et primitives `ui/` (`Modal`, `DataRow`, `SegmentedControl`, `CloseButton`, `MiniProgressRing`, `TrendTriangle`).
- `src/lib/` : moteur & types (`financialEngine.ts`, `financeTypes.ts`, `types.ts`, `investmentCalculations.ts`), banque & IA (`bankPipeline.ts`, `bankDeduplication.ts`, `bankFormatting.ts`, `categorization.ts`, `enableBanking.ts`, `cloudSync.ts`, `db.ts`), marché & assets (`marketData.ts`, `marketNews.ts`, `marketCatalog.ts`, `brandLogos.ts`, `categories.ts`, `settings.ts`, `format.ts`, `svgCharts.ts`, `chartMotion.ts`, `seedData.ts`).
- `src/fonts/` : `RecoletaAlt-*.woff2` (titres display) ; `Space Grotesk` (`font-sans`) pour tout le reste.

## Fichiers clés à modifier en priorité
1. **Données & état client** : `src/components/FinanceProvider.tsx`, `src/lib/cloudSync.ts`
2. **Calculs & pipeline** : `src/lib/financialEngine.ts`, `src/lib/bankPipeline.ts`, `src/lib/categorization.ts`, `src/lib/types.ts`
3. **Vues & UI** : `src/components/{home,operations,investments}/*`, `src/components/ui/*`, `src/app/globals.css`

## Design System (sans bordures)
- **Sans bordures** : hiérarchie par contraste de surfaces (`#101010` fond, `#121214` cartes, `#1b1b1e` surfaces internes, `#2e2e34` actif) sans ajouter de bordures sur les contrôles/conteneurs internes (`SegmentedControl` `inset`/`surface`, `DataRow`, sous-blocs).
- **Typo & icônes** : `Space Grotesk` (`font-sans`) + `tabular-nums` sur les chiffres ; jamais `font-mono` ; zéro emoji (Lucide React uniquement).
- **Modales** : réutiliser `src/components/ui/Modal.tsx` et `<AnimatePresence>`.
