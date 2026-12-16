import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  constantTimeEqual,
  createSessionToken,
  getAuthMode,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const mode = getAuthMode();
  if (mode === "disabled") return NextResponse.json({ success: true });
  if (mode === "misconfigured") {
    return NextResponse.json(
      { error: "Connexion non configurée : ajoute KRONA_PASSWORD et KRONA_SESSION_SECRET." },
      { status: 503 }
    );
  }

  let password = "";
  try {
    const body = (await req.json()) as { password?: unknown };
    password = typeof body?.password === "string" ? body.password : "";
  } catch {
    password = "";
  }

  // Petit délai fixe : ralentit les essais en rafale.
  await new Promise((resolve) => setTimeout(resolve, 400));

  if (!constantTimeEqual(password, process.env.KRONA_PASSWORD!.trim())) {
    return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 401 });
  }

  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(process.env.KRONA_SESSION_SECRET!.trim()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}
