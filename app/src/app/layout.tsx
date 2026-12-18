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
  title: "krona | Vue d'ensemble",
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
      <body className="font-sans antialiased h-full overflow-hidden bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
