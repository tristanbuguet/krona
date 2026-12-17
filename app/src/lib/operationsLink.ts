import { ALL_CATEGORY_KEYS, type CategoryKey } from "./categories";

/** Filtre de type de la liste Opérations. */
export type OperationTypeFilter = "all" | "expenses" | "income" | "review";

/** Valeurs de `?filter=` (en français dans l'URL) et filtre de liste correspondant. */
const FILTER_PARAM_TO_TYPE: Record<string, Exclude<OperationTypeFilter, "all">> = {
  depenses: "expenses",
  revenus: "income",
  "a-classer": "review",
};

const TYPE_TO_FILTER_PARAM: Record<Exclude<OperationTypeFilter, "all">, string> = {
  expenses: "depenses",
  income: "revenus",
  review: "a-classer",
};

export interface OperationsLinkParams {
  category?: CategoryKey | null;
  merchant?: string | null;
  op?: string | null;
  filter?: OperationTypeFilter | null;
}

/** Lien précis vers /operations : catégorie, commerçant, opération ou type. */
export function buildOperationsHref(params: OperationsLinkParams = {}): string {
  const search = new URLSearchParams();
  if (params.category) search.set("category", params.category);
  const merchant = params.merchant?.trim();
  if (merchant) search.set("merchant", merchant);
  if (params.op) search.set("op", params.op);
  if (params.filter && params.filter !== "all") {
    search.set("filter", TYPE_TO_FILTER_PARAM[params.filter]);
  }
  const query = search.toString();
  return query ? `/operations?${query}` : "/operations";
}

export interface ParsedOperationsParams {
  category: CategoryKey | null;
  merchant: string | null;
  op: string | null;
  filter: OperationTypeFilter | null;
  /** Au moins un paramètre reconnu : sinon la page garde ses filtres actuels. */
  hasAny: boolean;
}

interface SearchParamsLike {
  get(name: string): string | null;
}

function isCategoryKey(value: string): value is CategoryKey {
  return (ALL_CATEGORY_KEYS as string[]).includes(value);
}

/** Lit les paramètres d'URL de /operations. Les valeurs inconnues sont ignorées. */
export function parseOperationsParams(search: SearchParamsLike): ParsedOperationsParams {
  const rawCategory = search.get("category")?.trim() ?? "";
  const category = rawCategory && isCategoryKey(rawCategory) ? rawCategory : null;
  const merchant = search.get("merchant")?.trim() || null;
  const op = search.get("op")?.trim() || null;
  const rawFilter = search.get("filter")?.trim().toLowerCase() ?? "";
  const filter = FILTER_PARAM_TO_TYPE[rawFilter] ?? null;
  return {
    category,
    merchant,
    op,
    filter,
    hasAny: Boolean(category || merchant || op || filter),
  };
}
