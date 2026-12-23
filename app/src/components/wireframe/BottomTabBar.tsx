"use client";

import { startTransition, useEffect, useOptimistic, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Settings } from "lucide-react";
import { useSettingsModal } from "@/components/SettingsModalProvider";
import { GlassTabBar } from "@/components/liquid-glass/glass-tab-bar";
import { NAV_ITEMS, isNavItemActive } from "./navItems";

const SETTINGS_TAB = "settings";
const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

const TABS = [
  ...NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => ({
    value: href as string,
    label: shortLabel as string,
    icon: <Icon className="p-[2px] stroke-[1.9]" />,
  })),
  {
    value: SETTINGS_TAB,
    label: "Paramètres",
    icon: <Settings className="p-[2px] stroke-[1.9]" />,
  },
];

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_MEDIA_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Navigation du téléphone : capsule de verre flottante en bas d'écran (GlassTabBar, kit
 * liquid-glass, copié tel quel). La page défile dessous ; la place à laisser libre est
 * --tab-bar-space (globals.css). On touche un onglet, ou on fait glisser la loupe de l'un à
 * l'autre. Absente à partir de la tablette, où les onglets restent dans la barre du haut.
 * Le dernier onglet ouvre les paramètres en feuille.
 * Icônes seules : les libellés sont à taille nulle, donc lus par VoiceOver mais pas dessinés, ni
 * dans la barre ni dans la loupe (qui redessinerait un texte `sr-only`).
 */
export function BottomTabBar() {
  // `md:hidden` couvre le premier affichage ; ensuite rien n'est monté (ni WebGL) sur ordinateur.
  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_MEDIA_QUERY).matches,
    () => false
  );
  return isDesktop ? null : <PhoneTabBar />;
}

function PhoneTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { openSettings, isSettingsOpen } = useSettingsModal();

  const currentHref = NAV_ITEMS.find((item) => isNavItemActive(item.href, pathname))?.href ?? "/";
  // L'onglet choisi est sélectionné tout de suite, sans attendre le chargement de la page.
  const [activeHref, setActiveHref] = useOptimistic<string>(currentHref);

  useEffect(() => {
    NAV_ITEMS.forEach((item) => router.prefetch(item.href));
  }, [router]);

  const selectTab = (value: string) => {
    if (value === SETTINGS_TAB) {
      openSettings();
      return;
    }
    startTransition(() => {
      setActiveHref(value);
      router.push(value);
    });
  };

  return (
    // data-no-press : la barre a son propre retour à l'appui (InteractionFeedback s'abstient).
    <nav
      aria-label="Navigation principale"
      data-no-press
      className="pointer-events-none absolute inset-x-0 bottom-[var(--tab-bar-offset)] z-20 flex justify-center px-4 md:hidden"
    >
      <GlassTabBar
        aria-label="Sections de l'application"
        items={TABS}
        value={isSettingsOpen ? SETTINGS_TAB : activeHref}
        onValueChange={selectTab}
        style={{ width: 288 }}
        className="pointer-events-auto [--tab-bar-accent:var(--foreground)] [&_[role=tab]>span:last-child]:absolute [&_[role=tab]>span:last-child]:text-[0px] [&_[role=tablist]]:h-[56px] [&_[role=tablist]]:text-muted-foreground!"
      />
    </nav>
  );
}
