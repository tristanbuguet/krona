"use client";

import { useState } from "react";
import {
  ShoppingCart,
  Train,
  ArrowDownLeft,
  Gift,
  Store,
  Users,
  ShoppingBag,
  Home,
  HeartPulse,
  Utensils,
  Repeat,
  Ticket,
  Star,
  Cloud,
  Sparkles,
  Landmark,
  Receipt,
  Banknote,
} from "lucide-react";
import { CATEGORIES, CategoryKey } from "@/lib/categories";
import { buildBrandLogoApiUrl } from "@/lib/brandLogos";
import type { SubscriptionBrandKey } from "@/lib/financeTypes";
import { PALETTE } from "@/lib/palette";

export function BoursoBankLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 31 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M30.4004 0.0517578C30.5991 -0.0997255 30.8993 0.101661 30.8496 0.402344L27.792 17.5469H27.7949L24.5361 35.793C24.5359 36.0437 24.1857 36.0438 24.1357 35.8428V35.8447L18.4834 18.3896L0.222656 19.8516C0.0212473 19.8516 -0.0784181 19.6002 0.0732422 19.4512L15.6621 9.47656V9.47559L30.4004 0.0517578Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function CategoryBadgeIcon({
  categoryKey,
  color,
}: {
  categoryKey: CategoryKey;
  color?: string;
}) {
  const resolvedColor = color ?? CATEGORIES[categoryKey]?.color ?? PALETTE.mutedForeground;
  const props = { size: 16, strokeWidth: 1.75, style: { color: resolvedColor } };

  switch (categoryKey) {
    case "logement":
      return <Home {...props} />;
    case "courses":
      return <ShoppingCart {...props} />;
    case "restaurants":
      return <Utensils {...props} />;
    case "transports":
      return <Train {...props} />;
    case "abonnements":
      return <Repeat {...props} />;
    case "shopping":
      return <ShoppingBag {...props} />;
    case "sante":
      return <HeartPulse {...props} />;
    case "loisirs":
      return <Ticket {...props} />;
    case "remboursements":
      return <Users {...props} />;
    case "impots":
      return <Landmark {...props} />;
    case "frais_bancaires":
      return <Receipt {...props} />;
    case "retraits":
      return <Banknote {...props} />;
    case "revenus":
      return <ArrowDownLeft {...props} />;
    case "revenus_annexes":
      return <Store {...props} />;
    case "revenus_exceptionnels":
      return <Gift {...props} />;
    default:
      return <Star {...props} />;
  }
}

function BrandFallbackSvg({
  brandKey,
  color,
  className = "h-5 w-5",
}: {
  brandKey: SubscriptionBrandKey;
  color: string;
  className?: string;
}) {
  switch (brandKey) {
    case "spotify":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill={color} />
          <path
            d="M7.2 9.4c3.3-1 6.9-.8 9.9.7M7.9 12.6c2.7-.8 5.6-.6 8 .6M8.7 15.6c2-.6 4.2-.4 6 .5"
            stroke={PALETTE.background}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case "apple-one":
      return (
        <svg viewBox="0 0 24 24" className={className} fill={color} aria-hidden="true">
          <path d="M16.365 12.79c-.022-2.208 1.803-3.271 1.885-3.321-1.028-1.501-2.625-1.707-3.189-1.73-1.34-.136-2.641.8-3.324.8-.695 0-1.747-.786-2.882-.763-1.462.022-2.828.867-3.577 2.177-1.546 2.681-.393 6.625 1.09 8.791.741 1.06 1.608 2.244 2.742 2.202 1.11-.045 1.525-.71 2.866-.71 1.328 0 1.716.71 2.874.684 1.192-.019 1.94-.068 2.665-2.138.854-1.233 1.196-2.446 1.212-2.509-.026-.011-2.341-.893-2.362-3.483ZM14.185 6.27c.596-.741 1.003-1.751.891-2.77-.861.038-1.937.59-2.556 1.314-.546.634-1.036 1.674-.909 2.658.967.074 1.964-.48 2.574-1.202Z" />
        </svg>
      );
    case "icloud":
      return <Cloud className={className} strokeWidth={2} style={{ color }} />;
    case "basic-fit":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#FE7000" />
          <path
            d="M8.5 7.2h4.2c1.6 0 2.6.8 2.6 2.1 0 .9-.5 1.6-1.3 1.9 1.1.3 1.7 1.1 1.7 2.2 0 1.5-1.1 2.4-2.9 2.4H8.5V7.2Zm2.1 3.3h1.8c.6 0 1-.3 1-.9s-.4-.9-1-.9h-1.8v1.8Zm0 3.7h2c.7 0 1.1-.4 1.1-1s-.4-1-1.1-1h-2v2Z"
            fill={PALETTE.background}
          />
        </svg>
      );
    case "netflix":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path d="M6.5 3.5h3.2l4.6 12.6V3.5h3.2v17h-3.1L9.7 7.9v12.6H6.5v-17Z" fill="#E50914" />
        </svg>
      );
    case "google":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <path
            d="M21.35 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.25a4.49 4.49 0 0 1-1.95 2.95v2.45h3.15c1.85-1.7 2.9-4.21 2.9-7.26Z"
            fill="#4285F4"
          />
          <path
            d="M12 21.75c2.63 0 4.84-.87 6.45-2.36l-3.15-2.45c-.87.58-1.99.93-3.3.93-2.54 0-4.69-1.71-5.46-4.02H3.29v2.53A9.74 9.74 0 0 0 12 21.75Z"
            fill="#34A853"
          />
          <path
            d="M6.54 13.85a5.85 5.85 0 0 1 0-3.7V7.62H3.29a9.75 9.75 0 0 0 0 8.76l3.25-2.53Z"
            fill="#FBBC05"
          />
          <path
            d="M12 6.13c1.43 0 2.71.49 3.72 1.46l2.79-2.79C16.83 3.24 14.63 2.25 12 2.25a9.74 9.74 0 0 0-8.71 5.37l3.25 2.53c.77-2.31 2.92-4.02 5.46-4.02Z"
            fill="#EA4335"
          />
        </svg>
      );
    case "uber":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#18181B" stroke="#2e2e34" />
          <path
            d="M7.5 7.5v5.1c0 2.1 1.4 3.4 3.5 3.4s3.5-1.3 3.5-3.4V7.5h-1.8v5c0 1.2-.7 1.9-1.7 1.9s-1.7-.7-1.7-1.9v-5H7.5Zm8.3 2.7v5.6h1.7v-3.1c0-.9.5-1.4 1.3-1.4h.4V9.9h-.4c-.6 0-1 .3-1.3.8v-.5h-1.7Z"
            fill={PALETTE.foreground}
          />
        </svg>
      );
    case "youtube":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
          <rect x="2.2" y="5.2" width="19.6" height="13.6" rx="4" fill="#FF0000" />
          <path d="M10 9.1 15.6 12 10 14.9V9.1Z" fill="#ffffff" />
        </svg>
      );
    case "chatgpt":
      return <Sparkles className={className} strokeWidth={1.85} style={{ color }} />;
    default:
      return <Repeat className={className} strokeWidth={1.75} style={{ color }} />;
  }
}

export function SubscriptionBrandIcon({
  brandKey,
  name,
  color,
  className = "h-5 w-5",
}: {
  brandKey: SubscriptionBrandKey;
  name?: string;
  color: string;
  className?: string;
}) {
  const logoUrl = buildBrandLogoApiUrl({
    kind: "subscription",
    brandKey,
    name: name || brandKey,
  });
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (failedUrl !== logoUrl) {
    return (
      <img
        src={logoUrl}
        alt=""
        width={24}
        height={24}
        onError={() => setFailedUrl(logoUrl)}
        className={`${className} rounded-[5px] object-contain`}
      />
    );
  }

  return <BrandFallbackSvg brandKey={brandKey} color={color} className={className} />;
}
