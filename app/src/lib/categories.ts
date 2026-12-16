import {
  ArrowDownLeft,
  ArrowLeftRight,
  HeartPulse,
  Home,
  type LucideIcon,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Ticket,
  Train,
  Utensils,
} from "lucide-react";

export type CategoryKey =
  | "logement"
  | "courses"
  | "restaurants"
  | "transports"
  | "abonnements"
  | "shopping"
  | "sante"
  | "loisirs"
  | "remboursements"
  | "autre"
  | "revenus";

export type CategoryType = "expense" | "income";

export interface CategoryDefinition {
  key: CategoryKey;
  label: string;
  color: string;
  textColor: string;
  type: CategoryType;
  icon: LucideIcon;
}

export const CATEGORIES: Record<CategoryKey, CategoryDefinition> = {
  logement: {
    key: "logement",
    label: "Logement",
    color: "#139e42",
    textColor: "#f5f5f5",
    type: "expense",
    icon: Home,
  },
  courses: {
    key: "courses",
    label: "Courses",
    color: "#ff9008",
    textColor: "#2e1f08",
    type: "expense",
    icon: ShoppingCart,
  },
  restaurants: {
    key: "restaurants",
    label: "Restaurants & Sorties",
    color: "#f43f5e",
    textColor: "#f5f5f5",
    type: "expense",
    icon: Utensils,
  },
  transports: {
    key: "transports",
    label: "Transports",
    color: "#3567ff",
    textColor: "#f5f5f5",
    type: "expense",
    icon: Train,
  },
  abonnements: {
    key: "abonnements",
    label: "Abonnements",
    color: "#38bdf8",
    textColor: "#0c2231",
    type: "expense",
    icon: Repeat,
  },
  shopping: {
    key: "shopping",
    label: "Shopping",
    color: "#a163f0",
    textColor: "#f5f5f5",
    type: "expense",
    icon: ShoppingBag,
  },
  sante: {
    key: "sante",
    label: "Santé",
    color: "#2dd4bf",
    textColor: "#0a2925",
    type: "expense",
    icon: HeartPulse,
  },
  loisirs: {
    key: "loisirs",
    label: "Loisirs",
    color: "#eab308",
    textColor: "#2b2104",
    type: "expense",
    icon: Ticket,
  },
  remboursements: {
    key: "remboursements",
    label: "Remboursements",
    color: "#ec4899",
    textColor: "#f5f5f5",
    type: "expense",
    icon: ArrowLeftRight,
  },
  autre: {
    key: "autre",
    label: "Autre",
    color: "#71717a",
    textColor: "#f5f5f5",
    type: "expense",
    icon: Tag,
  },
  revenus: {
    key: "revenus",
    label: "Revenus",
    color: "#02d05c",
    textColor: "#062914",
    type: "income",
    icon: ArrowDownLeft,
  },
};

export const EXPENSE_CATEGORY_KEYS: CategoryKey[] = [
  "logement",
  "courses",
  "restaurants",
  "transports",
  "abonnements",
  "shopping",
  "sante",
  "loisirs",
  "remboursements",
  "autre",
];

export const INCOME_CATEGORY_KEYS: CategoryKey[] = ["revenus"];

export const ALL_CATEGORY_KEYS: CategoryKey[] = [
  ...EXPENSE_CATEGORY_KEYS,
  ...INCOME_CATEGORY_KEYS,
];

export const OFFICIAL_CATEGORIES = [
  "Logement",
  "Courses",
  "Restaurants & Sorties",
  "Transports",
  "Abonnements",
  "Shopping",
  "Santé",
  "Loisirs",
  "Remboursements",
  "Autre",
  "Revenus",
] as const;

export type OfficialCategory = (typeof OFFICIAL_CATEGORIES)[number];

export const DEFAULT_CATEGORY_KEY: CategoryKey = "autre";

export function normalizeCategorySlug(value: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

const LEGACY_AND_ALIAS_TO_KEY: Record<string, CategoryKey> = {
  logement: "logement",
  "logement & maison": "logement",
  courses: "courses",
  "alimentation & courses": "courses",
  restaurants: "restaurants",
  "restaurants & sorties": "restaurants",
  "restos & fast-food": "restaurants",
  transports: "transports",
  transport: "transports",
  abonnements: "abonnements",
  "abonnements & forfaits": "abonnements",
  shopping: "shopping",
  "shopping & mode": "shopping",
  sante: "sante",
  "sante & soins": "sante",
  loisirs: "loisirs",
  "sorties & soirees": "loisirs",
  revenus: "revenus",
  "revenus & aides": "revenus",
  remboursements: "remboursements",
  remboursement: "remboursements",
  autre: "autre",
  "virements proches & remboursements": "remboursements",
  "epargne & tresorerie": "autre",
  "virement interne": "autre",
  regularisation: "autre",
};

/**
 * Résout n'importe quel identifiant, libellé officiel ou ancien libellé v1
 * vers sa clé canonique `CategoryKey`.
 */
export function resolveCategoryKey(raw?: string | null): CategoryKey {
  if (!raw) return DEFAULT_CATEGORY_KEY;
  const slug = normalizeCategorySlug(raw);
  if (!slug) return DEFAULT_CATEGORY_KEY;

  const exact = LEGACY_AND_ALIAS_TO_KEY[slug];
  if (exact) return exact;

  if (slug.includes("logem") || slug.includes("maison") || slug.includes("loyer")) {
    return "logement";
  }
  if (slug.includes("aliment") || slug.includes("course") || slug.includes("superm")) {
    return "courses";
  }
  if (
    slug.includes("resto") ||
    slug.includes("restau") ||
    slug.includes("fast") ||
    slug.includes("snack") ||
    slug.includes("cafe") ||
    slug.includes("bar")
  ) {
    return "restaurants";
  }
  if (slug.includes("transport") || slug.includes("train") || slug.includes("uber") || slug.includes("peage")) {
    return "transports";
  }
  if (slug.includes("abon") || slug.includes("forfait") || slug.includes("subscri")) {
    return "abonnements";
  }
  if (slug.includes("shop") || slug.includes("mode") || slug.includes("vetem") || slug.includes("achat")) {
    return "shopping";
  }
  if (slug.includes("sant") || slug.includes("soin") || slug.includes("pharm")) {
    return "sante";
  }
  if (
    slug.includes("loisir") ||
    slug.includes("sorti") ||
    slug.includes("soire") ||
    slug.includes("cinem") ||
    slug.includes("spectacl") ||
    slug.includes("culture")
  ) {
    return "loisirs";
  }
  if (slug.includes("rembours")) {
    return "remboursements";
  }
  if (slug.includes("revenu") || slug.includes("salair") || slug.includes("aide") || slug.includes("caf")) {
    return "revenus";
  }

  return DEFAULT_CATEGORY_KEY;
}

export function getCategoryMeta(raw?: string | null): CategoryDefinition {
  return CATEGORIES[resolveCategoryKey(raw)];
}

export function getCategoryLabel(raw?: string | null): OfficialCategory {
  return getCategoryMeta(raw).label as OfficialCategory;
}
