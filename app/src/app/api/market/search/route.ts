import { NextRequest, NextResponse } from "next/server";
import { searchMarketAssets } from "@/lib/marketData";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") || "";
    const results = await searchMarketAssets(q);
    return NextResponse.json({ results });
  } catch (err) {
    console.error("[API /market/search] Erreur:", err);
    return NextResponse.json({ error: "Impossible de rechercher cet actif." }, { status: 500 });
  }
}
