"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function ScrollContainer({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div
      ref={scrollRef}
      className="flex-1 min-h-0 w-full overflow-y-auto overscroll-none"
    >
      {children}
    </div>
  );
}
