/** Variations affichées (pourcentage lisible ou écart en euros). */
import { formatEuro, formatPercent } from "../format";

/** Variation affichée sur l'accueil : vide quand il n'y a rien à comparer (pas de flèche). */
export function formatHomeDelta(current: number, previous: number, hasData: boolean): string {
  if (!hasData || previous === 0) return "";
  return formatSignedDeltaPercent(current, previous);
}

/** Au-delà de ±200 %, un pourcentage ne dit plus rien : on affiche l'écart en euros. */
export const MAX_READABLE_DELTA_PERCENT = 200;

/**
 * Variation signée (« +12,4 % » ou « -340 € »). Quand la base est nulle, très faible
 * ou de signe opposé (cashflow, reste à vivre), l'écart est donné en euros.
 */
export function formatSignedDeltaPercent(current: number, previous: number): string {
  const diff = current - previous;
  if (previous === 0 && current === 0) return "0,0 %";
  const sign = diff >= 0 ? "+" : "-";
  const pct = previous !== 0 ? (diff / Math.abs(previous)) * 100 : Infinity;
  const signFlipped = previous !== 0 && current !== 0 && Math.sign(previous) !== Math.sign(current);
  if (!Number.isFinite(pct) || signFlipped || Math.abs(pct) > MAX_READABLE_DELTA_PERCENT) {
    return `${sign}${formatEuro(Math.abs(diff))}`;
  }
  return `${sign}${formatPercent(Math.abs(pct), 1)}`;
}


/**
 * Comparaison « à date » : pour le mois en cours, le mois précédent est coupé au même jour
 * (du 1er au 16 novembre face au 1er au 16 décembre). Les autres mois restent entiers.
 */
export function previousMonthCutoffDay(
  selectedMonth: string,
  currentMonthKey: string,
  referenceDateIso: string
): number | null {
  if (selectedMonth !== currentMonthKey) return null;
  const day = Number(referenceDateIso.slice(8, 10));
  return Number.isFinite(day) && day >= 1 ? day : null;
}

export function cutMonthToDay<T extends { date?: string; dateIso?: string; month?: string }>(
  items: readonly T[],
  monthKey: string,
  cutoffDay: number | null
): T[] {
  if (cutoffDay === null) return [...items];
  return items.filter((item) => {
    const date = item.dateIso || item.date || "";
    const m = item.month || date.slice(0, 7);
    if (m !== monthKey) return true;
    return Number(date.slice(8, 10)) <= cutoffDay;
  });
}
