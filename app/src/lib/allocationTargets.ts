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
