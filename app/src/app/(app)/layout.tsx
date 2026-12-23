import { TopNavbar } from "@/components/wireframe/TopNavbar";
import { ScrollContainer } from "@/components/wireframe/ScrollContainer";
import { BottomTabBar } from "@/components/wireframe/BottomTabBar";
import { PeriodProvider } from "@/components/PeriodProvider";
import { SettingsProvider } from "@/components/SettingsProvider";
import { FinanceProvider } from "@/components/FinanceProvider";
import { SettingsModalProvider } from "@/components/SettingsModalProvider";

/** Shell de l'application (pages protégées par la connexion). */
export default function AppShellLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <PeriodProvider>
      <SettingsProvider>
        <FinanceProvider>
          <SettingsModalProvider>
          {/* Hauteur visible en app iPhone (--app-height, voir app/layout.tsx) : iOS ne dessine
              rien sous sa fenêtre, plus courte que l'écran de la hauteur de la barre d'état. */}
          <div className="fixed inset-x-0 top-0 flex h-[var(--app-height,100dvh)] flex-col overflow-hidden">
            <TopNavbar />
            <ScrollContainer>
              <main className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6 max-md:pb-[calc(var(--tab-bar-space)+4px)]">
                {children}
              </main>
            </ScrollContainer>
            <BottomTabBar />
          </div>
          </SettingsModalProvider>
        </FinanceProvider>
      </SettingsProvider>
    </PeriodProvider>
  );
}
