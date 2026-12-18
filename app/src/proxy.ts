import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, getAuthMode, verifySessionToken } from "@/lib/auth";

/** Accessibles sans session : la page et les routes de connexion. */
const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();

  const mode = getAuthMode();
  if (mode === "disabled") return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const secret = process.env.KRONA_SESSION_SECRET?.trim() ?? "";
  if (mode === "enabled" && (await verifySessionToken(token, secret))) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  }
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Tout sauf les fichiers statiques de Next, les icônes et le manifeste
  // (l'iPhone les lit sans session au moment d'ajouter l'app à l'écran d'accueil).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|webmanifest|woff2?)$).*)"],
};
