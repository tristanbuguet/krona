"use client";

import { ReactNode } from "react";
import Link from "next/link";

interface DataRowProps {
  icon: ReactNode;
  accentColor?: string;
  iconVariant?: "boxed" | "raw";
  title: string;
  subtitle?: string;
  rightPrimary?: string;
  rightPrimaryClassName?: string;
  rightSecondary?: ReactNode;
  rightSecondaryClassName?: string;
  rightInline?: boolean;
  rightAction?: ReactNode;
  onClick?: (e: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>) => void;
  /** Lien de navigation : la ligne devient un <Link> (prioritaire sur onClick). */
  href?: string;
  ariaLabel?: string;
  dataOperationRow?: string;
  className?: string;
}

export function DataRow({
  icon,
  accentColor: _accentColor,
  iconVariant = "boxed",
  title,
  subtitle,
  rightPrimary,
  rightPrimaryClassName = "text-foreground",
  rightSecondary,
  rightSecondaryClassName,
  rightInline = false,
  rightAction,
  onClick,
  href,
  ariaLabel,
  dataOperationRow,
  className = "",
}: DataRowProps) {
  void _accentColor;
  const isInteractive = Boolean(onClick || href);
  const interactiveClasses = isInteractive
    ? "cursor-pointer hover:bg-control active:scale-[0.99] focus-visible:outline-none focus-visible:bg-control"
    : "";
  const rootClassName = `group flex items-center justify-between gap-3 rounded-[12px] px-2.5 py-2.5 -mx-2.5 transition-colors duration-150 ${interactiveClasses} ${className}`;

  const content = (
    <>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {iconVariant === "boxed" ? (
          <div
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262629] bg-[#1b1b1e]"
          >
            {icon}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="flex h-9 w-7 shrink-0 items-center justify-center"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium text-foreground">
            {title}
          </p>
          {subtitle && (
            <p className="truncate text-[12px] text-subtle tabular-nums">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {(rightPrimary !== undefined || rightSecondary || rightAction) && (
        <div className="flex shrink-0 items-center gap-2.5 text-right tabular-nums">
          {(rightPrimary !== undefined || rightSecondary) && (
            <>
              {rightInline ? (
                <div className="flex items-baseline justify-end gap-1">
                  {rightPrimary !== undefined && (
                    <span
                      className={`text-[14px] font-medium ${rightPrimaryClassName}`}
                    >
                      {rightPrimary}
                    </span>
                  )}
                  {rightSecondary && (
                    <span
                      className={`text-[11px] ${rightSecondaryClassName ?? "text-[#858589]"}`}
                    >
                      {rightSecondary}
                    </span>
                  )}
                </div>
              ) : (
                <div>
                  {rightPrimary !== undefined && (
                    <p
                      className={`text-[14px] font-medium ${rightPrimaryClassName}`}
                    >
                      {rightPrimary}
                    </p>
                  )}
                  {rightSecondary && (
                    <p
                      className={`text-[11px] mt-0.5 ${rightSecondaryClassName ?? "text-subtle"}`}
                    >
                      {rightSecondary}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          {rightAction}
        </div>
      )}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-label={ariaLabel}
        data-operation-row={dataOperationRow}
        className={rootClassName}
      >
        {content}
      </Link>
    );
  }

  return (
    <div
      data-operation-row={dataOperationRow}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      aria-label={ariaLabel}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick(e);
              }
            }
          : undefined
      }
      className={rootClassName}
    >
      {content}
    </div>
  );
}
