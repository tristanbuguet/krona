import { NextRequest, NextResponse } from "next/server";
import {
  MarketHistoryPoint,
  MarketQuote,
  PortfolioRange,
} from "@/lib/investmentCalculations";
import { PortfolioBenchmarkId } from "@/lib/marketCatalog";
import { fetchAssetChartInEur } from "@/lib/marketData";

export const dynamic = "force-dynamic";

const ALLOWED_RANGES = new Set<PortfolioRange>(["1d", "5d", "1mo", "6mo", "1y", "max"]);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      symbols?: string[];
      range?: PortfolioRange;
      benchmark?: PortfolioBenchmarkId;
      earliestDate?: string;
    };

    const range: PortfolioRange =
      body.range && ALLOWED_RANGES.has(body.range) ? body.range : "1mo";

    const rawSymbols = Array.isArray(body.symbols) ? body.symbols : [];
    const normalizedSymbols = Array.from(
      new Set(
        rawSymbols
          .map((s) => String(s || "").trim().toUpperCase())
          .filter((s) => /^[A-Z0-9.=^-]{1,20}$/.test(s))
      )
    ).slice(0, 40);

    const benchmarkSymbol =
      body.benchmark === "CW8.PA" || body.benchmark === "ESE.PA" ? body.benchmark : null;

    const allToFetch = Array.from(
      new Set([
        ...normalizedSymbols,
        ...(benchmarkSymbol ? [benchmarkSymbol] : []),
      ])
    );

    if (allToFetch.length === 0) {
      return NextResponse.json({
        quotes: {},
        histories: {},
        benchmarkHistory: [],
        fetchedAt: new Date().toISOString(),
      });
    }

    let needsMaxWeekly = false;
    if (range === "max" && typeof body.earliestDate === "string") {
      const parsedMs = Date.parse(body.earliestDate);
      if (Number.isFinite(parsedMs) && Date.now() - parsedMs > 4.9 * 365 * 86400 * 1000) {
        needsMaxWeekly = true;
      }
    }

    const fetchedEntries = await Promise.all(
      allToFetch.map(async (sym) => {
        const res = await fetchAssetChartInEur(sym, range, needsMaxWeekly);
        return [sym, res] as const;
      })
    );

    const quotes: Record<string, MarketQuote> = {};
    const histories: Record<string, MarketHistoryPoint[]> = {};
    let benchmarkHistory: MarketHistoryPoint[] = [];

    for (const [sym, res] of fetchedEntries) {
      if (normalizedSymbols.includes(sym)) {
        if (res.quote) quotes[sym] = res.quote;
        histories[sym] = res.history;
      }
      if (benchmarkSymbol === sym) {
        benchmarkHistory = res.history;
      }
    }

    return NextResponse.json({
      quotes,
      histories,
      benchmarkHistory,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[API /market/portfolio] Erreur:", err);
    return NextResponse.json(
      { error: "Impossible de récupérer les cours boursiers." },
      { status: 500 }
    );
  }
}
