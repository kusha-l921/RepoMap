"use client";

import React from "react";

interface BlueprintCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  interactive?: boolean;
}

export function BlueprintCard({
  children,
  className = "",
  interactive = true,
  ...rest
}: BlueprintCardProps) {
  return (
    <div
      className={`group relative rounded-[2px] border border-[#1E2330] bg-[#0D0F14] transition-colors duration-150 ${
        interactive ? "hover:border-[#333D54]" : ""
      } ${className}`}
      {...rest}
    >
      {/* 4 subtle 8px architectural + registration ticks */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-[4px] -top-[4px] z-20 flex h-2 w-2 items-center justify-center font-mono text-[9px] leading-none text-[#2E374C] transition-colors duration-150 group-hover:text-[#38BDF8]"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-[4px] -top-[4px] z-20 flex h-2 w-2 items-center justify-center font-mono text-[9px] leading-none text-[#2E374C] transition-colors duration-150 group-hover:text-[#38BDF8]"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[4px] -left-[4px] z-20 flex h-2 w-2 items-center justify-center font-mono text-[9px] leading-none text-[#2E374C] transition-colors duration-150 group-hover:text-[#38BDF8]"
      >
        +
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[4px] -right-[4px] z-20 flex h-2 w-2 items-center justify-center font-mono text-[9px] leading-none text-[#2E374C] transition-colors duration-150 group-hover:text-[#38BDF8]"
      >
        +
      </span>

      {/* 4 sharp 10px L-brackets animating cleanly on hover */}
      {interactive && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-20 h-[10px] w-[10px] border-l-2 border-t-2 border-[#38BDF8] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 z-20 h-[10px] w-[10px] border-r-2 border-t-2 border-[#38BDF8] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 z-20 h-[10px] w-[10px] border-b-2 border-l-2 border-[#38BDF8] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 right-0 z-20 h-[10px] w-[10px] border-b-2 border-r-2 border-[#38BDF8] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          />
        </>
      )}

      {children}
    </div>
  );
}
