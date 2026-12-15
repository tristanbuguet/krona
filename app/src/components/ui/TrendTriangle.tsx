"use client";

import { twMerge } from "tailwind-merge";

interface TrendTriangleProps {
  direction: "up" | "down";
  className?: string;
}

export function TrendTriangle({
  direction,
  className,
}: TrendTriangleProps) {
  return (
    <svg
      viewBox="0 0 10 8"
      fill="currentColor"
      aria-hidden="true"
      className={twMerge("h-2 w-2 shrink-0", className)}
    >
      {direction === "up" ? (
        <path d="M5 0.5L9.5 7.5H0.5L5 0.5Z" />
      ) : (
        <path d="M5 7.5L0.5 0.5H9.5L5 7.5Z" />
      )}
    </svg>
  );
}
