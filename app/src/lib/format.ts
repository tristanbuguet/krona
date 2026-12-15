export function formatEuro(
  value: number,
  options?: { decimals?: number; signed?: boolean }
): string {
  const decimals = options?.decimals ?? 0;
  const safeVal = Number.isFinite(value) ? value : 0;
  const absFormatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safeVal));

  if (options?.signed) {
    if (safeVal === 0) return `${absFormatted} €`;
    const sign = safeVal > 0 ? "+" : "-";
    return `${sign}${absFormatted} €`;
  }
  return `${safeVal < 0 ? "-" : ""}${absFormatted} €`;
}

export function formatPercent(value: number, decimals = 1): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safeVal)} %`;
}

export function formatMonthLabel(yyyyMM: string): string {
  if (!yyyyMM || yyyyMM === "Tout" || yyyyMM === "all") return "Tous les mois";
  const parts = yyyyMM.split("-");
  if (parts.length !== 2) return yyyyMM;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return yyyyMM;
  }
  const date = new Date(year, month - 1, 1);
  return date
    .toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
    .replace(/^\w/, (c) => c.toUpperCase());
}

const SHORT_MONTHS_FR = [
  "Jan.",
  "Fév.",
  "Mars",
  "Avr.",
  "Mai",
  "Juin",
  "Juil.",
  "Août",
  "Sept.",
  "Oct.",
  "Nov.",
  "Déc.",
];

export function formatShortMonthLabel(yyyyMM: string): string {
  const parts = yyyyMM.split("-");
  if (parts.length !== 2) return yyyyMM;
  const month = Number(parts[1]);
  if (!Number.isFinite(month) || month < 1 || month > 12) return yyyyMM;
  return SHORT_MONTHS_FR[month - 1];
}

export function formatDayShort(dateIso: string): string {
  const parts = dateIso.split("-");
  if (parts.length !== 3) return dateIso;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return dateIso;
  }
  const shortMonth = SHORT_MONTHS_FR[month - 1]?.toLowerCase() ?? "";
  return `${day} ${shortMonth}`;
}

export function formatDayGroupLabel(
  dateIso: string,
  referenceDateIso?: string
): string {
  const shortDate = formatDayShort(dateIso);
  if (!referenceDateIso) return shortDate;
  if (dateIso === referenceDateIso) return `Aujourd'hui · ${shortDate}`;

  const refDate = new Date(`${referenceDateIso}T12:00:00Z`);
  if (!Number.isNaN(refDate.getTime())) {
    refDate.setUTCDate(refDate.getUTCDate() - 1);
    const yesterdayIso = refDate.toISOString().slice(0, 10);
    if (dateIso === yesterdayIso) return `Hier · ${shortDate}`;
  }
  return shortDate;
}

export function formatRelativeDayLabel(
  dateIso: string,
  referenceDateIso?: string
): string {
  if (referenceDateIso) {
    if (dateIso === referenceDateIso) return "Aujourd'hui";
    const refDate = new Date(`${referenceDateIso}T12:00:00Z`);
    if (!Number.isNaN(refDate.getTime())) {
      refDate.setUTCDate(refDate.getUTCDate() - 1);
      if (dateIso === refDate.toISOString().slice(0, 10)) return "Hier";
    }
  }
  return formatDayShort(dateIso);
}

/**
 * Arrondi à somme exacte de 100 % (méthode des plus forts restes / Hamilton).
 * Garantit que la somme des pourcentages affichés vaut exactement 100 (ou 100.0 à `decimals` décimales).
 */
export function roundPercentagesTo100(
  values: readonly number[],
  decimals = 0
): number[] {
  if (values.length === 0) return [];
  const safeValues = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = safeValues.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return safeValues.map(() => 0);

  const scale = Math.pow(10, decimals);
  const targetUnits = 100 * scale;

  const entries = safeValues.map((val, idx) => {
    const exactUnits = (val / total) * targetUnits;
    const floored = Math.floor(exactUnits);
    return {
      idx,
      val,
      floored,
      remainder: exactUnits - floored,
    };
  });

  const currentSum = entries.reduce((sum, e) => sum + e.floored, 0);
  const remaining = Math.round(targetUnits - currentSum);

  const ranked = [...entries].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-9) {
      return b.remainder - a.remainder;
    }
    if (b.val !== a.val) return b.val - a.val;
    return a.idx - b.idx;
  });

  const result = new Array<number>(values.length);
  for (const item of entries) {
    result[item.idx] = item.floored;
  }
  for (let i = 0; i < remaining && i < ranked.length; i++) {
    result[ranked[i].idx] += 1;
  }

  return result.map((units) => units / scale);
}
