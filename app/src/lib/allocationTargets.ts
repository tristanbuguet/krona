/**
 * Allocation cible : part visée de chaque position (en %), et répartition du prochain
 * versement pour s'en rapprocher sans rien vendre (rééquilibrage par le DCA).
 */
export type AllocationTargets = Record<string, number>;

export function sanitizeAllocationTargets(raw: unknown): AllocationTargets {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: AllocationTargets = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key.trim() || typeof value !== "number" || !Number.isFinite(value)) continue;
    const pct = Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
    if (pct > 0) result[key] = pct;
  }
  return result;
}

export function sumTargets(targets: AllocationTargets, ids?: readonly string[]): number {
  const keys = ids ?? Object.keys(targets);
  return Math.round(keys.reduce((sum, id) => sum + (targets[id] ?? 0), 0) * 10) / 10;
}

export interface ContributionSplit {
  id: string;
  amount: number;
}

/**
 * Répartit `contribution` entre les positions sous-pondérées, au prorata de l'écart
 * à leur cible après versement. Montants en euros entiers, somme exacte.
 */
export function splitContribution(
  positions: readonly { id: string; value: number }[],
  targets: AllocationTargets,
  contribution: number
): ContributionSplit[] {
  const amount = Math.round(contribution);
  if (amount <= 0 || positions.length === 0) return [];
  const targetSum = sumTargets(targets, positions.map((p) => p.id));
  if (targetSum <= 0) return [];

  const totalAfter = positions.reduce((sum, p) => sum + Math.max(0, p.value), 0) + amount;
  const gaps = positions.map((p) => {
    const share = (targets[p.id] ?? 0) / targetSum;
    return { id: p.id, gap: Math.max(0, share * totalAfter - Math.max(0, p.value)) };
  });
  const gapTotal = gaps.reduce((sum, g) => sum + g.gap, 0);
  // Déjà à la cible partout : on suit simplement la cible.
  const weights =
    gapTotal > 0
      ? gaps.map((g) => ({ id: g.id, w: g.gap / gapTotal }))
      : positions.map((p) => ({ id: p.id, w: (targets[p.id] ?? 0) / targetSum }));

  // Arrondi à l'euro par la méthode des plus forts restes.
  const raw = weights.map((w) => ({ id: w.id, exact: w.w * amount }));
  const floored = raw.map((r) => ({ id: r.id, amount: Math.floor(r.exact), rest: r.exact - Math.floor(r.exact) }));
  let leftover = amount - floored.reduce((sum, r) => sum + r.amount, 0);
  for (const entry of [...floored].sort((a, b) => b.rest - a.rest)) {
    if (leftover <= 0) break;
    entry.amount += 1;
    leftover -= 1;
  }
  return floored
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map(({ id, amount: value }) => ({ id, amount: value }));
}

/** Couleurs de secours du donut quand deux positions partagent la même couleur. */
const DONUT_PALETTE = ["#4566ff", "#a163f0", "#02d05c", "#ff9008", "#38bdf8", "#f43f5e", "#eab308", "#8e8e92"];

export interface AllocationRow {
  id: string;
  label: string;
  color: string;
  value: number;
  /** Part réelle, entière, somme à 100. */
  realPct: number;
  /** Part visée ramenée sur 100, `null` sans cible définie. */
  targetPct: number | null;
}

/**
 * Lignes du donut d'allocation, dans l'ordre reçu. Chaque ligne garde sa couleur, sauf si
 * une ligne précédente l'utilise déjà : elle prend alors la première couleur libre.
 */
export function buildAllocationRows(
  items: readonly { id: string; label: string; value: number; color?: string }[],
  targets: AllocationTargets
): AllocationRow[] {
  const values = items.map((i) => Math.max(0, i.value));
  const total = values.reduce((sum, v) => sum + v, 0);
  const realShares = largestRemainder(values.map((v) => (total > 0 ? (v / total) * 100 : 0)), total > 0 ? 100 : 0);
  const targetSum = sumTargets(targets, items.map((i) => i.id));
  const used = new Set<string>();

  return items.map((item, idx) => {
    let color = item.color?.toLowerCase();
    if (!color || used.has(color)) color = DONUT_PALETTE.find((c) => !used.has(c)) ?? DONUT_PALETTE[idx % DONUT_PALETTE.length];
    used.add(color);
    return {
      id: item.id,
      label: item.label,
      color,
      value: values[idx],
      realPct: realShares[idx],
      targetPct: targetSum > 0 ? Math.round(((targets[item.id] ?? 0) / targetSum) * 1000) / 10 : null,
    };
  });
}

function largestRemainder(exact: readonly number[], total: number): number[] {
  const floored = exact.map(Math.floor);
  let leftover = total - floored.reduce((sum, v) => sum + v, 0);
  const order = exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (leftover <= 0) break;
    floored[i] += 1;
    leftover -= 1;
  }
  return floored;
}

export interface DonutArc {
  startAngle: number;
  endAngle: number;
}

/**
 * Arcs d'un anneau, en degrés depuis midi dans le sens horaire, avec un petit écart entre
 * segments. Un segment nul donne un arc vide ; un segment seul fait le tour complet.
 */
export function buildDonutArcs(values: readonly number[], gapDeg = 3): Array<DonutArc | null> {
  const positive = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = positive.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return values.map(() => null);
  const count = positive.filter((v) => v > 0).length;
  const gap = count > 1 ? gapDeg : 0;
  const available = 360 - gap * count;
  let cursor = 0;
  return positive.map((v) => {
    if (v <= 0) return null;
    const sweep = (v / total) * available;
    const arc = { startAngle: cursor + gap / 2, endAngle: cursor + gap / 2 + sweep };
    cursor += sweep + gap;
    return arc;
  });
}

/** Chemin SVG d'un arc de cercle (trait, sans remplissage). */
export function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  // Un tour complet ne se dessine pas avec un seul arc : deux demi-cercles.
  if (endAngle - startAngle >= 359.99) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r}`;
  }
  const toPoint = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const start = toPoint(startAngle);
  const end = toPoint(endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  const f = (n: number) => Math.round(n * 1000) / 1000;
  return `M ${f(start.x)} ${f(start.y)} A ${r} ${r} 0 ${largeArc} 1 ${f(end.x)} ${f(end.y)}`;
}
