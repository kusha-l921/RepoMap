"use client";

import React from "react";

interface BlueprintSchematicCardProps {
  indexTag: string;
  title: string;
  description: string;
  children: React.ReactNode;
}

export function BlueprintSchematicCard({
  indexTag,
  title,
  description,
  children,
}: BlueprintSchematicCardProps) {
  return (
    <div className="group relative overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14] p-4 transition-colors duration-150 hover:border-sky-400/60 hover:bg-[#12151D]">
      {/* Horizontal Blueprint Scanline Sweep on Hover */}
      <div
        aria-hidden="true"
        className="blueprint-scanline pointer-events-none absolute inset-x-0 top-0 z-20 h-[1px] bg-gradient-to-r from-transparent via-sky-400/70 to-transparent"
      />

      {/* 4 Sharp 10px L-Shaped Corner Calipers */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1.5 top-1.5 z-20 h-[10px] w-[10px] translate-x-0.5 translate-y-0.5 border-l-[1.5px] border-t-[1.5px] border-[#38BDF8] opacity-40 transition-all duration-200 ease-out group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-1.5 top-1.5 z-20 h-[10px] w-[10px] -translate-x-0.5 translate-y-0.5 border-r-[1.5px] border-t-[1.5px] border-[#38BDF8] opacity-40 transition-all duration-200 ease-out group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1.5 left-1.5 z-20 h-[10px] w-[10px] translate-x-0.5 -translate-y-0.5 border-b-[1.5px] border-l-[1.5px] border-[#38BDF8] opacity-40 transition-all duration-200 ease-out group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1.5 right-1.5 z-20 h-[10px] w-[10px] -translate-x-0.5 -translate-y-0.5 border-b-[1.5px] border-r-[1.5px] border-[#38BDF8] opacity-40 transition-all duration-200 ease-out group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100"
      />

      <div className="relative z-10 flex h-full flex-col justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-semibold tracking-wider text-[#38BDF8]">
            {indexTag}
          </div>
          <h3 className="mt-1 text-sm font-semibold text-[#F1F5F9]">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-[#8B95A8]">
            {description}
          </p>
        </div>

        <div className="rounded-[2px] border border-[#232938] bg-[#12151D] p-2.5">
          {children}
        </div>
      </div>
    </div>
  );
}
