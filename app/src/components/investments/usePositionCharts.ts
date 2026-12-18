"use client";

import { useEffect, useMemo, useState } from "react";
import { useFinance } from "@/components/FinanceProvider";
import type { PositionItem } from "@/lib/financeTypes";
import type { MarketHistoryPoint, MarketQuote } from "@/lib/investmentCalculations";
import {
  buildDemoIntraday,
  buildPositionSeries,
  type PositionChartRange,
  type PositionChartSeries,
} from "@/lib/chartScrub";

const INTRADAY_REFRESH_MS = 120_000;
const DAY_MS = 86_400_000;

interface IntradayState {
  key: string;
  histories: Record<string, MarketHistoryPoint[]>;
  quotes: Record<string, MarketQuote>;
}

/**
 * Séries des tuiles Mes positions pour la période choisie : cours du jour (5 min, rechargés
 * toutes les 2 minutes), ou historique quotidien déjà chargé pour 1 mois et 1 an.
 */
export function usePositionCharts(
  positions: readonly PositionItem[],
  range: PositionChartRange
): Map<string, PositionChartSeries | null> {
  const { marketHistories, isDemoMode, referenceDateIso } = useFinance();
  const [intraday, setIntraday] = useState<IntradayState | null>(null);

  const symbolsKey = useMemo(
    () =>
      Array.from(new Set(positions.map((p) => p.symbol).filter((s): s is string => Boolean(s))))
        .sort()
        .join(","),
    [positions]
  );

  useEffect(() => {
    if (isDemoMode || range !== "1d" || !symbolsKey) return;
    let cancelled = false;

    const load = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await fetch("/api/market/portfolio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ symbols: symbolsKey.split(","), range: "1d" }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          histories?: Record<string, MarketHistoryPoint[]>;
          quotes?: Record<string, MarketQuote>;
        };
        if (!cancelled) {
          setIntraday({ key: symbolsKey, histories: json.histories ?? {}, quotes: json.quotes ?? {} });
        }
      } catch {
        // Hors ligne : on garde la dernière série, sinon la tuile retombe sur l'historique.
      }
    };

    void load();
    const timer = window.setInterval(load, INTRADAY_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isDemoMode, range, symbolsKey]);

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
        const data = intraday && intraday.key === symbolsKey ? intraday : null;
        const quote = data?.quotes[symbol];
        map.set(
          pos.id,
          buildPositionSeries(data?.histories[symbol] ?? [], pos.value, "1d", {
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
  }, [positions, range, isDemoMode, referenceDateIso, intraday, symbolsKey, marketHistories]);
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
