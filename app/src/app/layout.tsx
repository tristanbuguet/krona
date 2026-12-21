import Script from "next/script";
import type { Metadata, Viewport } from "next";
import { Space_Grotesk } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const recoleta = localFont({
  variable: "--font-recoleta",
  src: [
    {
      path: "../fonts/RecoletaAlt-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/RecoletaAlt-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../fonts/RecoletaAlt-SemiBold.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../fonts/RecoletaAlt-Bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
});

export const metadata: Metadata = {
  title: { default: "krona | Vue d'ensemble", template: "krona | %s" },
  description: "Gestion patrimoniale, cashflow, dépenses et investissements.",
  applicationName: "Krona",
  // Ajout à l'écran d'accueil de l'iPhone : plein écran, barre d'état sur fond sombre.
  appleWebApp: {
    capable: true,
    title: "Krona",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  // Contenu sous l'encoche et la barre d'accueil de l'iPhone, compensé par safe-area-inset.
  viewportFit: "cover",
  themeColor: "#101010",
};

/**
 * App iPhone (écran d'accueil, barre d'état translucide) : iOS donne à la page une fenêtre
 * plus courte que l'écran, de la hauteur de la barre d'état, et ne dessine rien en dessous
 * (la barre d'onglets y était coupée). Le cadre de l'app se cale donc sur la hauteur visible
 * (--app-height) ; l'écart avec le bas de l'écran (--app-bottom-gap) couvre déjà la barre
 * d'accueil, la barre d'onglets n'ajoute alors pas de marge pour elle.
 * Le clavier réduit la fenêtre : on garde la plus grande hauteur vue dans chaque orientation.
 */
const APP_HEIGHT_SCRIPT = `(function(){
  var standalone = navigator.standalone === true ||
    (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
  if (!standalone) return;
  var maxSeen = { portrait: 0, landscape: 0 };
  function apply(){
    var portrait = window.innerHeight >= window.innerWidth;
    var key = portrait ? "portrait" : "landscape";
    if (window.innerHeight > maxSeen[key]) maxSeen[key] = window.innerHeight;
    var h = maxSeen[key];
    var screenH = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    var gap = Math.max(0, screenH - h);
    var root = document.documentElement.style;
    root.setProperty("--app-height", h + "px");
    root.setProperty("--app-bottom-gap", gap + "px");
  }
  apply();
  window.addEventListener("resize", apply);
  window.addEventListener("orientationchange", function(){ setTimeout(apply, 250); });
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className={`dark ${spaceGrotesk.variable} ${recoleta.variable}`}
    >
      <head>
        <Script id="app-height" strategy="beforeInteractive">
          {APP_HEIGHT_SCRIPT}
        </Script>
      </head>
      <body className="font-sans antialiased h-full overflow-hidden bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
