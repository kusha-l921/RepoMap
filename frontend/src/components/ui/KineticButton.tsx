"use client";

import React from "react";
import { ArrowRight } from "lucide-react";

interface KineticButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  loadingLabel?: string;
  isLoading?: boolean;
  icon?: React.ReactNode;
  showArrow?: boolean;
  variant?: "primary" | "secondary";
}

export function KineticButton({
  label,
  loadingLabel,
  isLoading = false,
  icon,
  showArrow = true,
  variant = "primary",
  className = "",
  disabled,
  ...rest
}: KineticButtonProps) {
  const baseStyles =
    variant === "primary"
      ? "bg-[#2563EB] hover:bg-[#3B82F6] text-[#F3F3EF] border border-[#3B82F6]/40"
      : "bg-[#18181C] hover:bg-[#202026] text-[#F3F3EF] border border-[#27272E] hover:border-[#383842]";

  const activeText = isLoading && loadingLabel ? loadingLabel : label;

  return (
    <button
      disabled={disabled || isLoading}
      className={`group relative inline-flex items-center justify-center gap-2 rounded-[2px] px-3.5 py-2 text-xs font-medium transition-colors duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${baseStyles} ${className}`}
      {...rest}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="relative inline-block overflow-hidden leading-none">
        <span className="block py-0.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-full">
          {activeText}
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-0 block translate-y-full py-0.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0"
        >
          {activeText}
        </span>
      </span>
      {showArrow && !isLoading && (
        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
      )}
    </button>
  );
}
