export interface SvgPoint {
  x: number;
  y: number;
}

/**
 * Construit un tracé SVG lissé (courbe cubique de Bézier) entre une liste de points.
 */
export function buildSmoothPath(points: readonly SvgPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;

  let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(2);
    path += ` C ${cx} ${p0.y.toFixed(2)}, ${cx} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return path;
}

/** Tracé en segments droits : chaque variation de cours reste nette, comme sur un graphique de bourse. */
export function buildLinearPath(points: readonly SvgPoint[]): string {
  return points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(" ");
}

/**
 * Construit une sparkline pleine largeur normalisée dans un viewBox 100x36.
 */
export function buildFullWidthSparkline(values: readonly number[]): {
  linePath: string;
  areaPath: string;
  firstYPct: number;
  lastYPct: number;
} {
  if (values.length < 2) {
    return { linePath: "", areaPath: "", firstYPct: 50, lastYPct: 50 };
  }

  const width = 100;
  const height = 36;
  const padTop = 5;
  const padBottom = 4;
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(maxVal - minVal, 1);

  const pts = values.map((val, idx) => {
    const x = (idx / (values.length - 1)) * width;
    const norm = (val - minVal) / span;
    const y = height - padBottom - norm * (height - padTop - padBottom);
    return { x, y };
  });

  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;
  const firstYPct = (pts[0].y / height) * 100;
  const lastYPct = (pts[pts.length - 1].y / height) * 100;

  return { linePath, areaPath, firstYPct, lastYPct };
}
