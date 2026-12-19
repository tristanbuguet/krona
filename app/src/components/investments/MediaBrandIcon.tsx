"use client";

import { useState } from "react";
import { buildBrandLogoApiUrl } from "@/lib/brandLogos";
import { PALETTE } from "@/lib/palette";

export type NewsMediaSource =
  | "Bloomberg"
  | "Les Échos"
  | "Zonebourse"
  | "Le Figaro";

function MediaBrandFallbackSvg({ source }: { source: string }) {
  switch (source) {
    case "Bloomberg":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M6.5 4.5h6.4c2.4 0 3.9 1.2 3.9 3.3 0 1.4-.7 2.4-2 2.9 1.7.4 2.7 1.6 2.7 3.4 0 2.5-1.8 3.9-4.5 3.9H6.5V4.5Zm3.1 5.1h2.7c1 0 1.6-.5 1.6-1.3s-.6-1.3-1.6-1.3H9.6v2.6Zm0 5.8h3c1.2 0 1.9-.6 1.9-1.6s-.7-1.6-1.9-1.6h-3v3.2Z"
            fill={PALETTE.foreground}
          />
          <rect x="17.5" y="4.5" width="2.2" height="2.2" rx="0.5" fill={PALETTE.brandBlue} />
        </svg>
      );

    case "Les Échos":
    case "Les Echos":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M7 6.5h10.2v2.4h-7.3v2.5h6v2.3h-6v2.8h7.5v2.4H7V6.5Z"
            fill="#ef4444"
          />
          <path
            d="M11.6 4.8 14.5 3l-.9 2.2h-2Z"
            fill="#ef4444"
          />
        </svg>
      );

    case "Zonebourse":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M4.5 16.5 9.8 11.2l3.4 3.1L19.5 7.5"
            stroke={PALETTE.positive}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15.2 7.5h4.3v4.3"
            stroke={PALETTE.positive}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "Le Figaro":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M18.8 4.2c-4.8.4-9.2 3.3-11.6 8.1l3.1 1.4 1.3 3.1c4.8-2.4 7.6-6.9 7.2-12.6Z"
            fill="#38bdf8"
            fillOpacity="0.9"
          />
          <path
            d="M5.2 19.6 15.8 7.8"
            stroke="#e0f2fe"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );

    default: {
      const code = (source || "AC")
        .replace(/[^A-Za-zÀ-ÿ0-9]/g, "")
        .slice(0, 2)
        .toUpperCase();
      return (
        <span
          aria-hidden="true"
          className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-control text-[11px] font-semibold tracking-tight text-text-soft"
        >
          {code || "AC"}
        </span>
      );
    }
  }
}

export function MediaBrandIcon({
  source,
  url,
}: {
  source: string;
  url?: string;
}) {
  const logoUrl = buildBrandLogoApiUrl({
    kind: "media",
    name: source,
    url,
  });
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (failedUrl !== logoUrl) {
    return (
      <img
        src={logoUrl}
        alt=""
        width={22}
        height={22}
        loading="lazy"
        onError={() => setFailedUrl(logoUrl)}
        className="h-5 w-5 rounded-[5px] object-contain"
      />
    );
  }

  return <MediaBrandFallbackSvg source={source} />;
}
