"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Zone qui défile sous la barre du haut. Pas de rebond à la souris ni au trackpad ;
 * au toucher (téléphone, tablette), c'est le rebond natif du système.
 */
export function ScrollContainer({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div
      ref={scrollRef}
      className="flex-1 min-h-0 w-full overflow-y-auto overscroll-none pointer-coarse:overscroll-y-contain"
    >
      {children}
    </div>
  );
}
