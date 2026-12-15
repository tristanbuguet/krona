import type { Metadata } from "next";
import { Space_Grotesk } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { TopNavbar } from "@/components/wireframe/TopNavbar";
import { ScrollContainer } from "@/components/wireframe/ScrollContainer";
import { PeriodProvider } from "@/components/PeriodProvider";
import { SettingsProvider } from "@/components/SettingsProvider";
import { FinanceProvider } from "@/components/FinanceProvider";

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
      <body className="font-sans antialiased h-full overflow-hidden bg-[#101010] text-[#f5f5f5]">
        <PeriodProvider>
          <SettingsProvider>
            <FinanceProvider>
              <div className="h-dvh w-full flex flex-col overflow-hidden">
                <TopNavbar />
                <ScrollContainer>
                  <main className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6">
                    {children}
                  </main>
                </ScrollContainer>
              </div>
            </FinanceProvider>
          </SettingsProvider>
        </PeriodProvider>
      </body>
    </html>
  );
}
