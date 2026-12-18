import { TopNavbar } from "@/components/wireframe/TopNavbar";
import { ScrollContainer } from "@/components/wireframe/ScrollContainer";
import { BottomTabBar } from "@/components/wireframe/BottomTabBar";
import { PeriodProvider } from "@/components/PeriodProvider";
import { SettingsProvider } from "@/components/SettingsProvider";
import { FinanceProvider } from "@/components/FinanceProvider";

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
          <div className="h-dvh w-full flex flex-col overflow-hidden">
            <TopNavbar />
            <ScrollContainer>
              <main className="w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6">
                {children}
              </main>
            </ScrollContainer>
            <BottomTabBar />
          </div>
        </FinanceProvider>
      </SettingsProvider>
    </PeriodProvider>
  );
}
