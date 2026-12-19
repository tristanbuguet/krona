/**
 * Mosaïque des catégories (carte « Principales catégories » de la Home) :
 * regroupement des petites catégories, disposition en rectangles « squarifiés »
 * (surface proportionnelle au montant, tuiles aussi carrées que possible) et écart au mois précédent.
 */

export interface MosaicInput {
  id: string;
  spent: number;
}

export interface MosaicGroup<T extends MosaicInput> {
  /** Catégories qui ont leur propre tuile, de la plus grosse à la plus petite. */
  tiles: T[];
  /** Catégories regroupées dans la tuile « autres » (vide s'il n'y en a pas). */
  others: T[];
  othersSpent: number;
}

/**
 * Garde au plus `maxTiles` tuiles. Une catégorie sous `minShare` du total part dans « autres »,
 * sauf si elle serait seule dans ce groupe : elle garde alors sa tuile.
 */
export function groupMosaicCategories<T extends MosaicInput>(
  categories: readonly T[],
  maxTiles = 6,
  minShare = 0.04
): MosaicGroup<T> {
  const sorted = categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
  const total = sorted.reduce((sum, c) => sum + c.spent, 0);
  if (sorted.length <= maxTiles && sorted.every((c) => c.spent / total >= minShare)) {
    return { tiles: sorted, others: [], othersSpent: 0 };
  }

  // Une place est réservée à la tuile « autres ».
  let keep = 0;
  while (keep < maxTiles - 1 && keep < sorted.length && sorted[keep].spent / total >= minShare) {
    keep += 1;
  }
  keep = Math.max(1, keep);
  if (sorted.length - keep === 1) keep += 1;

  const tiles = sorted.slice(0, keep);
  const others = sorted.slice(keep);
  return { tiles, others, othersSpent: others.reduce((sum, c) => sum + c.spent, 0) };
}

export interface MosaicRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Area {
  id: string;
  area: number;
}

/** Pire rapport largeur / hauteur d'une rangée posée le long d'un côté de longueur `side`. */
function worstRatio(row: readonly Area[], side: number): number {
  const sum = row.reduce((s, r) => s + r.area, 0);
  const max = Math.max(...row.map((r) => r.area));
  const min = Math.min(...row.map((r) => r.area));
  const side2 = side * side;
  const sum2 = sum * sum;
  return Math.max((side2 * max) / sum2, sum2 / (side2 * min));
}

/**
 * Algorithme « squarified treemap » (Bruls, Huizing, van Wijk) : les valeurs, triées de la plus
 * grande à la plus petite, sont posées en rangées le long du côté le plus court du rectangle restant.
 */
export function squarify(
  items: readonly { id: string; value: number }[],
  width: number,
  height: number
): MosaicRect[] {
  const positive = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = positive.reduce((s, i) => s + i.value, 0);
  if (positive.length === 0 || width <= 0 || height <= 0 || total <= 0) return [];

  const scale = (width * height) / total;
  const areas: Area[] = positive.map((i) => ({ id: i.id, area: i.value * scale }));
  const rects: MosaicRect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  const layoutRow = (row: readonly Area[]) => {
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (w >= h) {
      // Colonne posée à gauche du rectangle restant.
      const colWidth = sum / h;
      let cy = y;
      for (const r of row) {
        const rh = r.area / colWidth;
        rects.push({ id: r.id, x, y: cy, width: colWidth, height: rh });
        cy += rh;
      }
      x += colWidth;
      w -= colWidth;
    } else {
      // Rangée posée en haut du rectangle restant.
      const rowHeight = sum / w;
      let cx = x;
      for (const r of row) {
        const rw = r.area / rowHeight;
        rects.push({ id: r.id, x: cx, y, width: rw, height: rowHeight });
        cx += rw;
      }
      y += rowHeight;
      h -= rowHeight;
    }
  };

  let row: Area[] = [];
  for (const item of areas) {
    const side = Math.min(w, h);
    if (row.length === 0 || worstRatio([...row, item], side) <= worstRatio(row, side)) {
      row.push(item);
    } else {
      layoutRow(row);
      row = [item];
    }
  }
  if (row.length > 0) layoutRow(row);
  return rects;
}

/**
 * Écart au mois précédent, affiché seulement s'il est net : au moins 10 % et 15 €.
 * Renvoie le pourcentage arrondi (positif = on dépense plus), ou null.
 */
export function mosaicDeltaPct(spent: number, prevSpent: number): number | null {
  if (prevSpent <= 0) return null;
  const diff = spent - prevSpent;
  const pct = Math.round((diff / prevSpent) * 100);
  if (Math.abs(pct) < 10 || Math.abs(diff) < 15) return null;
  return pct;
}
