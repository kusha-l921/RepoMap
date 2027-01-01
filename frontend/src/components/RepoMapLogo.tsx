import React from "react";

interface RepoMapLogoProps {
  size?: number;
  interactive?: boolean;
  className?: string;
}

export function RepoMapLogo({
  size = 32,
  interactive = true,
  className = "",
}: RepoMapLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Sharp architectural container tile */}
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="2"
        fill="#0E121B"
        stroke="#263044"
        strokeWidth="1"
        className={
          interactive
            ? "transition-colors duration-200 group-hover:stroke-[#38BDF8]"
            : undefined
        }
      />

      {/* Top-left & bottom-right 3px CAD registration ticks */}
      <path
        d="M1 4V1H4"
        stroke="#38BDF8"
        strokeWidth="1.2"
        strokeLinecap="square"
      />
      <path
        d="M32 35H35V32"
        stroke="#38BDF8"
        strokeWidth="1.2"
        strokeLinecap="square"
      />

      {/* Vertical AST spine (x=10) */}
      <line
        x1="10"
        y1="10"
        x2="10"
        y2="26"
        stroke="#38BDF8"
        strokeWidth="2"
        strokeLinecap="square"
      />

      {/* Angular Cobalt "R" dependency loop & downstream blast branch */}
      <path
        d="M10 10H22L25 14L22 18H10"
        stroke="#3B82F6"
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M17.5 18L26 26"
        stroke="#3B82F6"
        strokeWidth="2"
        strokeLinecap="square"
      />

      {/* Spine nodes in Drafting Cyan */}
      <circle cx="10" cy="10" r="2.4" fill="#38BDF8" />
      <circle cx="10" cy="18" r="2.4" fill="#38BDF8" />
      <circle cx="10" cy="26" r="2.4" fill="#38BDF8" />

      {/* Relay node in Electric Cobalt */}
      <circle cx="25" cy="14" r="2.3" fill="#3B82F6" />

      {/* Subtle hover ring + Terminal leaf node in Phosphor Emerald */}
      {interactive && (
        <circle
          cx="26"
          cy="26"
          r="4.2"
          fill="#10B981"
          fillOpacity="0"
          className="transition-all duration-200 group-hover:fill-opacity-25"
        />
      )}
      <circle
        cx="26"
        cy="26"
        r="2.5"
        fill="#10B981"
        className={
          interactive
            ? "transition-transform duration-200 origin-[26px_26px] group-hover:scale-110"
            : undefined
        }
      />
    </svg>
  );
}

interface RepoMapBrandProps {
  subtitle?: string;
  showSubtitle?: boolean;
  interactive?: boolean;
  className?: string;
}

export function RepoMapBrand({
  subtitle = "CODEBASE TOPOLOGY",
  showSubtitle = true,
  interactive = true,
  className = "",
}: RepoMapBrandProps) {
  return (
    <div className={`flex min-w-0 items-center gap-2.5 ${className}`}>
      <RepoMapLogo size={32} interactive={interactive} />
      <div className="min-w-0">
        <div className="text-[17px] font-semibold leading-tight tracking-tight">
          <span className="text-[#F3F3EF]">Repo</span>
          <span className="text-[#38BDF8]">Map</span>
        </div>
        {showSubtitle && subtitle && (
          <div className="truncate font-mono text-[10px] tracking-wider text-[#8E8E9A]">
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
