"use client";

import { useMemo } from "react";
import { useFinance } from "@/components/FinanceProvider";
import type { PositionItem } from "@/lib/financeTypes";
import {
  buildDemoIntraday,
  buildPositionSeries,
  type PositionChartRange,
  type PositionChartSeries,
} from "@/lib/chartScrub";

const DAY_MS = 86_400_000;

/**
 * Séries des tuiles Mes positions pour la période choisie : séance du jour (5 min, mise à
 * jour en silence par useMarketData), ou historique quotidien déjà chargé pour 1 mois et 1 an.
 */
export function usePositionCharts(
  positions: readonly PositionItem[],
  range: PositionChartRange
): Map<string, PositionChartSeries | null> {
  const { marketHistories, marketQuotes, intraday, isDemoMode, referenceDateIso } = useFinance();

  return useMemo(() => {
    const map = new Map<string, PositionChartSeries | null>();
    const now = isDemoMode ? Date.parse(referenceDateIso) || Date.now() : Date.now();

    for (const pos of positions) {
      if (isDemoMode) {
        map.set(pos.id, buildDemoSeries(pos, range, now));
        continue;
      }
      const symbol = pos.symbol ?? "";
      if (range === "1d") {
        const quote = marketQuotes[symbol];
        map.set(
          pos.id,
          buildPositionSeries(intraday?.histories[symbol] ?? [], pos.value, "1d", {
            now,
            session:
              quote?.sessionStart && quote?.sessionEnd
                ? { start: quote.sessionStart, end: quote.sessionEnd }
                : null,
            previousClose: quote?.previousCloseEur ?? null,
          })
        );
      } else {
        map.set(pos.id, buildPositionSeries(marketHistories[symbol] ?? [], pos.value, range, { now }));
      }
    }
    return map;
  }, [positions, range, isDemoMode, referenceDateIso, intraday, marketQuotes, marketHistories]);
}

/** Mode démo : séance fictive en 1J, sparkline du jeu de démo étalée sur la période sinon. */
function buildDemoSeries(
  pos: PositionItem,
  range: PositionChartRange,
  now: number
): PositionChartSeries | null {
  const spark = pos.sparkline;
  if (range === "1d") {
    const last = spark[spark.length - 1] ?? pos.value;
    const prev = spark[spark.length - 2] ?? last;
    const dayChangePct = prev > 0 ? ((last - prev) / prev) * 100 * 0.4 : 0;
    const demo = buildDemoIntraday(pos.id, pos.value, dayChangePct, new Date(now));
    return buildPositionSeries(demo.closes, pos.value, "1d", {
      now,
      session: demo.session,
      previousClose: demo.previousClose,
    });
  }
  if (spark.length < 2) return null;
  const span = (range === "1m" ? 30 : 365) * DAY_MS;
  const closes = spark.map((v, i) => ({
    timestamp: now - span + (span * i) / (spark.length - 1),
    closeEur: v,
  }));
  return buildPositionSeries(closes, pos.value, range, { now: now + 1 });
}
