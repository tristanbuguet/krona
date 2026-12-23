import type { SvgPoint } from "./svgCharts";
import type { InvestmentOrder } from "./types";

/**
 * Outils purs du curseur de courbe (survol façon Trade Republic) : point le plus proche,
 * rééchantillonnage pour morpher d'une période à l'autre, séries des positions.
 */

/** Index du point dont l'abscisse est la plus proche de `x` (abscisses croissantes). */
export function nearestIndex(xs: readonly number[], x: number): number {
  if (xs.length === 0) return -1;
  let lo = 0;
  let hi = xs.length - 1;
  if (x <= xs[lo]) return lo;
  if (x >= xs[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  return x - xs[lo] <= xs[hi] - x ? lo : hi;
}

/**
 * Rééchantillonne une polyligne en `n` points régulièrement espacés en x, entre le premier
 * et le dernier point. Deux tracés avec le même `n` ont la même structure : framer-motion
 * peut alors passer de l'un à l'autre en douceur.
 */
export function resampleByX(points: readonly SvgPoint[], n: number): SvgPoint[] {
  if (points.length === 0 || n < 2) return [...points];
  if (points.length === 1) return Array.from({ length: n }, () => ({ ...points[0] }));
  const x0 = points[0].x;
  const x1 = points[points.length - 1].x;
  const out: SvgPoint[] = [];
  let seg = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / (n - 1);
    while (seg < points.length - 2 && points[seg + 1].x < x) seg++;
    const a = points[seg];
    const b = points[seg + 1];
    const t = b.x === a.x ? 0 : Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
    out.push({ x, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/** Tracé fermé sous une courbe, jusqu'à la ligne `baseY`. */
export function buildAreaPath(linePath: string, points: readonly SvgPoint[], baseY: number): string {
  if (!linePath || points.length < 2) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath} L ${last.x.toFixed(2)} ${baseY.toFixed(2)} L ${first.x.toFixed(2)} ${baseY.toFixed(2)} Z`;
}

/** « buy » : depuis le premier achat, comparé au prix moyen payé. */
export type PositionChartRange = "1d" | "1m" | "1y" | "buy";

export interface PositionChartPoint {
  /** Horodatage en ms. */
  t: number;
  /** Valeur de la position à cet instant, à quantité actuelle. */
  value: number;
}

export interface PositionChartSeries {
  points: PositionChartPoint[];
  /** Bornes de l'axe des x : la séance complète en 1J, pour ne pas coller la courbe à droite. */
  domain: [number, number];
  /** Niveau de référence : clôture de la veille en 1J, prix moyen payé depuis l'achat, début de période sinon. */
  baseline: number;
}

const DAY_MS = 86_400_000;

/**
 * Date (ms) d'ouverture de la ligne encore détenue : premier achat depuis la dernière fois où
 * la quantité est retombée à zéro. `null` si rien n'est détenu.
 */
export function findHoldingStart(
  orders: readonly Pick<InvestmentOrder, "type" | "date" | "quantity">[]
): number | null {
  const sorted = orders
    .filter((o) => o.type !== "dividend")
    .sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === "buy" ? -1 : 1));
  let qty = 0;
  let start: number | null = null;
  for (const o of sorted) {
    if (o.type === "buy") {
      if (start === null) start = Date.parse(`${o.date}T00:00:00Z`);
      qty += o.quantity;
    } else {
      qty -= o.quantity;
      if (qty <= 1e-6) {
        qty = 0;
        start = null;
      }
    }
  }
  return start !== null && Number.isFinite(start) ? start : null;
}

/**
 * Série d'une position : les cours sont ramenés à la valeur actuelle de la ligne
 * (valeur × cours / dernier cours), pour que le chiffre de la tuile suive le curseur.
 */
export function buildPositionSeries(
  closes: readonly { timestamp: number; closeEur: number }[],
  currentValue: number,
  range: PositionChartRange,
  options: { now?: number; session?: { start: number; end: number } | null; previousClose?: number | null; since?: number | null; costBasis?: number } = {}
): PositionChartSeries | null {
  const now = options.now ?? Date.now();
  const valid = closes.filter((p) => Number.isFinite(p.closeEur) && p.closeEur > 0);
  const windowed =
    range === "1d"
      ? valid
      : range === "buy"
        ? valid.filter((p) => p.timestamp >= (options.since ?? 0))
        : valid.filter((p) => p.timestamp >= now - (range === "1m" ? 31 : 366) * DAY_MS);
  if (windowed.length < 2) return null;

  const lastClose = windowed[windowed.length - 1].closeEur;
  const scale = lastClose > 0 ? currentValue / lastClose : 0;
  const points = windowed.map((p) => ({ t: p.timestamp, value: p.closeEur * scale }));

  const first = points[0].t;
  const last = points[points.length - 1].t;
  const session = range === "1d" ? options.session : null;
  const domain: [number, number] =
    session && session.end > session.start
      ? [Math.min(session.start, first), Math.max(session.end, last)]
      : [first, last];

  const baseline =
    range === "1d" && options.previousClose && options.previousClose > 0
      ? options.previousClose * scale
      : range === "buy" && options.costBasis && options.costBasis > 0
        ? options.costBasis
        : points[0].value;

  return { points, domain, baseline };
}

/**
 * Séance fictive pour le mode démo : marche aléatoire déterministe de 9 h à 17 h 30 (heure
 * de Paris, approximée en UTC+1), qui finit sur la valeur actuelle.
 */
export function buildDemoIntraday(
  seedKey: string,
  currentValue: number,
  dayChangePct: number,
  day: Date
): { closes: { timestamp: number; closeEur: number }[]; session: { start: number; end: number }; previousClose: number } {
  const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 8, 0);
  const end = start + 8.5 * 3_600_000;
  const steps = 72; // ~ 15 h 00 : séance en cours
  let seed = 0;
  for (const ch of seedKey) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
  const previousClose = currentValue / (1 + dayChangePct / 100);
  const raw: number[] = [0];
  for (let i = 1; i < steps; i++) raw.push(raw[i - 1] + (rand() - 0.5));
  // Ramène la marche pour finir exactement sur la valeur actuelle.
  const drift = raw[steps - 1];
  const amplitude = Math.abs(currentValue - previousClose) * 0.6 + currentValue * 0.002;
  const closes = raw.map((r, i) => {
    const progress = i / (steps - 1);
    const noise = (r - drift * progress) * (amplitude / 3);
    return {
      timestamp: start + i * 5 * 60_000,
      closeEur: previousClose + (currentValue - previousClose) * progress + noise,
    };
  });
  return { closes, session: { start, end }, previousClose };
}
