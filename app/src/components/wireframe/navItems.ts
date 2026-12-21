import { ArrowLeftRight, LayoutGrid, TrendingUp } from "lucide-react";

/** Onglets de l'application, partagés par la barre du haut et celle du téléphone. */
export const NAV_ITEMS = [
  { label: "Accueil", shortLabel: "Accueil", title: "Accueil", href: "/", icon: LayoutGrid },
  { label: "Opérations", shortLabel: "Opérations", title: "Opérations", href: "/operations", icon: ArrowLeftRight },
  { label: "Portefeuille", shortLabel: "Portefeuille", title: "Portefeuille", href: "/investments", icon: TrendingUp },
] as const;

/** Titre de la page affiché à côté du logo sur téléphone (les onglets sont en bas d'écran). */
export function getPageTitle(pathname: string): string | null {
  return NAV_ITEMS.find((item) => isNavItemActive(item.href, pathname))?.title ?? null;
}

export function isNavItemActive(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
