# Krona — Guide Projet

## 1. Vision & objectif

**Krona** est une application personnelle de gestion financière, de suivi de trésorerie (cashflow) et d'investissements, pensée pour un usage quotidien fluide et sans friction.

- **Philosophie produit** : minimalisme radical (inspiré Apple / Linear), compréhension en moins de 3 secondes, zéro jargon comptable.
- **Données réelles 100 % Open Banking** : synchronisation bancaire directe via **Enable Banking** (plus d'import CSV), catégorisation automatique assistée par **Gemini** (`@google/genai`), suivi de portefeuille & actualités de marché en temps réel, et synchronisation cloud sur **Neon Postgres** (`@neondatabase/serverless`).
- **Langue de l'interface** : français.

---

## 2. Stack & commandes

Tout le code applicatif vit dans `app/` :

- **Framework** : Next.js 16 (App Router) + React 19 + TypeScript 5
- **Style & motion** : Tailwind CSS v4 + Framer Motion + Lucide React
- **Backend / IA / DB** : API Routes Next.js, Enable Banking, Google Gemini (`@google/genai`), Neon Postgres (`@neondatabase/serverless`)

Commandes (à exécuter depuis `app/`) :
```bash
npm run dev      # Serveur de développement
npm run build    # Compilation TypeScript + build Next.js (validation principale)
npm test         # Tests unitaires (tsx --test)
npm run lint     # ESLint
```

---

## 3. Architecture de `app/src/`

```text
app/src/
├── app/
│   ├── layout.tsx              # App shell (TopNavbar + ScrollContainer + 3 providers)
│   ├── globals.css             # Tokens CSS, dark mode natif, fonts
│   ├── page.tsx                # Vue 1 : Vue d'ensemble (HomeDashboard)
│   ├── operations/page.tsx     # Vue 2 : Opérations & dépenses (OperationsDashboard)
│   ├── investments/page.tsx    # Vue 3 : Portefeuille & investissements (InvestmentsDashboard)
│   └── api/
│       ├── bank/               # Open Banking : connect, callback, sync, disconnect, cleanup, recategorize
│       ├── categorize/         # Catégorisation IA (Gemini)
│       ├── market/             # Marchés : portfolio, news, search, price-at-date
│       ├── logos/              # Récupération / cache des logos de marques
│       ├── sync/               # Synchronisation cloud Neon
│       └── transactions/[id]/  # Édition d'une opération
├── components/
│   ├── FinanceProvider.tsx     # État financier global, transactions, comptes, sync
│   ├── PeriodProvider.tsx      # Période active (mois/fenêtre sélectionnée)
│   ├── SettingsProvider.tsx    # Préférences utilisateur (budgets, paramètres)
│   ├── SettingsModal.tsx       # Paramètres (fenêtre, feuille du bas sur téléphone)
│   ├── SettingsModalProvider.tsx # Ouverture des paramètres (barre du haut, onglet du bas)
│   ├── wireframe/              # Shell : TopNavbar, BankMenuPopover, ScrollContainer
│   ├── home/                   # Widgets Vue d'ensemble (KPIs, Cashflow, Top catégories, abonnements...)
│   ├── operations/             # Vue Opérations (liste, filtres, édition, top marchands, répartition)
│   ├── investments/            # Vue Investissements (KPIs, évolution, positions, DCA, ordres, news)
│   ├── liquid-glass/           # Kit « liquid glass » copié tel quel (barre d'onglets du téléphone) : ne pas modifier, adapter dans wireframe/BottomTabBar
│   └── ui/                     # Primitives partagées : Modal (feuille du bas sur téléphone), DataRow, SegmentedControl, CloseButton, MiniProgressRing, TrendTriangle
├── lib/
│   ├── financialEngine.ts      # Moteur de calcul (cashflow, reste à vivre, projections, agrégats)
│   ├── financeTypes.ts / types.ts
│   ├── investmentCalculations.ts
│   ├── enableBanking.ts        # Client API Enable Banking
│   ├── bankPipeline.ts         # Pipeline d'ingestion bancaire
│   ├── bankDeduplication.ts    # Déduplication des transactions
│   ├── bankFormatting.ts       # Nettoyage et formatage des libellés bancaires
│   ├── categorization.ts       # Règles + IA de catégorisation
│   ├── cloudSync.ts / db.ts    # Persistance et sync Neon
│   ├── marketData.ts / marketNews.ts / marketCatalog.ts
│   ├── brandLogos.ts / categories.ts / settings.ts / format.ts
│   ├── svgCharts.ts / chartMotion.ts / seedData.ts
└── fonts/                      # RecoletaAlt (*.woff2)
```

---

## 4. Logique métier clé

- **Salaires** : qualifiés via le contexte sémantique (employeur, paie) et pas uniquement sur le montant, en excluant reventes, remboursements de proches, Lydia, Wero, Leboncoin et assurances.
- **Remboursements (santé / proches)** : un remboursement santé (CPAM, mutuelle) vient réduire la dépense correspondante plutôt que d'être compté en revenu.
- **Virements internes** : neutralisés pour ne pas fausser les dépenses ni les revenus.
- **Déduplication bancaire** : les syncs Enable Banking sont idempotentes (`bankDeduplication.ts`).

---

## 5. Identité visuelle & Design System

Krona utilise un **dark mode natif sans bordures** où la hiérarchie passe par le contraste de surfaces :

- **Surfaces** (tokens de `app/globals.css`, jamais d'hexadécimal en dur dans les classes) :
  - Fond global : `bg-background` (`#101010`)
  - Cartes principales : `bg-surface` (`#121214`) ; fenêtres et popovers : `bg-surface-raised`
  - Contrôles et sous-blocs : `bg-control` (`#1c1c1e`), survol `bg-control-hover`
  - État actif : `bg-active` (`#2e2e34`), survol `bg-active-hover`
  - Sous-cartes des fenêtres : `bg-field` ; pistes, poignées, axes : `track`
  - Textes : `foreground`, `text-soft`, `muted-foreground`, `subtle`, `faint`, `dim` ; sens : `positive`, `negative` (+ `-soft` sur fond teinté)
  - Côté JavaScript (SVG, Framer Motion) : `PALETTE` de `lib/palette.ts`, mêmes valeurs que les tokens.
  - **Bordures** : sur les cartes principales, fenêtres, menus flottants, bandeaux d'alerte, états vides (pointillés) et **sections des fenêtres**. Jamais sur les contrôles, champs ni tuiles d'icône. Un champ a `border border-transparent` et `focus:border-line-strong`.
  - **Sections des fenêtres** : dans une fenêtre ou un popover, chaque sujet est un bloc `MODAL_SECTION_CLASS` (fin contour, `bg-field`, 12 px), lignes séparées par `MODAL_SECTION_DIVIDER_CLASS`, titre de la section dans le bloc (comme « Charges fixes mensuelles » dans les paramètres).
- **Rayons** : 18 px carte / fenêtre, 12 px sous-bloc / menu, 8 px contrôle / tuile d'icône, 5 px petit élément interne, 2 px fines barres, `rounded-full` pastilles.
- **Typographie** :
  - Titres display : `RecoletaAlt` (`font-serif`)
  - Tout le reste : `Space Grotesk` (`font-sans`)
  - Tailles : 12 / 13 / 14 / 15 / 17 / 21 px pour le texte et les titres (12 px minimum, axes des graphiques compris) ; 28 / 36 / 40 px pour les chiffres display.
  - Chiffres, montants, dates, pourcentages : toujours `tabular-nums`.
  - **Jamais de `font-mono`**.
- **Menus déroulants** : toujours `ui/Dropdown` (période, comptes, filtres, formulaires).
- **Iconographie** :
  - **Zéro emoji** dans l'UI (y compris dans les alertes, statuts ou textes générés).
  - Icônes vectorielles sobres via **Lucide React** uniquement.
- **Modales & animations** :
  - Réutiliser `src/components/ui/Modal.tsx` et envelopper les overlays dans `<AnimatePresence>` (Framer Motion).
  - Sur téléphone (< 640 px), `Modal` s'ouvre automatiquement en **feuille du bas** (poignée, glisser pour fermer) : toute nouvelle fenêtre ou fiche de détail passe par elle.
  - Micro-interactions douces (`duration-200 ease-out`, retour tactile discret).
