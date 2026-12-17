# Audit UX & design — 16 décembre 2026

Méthode : visite de https://krona-mu.vercel.app avec les vraies données (viewport 1440 × 900), clic sur chaque élément interactif, lecture du code des cartes concernées et mesure des skeletons dans le navigateur.

Chaque point a un niveau de priorité : **Bug** (chiffre faux ou trompeur), **DS** (cohérence du design system), **UX** (interaction), **Carte** (contenu à revoir).

---

## 1. Chiffres trompeurs — CORRIGÉ le 17/12/2026

> Échelle partagée `lib/chartScale.ts` (3 à 5 graduations, axe négatif si besoin) pour le Cashflow et l'Évolution du portefeuille. Montants négatifs signés. Dépenses, dépense par jour, catégories et rang des commerçants comparés à date (`cutMonthToDay`). Libellé « vs mois précédent » sur le cashflow d'Opérations. Badge du patrimoine net retiré en attendant un historique réel des soldes. Taux d'épargne « à date ». Portefeuille de moins d'un an : même pourcentage (plus/moins-value sur capital) partout, avec « depuis l'ouverture ». Tests : `app/test/chartScale.test.ts`.

| # | Où | Constat | Correction proposée |
|---|---|---|---|
| B1 | Home, Graphique Cashflow | L'axe monte à **3 k€** alors que le plus haut mois fait 1 652 €. L'algo (`CashflowCard.tsx:47-75`) impose 3 intervalles et saute de 500 à 1 000 € de pas, donc max = 3 000 €. | Nombre de graduations variable (3 à 5) et pas « jolis » 100/200/250/500, en gardant la plus petite marge. 1 652 € donnerait 0 / 500 / 1 000 / 1 500 / 2 000 €. Libellés homogènes (aujourd'hui « 1 000 € » puis « 2 k€ »). |
| B2 | Home, Graphique Cashflow | La ligne **Solde net est écrasée à 0 pour les mois négatifs** (`getY` fait `Math.max(0, val)`). Août −433 €, sept. −785 €, oct. −99 €, nov. −104 € apparaissent tous à 0. Seul décembre ressort, et il est incomplet. | Axe avec une partie négative quand un mois est négatif, et barre ou point du solde sous zéro. Le mois en cours est hachuré ou marqué « en cours ». |
| B3 | Home et Opérations, en-têtes | Les montants négatifs sont affichés **sans signe** : « ▼ 433 € » au survol d'août, avec seulement un triangle orange. | Toujours afficher « −433 € ». Le triangle reste en appoint. |
| B4 | Opérations, KPI et Détail par catégorie | Les variations comparent **le mois en cours (16 j) au mois précédent complet** (`financialEngine.ts:318`). « Dépenses nettes ▼ 57 % » et « Shopping ▼ 62 % » sont mécaniques, pas réelles. | Comparer à date : du 1er au 16 décembre contre du 1er au 16 novembre. |
| B5 | Opérations, Cashflow net | « ▲ 1 051 € d'épargne nette ce mois » alors que la carte affiche 946 €. Les 1 051 € sont l'écart avec novembre (946 − (−104)). | Libellé « vs novembre » ou afficher l'épargne réelle. |
| B6 | Home, Patrimoine net | Le badge « ▲ 946 € » est le cashflow du mois. Le patrimoine précédent est déduit (`solde − cashflow` = −490 €, donc impossible). Les liquidités se limitent au compte courant (85,34 €) : livrets et épargne absents. | Garder un historique des soldes à chaque synchro et comparer de vrais soldes. Sinon retirer le badge. Voir aussi F3 (comptes manuels). |
| B7 | Home, Taux d'épargne | 57,3 % au 16 du mois : le salaire est arrivé, la moitié des dépenses non. | Libellé « à date », ou projection fin de mois (voir F1). |
| B8 | Investissements | Même indicateur, deux valeurs : « Patrimoine investi ▼ 12,9 % » et « Moins-value ▼ 12,8 % » (le vrai calcul donne −12,7 %). Sur la Home : « ▼ 12,9 % sur 1 an » pour un portefeuille de 3 mois. | Une seule fonction de calcul. Libellé « depuis l'ouverture » quand l'historique fait moins d'un an. |
| B9 | Investissements, Évolution | Axe à 600 € pour 370 €, même problème que B1. | Même fonction d'échelle partagée (`lib/chartScale.ts`) pour tous les graphiques. |

---

## 2. Banque : la limite de 4 actualisations — points 1 et 2 CORRIGÉS le 17/12/2026

> Hook `useBankRefreshQuota` : quota recalculé à l'heure courante depuis les horodatages, réveil automatique quand un créneau se libère (navbar, popover, paramètres). Libellés « sur 24 h » et « Prochaine actualisation à HHhMM ». Point 3 (en-têtes PSU) : reste à tester.

**Le compte est juste à l'instant T.** Quatre synchros sur les dernières 24 h glissantes (heure de Paris) : 15/12 à 00h47, 16/12 à 02h17, 13h00 et 16h03. La prochaine se libère le **17/12 à 00h47**.

Trois problèmes :

1. **Libellé faux** : « Limite quotidienne » et « restante aujourd'hui », alors que la fenêtre est glissante sur 24 h et ne se remet pas à zéro à minuit. Afficher plutôt « Prochaine actualisation à 00h47 » (`resetAt` est déjà calculé).
2. **Compteur figé (bug probable)** : le nombre restant affiché et le bouton désactivé viennent de `refreshQuota.remaining`, copie enregistrée à la dernière synchro (`FinanceProvider.tsx:275`, `BankMenuPopover.tsx:183`). Il n'est pas recalculé avec l'heure courante. Après 00h47, le bouton peut rester grisé jusqu'à ce qu'autre chose recalcule. Correction : `resolveBankRefreshQuota(timestamps, Date.now())` côté client, et un minuteur jusqu'à `resetAt`.
3. **La limite pourrait ne pas s'appliquer** : la règle DSP2 des 4 accès par 24 h vise les accès **sans l'utilisateur**. Quand l'utilisateur déclenche la synchro, les en-têtes `Psu-Ip-Address` / `Psu-User-Agent` signalent sa présence, et beaucoup de banques n'appliquent alors pas la limite. Krona n'envoie aucun de ces en-têtes (`enableBanking.ts`), donc chaque synchro compte comme un accès en arrière-plan. À tester avec BoursoBank avant de lever le garde-fou local. Le comportement varie selon les banques.

À noter : une synchro appelle, pour chacun des 2 comptes, les transactions et le solde, avec jusqu'à 3 essais sur 429 / 5xx. La carte Visa a toujours un solde de 0 €.

---

## 3. Cohérence du design system — D1, D2, D3, D5, D6 CORRIGÉS le 17/12/2026

> SegmentedControl : un seul rendu (piste `white/4.5 %`, sans bordure), prop `variant` supprimée. `ui/Slider` (piste fine, remplissage blanc, pouce 14 px). `ui/Dropdown` partagé (déclencheur « pill » ou « field », menu en position fixe, Échap, clic extérieur) : comptes (Home), type et catégorie (Opérations), enveloppes (Positions), fenêtre d'ordre via `KronaDropdown`. DataRow : survol seulement si cliquable ; barres de catégories sans curseur main. Sous-titre banque raccourci.
> Restent : sélecteur de période de la navbar (menu groupé par mois, à migrer), D4 (échelle de rayons et de tailles), D7.

| # | Constat | Correction |
|---|---|---|
| D1 | **Segmented controls : 3 rendus.** Sur les cartes : variante `default`, fond `#1b1b1e` **avec bordure**. Dans les paramètres et la fenêtre d'ordre : variante `inset`, fond `bg-surface`, plus foncé que le bloc qui le contient, donc contraste inversé. Onglets des paramètres : `default` pleine largeur. C'est l'écart que tu as remarqué. CLAUDE.md demande aussi un SegmentedControl sans bordure. | Une seule apparence : fond `control`, sans bordure, actif `#2e2e34`. Une seule prop `size` (sm / md) pour les onglets. |
| D2 | Seul vrai slider de l'app : `<input type="range">` natif avec `accent-foreground` (paramètres > seuil d'alerte). Pouce blanc du navigateur, piste sans remplissage. | Composant `ui/Slider` : piste `control`, partie remplie en `foreground`, pouce 14 px, focus visible. |
| D3 | **5 menus déroulants différents** : période (TopNavbar), « Tous les comptes » (TopCategoriesCard), « Tout » et « Toutes catégories » (OperationsListCard), « Tous » (PositionsCard), `KronaDropdown` (utilisé seulement dans la fenêtre d'ordre). | Généraliser `KronaDropdown` (déjà en `role="listbox"`). |
| D4 | 13 rayons différents (1 à 18 px) et 19 tailles de texte. | Échelle : rayons 18 (carte) / 12 (sous-bloc) / 8 (contrôle) / 5 (élément interne). Texte 11 / 12 / 13 / 14 / 15 / 17, display 36 / 40. |
| D5 | `DataRow` affiche le survol même sans `onClick` (`DataRow.tsx:57`) : la ligne semble cliquable alors qu'il ne se passe rien. Même chose pour les barres de catégories de la Home (`cursor-pointer` sans action). | Survol seulement si `onClick` ou `href`. Sinon, donner une vraie action (voir §5). |
| D6 | Paramètres > Banque : « Connecté · Dernière synchro à 1… » coupé. | Deux lignes, ou date courte. |
| D7 | Les montants des sous-cartes « Détail par catégorie » utilisent la police serif display. Ailleurs, les montants secondaires sont en sans-serif. | Serif réservée aux chiffres principaux des cartes. |

---

## 4. Skeletons de chargement — CORRIGÉ le 17/12/2026

> Briques partagées `components/ui/Skeleton.tsx` (KPI, barres, courbe, tuiles, liste, anneau) avec les hauteurs des vraies cartes (`CARD_MIN_H` : 222 / 455 / 348 px, commerçants 273, catégories 365). Les skeletons esquissent le contenu (barres, lignes, anneau). Fondu de 200 ms à l'arrivée des données sur les 3 pages.

Les skeletons sont recopiés à la main dans chaque dashboard et ne suivent plus les vraies cartes. Mesures en 1440 px :

| Page | Bloc | Skeleton | Réel | Écart |
|---|---|---|---|---|
| Home | Cashflow + Catégories | 360 px | 455 px | −95 |
| Home | Rangée du bas | 270 px | 348 px | −78 |
| Opérations | Top commerçants | 238 px | 273 px | −35 |
| Opérations | Détail par catégorie | 342 px | 365 px | −23 |
| Investissements | Évolution + Positions | 360 px | 455 px | −95 |
| Investissements | Rangée du bas | 346 px | 348 px | ok |

La page saute d'environ 170 px quand les données arrivent, et le contenu interne (graphique, lignes, donut) n'est pas esquissé.

Correction : un `CardShell` partagé, avec la hauteur minimale de chaque carte, utilisé à la fois par la carte et par son skeleton. Le skeleton reprend la forme du contenu (barres pour le cashflow, 4 lignes pour les listes, anneau pour la répartition). Fondu de 200 ms au remplacement.

---

## 5. Comportement au clic — CORRIGÉ le 17/12/2026

> `lib/operationsLink.ts` (`buildOperationsHref`, `parseOperationsParams`) : `/operations` lit `?category=`, `?merchant=`, `?op=` et `?filter=depenses|revenus|a-classer`, applique les filtres puis nettoie l'URL. `?op=` bascule la période si besoin, défile jusqu'à la ligne et ouvre l'édition. Nouveau filtre « À classer » dans la liste. Home : dernières opérations, colonnes de Principales catégories, segments du KPI Dépense, abonnements et flèche Dépense branchés ; carte Investissement cliquable en entier. Clic sur un mois du Cashflow = période globale. Investissements : fenêtre de détail d'une position (PRU, quantité, cours, plus-value, ordres) avec « Renforcer » et « Gérer les ordres ». `DataRow` accepte `href`. Tests : `app/test/operationsLink.test.ts`.
> Limite : `?merchant=` filtre le mois affiché, pas tout l'historique des prélèvements.

Base commune : `/operations` doit accepter des paramètres d'URL (`?category=`, `?merchant=`, `?op=`, `?filter=a-classer`). Aujourd'hui il n'en lit aucun, donc aucun lien précis n'est possible.

| Élément | Aujourd'hui | Proposé |
|---|---|---|
| Home > Dernières opérations (ligne) | Survol, rien au clic | `/operations?op=<id>` : défile jusqu'à l'opération et ouvre la fenêtre d'édition. |
| Home > Principales catégories (barre) | Curseur main, rien au clic | `/operations?category=<clé>` |
| Home > Abonnements (ligne) | Rien | `/operations?merchant=<nom>` : historique des prélèvements. |
| Home > KPI Dépense (flèche) | `/operations` sans filtre | `/operations?filter=depenses` |
| Home > Investissement (carte) | Seule la flèche est cliquable | Carte entière vers `/investments`. |
| Investissements > Position | Non testé | Fenêtre de détail : PRU, quantité, ordres de la position. |
| Graphique Cashflow (mois) | Survol seulement | Clic = bascule la période globale sur ce mois. |

---

## 6. Cartes à remettre en question — CORRIGÉ le 17/12/2026

> Home : KPI Dépense en jauge « dépensé / plafond » avec repère du rythme normal (`lib/spendingPace.ts`) et animation au survol ; Taux d'épargne remplacé par **Fin de mois** (solde projeté, `lib/endOfMonthProjection.ts`, trajectoire réelle puis projetée). Opérations : Détail par catégorie en liste (barre de part, variation à date, plus d'anneau ni de serif) ; nouvelle carte **Rythme de dépenses** (cumul du mois contre le mois précédent, ligne du plafond). Investissements : **Allocation cible** à la place de l'anneau (cibles par position dans les paramètres `allocationTargets`, répartition du prochain versement DCA, `lib/allocationTargets.ts`) ; grille des positions adaptée à tout nombre (2 colonnes, la plus grosse en pleine largeur si nombre impair, défilement au-delà de 6) ; actualités vraiment alternées entre actifs (`interleaveNewsByAsset`). Tests : `app/test/cardsSection6.test.ts`.
> Limites : la projection repose sur le solde reconstitué des comptes (livrets absents, voir F3) ; les recherches d'actualités pour les ETF World / émergents ramènent parfois des pages de cotation.

### Home

- **KPI Dépense** : la barre par catégorie répète pour la 3e fois la répartition (avec Principales catégories et Détail par catégorie). → La remplacer par un **suivi du plafond** : dépensé / plafond (60 % des revenus ≈ 991 €), avec un repère « rythme normal » (jour 16/31 = 52 %). Le plafond est configuré dans les paramètres mais n'apparaît nulle part.
- **Taux d'épargne** : peu utile au jour le jour en milieu de mois. → Le remplacer par **Projection fin de mois** (F1), ou n'afficher que des mois clos.
- **Investissement** (bas) : correct comme raccourci, à rendre cliquable en entier.

### Opérations

- **Détail par catégorie** (les petites cartes) : 6 sous-cartes avec icône, pourcentage, mini-anneau, montant serif et variation, soit 5 informations par tuile. Le pourcentage et l'anneau disent la même chose, et la grille de sous-cartes ne ressemble à rien d'autre dans l'app. → **Passer en liste `DataRow`** comme Top commerçants : icône, nom, nombre d'opérations, montant, fine barre de part sous le nom, variation à date. Le clic filtre (déjà en place). Toutes les catégories sont visibles, pas seulement 6.
- **Carte à ajouter : Rythme de dépenses.** Courbe cumulée du mois en cours contre le mois dernier à la même date, avec la ligne du plafond. Elle répond en 3 secondes à « est-ce que je dépense plus vite que d'habitude ? ». C'est la carte qui manque le plus pour un usage quotidien.
- Autre option : **À classer** (F2) en haut de la colonne si des opérations attendent.

### Investissements

- **Répartition (donut)** : 2 parts pour 3 positions. Le total de 370 € apparaît 4 fois sur la page, et l'information est déjà dans « Mes positions » (46 / 28 / 26 %). → La remplacer par **Allocation cible** : tu fixes ta cible (ex. World 60 / EM 20 / Or 20). Barres horizontales réel contre cible, puis une ligne « Prochain versement de 100 € : 70 € sur WPEA, 30 € sur PAEEM » pour rééquilibrer par le DCA, sans vendre. Elle pourrait fusionner avec Suivi DCA.
- **Mes positions** : 3 cartes dans une grille de 2 laissent un trou. → Liste, ou grille de 3.
- **Actualités** : 4 articles sur l'or (la position la plus grosse). → Alterner entre les positions, une actu par ligne au maximum.

---

## 7. Fonctionnalités possibles (usage perso)

- **F1 — Projection fin de mois** : solde du compte + revenus attendus − charges fixes restantes − dépense moyenne par jour × jours restants. Donne « au 31 : ~X € sur le compte ».
- **F2 — Boîte « À classer »** : nombre d'opérations en « Autre » (7 aujourd'hui) et de suggestions de rattachement « Proches ». Elle les traite une par une au clavier.
- **F3 — Comptes manuels** : Livret A, épargne, avec un solde saisi à la main. Le patrimoine net ne compte aujourd'hui que le compte courant à 85 €.
- **F4 — Récap mensuel** : le 1er du mois, une vue du mois écoulé (cashflow, top 3 des hausses, abonnements apparus).
- **F5 — Alertes abonnements** : nouveau prélèvement récurrent détecté, ou hausse de prix d'un abonnement connu.

---

## Ordre proposé

1. **Chiffres** : B1-B9 avec une échelle partagée, le signe des négatifs et les comparaisons à date.
2. **Banque** : compteur recalculé, libellé « prochaine actualisation à… », puis test des en-têtes PSU.
3. **Design system** : SegmentedControl unique, Slider, Dropdown unique, DataRow sans faux survol.
4. **Skeletons** : `CardShell` partagé.
5. **Clics** : paramètres d'URL sur `/operations`, puis branchement de la Home.
6. **Cartes** : Détail par catégorie en liste, Rythme de dépenses, Allocation cible, KPI Dépense en plafond.
7. **Fonctionnalités** : F1 et F2 d'abord.
