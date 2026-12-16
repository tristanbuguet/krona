/**
 * Échelle d'axe « jolie » partagée par tous les graphiques.
 * Choisit un pas parmi 1 / 2 / 2,5 / 5 × 10^n et un nombre de graduations (3 à 5 intervalles)
 * qui laisse le moins de place vide au-dessus (et en dessous) des données.
 */
export interface NiceScale {
  min: number;
  max: number;
  ticks: number[];
}

const MULTIPLIERS = [1, 2, 2.5, 5];

export function computeNiceScale(
  rawMin: number,
  rawMax: number,
  options: { includeZero?: boolean; minIntervals?: number; maxIntervals?: number; headroom?: number } = {}
): NiceScale {
  const { includeZero = true, minIntervals = 3, maxIntervals = 5, headroom = 0.04 } = options;
  let lo = Number.isFinite(rawMin) ? rawMin : 0;
  let hi = Number.isFinite(rawMax) ? rawMax : 0;
  if (includeZero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (hi - lo < 1e-9) {
    hi = lo + Math.max(Math.abs(lo) * 0.2, 100);
  }
  const span = hi - lo;
  const paddedHi = hi > 0 ? hi + span * headroom : hi;
  const paddedLo = lo < 0 ? lo - span * headroom : lo;

  let best: NiceScale | null = null;
  let bestWaste = Infinity;
  for (let n = minIntervals; n <= maxIntervals; n++) {
    const target = (paddedHi - paddedLo) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(target)));
    for (const scale of [mag, mag * 10]) {
      for (const m of MULTIPLIERS) {
        const step = m * scale;
        const min = Math.floor(paddedLo / step + 1e-9) * step;
        const max = min + step * n;
        if (max < paddedHi - 1e-9) continue;
        const waste = (max - min) / (hi - lo);
        if (waste < bestWaste - 1e-9) {
          bestWaste = waste;
          best = {
            min,
            max,
            ticks: Array.from({ length: n + 1 }, (_, i) => Math.round((min + step * i) * 100) / 100),
          };
        }
      }
    }
  }
  return best ?? { min: lo, max: hi, ticks: [lo, hi] };
}

/** Libellé d'axe homogène : tout en € sous 10 000, sinon tout en k€. */
export function formatAxisEuroTicks(ticks: number[]): string[] {
  const maxAbs = Math.max(...ticks.map((t) => Math.abs(t)), 0);
  const fmt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
  return ticks.map((t) => {
    if (t === 0) return "0 €";
    if (maxAbs < 10000) return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(t)} €`;
    return `${fmt.format(t / 1000)} k€`;
  });
}
