/**
 * Liquidité du patrimoine : ce qui est utilisable tout de suite, ce qui l'est avec un délai
 * ou un coût (vente, fiscalité), et ce qui est bloqué.
 */
export type LiquidityTier = "disponible" | "mobilisable" | "bloque";

export const LIQUIDITY_TIER_ORDER: readonly LiquidityTier[] = ["disponible", "mobilisable", "bloque"];

export const LIQUIDITY_TIER_META: Record<LiquidityTier, { label: string; hint: string; color: string }> = {
  disponible: {
    label: "Disponible",
    hint: "Comptes courants et livrets, utilisables tout de suite",
    color: "#02d05c",
  },
  mobilisable: {
    label: "Mobilisable",
    hint: "À vendre ou à racheter : quelques jours, et parfois de l'impôt",
    color: "#4566ff",
  },
  bloque: {
    label: "Bloqué",
    hint: "Un retrait clôture l'enveloppe ou n'est pas permis",
    color: "#ff6908",
  },
};

export interface LiquidityLine {
  id: string;
  label: string;
  amount: number;
  tier: LiquidityTier;
  note: string;
}

export interface LiquidityTierSummary {
  tier: LiquidityTier;
  label: string;
  amount: number;
  /** Part des montants positifs, arrondie à l'unité. */
  sharePct: number;
}

export interface LiquidityBreakdown {
  total: number;
  tiers: LiquidityTierSummary[];
  lines: LiquidityLine[];
}

interface BankLineInput {
  id: string;
  label: string;
  amount: number;
  isSavings: boolean;
}

interface EnvelopeInput {
  slug: string;
  label: string;
  value: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function addYearsIso(iso: string, years: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match;
  // 29 février : on retombe sur le 28 si l'année d'arrivée n'est pas bissextile.
  const target = new Date(Date.UTC(Number(y) + years, Number(m) - 1, Number(d)));
  if (target.getUTCMonth() !== Number(m) - 1) target.setUTCDate(0);
  return target.toISOString().slice(0, 10);
}

function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
}

function isPeaEnvelope(slug: string, label: string): boolean {
  return slug === "pea" || /\bpea\b/i.test(label);
}

function isPerEnvelope(slug: string, label: string): boolean {
  return slug === "per" || /\bper\b|epargne salariale|épargne salariale|\bpee\b|perco/i.test(label);
}

/** Classe une enveloppe d'investissement, avec la raison affichée dans le détail. */
export function classifyEnvelope(
  slug: string,
  label: string,
  peaOpenedAt: string | null,
  referenceDateIso: string
): { tier: LiquidityTier; note: string } {
  if (isPeaEnvelope(slug, label)) {
    const maturity = peaOpenedAt ? addYearsIso(peaOpenedAt, 5) : null;
    if (!maturity) {
      return { tier: "bloque", note: "Date d'ouverture inconnue : compté comme bloqué" };
    }
    if (maturity <= referenceDateIso.slice(0, 10)) {
      return { tier: "mobilisable", note: "Plus de 5 ans : retraits possibles sans clôture" };
    }
    return { tier: "bloque", note: `Retrait avant le ${formatLongDate(maturity)} : clôture du PEA` };
  }
  if (isPerEnvelope(slug, label)) {
    return { tier: "bloque", note: "Bloqué jusqu'à la retraite, sauf cas de déblocage" };
  }
  if (slug === "assurance-vie" || /assurance/i.test(label)) {
    return { tier: "mobilisable", note: "Rachat possible, fiscalité réduite après 8 ans" };
  }
  if (slug === "crypto" || /crypto/i.test(label)) {
    return { tier: "mobilisable", note: "Vente possible à tout moment, cours volatils" };
  }
  return { tier: "mobilisable", note: "Vente puis virement : quelques jours" };
}

export function computeLiquidityBreakdown({
  bankLines,
  envelopes,
  peaOpenedAt,
  referenceDateIso,
}: {
  bankLines: readonly BankLineInput[];
  envelopes: readonly EnvelopeInput[];
  peaOpenedAt: string | null;
  referenceDateIso: string;
}): LiquidityBreakdown {
  const lines: LiquidityLine[] = [];

  for (const bank of bankLines) {
    if (!Number.isFinite(bank.amount) || bank.amount === 0) continue;
    lines.push({
      id: `bank:${bank.id}`,
      label: bank.label,
      amount: round2(bank.amount),
      tier: "disponible",
      note: bank.isSavings ? "Livret : virement immédiat" : "Compte courant",
    });
  }

  const envelopeTotals = new Map<string, EnvelopeInput>();
  for (const env of envelopes) {
    if (!Number.isFinite(env.value) || env.value === 0) continue;
    const existing = envelopeTotals.get(env.slug);
    if (existing) existing.value += env.value;
    else envelopeTotals.set(env.slug, { ...env });
  }
  for (const env of envelopeTotals.values()) {
    const { tier, note } = classifyEnvelope(env.slug, env.label, peaOpenedAt, referenceDateIso);
    lines.push({ id: `env:${env.slug}`, label: env.label, amount: round2(env.value), tier, note });
  }

  lines.sort(
    (a, b) =>
      LIQUIDITY_TIER_ORDER.indexOf(a.tier) - LIQUIDITY_TIER_ORDER.indexOf(b.tier) || b.amount - a.amount
  );

  const amounts = LIQUIDITY_TIER_ORDER.map((tier) =>
    round2(lines.filter((l) => l.tier === tier).reduce((sum, l) => sum + l.amount, 0))
  );
  const shares = sharesTo100(amounts.map((a) => Math.max(0, a)));

  return {
    total: round2(amounts.reduce((sum, a) => sum + a, 0)),
    tiers: LIQUIDITY_TIER_ORDER.map((tier, idx) => ({
      tier,
      label: LIQUIDITY_TIER_META[tier].label,
      amount: amounts[idx],
      sharePct: shares[idx],
    })),
    lines,
  };
}

/** Pourcentages entiers dont la somme fait 100 (plus forts restes), 0 partout si rien. */
function sharesTo100(values: readonly number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((v) => (v / total) * 100);
  const floored = exact.map(Math.floor);
  let leftover = 100 - floored.reduce((sum, v) => sum + v, 0);
  const order = exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (leftover <= 0) break;
    floored[i] += 1;
    leftover -= 1;
  }
  return floored;
}

/**
 * Grille de points (colonne par colonne, de gauche à droite) : chaque point prend la couleur
 * du palier qu'il représente. Retourne le palier de chaque point, `null` pour un point vide.
 */
export function buildLiquidityDots(
  tiers: readonly LiquidityTierSummary[],
  columns: number,
  rows: number
): Array<Array<LiquidityTier | null>> {
  const totalDots = columns * rows;
  const positive = tiers.map((t) => Math.max(0, t.amount));
  const sum = positive.reduce((s, v) => s + v, 0);
  const counts =
    sum > 0
      ? (() => {
          const exact = positive.map((v) => (v / sum) * totalDots);
          const floored = exact.map(Math.floor);
          let leftover = totalDots - floored.reduce((s, v) => s + v, 0);
          const order = exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
          for (const { i } of order) {
            if (leftover <= 0) break;
            floored[i] += 1;
            leftover -= 1;
          }
          // Un palier non nul reste visible : au moins un point, pris sur le plus grand.
          for (let i = 0; i < floored.length; i++) {
            if (positive[i] > 0 && floored[i] === 0) {
              const largest = floored.indexOf(Math.max(...floored));
              floored[largest] -= 1;
              floored[i] = 1;
            }
          }
          return floored;
        })()
      : tiers.map(() => 0);

  const flat: Array<LiquidityTier | null> = [];
  tiers.forEach((t, i) => {
    for (let k = 0; k < counts[i]; k++) flat.push(t.tier);
  });
  while (flat.length < totalDots) flat.push(null);

  const grid: Array<Array<LiquidityTier | null>> = [];
  for (let c = 0; c < columns; c++) grid.push(flat.slice(c * rows, c * rows + rows));
  return grid;
}
