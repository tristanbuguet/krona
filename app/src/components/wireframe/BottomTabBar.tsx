"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, isNavItemActive } from "./navItems";

/**
 * Navigation du téléphone : barre d'onglets en bas d'écran, à portée de pouce, comme une app
 * iOS. Masquée à partir de la tablette, où les onglets restent dans la barre du haut.
 */
export function BottomTabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigation principale"
      className="shrink-0 border-t border-[#262629] bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto grid h-[58px] max-w-md grid-cols-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = isNavItemActive(item.href, pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-200 active:scale-[0.96] ${
                isActive ? "text-foreground" : "text-[#8a8a8e]"
              }`}
            >
              <Icon className="h-[19px] w-[19px] stroke-[1.75]" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
