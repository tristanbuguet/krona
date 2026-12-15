import { CATEGORIES, CategoryKey } from "@/lib/categories";

export type HomeMonthKey = "avril-2026" | "mars-2026" | "fevrier-2026";

export type AccountFilterKey = "all" | "courant" | "carte";

export type CashflowRangeKey = "6m" | "1y";

export type InvestmentRangeKey = "5j" | "1m" | "1a";

export interface CategoryUtilizationItem {
  id: string;
  label: string;
  percentage: number;
  spent: number;
  limit: number;
  color: string;
  textColor: string;
  trendDelta?: string;
}

export type SubscriptionBrandKey = "spotify" | "apple-one" | "icloud" | "basic-fit";

export type OperationCategoryKey = CategoryKey;

function homeCategory(
  key: CategoryKey,
  values: {
    percentage: number;
    spent: number;
    limit: number;
    trendDelta?: string;
  }
): CategoryUtilizationItem {
  const meta = CATEGORIES[key];
  return {
    id: meta.key,
    label: meta.label,
    color: meta.color,
    textColor: meta.textColor,
    ...values,
  };
}

export interface SubscriptionItem {
  id: string;
  brandKey: SubscriptionBrandKey;
  name: string;
  nextPayment: string;
  amount: number;
  accentColor: string;
}

export interface RecentOperationItem {
  id: string;
  merchant: string;
  category: string;
  categoryKey: OperationCategoryKey;
  date: string;
  amount: number;
  isCredit?: boolean;
  accentColor: string;
}

export interface CashflowPoint {
  month: string;
  fullLabel: string;
  revenus: number;
  depenses: number;
  net: number;
}

export interface InvestmentSeries {
  deltaLabel: string;
  isPositive: boolean;
  points: number[];
  labels: string[];
}

export interface HomeMonthDataset {
  key: HomeMonthKey;
  pillLabel: string;
  monthLabel: string;
  subtitle: string;
  patrimoineNet: {
    value: number;
    delta: string;
    subtitle: string;
    dotMatrix: number[];
    highlightStart: number;
    highlightEnd: number;
  };
  resteAVivre: {
    value: number;
    delta: string;
    deltaContext: string;
    histogram: number[];
    highlightStart: number;
    highlightEnd: number;
  };
  depense: {
    value: number;
    ratioPercent: number;
    subtitle: string;
  };
  tauxEpargne: {
    value: number;
    subtitle: string;
    sparkline: number[];
  };
  cashflowHeadline: {
    net: number;
    revenus: number;
    depenses: number;
  };
  categoriesByAccount: Record<AccountFilterKey, CategoryUtilizationItem[]>;
  abonnements: {
    totalMonthly: number;
    items: SubscriptionItem[];
  };
  dernieresOperations: RecentOperationItem[];
  investissement: {
    totalValue: number;
    ranges: Record<InvestmentRangeKey, InvestmentSeries>;
  };
}

export const HOME_MONTH_OPTIONS: { key: HomeMonthKey; label: string; pill: string }[] = [
  { key: "avril-2026", label: "Avril 2026", pill: "Ce mois-ci" },
  { key: "mars-2026", label: "Mars 2026", pill: "Mars 2026" },
  { key: "fevrier-2026", label: "Février 2026", pill: "Février 2026" },
];

export const ACCOUNT_FILTER_OPTIONS: { key: AccountFilterKey; label: string }[] = [
  { key: "all", label: "Tous les comptes" },
  { key: "courant", label: "Compte courant" },
  { key: "carte", label: "Carte Bourso" },
];

export const CASHFLOW_SERIES: Record<CashflowRangeKey, CashflowPoint[]> = {
  "6m": [
    { month: "Nov.", fullLabel: "Novembre 2025", revenus: 5850, depenses: 3740, net: 2110 },
    { month: "Déc.", fullLabel: "Décembre 2025", revenus: 6200, depenses: 4320, net: 1880 },
    { month: "Jan.", fullLabel: "Janvier 2026", revenus: 6100, depenses: 3890, net: 2210 },
    { month: "Fév.", fullLabel: "Février 2026", revenus: 6150, depenses: 3980, net: 2170 },
    { month: "Mars", fullLabel: "Mars 2026", revenus: 6260, depenses: 3880, net: 2380 },
    { month: "Avr.", fullLabel: "Avril 2026", revenus: 6450, depenses: 3920, net: 2530 },
  ],
  "1y": [
    { month: "Mai", fullLabel: "Mai 2025", revenus: 5500, depenses: 3680, net: 1820 },
    { month: "Juin", fullLabel: "Juin 2025", revenus: 5650, depenses: 3820, net: 1830 },
    { month: "Juil.", fullLabel: "Juillet 2025", revenus: 5600, depenses: 4120, net: 1480 },
    { month: "Août", fullLabel: "Août 2025", revenus: 5580, depenses: 4050, net: 1530 },
    { month: "Sept.", fullLabel: "Septembre 2025", revenus: 5800, depenses: 3690, net: 2110 },
    { month: "Oct.", fullLabel: "Octobre 2025", revenus: 5820, depenses: 3760, net: 2060 },
    { month: "Nov.", fullLabel: "Novembre 2025", revenus: 5850, depenses: 3740, net: 2110 },
    { month: "Déc.", fullLabel: "Décembre 2025", revenus: 6200, depenses: 4320, net: 1880 },
    { month: "Jan.", fullLabel: "Janvier 2026", revenus: 6100, depenses: 3890, net: 2210 },
    { month: "Fév.", fullLabel: "Février 2026", revenus: 6150, depenses: 3980, net: 2170 },
    { month: "Mars", fullLabel: "Mars 2026", revenus: 6260, depenses: 3880, net: 2380 },
    { month: "Avr.", fullLabel: "Avril 2026", revenus: 6450, depenses: 3920, net: 2530 },
  ],
};

export const HOME_MOCK_DATA: Record<HomeMonthKey, HomeMonthDataset> = {
  "avril-2026": {
    key: "avril-2026",
    pillLabel: "Ce mois-ci",
    monthLabel: "Avril 2026",
    subtitle: "Avril 2026 : patrimoine, cashflow, dépenses et épargne",
    patrimoineNet: {
      value: 48920,
      delta: "+4,8 %",
      subtitle: "Liquidités + investissements",
      dotMatrix: [
        2, 3, 2, 4, 3, 2, 2, 3, 2, 2, 3, 2, 2, 2, 1, 2, 3, 4, 5, 4, 3, 3, 2, 4, 3, 1, 4, 4, 2, 2,
        4, 2, 1, 2, 4, 3,
      ],
      highlightStart: 15,
      highlightEnd: 23,
    },
    resteAVivre: {
      value: 2530,
      delta: "+6,4 %",
      deltaContext: "sur un mois",
      histogram: [
        10, 11, 10, 10, 10, 11, 10, 11, 10, 11, 10, 10, 11, 10, 10, 11, 11, 10, 12, 14, 21, 17, 27,
        20, 30, 28, 42, 34, 28, 18, 12, 22, 21, 33, 27, 11,
      ],
      highlightStart: 17,
      highlightEnd: 34,
    },
    depense: {
      value: 3920,
      ratioPercent: 61,
      subtitle: "des revenus dépensés",
    },
    tauxEpargne: {
      value: 39.2,
      subtitle: "des revenus épargnés",
      sparkline: [28.4, 30.1, 29.8, 32.0, 31.4, 34.6, 34.1, 36.5, 35.8, 39.2],
    },
    cashflowHeadline: {
      net: 2530,
      revenus: 6450,
      depenses: 3920,
    },
    categoriesByAccount: {
      all: [
        homeCategory("logement", { percentage: 78, spent: 1170, limit: 1500 }),
        homeCategory("courses", { percentage: 65, spent: 585, limit: 900 }),
        homeCategory("transports", {
          percentage: 87,
          spent: 348,
          limit: 400,
          trendDelta: "12 %",
        }),
        homeCategory("shopping", { percentage: 34, spent: 272, limit: 800 }),
      ],
      courant: [
        homeCategory("logement", { percentage: 82, spent: 984, limit: 1200 }),
        homeCategory("courses", { percentage: 42, spent: 210, limit: 500 }),
        homeCategory("transports", {
          percentage: 74,
          spent: 185,
          limit: 250,
          trendDelta: "8 %",
        }),
        homeCategory("shopping", { percentage: 25, spent: 125, limit: 500 }),
      ],
      carte: [
        homeCategory("logement", { percentage: 62, spent: 186, limit: 300 }),
        homeCategory("courses", { percentage: 94, spent: 375, limit: 400 }),
        homeCategory("transports", {
          percentage: 91,
          spent: 163,
          limit: 180,
          trendDelta: "15 %",
        }),
        homeCategory("shopping", { percentage: 49, spent: 147, limit: 300 }),
      ],
    },
    abonnements: {
      totalMonthly: 58.92,
      items: [
        {
          id: "sub-1",
          brandKey: "spotify",
          name: "Spotify",
          nextPayment: "Prochain paiement : 2 mai",
          amount: 10.99,
          accentColor: "#1DB954",
        },
        {
          id: "sub-2",
          brandKey: "apple-one",
          name: "Apple One",
          nextPayment: "Prochain paiement : 5 mai",
          amount: 19.95,
          accentColor: "#f5f5f5",
        },
        {
          id: "sub-3",
          brandKey: "icloud",
          name: "iCloud+",
          nextPayment: "Prochain paiement : 12 mai",
          amount: 2.99,
          accentColor: "#38bdf8",
        },
        {
          id: "sub-4",
          brandKey: "basic-fit",
          name: "Basic-Fit",
          nextPayment: "Prochain paiement : 18 mai",
          amount: 24.99,
          accentColor: "#ff6908",
        },
      ],
    },
    dernieresOperations: [
      {
        id: "op-1",
        merchant: "Carrefour Market",
        category: `${CATEGORIES.courses.label} · Aujourd'hui`,
        categoryKey: "courses",
        date: "14 avr.",
        amount: -118.4,
        accentColor: CATEGORIES.courses.color,
      },
      {
        id: "op-2",
        merchant: "SNCF Connect",
        category: `${CATEGORIES.transports.label} · Hier`,
        categoryKey: "transports",
        date: "13 avr.",
        amount: -64.0,
        accentColor: CATEGORIES.transports.color,
      },
      {
        id: "op-3",
        merchant: "Virement Salaire",
        category: `${CATEGORIES.revenus.label} · 10 avr.`,
        categoryKey: "revenus",
        date: "10 avr.",
        amount: 3850.0,
        isCredit: true,
        accentColor: CATEGORIES.revenus.color,
      },
      {
        id: "op-4",
        merchant: "Amazon",
        category: `${CATEGORIES.shopping.label} · 8 avr.`,
        categoryKey: "shopping",
        date: "8 avr.",
        amount: -89.9,
        accentColor: CATEGORIES.shopping.color,
      },
    ],
    investissement: {
      totalValue: 24340,
      ranges: {
        "5j": {
          deltaLabel: "+1,4 % sur 5 jours",
          isPositive: true,
          points: [24004, 24060, 24115, 24090, 24210, 24340],
          labels: ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."],
        },
        "1m": {
          deltaLabel: "+3,8 % sur 1 mois",
          isPositive: true,
          points: [23449, 23610, 23540, 23890, 24120, 24340],
          labels: ["15 mars", "22 mars", "29 mars", "5 avr.", "10 avr.", "14 avr."],
        },
        "1a": {
          deltaLabel: "+14,2 % sur 1 an",
          isPositive: true,
          points: [21310, 21780, 22120, 22650, 23310, 24340],
          labels: ["Nov.", "Déc.", "Jan.", "Fév.", "Mars", "Avr."],
        },
      },
    },
  },
  "mars-2026": {
    key: "mars-2026",
    pillLabel: "Mars 2026",
    monthLabel: "Mars 2026",
    subtitle: "Mars 2026 : patrimoine, cashflow, dépenses et épargne",
    patrimoineNet: {
      value: 46680,
      delta: "+3,2 %",
      subtitle: "Liquidités + investissements",
      dotMatrix: [
        2, 2, 3, 3, 2, 2, 3, 2, 2, 2, 3, 2, 2, 3, 2, 3, 3, 4, 4, 3, 2, 3, 3, 3, 2, 2, 3, 4, 3, 2,
        3, 2, 2, 3, 3, 2,
      ],
      highlightStart: 16,
      highlightEnd: 24,
    },
    resteAVivre: {
      value: 2380,
      delta: "+9,7 %",
      deltaContext: "sur un mois",
      histogram: [
        10, 10, 11, 10, 11, 10, 10, 11, 11, 10, 10, 11, 10, 10, 11, 10, 11, 14, 18, 22, 19, 25, 29,
        24, 31, 26, 36, 30, 24, 19, 15, 21, 23, 28, 22, 12,
      ],
      highlightStart: 17,
      highlightEnd: 34,
    },
    depense: {
      value: 3880,
      ratioPercent: 62,
      subtitle: "des revenus dépensés",
    },
    tauxEpargne: {
      value: 38.0,
      subtitle: "des revenus épargnés",
      sparkline: [27.0, 28.4, 30.1, 29.8, 32.0, 31.4, 34.6, 34.1, 36.5, 38.0],
    },
    cashflowHeadline: {
      net: 2380,
      revenus: 6260,
      depenses: 3880,
    },
    categoriesByAccount: {
      all: [
        homeCategory("logement", { percentage: 75, spent: 1125, limit: 1500 }),
        homeCategory("courses", { percentage: 68, spent: 612, limit: 900 }),
        homeCategory("transports", {
          percentage: 79,
          spent: 316,
          limit: 400,
          trendDelta: "6 %",
        }),
        homeCategory("shopping", { percentage: 41, spent: 328, limit: 800 }),
      ],
      courant: [
        homeCategory("logement", { percentage: 80, spent: 960, limit: 1200 }),
        homeCategory("courses", { percentage: 46, spent: 230, limit: 500 }),
        homeCategory("transports", { percentage: 68, spent: 170, limit: 250 }),
        homeCategory("shopping", { percentage: 30, spent: 150, limit: 500 }),
      ],
      carte: [
        homeCategory("logement", { percentage: 55, spent: 165, limit: 300 }),
        homeCategory("courses", { percentage: 95, spent: 382, limit: 400 }),
        homeCategory("transports", { percentage: 81, spent: 146, limit: 180 }),
        homeCategory("shopping", { percentage: 59, spent: 178, limit: 300 }),
      ],
    },
    abonnements: {
      totalMonthly: 58.92,
      items: [
        {
          id: "sub-1",
          brandKey: "spotify",
          name: "Spotify",
          nextPayment: "Prélevé le 2 mars",
          amount: 10.99,
          accentColor: "#1DB954",
        },
        {
          id: "sub-2",
          brandKey: "apple-one",
          name: "Apple One",
          nextPayment: "Prélevé le 5 mars",
          amount: 19.95,
          accentColor: "#f5f5f5",
        },
        {
          id: "sub-3",
          brandKey: "icloud",
          name: "iCloud+",
          nextPayment: "Prélevé le 12 mars",
          amount: 2.99,
          accentColor: "#38bdf8",
        },
        {
          id: "sub-4",
          brandKey: "basic-fit",
          name: "Basic-Fit",
          nextPayment: "Prélevé le 18 mars",
          amount: 24.99,
          accentColor: "#ff6908",
        },
      ],
    },
    dernieresOperations: [
      {
        id: "op-m1",
        merchant: "Monoprix",
        category: `${CATEGORIES.courses.label} · 30 mars`,
        categoryKey: "courses",
        date: "30 mars",
        amount: -94.2,
        accentColor: CATEGORIES.courses.color,
      },
      {
        id: "op-m2",
        merchant: "Navigo Liberté+",
        category: `${CATEGORIES.transports.label} · 27 mars`,
        categoryKey: "transports",
        date: "27 mars",
        amount: -86.4,
        accentColor: CATEGORIES.transports.color,
      },
      {
        id: "op-m3",
        merchant: "Virement Salaire",
        category: `${CATEGORIES.revenus.label} · 25 mars`,
        categoryKey: "revenus",
        date: "25 mars",
        amount: 3850.0,
        isCredit: true,
        accentColor: CATEGORIES.revenus.color,
      },
      {
        id: "op-m4",
        merchant: "Fnac",
        category: `${CATEGORIES.shopping.label} · 21 mars`,
        categoryKey: "shopping",
        date: "21 mars",
        amount: -129.0,
        accentColor: CATEGORIES.shopping.color,
      },
    ],
    investissement: {
      totalValue: 23450,
      ranges: {
        "5j": {
          deltaLabel: "+0,9 % sur 5 jours",
          isPositive: true,
          points: [23240, 23280, 23250, 23330, 23390, 23450],
          labels: ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."],
        },
        "1m": {
          deltaLabel: "+2,6 % sur 1 mois",
          isPositive: true,
          points: [22855, 22990, 23110, 23060, 23290, 23450],
          labels: ["1 mars", "7 mars", "13 mars", "19 mars", "25 mars", "31 mars"],
        },
        "1a": {
          deltaLabel: "+11,8 % sur 1 an",
          isPositive: true,
          points: [20970, 21450, 21840, 22290, 22890, 23450],
          labels: ["Oct.", "Nov.", "Déc.", "Jan.", "Fév.", "Mars"],
        },
      },
    },
  },
  "fevrier-2026": {
    key: "fevrier-2026",
    pillLabel: "Février 2026",
    monthLabel: "Février 2026",
    subtitle: "Février 2026 : patrimoine, cashflow, dépenses et épargne",
    patrimoineNet: {
      value: 45230,
      delta: "+2,5 %",
      subtitle: "Liquidités + investissements",
      dotMatrix: [
        1, 2, 2, 3, 2, 2, 2, 3, 2, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 3, 2, 2, 3, 3, 2, 1, 3, 3, 2, 2,
        3, 2, 2, 2, 3, 2,
      ],
      highlightStart: 14,
      highlightEnd: 22,
    },
    resteAVivre: {
      value: 2170,
      delta: "-1,8 %",
      deltaContext: "sur un mois",
      histogram: [
        10, 10, 10, 11, 10, 10, 11, 10, 10, 11, 10, 10, 10, 11, 10, 11, 10, 12, 16, 19, 18, 22, 24,
        20, 28, 23, 31, 27, 21, 17, 14, 19, 20, 25, 21, 11,
      ],
      highlightStart: 17,
      highlightEnd: 34,
    },
    depense: {
      value: 3980,
      ratioPercent: 65,
      subtitle: "des revenus dépensés",
    },
    tauxEpargne: {
      value: 35.3,
      subtitle: "des revenus épargnés",
      sparkline: [26.2, 27.0, 28.4, 30.1, 29.8, 32.0, 31.4, 34.6, 34.1, 35.3],
    },
    cashflowHeadline: {
      net: 2170,
      revenus: 6150,
      depenses: 3980,
    },
    categoriesByAccount: {
      all: [
        homeCategory("logement", { percentage: 74, spent: 1110, limit: 1500 }),
        homeCategory("courses", { percentage: 62, spent: 558, limit: 900 }),
        homeCategory("transports", {
          percentage: 72,
          spent: 288,
          limit: 400,
          trendDelta: "4 %",
        }),
        homeCategory("shopping", { percentage: 52, spent: 416, limit: 800 }),
      ],
      courant: [
        homeCategory("logement", { percentage: 78, spent: 936, limit: 1200 }),
        homeCategory("courses", { percentage: 44, spent: 220, limit: 500 }),
        homeCategory("transports", { percentage: 64, spent: 160, limit: 250 }),
        homeCategory("shopping", { percentage: 38, spent: 190, limit: 500 }),
      ],
      carte: [
        homeCategory("logement", { percentage: 58, spent: 174, limit: 300 }),
        homeCategory("courses", { percentage: 84, spent: 338, limit: 400 }),
        homeCategory("transports", { percentage: 71, spent: 128, limit: 180 }),
        homeCategory("shopping", { percentage: 75, spent: 226, limit: 300 }),
      ],
    },
    abonnements: {
      totalMonthly: 58.92,
      items: [
        {
          id: "sub-1",
          brandKey: "spotify",
          name: "Spotify",
          nextPayment: "Prélevé le 2 fév.",
          amount: 10.99,
          accentColor: "#1DB954",
        },
        {
          id: "sub-2",
          brandKey: "apple-one",
          name: "Apple One",
          nextPayment: "Prélevé le 5 fév.",
          amount: 19.95,
          accentColor: "#f5f5f5",
        },
        {
          id: "sub-3",
          brandKey: "icloud",
          name: "iCloud+",
          nextPayment: "Prélevé le 12 fév.",
          amount: 2.99,
          accentColor: "#38bdf8",
        },
        {
          id: "sub-4",
          brandKey: "basic-fit",
          name: "Basic-Fit",
          nextPayment: "Prélevé le 18 fév.",
          amount: 24.99,
          accentColor: "#ff6908",
        },
      ],
    },
    dernieresOperations: [
      {
        id: "op-f1",
        merchant: "Carrefour",
        category: `${CATEGORIES.courses.label} · 27 fév.`,
        categoryKey: "courses",
        date: "27 fév.",
        amount: -108.5,
        accentColor: CATEGORIES.courses.color,
      },
      {
        id: "op-f2",
        merchant: "Uber",
        category: `${CATEGORIES.transports.label} · 24 fév.`,
        categoryKey: "transports",
        date: "24 fév.",
        amount: -42.0,
        accentColor: CATEGORIES.transports.color,
      },
      {
        id: "op-f3",
        merchant: "Virement Salaire",
        category: `${CATEGORIES.revenus.label} · 22 fév.`,
        categoryKey: "revenus",
        date: "22 fév.",
        amount: 3850.0,
        isCredit: true,
        accentColor: CATEGORIES.revenus.color,
      },
      {
        id: "op-f4",
        merchant: "Apple Store",
        category: `${CATEGORIES.shopping.label} · 18 fév.`,
        categoryKey: "shopping",
        date: "18 fév.",
        amount: -199.0,
        accentColor: CATEGORIES.shopping.color,
      },
    ],
    investissement: {
      totalValue: 22850,
      ranges: {
        "5j": {
          deltaLabel: "+0,6 % sur 5 jours",
          isPositive: true,
          points: [22710, 22745, 22730, 22790, 22815, 22850],
          labels: ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."],
        },
        "1m": {
          deltaLabel: "+1,9 % sur 1 mois",
          isPositive: true,
          points: [22420, 22510, 22480, 22630, 22740, 22850],
          labels: ["1 fév.", "6 fév.", "12 fév.", "18 fév.", "23 fév.", "28 fév."],
        },
        "1a": {
          deltaLabel: "+10,4 % sur 1 an",
          isPositive: true,
          points: [20690, 21120, 21490, 21910, 22380, 22850],
          labels: ["Sept.", "Oct.", "Nov.", "Déc.", "Jan.", "Fév."],
        },
      },
    },
  },
};

export function formatEuro(value: number, options?: { decimals?: number; signed?: boolean }): string {
  const decimals = options?.decimals ?? 0;
  const absFormatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));

  if (options?.signed) {
    const sign = value >= 0 ? "+" : "-";
    return `${sign}${absFormatted} €`;
  }
  return `${value < 0 ? "-" : ""}${absFormatted} €`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)} %`;
}
