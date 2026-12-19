import { ArrowLeftRight, LayoutGrid, TrendingUp } from "lucide-react";

/** Onglets de l'application, partagés par la barre du haut et celle du téléphone. */
export const NAV_ITEMS = [
  { label: "Home", shortLabel: "Home", href: "/", icon: LayoutGrid },
  { label: "Opérations", shortLabel: "Opérations", href: "/operations", icon: ArrowLeftRight },
  { label: "Investissements", shortLabel: "Portefeuille", href: "/investments", icon: TrendingUp },
] as const;

export function isNavItemActive(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
