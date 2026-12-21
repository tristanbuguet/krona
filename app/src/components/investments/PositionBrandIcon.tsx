"use client";

import { useState } from "react";
import { TrendingUp } from "lucide-react";
import { buildBrandLogoApiUrl } from "@/lib/brandLogos";
import type { PositionBrandKey } from "@/lib/financeTypes";
import { PALETTE } from "@/lib/palette";

function PositionBrandFallbackSvg({
  brandKey,
  ticker,
  accentColor,
}: {
  brandKey?: PositionBrandKey;
  ticker?: string;
  accentColor?: string;
}) {
  switch (brandKey) {
    case "apple":
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill={PALETTE.foreground}
          aria-hidden="true"
        >
          <path d="M16.365 12.79c-.022-2.208 1.803-3.271 1.885-3.321-1.028-1.501-2.625-1.707-3.189-1.73-1.34-.136-2.641.8-3.324.8-.695 0-1.747-.786-2.882-.763-1.462.022-2.828.867-3.577 2.177-1.546 2.681-.393 6.625 1.09 8.791.741 1.06 1.608 2.244 2.742 2.202 1.11-.045 1.525-.71 2.866-.71 1.328 0 1.716.71 2.874.684 1.192-.019 1.94-.068 2.665-2.138.854-1.233 1.196-2.446 1.212-2.509-.026-.011-2.341-.893-2.362-3.483ZM14.185 6.27c.596-.741 1.003-1.751.891-2.77-.861.038-1.937.59-2.556 1.314-.546.634-1.036 1.674-.909 2.658.967.074 1.964-.48 2.574-1.202Z" />
        </svg>
      );
    case "microsoft":
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
          <rect x="2.5" y="2.5" width="9" height="9" rx="1" fill="#F25022" />
          <rect x="12.5" y="2.5" width="9" height="9" rx="1" fill="#7FBA00" />
          <rect x="2.5" y="12.5" width="9" height="9" rx="1" fill="#00A4EF" />
          <rect x="12.5" y="12.5" width="9" height="9" rx="1" fill="#FFB900" />
        </svg>
      );
    case "nvidia":
      return (
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 12c2.5-4.3 6.2-6.5 10.5-6.5 2.4 0 4.6.8 6.5 2.3v8.4c-1.9 1.5-4.1 2.3-6.5 2.3C9.2 18.5 5.5 16.3 3 12Z"
            stroke="#76B900"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M6.8 12c1.6-2.4 3.9-3.6 6.7-3.6 1.6 0 3 .5 4.2 1.4v4.4c-1.2.9-2.6 1.4-4.2 1.4-2.8 0-5.1-1.2-6.7-3.6Z"
            fill="#76B900"
          />
          <circle cx="13.8" cy="12" r="1.4" fill={PALETTE.surface} />
        </svg>
      );
    case "lvmh":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M12 3.2c1.2 3.6 2.8 5.2 6.4 6.4-3.6 1.2-5.2 2.8-6.4 6.4-1.2-3.6-2.8-5.2-6.4-6.4 3.6-1.2 5.2-2.8 6.4-6.4Z"
            fill="#e4c580"
            transform="translate(0 2.4)"
          />
          <circle cx="12" cy="12" r="2.1" fill={PALETTE.surface} />
          <circle
            cx="12"
            cy="12"
            r="9.25"
            stroke="#e4c580"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />
        </svg>
      );
    case "amundi":
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M4.5 16.5C7 10.5 11.2 6.5 17 5.5c-2.2 2.4-3.7 5.4-4.4 9.2"
            stroke="#009fe3"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M8.5 18c2-3.4 5-5.6 9.5-6.2"
            stroke="#38bdf8"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="18.2" cy="16.5" r="1.6" fill="#009fe3" />
        </svg>
      );
    default: {
      const code = (ticker || brandKey || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
      if (code) {
        return (
          <span
            aria-hidden="true"
            style={{ color: accentColor || PALETTE.textSoft }}
            className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-control text-[11px] font-semibold tracking-tight"
          >
            {code}
          </span>
        );
      }
      return (
        <TrendingUp
          className="h-4 w-4 stroke-[1.75]"
          style={{ color: accentColor || PALETTE.brandBlue }}
          aria-hidden="true"
        />
      );
    }
  }
}

/** Marques dont le logo distant (noir ou marine) disparaît sur les surfaces de Krona. */
const DARK_REMOTE_LOGOS = new Set<string>(["lvmh"]);

export function PositionBrandIcon({
  brandKey,
  ticker,
  symbol,
  name,
  accentColor,
}: {
  brandKey?: PositionBrandKey;
  ticker?: string;
  symbol?: string;
  name?: string;
  accentColor?: string;
}) {
  const normalizedKey = brandKey?.toLowerCase() ?? "";
  const logoUrl = buildBrandLogoApiUrl({
    kind: "position",
    brandKey: normalizedKey || undefined,
    ticker,
    symbol,
    name,
  });
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  // Logo officiel trop sombre sur fond sombre : le dessin local se voit mieux
  const prefersLocalSvg = DARK_REMOTE_LOGOS.has(normalizedKey);

  if (!prefersLocalSvg && failedUrl !== logoUrl) {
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

  return (
    <PositionBrandFallbackSvg
      brandKey={normalizedKey || undefined}
      ticker={ticker}
      accentColor={accentColor}
    />
  );
}
