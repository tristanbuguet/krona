import { X } from "lucide-react";
import React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface CloseButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  iconSize?: number;
}

export const CloseButton = ({
  className,
  iconSize: _iconSize,
  onClick,
  ...props
}: CloseButtonProps) => {
  void _iconSize;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Fermer"
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-muted-foreground transition-colors duration-150 hover:bg-black/5 dark:hover:bg-control hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 cursor-pointer",
        className
      )}
      {...props}
    >
      <X size={16} strokeWidth={1.75} />
    </button>
  );
};
