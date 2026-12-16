# Audit Krona — 16 décembre 2026

Périmètre : règles métier (catégorisation, remboursements, salaires, virements internes), pipeline bancaire, interface (3 vues), sécurité des routes API, design system et dette technique.

Méthode : lecture du code, exécution du moteur réel (`categorizeLocally`, `computeMonthSummary`, `isSalaryTransaction`) sur les données locales (`.krona-cloud/`) et sur une quarantaine de libellés bancaires construits pour l'occasion, puis passage dans l'app sur `localhost:3000`.

État de base : **107/107 tests OK, lint OK, `tsc` OK.** Les bugs ci-dessous ne sont donc couverts par aucun test.

---

## P0 — Faux chiffres affichés — CORRIGÉ le 16/12/2026

> Corrigé : règle unique dans `app/src/lib/cashflowRules.ts` (crédit « Autre » neutre, total = somme des catégories), exclusions sur mots entiers et jamais sur un paiement carte, intérêts d'épargne toujours en revenus, « regul »/« ajustement » neutres seulement pour un virement ou une régularisation de compte/solde. Tests : `app/test/p0EngineRules.test.ts`.
> Reste ouvert : un salaire sans mot-clé de paie est désormais neutre (plus de faux chiffres), mais il n'est pas encore compté en revenus, ce qui relève de la règle 7 (P1).

### 1. Un crédit non reconnu efface les revenus ET les dépenses
`financialEngine.ts:281-291` — tout crédit qui n'est pas en « Revenus » est soustrait des dépenses totales. Or tout crédit inconnu tombe en « Autre ».

Reproduit : Courses 400 €, Resto 300 €, plus un salaire « VIR SEPA ACME SAS » de 2 100 € sans mot-clé de paie :

| | Attendu | Affiché |
|---|---|---|
| Revenus | 2 100 € | **0 €** |
| Dépenses | 700 € | **0 €** |
| Somme des catégories | 700 € | 700 € (incohérent avec le total) |

Sont concernés aussi : ventes Leboncoin/Vinted, remboursement d'impôts, épargne salariale, virements reçus de proches. Le total des dépenses et la somme des catégories divergent, car la catégorie est bornée à 0 alors que le total ne l'est pas.

### 2. La règle d'exclusion « PEA » fait disparaître des dépenses
`types.ts:243` (`matchesExclusionRules`) compare des sous-chaînes. `PEA` fait partie des règles **par défaut** (`settings.ts:32`), donc toute opération dont le libellé contient « pea » est exclue des calculs :

- CB PEARL STREET BAR, PEARSON EDUCATION, CB SPEARMINT CAFE → **exclues**
- « Trade Republic » exclut aussi les paiements par carte Trade Republic (TRADE REPUBLIC CARD MONOPRIX → exclu)

### 3. Les intérêts de livret ne sont jamais comptés
« INTERETS LIVRET A » et « REMUNERATION LIVRET BOURSO+ » sont bien catégorisés en Revenus (`categorization.ts`, règle 2c), puis exclus par `isInternalTransferTransaction`, qui exclut tout libellé contenant « livret » (`types.ts:290`). Les deux règles se contredisent.

### 4. Les mots « ajustement » ou « regul » suffisent à exclure une opération
AJUSTEMENT LOYER (−120 €) et CARREFOUR AJUSTEMENT CAISSE (−45 €) sont exclus des dépenses, de même que REGULARISATION FRAIS BANCAIRES (+8 €, un vrai remboursement de frais).

---

## P1 — Règles de remboursement incohérentes — CORRIGÉ le 16/12/2026

> Choix validés : ventes d'occasion en « Revenus annexes », impôts remboursés / primes / cadeaux en « Revenus exceptionnels », remboursements de proches par suggestion à valider, « Remboursements » renommé « Proches » (clé `remboursements` conservée pour les données existantes).
> Implémenté : catégories de revenus (`isIncomeCategory`), règles locales et prompt Gemini (sans noms réels), état « À classer » dans Opérations, rapprochement `lib/refundMatching.ts` (avance à la même personne, part exacte, dépense récente) avec bouton « Rattacher » dans l'édition. Le rattachement ne touche que l'opération concernée, sans règle apprise ; classer un crédit en revenu apprend l'employeur pour les versements suivants. Tests : `app/test/p1RefundRules.test.ts`.
> Note : `isSalaryTransaction` n'est utilisé que par les tests. Le seuil de 500 € n'influence aucun chiffre affiché.

Situation actuelle :

| Cas | Catégorie aujourd'hui | Effet |
|---|---|---|
| CPAM / Ameli / mutuelle (crédit) | Santé | Réduit Santé : **OK** |
| Avoir commerçant (Zara, Amazon, SNCF) | Catégorie du commerçant | Réduit la bonne catégorie : **OK** |
| Virement sortant vers un proche | « Remboursements » (dépense) | Compté en dépense |
| Lydia / Wero / virement reçu d'un proche | « Autre » | Réduit le total des dépenses, pas la dépense d'origine (et voir P0-1) |
| Remboursement d'un proche mentionnant « resto » | Restaurants | Réduit Restaurants : OK par chance |
| Vente Leboncoin / Vinted | Autre | Réduit les dépenses |
| Remboursement d'impôts DGFIP | Autre | Réduit les dépenses |

Autres problèmes :
- Le nom « Remboursements » est trompeur : il désigne l'argent que **tu envoies**, pas celui que tu reçois.
- La même transaction (« Vir Virement De Germain Buguet », +16 €) est rangée en Remboursements par l'ancien libellé stocké, mais en Autre par les règles actuelles.
- `isSalaryTransaction` / `isAidTransaction` testent encore la chaîne historique `"Virements proches & Remboursements"`.

### Règles proposées (à valider ensemble)

1. **Bac « À classer » neutre** : un crédit non reconnu n'est ni un revenu ni une réduction de dépense tant qu'il n'est pas qualifié. Il reste visible dans Opérations avec un badge.
2. **Rapprochement des remboursements de proches** : un crédit venant d'une personne physique (Lydia, Wero, VIR INST) est proposé en rattachement à une dépense récente (≤ 30 jours, montant ≤ dépense, même personne si un virement sortant existe). Une fois validé, il réduit la catégorie de la dépense d'origine.
3. **Avances à des proches** : renommer « Remboursements » en « Avances & virements à des proches ». Le remboursement entrant de la même personne vient compenser l'avance, ce qui donne un solde net par personne.
4. **Santé** : CPAM/mutuelle continuent de réduire Santé (déjà OK).
5. **Ventes d'occasion** (Leboncoin, Vinted) : catégorie « Revenus annexes », comptée dans les revenus mais jamais comme salaire. À trancher : en revenus, ou en réduction de Shopping ?
6. **Remboursements d'impôts, primes exceptionnelles** : « Revenus exceptionnels », exclus du calcul du salaire de référence.
7. **Salaire** : détection par employeur appris (le premier salaire confirmé crée une règle), au lieu de « tout crédit en Revenus ≥ 500 € » (`types.ts:343`).
8. **Exclusions** : correspondance sur mot entier ou sur la contrepartie, jamais en sous-chaîne. Ajouter un aperçu dans les paramètres : « cette règle exclut N opérations ».

---

## P1 — Investissements — CORRIGÉ le 16/12/2026

> DCA : champ `kind` sur les ordres (« Programmé (DCA) » / « Ponctuel » dans la fenêtre d'ordre). Un ancien ordre de plus de 2 fois l'objectif est ponctuel. La carte affiche les achats ponctuels à part. Moins-value affichée signée avec le libellé « Moins-value ». Identifiants des actualités calculés par hash de l'URL complète. Tests : `app/test/investmentsAndStore.test.ts`.

- **Suivi DCA faux** : tous les achats du mois comptent comme versement DCA (`financialEngine.ts:619-631`). L'achat initial de 7 785 € affiche « 100 % réalisé, 7 785 € / 100 € prévus ». Il faut distinguer apport initial et versements programmés.
- **Moins-value présentée comme plus-value** : la carte « Plus-value latente » affiche « 141 € » avec un triangle orange vers le bas, alors que c'est une perte de 141 € (capital 7 785 € > valorisation 7 644 €). Il faut un signe et un libellé adapté.
- **Clés React en double dans les actualités** : `marketNews.ts:140` construit l'id avec les 16 premiers caractères du base64 de l'URL, qui sont identiques pour toutes les URL commençant par `https://news…`. Erreurs console sur /investments, avec un risque d'articles dupliqués ou masqués.

## P2 — Moteur et pipeline bancaire — CORRIGÉ le 16/12/2026

> Charges fixes : correspondance sur mots entiers et montant proche (±20 %, au moins 5 €), un débit ne solde qu'une charge, synonymes trop larges retirés (« agence », « orange », « free »). Déduplication : les noms de moyens de paiement (Lydia, Wero, PayPal…) ne suffisent plus à fusionner deux crédits, et deux contreparties différentes ne sont jamais fusionnées. Nouvelles catégories « Impôts & taxes », « Frais bancaires », « Retraits » (règles locales, MCC 6010/6011, prompt Gemini). Tests : `app/test/p2EngineRules.test.ts`.
> Taxonomie : `migrateLegacyTaxonomy` (cloudSync) réécrit les anciens libellés en libellé officiel et renseigne toujours `categoryKey`, à chaque chargement / sauvegarde.

- **Charges fixes déjà payées** (`financialEngine.ts:179-210`) : correspondance par mots-clés très larges, sans tenir compte du montant (« agence », « orange », « free », tout token de 3 lettres ou plus). Une charge peut être considérée payée à tort, ce qui rend le reste à vivre trop optimiste.
- **Déduplication des crédits « dérivés »** (`bankDeduplication.ts:521`) : deux crédits de même montant à ±2 jours partageant un mot (« lydia ») sont fusionnés entre deux synchros. Deux remboursements Lydia de 20 € par deux amis différents peuvent n'en faire qu'un.
- **Trous de catégorisation locale** (repartent vers Gemini ou restent en Autre) : Free Fibre, Pret A Manger, Opticien, Prime, frais bancaires, retrait DAB, impôts, URSSAF. Il manque des catégories « Impôts & taxes », « Frais bancaires » et « Retraits ».
- **Ancienne taxonomie toujours stockée** : le champ `type` contient encore « Restos & Fast-Food », « Sorties & Soirées », etc. Une migration unique vers `categoryKey` simplifierait tout.

## P2 — Données personnelles et sécurité

- **[CORRIGÉ] Les tests écrivent dans la vraie base locale** : chemin centralisé dans `lib/localStore.ts` (`KRONA_DATA_DIR`, dossier temporaire sous `node --test`). Les utilisateurs de test ont disparu du store ; restent deux anciennes entrées Google (`google-tristan-bgt`, 45 opérations, et un identifiant numérique vide). Constat d'origine : `test/bankMaintenanceRoutes.test.ts` et `test/enableBanking.test.ts` utilisent `.krona-cloud/users-cloud-store.json`. Le fichier contient 108 utilisateurs, dont 103 de test. Il faut un dossier temporaire pour les tests, sinon un test peut écraser `personal_tristan`.
- **[CORRIGÉ] Données personnelles en dur dans le code** : réglage « Mes noms » dans les paramètres (`ownerNames`, `lib/ownerNames.ts`), utilisé par le moteur, le pipeline bancaire et la sync. Tant qu'il est vide, un virement déjà neutralisé n'est jamais reclassé en dépense. Constat d'origine : « tristan buguet » dans les règles internes (`types.ts`, `categorization.ts`), et des noms d'amis réels dans le prompt Gemini (`bankPipeline.ts:93`), envoyé à Google à chaque catégorisation. À remplacer par des réglages (« mes noms / mes comptes ») et des exemples fictifs.
- **Aucune authentification sur les routes API** : l'identité vient de `?userId=` ou de l'en-tête `x-krona-user-id`, avec `personal_tristan` par défaut. N'importe qui ayant accès au serveur peut lire et modifier les données financières ou déconnecter la banque. Le `state` OAuth Enable Banking est du JSON base64 non signé. Usage strictement personnel : priorité basse, à traiter seulement si l'app est exposée hors de la machine.
- **Neon** : utilisé par le site en ligne (Vercel), qui garde les données d'un appareil à l'autre. En local, `DATABASE_URL` est absent de `.env.local`, donc le serveur de dev lit un fichier séparé (`.krona-cloud/`). Brancher le local sur Neon : reporté (choix du 16/12/2026). Variables Google retirées de `.env.local` le 16/12/2026.

## P3 — Design system et dette

- [CORRIGÉ — couleurs] Tokens ajoutés dans `globals.css` (surface, control, line, subtle, faint, positive, negative, brand-blue…) avec les mêmes valeurs : 689 couleurs en dur remplacées, ~127 teintes rares laissées telles quelles. Bordures conservées volontairement (choix du 16/12/2026). Constat d'origine : environ 130 classes `border*` dans les composants (61 × `border-[#2b2b2d]`), alors que la règle est « sans bordures ». À trier : cartes principales tolérées ou pas ? Beaucoup de couleurs hexadécimales en dur au lieu des tokens.
- Aucun `font-mono` ni emoji : **OK**.
- [CORRIGÉ] `console.log` : 44 → 4 (résumés de synchro uniquement) ; le log de connexion qui affichait un extrait de la clé privée Enable Banking est supprimé. Pas de `any`, pas de TODO.
- **[CORRIGÉ] Gros fichiers découpés**, avec réexports inchangés (aucun import à modifier ailleurs) :
  - `financialEngine.ts` 1 598 → 740 lignes (`lib/engine/` : shared, fixedCharges, deltas, chartSeries, investmentsEngine).
  - `bankPipeline.ts` 1 250 → 728 (`lib/bank/aiCategorization`, `lib/bank/accountReconciliation`).
  - `bankDeduplication.ts` 1 269 → 389 (`lib/bank/` : refreshQuota, merchantLabels, dedupKeys, creditDrift, duplicateCleanup).
  - `categorization.ts` 1 235 → 556 (`lib/categorizer/` : result, peerTransfers, text, bankMappings, learnedRules).
  - `FinanceProvider.tsx` 1 229 → 801 (hooks `components/finance/` : useMarketData, usePortfolioNews, useBankActions).
  - `InvestmentOrderModal.tsx` 1 344 → 793 (orderForm, KronaDropdown, KronaDatePicker).
- **[CORRIGÉ] Interface à vide** : message « Aucune opération ce mois-ci », plus de flèche de tendance sans point de comparaison. Constat d'origine : « Reste à vivre 0 € ▲ 0,0 % » en vert sans aucune donnée. Mieux vaut un état vide explicite.
- **[CORRIGÉ] Git** : anciennes specs supprimées et `CLAUDE.md` suivi (commit `e9bf0c4`).

---

## Ordre de correction proposé

1. ~~P0-1 à P0-4 (moteur et exclusions)~~ : fait.
2. ~~Règles de remboursement~~ : fait.
3. ~~Investissements : DCA, signe de la plus-value, clés des actualités~~ : fait.
4. ~~Isolation des tests, retrait du prompt, nom en dur dans les règles~~ : faits.
4b. ~~Moteur P2 : charges fixes, déduplication Lydia, nouvelles catégories, migration de taxonomie~~ : faits.
5. ~~Authentification, avant tout déploiement~~ : fait (page de connexion, session d'un an).
6. ~~Nettoyage du design system et découpage des gros fichiers~~ : faits.
