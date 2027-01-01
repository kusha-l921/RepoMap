"use client";

import React, { useRef } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { ArrowRight } from "lucide-react";

interface MagneticButtonProps {
  label: string;
  loadingLabel?: string;
  isLoading?: boolean;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  variant?: "primary" | "secondary";
  icon?: React.ReactNode;
  className?: string;
  onClick?: () => void;
  title?: string;
}

export function MagneticButton({
  label,
  loadingLabel,
  isLoading = false,
  disabled = false,
  type = "button",
  variant = "primary",
  icon,
  className = "",
  onClick,
  title,
}: MagneticButtonProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const pullX = useSpring(rawX, { stiffness: 320, damping: 22 });
  const pullY = useSpring(rawY, { stiffness: 320, damping: 22 });

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || isLoading) return;
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 6;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 6;
    rawX.set(Math.max(-6, Math.min(6, dx)));
    rawY.set(Math.max(-6, Math.min(6, dy)));
  };

  const handlePointerLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const activeLabel = isLoading && loadingLabel ? loadingLabel : label;
  const variantClasses =
    variant === "primary"
      ? "bg-[#2563EB] text-[#F3F3EF] hover:bg-[#3B82F6] border border-transparent"
      : "bg-[#16161C] text-[#F3F3EF] border border-[#1F1F26] hover:border-[#3B82F6]/60 hover:bg-[#1B1B23]";

  return (
    <motion.button
      ref={btnRef}
      type={type}
      disabled={disabled}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{ x: pullX, y: pullY }}
      title={title}
      className={`group relative inline-flex shrink-0 items-center justify-center gap-2 rounded-[2px] px-3.5 py-2 text-xs font-medium transition-colors duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses} ${className}`}
    >
      {icon}
      <span className="relative inline-block h-4 overflow-hidden leading-4">
        <span className="block transition-transform duration-200 ease-out group-hover:-translate-y-full">
          {activeLabel}
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-full block transition-transform duration-200 ease-out group-hover:-translate-y-full"
        >
          {activeLabel}
        </span>
      </span>
      {!isLoading && (
        <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1" />
      )}
    </motion.button>
  );
}
