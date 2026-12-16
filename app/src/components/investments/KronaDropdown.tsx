"use client";

import { Dropdown } from "@/components/ui/Dropdown";

interface KronaDropdownProps<T extends string> {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onChange: (value: T) => void;
}

/** Champ déroulant de la fenêtre d'ordre : variante « field » du Dropdown partagé. */
export function KronaDropdown<T extends string>({
  label,
  options,
  value,
  isOpen,
  onToggle,
  onClose,
  onChange,
}: KronaDropdownProps<T>) {
  return (
    <Dropdown
      variant="field"
      label={label}
      ariaLabel={label}
      options={options}
      value={value}
      onChange={onChange}
      isOpen={isOpen}
      onOpenChange={(open) => (open ? onToggle() : onClose())}
      menuWidth={184}
    />
  );
}
