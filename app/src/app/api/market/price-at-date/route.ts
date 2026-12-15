import { NextRequest, NextResponse } from "next/server";
import { fetchPriceAtDateInEur } from "@/lib/marketData";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const symbol = (req.nextUrl.searchParams.get("symbol") || "").trim().toUpperCase();
    const date = (req.nextUrl.searchParams.get("date") || "").trim();

    if (!symbol || !/^[A-Z0-9.=^-]{1,20}$/.test(symbol)) {
      return NextResponse.json({ error: "Symbole boursier invalide." }, { status: 400 });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "Format de date attendu : AAAA-MM-JJ." }, { status: 400 });
    }

    const result = await fetchPriceAtDateInEur(symbol, date);
    if (!result) {
      return NextResponse.json(
        { error: "Aucun cours trouvé pour cette date." },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error("[API /market/price-at-date] Erreur:", err);
    return NextResponse.json(
      { error: "Impossible de récupérer le cours historique." },
      { status: 500 }
    );
  }
}
