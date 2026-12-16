import { NextRequest, NextResponse } from "next/server";
import { BrandLogoKind, resolveAndFetchBrandLogo } from "@/lib/brandLogos";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rawKind = sp.get("kind") || "subscription";
  const kind: BrandLogoKind =
    rawKind === "position" || rawKind === "media" ? rawKind : "subscription";

  const logo = await resolveAndFetchBrandLogo({
    kind,
    name: sp.get("name") || undefined,
    brandKey: sp.get("brandKey") || undefined,
    ticker: sp.get("ticker") || undefined,
    symbol: sp.get("symbol") || undefined,
    url: sp.get("url") || undefined,
  });

  if (!logo) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  }

  return new NextResponse(Buffer.from(logo.body), {
    status: 200,
    headers: {
      "Content-Type": logo.contentType,
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
