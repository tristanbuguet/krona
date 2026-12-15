import { NextRequest, NextResponse } from "next/server";
import {
  fetchTargetedPortfolioNews,
  type PortfolioNewsQueryAsset,
} from "@/lib/marketNews";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      assets?: PortfolioNewsQueryAsset[];
      forceRefresh?: boolean;
      limit?: number;
    };

    const assets = Array.isArray(body.assets) ? body.assets : [];
    if (assets.length === 0) {
      return NextResponse.json({
        news: [],
        fetchedAt: new Date().toISOString(),
      });
    }

    const news = await fetchTargetedPortfolioNews(assets, {
      forceRefresh: Boolean(body.forceRefresh),
      limit: typeof body.limit === "number" ? Math.min(12, Math.max(1, body.limit)) : 8,
    });

    return NextResponse.json({
      news,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[API /market/news] Erreur:", err);
    return NextResponse.json(
      { error: "Impossible de charger les actualités financières." },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const rawSymbols = req.nextUrl.searchParams.get("symbols") || "";
    const forceRefresh = req.nextUrl.searchParams.get("refresh") === "true";
    const assets: PortfolioNewsQueryAsset[] = rawSymbols
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-Z0-9.=^-]{1,20}$/.test(s))
      .map((symbol) => ({ symbol, name: symbol }));

    if (assets.length === 0) {
      return NextResponse.json({
        news: [],
        fetchedAt: new Date().toISOString(),
      });
    }

    const news = await fetchTargetedPortfolioNews(assets, { forceRefresh });
    return NextResponse.json({
      news,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[API /market/news] Erreur GET:", err);
    return NextResponse.json(
      { error: "Impossible de charger les actualités financières." },
      { status: 500 }
    );
  }
}
