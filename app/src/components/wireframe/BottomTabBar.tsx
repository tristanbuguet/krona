"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings } from "lucide-react";
import { useSettingsModal } from "@/components/SettingsModalProvider";
import { NAV_ITEMS, isNavItemActive } from "./navItems";

const TAB_CLASS =
  "flex flex-col items-center justify-center gap-[5px] text-[10.5px] font-medium leading-none transition-colors duration-200 ease-out active:scale-[0.96]";

/**
 * Navigation du téléphone : barre d'onglets en bas d'écran, à portée de pouce, comme une app
 * iOS. Même fond et même filet que la barre du haut, icône + libellé centrés dans une rangée
 * de 56 px. Sous la rangée, la zone de la barre d'accueil de l'iPhone, un peu réduite pour que
 * les onglets ne paraissent pas collés au filet (et retirée quand iOS laisse déjà un écart sous
 * la fenêtre de l'app, --app-bottom-gap). Masquée à partir de la tablette, où les
 * onglets restent dans la barre du haut. Le dernier onglet ouvre les paramètres en feuille.
 */
export function BottomTabBar() {
  const pathname = usePathname();
  const { openSettings, isSettingsOpen } = useSettingsModal();

  return (
    <nav
      aria-label="Navigation principale"
      className="shrink-0 border-t border-[#262629] bg-background pb-[max(calc(env(safe-area-inset-bottom)-12px-var(--app-bottom-gap,0px)),6px)] md:hidden"
    >
      <div className="mx-auto grid h-[56px] max-w-md grid-cols-4 px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = !isSettingsOpen && isNavItemActive(item.href, pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`${TAB_CLASS} ${
                isActive ? "text-foreground" : "text-[#7a7a7f]"
              }`}
            >
              <Icon className={`h-[22px] w-[22px] ${isActive ? "stroke-[2]" : "stroke-[1.75]"}`} />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => openSettings()}
          aria-haspopup="dialog"
          aria-expanded={isSettingsOpen}
          className={`${TAB_CLASS} cursor-pointer ${
            isSettingsOpen ? "text-foreground" : "text-[#7a7a7f]"
          }`}
        >
          <Settings className={`h-[22px] w-[22px] ${isSettingsOpen ? "stroke-[2]" : "stroke-[1.75]"}`} />
          <span>Paramètres</span>
        </button>
      </div>
    </nav>
  );
}
