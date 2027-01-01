"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  GitFork,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import type { CodeNode, OverviewResponse } from "@/types/repomap";
import { AnimatedNumber } from "./ui/AnimatedNumber";
import { MagneticButton } from "./ui/MagneticButton";

interface ArchitectureOverviewProps {
  overview: OverviewResponse;
  symbols: CodeNode[];
  onSeeWhatBreaks: (nodeId: string) => void;
}

const LANGUAGE_META: Record<string, { bar: string; dot: string }> = {
  python: { bar: "bg-[#3B82F6]", dot: "bg-[#3B82F6]" },
  typescript: { bar: "bg-[#6366F1]", dot: "bg-[#6366F1]" },
  javascript: { bar: "bg-[#F59E0B]", dot: "bg-[#F59E0B]" },
};

function getRiskMeta(score: number) {
  if (score >= 70) {
    return {
      label: "High Risk",
      badgeClass: "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]",
      barClass: "bg-[#EF4444]",
      hex: "#EF4444",
    };
  }
  if (score >= 40) {
    return {
      label: "Moderate",
      badgeClass: "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]",
      barClass: "bg-[#F59E0B]",
      hex: "#F59E0B",
    };
  }
  return {
    label: "Low Risk",
    badgeClass: "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]",
    barClass: "bg-[#10B981]",
    hex: "#10B981",
  };
}

function formatImpactNote(inDegree: number, score: number): string {
  if (inDegree <= 0) {
    return "Leaf item—few or no other parts of the repo depend on it";
  }
  const noun = inDegree === 1 ? "part" : "parts";
  if (score >= 70) {
    return `${inDegree} ${noun} depend on this—editing it has a wide blast radius`;
  }
  if (score >= 40) {
    return `${inDegree} ${noun} depend on this—review callers before editing`;
  }
  return `${inDegree} ${noun} depend on this`;
}

export function ArchitectureOverview({
  overview,
  symbols,
  onSeeWhatBreaks,
}: ArchitectureOverviewProps) {
  const [showLoops, setShowLoops] = useState(false);
  const [tableFilter, setTableFilter] = useState("");
  const [scopeMode, setScopeMode] = useState<"all" | "files">("all");
  const [hoveredBarId, setHoveredBarId] = useState<string | null>(null);

  const totalLangPct =
    Object.values(overview.languages).reduce((acc, n) => acc + n, 0) || 100;
  const totalSymbols = overview.functions_mapped + overview.classes_mapped;
  const loopCount = overview.circular_dependencies.length;

  const topRiskFiles = useMemo(() => {
    const fileNodes = symbols
      .filter((s) => s.type === "file")
      .sort((a, b) => b.risk_score - a.risk_score || b.in_degree - a.in_degree);
    if (fileNodes.length > 0) return fileNodes.slice(0, 6);
    return overview.high_risk_nodes.slice(0, 6);
  }, [symbols, overview.high_risk_nodes]);

  const hoveredBarNode = useMemo(
    () => topRiskFiles.find((n) => n.id === hoveredBarId) ?? null,
    [topRiskFiles, hoveredBarId]
  );

  const filteredHotspots = useMemo(() => {
    const pool =
      scopeMode === "files"
        ? symbols
            .filter((s) => s.type === "file")
            .sort((a, b) => b.risk_score - a.risk_score || b.in_degree - a.in_degree)
        : symbols.length > 0
        ? [...symbols].sort(
            (a, b) => b.risk_score - a.risk_score || b.in_degree - a.in_degree
          )
        : overview.high_risk_nodes;

    const q = tableFilter.trim().toLowerCase();
    const matched = q
      ? pool.filter(
          (n) =>
            n.name.toLowerCase().includes(q) ||
            n.qualified_name.toLowerCase().includes(q) ||
            n.file_path.toLowerCase().includes(q)
        )
      : pool;

    return matched.slice(0, 15);
  }, [scopeMode, symbols, overview.high_risk_nodes, tableFilter]);

  return (
    <div className="space-y-5">
      {/* Unified Summary + Integrated Byte-Weighted Language Proportion Bar */}
      <div className="overflow-hidden rounded-[2px] border border-[#1E2330] border-l-2 border-l-[#3B82F6] bg-[#0D0F14]">
        <div className="p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6]">
              01 / HOTSPOTS · REPOSITORY SUMMARY
            </p>
            <span className="font-mono text-[11px] text-[#8E8E9A]">
              {overview.full_repo_tokens.toLocaleString()} FULL-REPO TOKENS
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#F3F3EF]">
            This repository contains{" "}
            <strong className="font-semibold">
              {overview.files_parsed.toLocaleString()} files
            </strong>{" "}
            and{" "}
            <strong className="font-semibold">
              {totalSymbols.toLocaleString()} functions &amp; classes
            </strong>{" "}
            wired by{" "}
            <strong className="font-semibold">
              {overview.total_edges.toLocaleString()} dependencies
            </strong>
            . Byte-weighted language composition is computed from application source code.
          </p>

          <div className="mt-3.5 flex flex-wrap gap-2">
            {Object.entries(overview.languages).map(([lang, pct]) => {
              const dot = LANGUAGE_META[lang]?.dot ?? "bg-[#10B981]";
              return (
                <span
                  key={lang}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-0.5 text-[11px] text-[#F3F3EF]"
                >
                  <span className={`h-1.5 w-1.5 rounded-[1px] ${dot}`} />
                  <span className="capitalize">{lang}</span>
                  <span className="font-mono text-[#8E8E9A]">
                    {Number(pct).toFixed(1)}%
                  </span>
                </span>
              );
            })}
          </div>
        </div>

        {/* Byte-accurate Language Bar integrated cleanly along bottom edge */}
        <div className="flex h-1.5 w-full overflow-hidden bg-[#12151D]">
          {Object.entries(overview.languages).map(([lang, pct], idx) => {
            const widthPct = (pct / totalLangPct) * 100;
            const style = LANGUAGE_META[lang]?.bar ?? "bg-[#10B981]";
            return (
              <motion.div
                key={lang}
                style={{ width: `${widthPct}%`, transformOrigin: "left" }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.55, delay: idx * 0.06, ease: "easeOut" }}
                className={`h-full ${style}`}
                title={`${lang}: ${Number(pct).toFixed(1)}% of source bytes`}
              />
            );
          })}
        </div>
      </div>

      {/* Unified 4-Column Telemetry Strip */}
      <div className="grid grid-cols-1 divide-y divide-[#1E2330] overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14] sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
        <div className="border-l-2 border-l-[#3B82F6] p-5 transition-colors duration-150 hover:bg-[#12151D]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8E8E9A]">
            <span>Source Files</span>
            <FileCode2 className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#F3F3EF]">
            <AnimatedNumber value={overview.files_parsed} />
          </div>
          <p className="mt-1 text-xs text-[#8E8E9A]">
            Parsed Python, JS &amp; TS modules
          </p>
        </div>

        <div className="border-l-2 border-l-[#6366F1] p-5 transition-colors duration-150 hover:bg-[#12151D]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8E8E9A]">
            <span>Functions &amp; Classes</span>
            <Boxes className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#F3F3EF]">
            <AnimatedNumber value={totalSymbols} />
          </div>
          <p className="mt-1 text-xs text-[#8E8E9A]">
            {overview.functions_mapped.toLocaleString()} fn ·{" "}
            {overview.classes_mapped.toLocaleString()} cls
          </p>
        </div>

        <div className="border-l-2 border-l-[#10B981] p-5 transition-colors duration-150 hover:bg-[#12151D]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8E8E9A]">
            <span>Code Connections</span>
            <GitFork className="h-4 w-4 text-[#10B981]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[#F3F3EF]">
            <AnimatedNumber value={overview.total_edges} />
          </div>
          <p className="mt-1 text-xs text-[#8E8E9A]">
            Imports, definitions &amp; call edges
          </p>
        </div>

        <div
          className={`border-l-2 p-5 transition-colors duration-150 hover:bg-[#12151D] ${
            loopCount === 0 ? "border-l-[#10B981]" : "border-l-[#F59E0B]"
          }`}
        >
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#8E8E9A]">
            <span>Circular Loops</span>
            {loopCount === 0 ? (
              <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
            ) : (
              <RefreshCw className="h-4 w-4 text-[#F59E0B]" />
            )}
          </div>
          {loopCount === 0 ? (
            <>
              <div className="mt-2 font-mono text-xl font-semibold tracking-tight text-[#10B981]">
                0 loops (Healthy)
              </div>
              <p className="mt-1 text-xs text-[#8E8E9A]">
                Clean one-way import topology
              </p>
            </>
          ) : (
            <>
              <div className="mt-2 flex items-center justify-between">
                <span className="font-mono text-xl font-semibold tracking-tight text-[#F59E0B]">
                  <AnimatedNumber value={loopCount} />{" "}
                  {loopCount === 1 ? "loop" : "loops"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowLoops((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2 py-1 text-[11px] font-medium text-[#F59E0B] transition-colors hover:bg-[#F59E0B]/20"
                >
                  {showLoops ? "Hide" : "Inspect"}
                  {showLoops ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-xs text-[#8E8E9A]">
                Cyclic file import chains
              </p>
            </>
          )}
        </div>
      </div>

      {/* Expandable Circular Loops List */}
      {loopCount > 0 && showLoops && (
        <div className="rounded-[2px] border border-[#F59E0B]/40 bg-[#0D0F14] p-4">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
            <AlertTriangle className="h-4 w-4" />
            Circular Import Loops Detected
          </div>
          <div className="space-y-2">
            {overview.circular_dependencies.map((cycle, idx) => (
              <div
                key={idx}
                className="truncate rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2 font-mono text-xs text-[#F59E0B]"
                title={cycle.join(" → ")}
              >
                {cycle.join(" → ")}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Interactive Hotspot Bar Chart */}
      <div className="rounded-[2px] border border-[#1E2330] bg-[#0D0F14] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F3F3EF]">
              <BarChart3 className="h-4 w-4 text-[#3B82F6]" />
              Hotspot Distribution (Top 6 Files)
            </h2>
            <p className="mt-0.5 text-[11px] text-[#8E8E9A]">
              {hoveredBarNode
                ? `${hoveredBarNode.file_path} · ${hoveredBarNode.in_degree} inbound callers · ${hoveredBarNode.out_degree} outbound dependencies`
                : "Hover a bar to preview inbound/outbound counts, or click to jump into 02 / TOPOLOGY"}
            </p>
          </div>
          <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-0.5 font-mono text-[10px] text-[#8E8E9A]">
            RISK SCORE 0–100
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {topRiskFiles.map((node, idx) => {
            const risk = getRiskMeta(node.risk_score);
            const barPct = Math.max(8, Math.round(node.risk_score));
            return (
              <button
                key={node.id}
                type="button"
                onMouseEnter={() => setHoveredBarId(node.id)}
                onMouseLeave={() => setHoveredBarId(null)}
                onClick={() => onSeeWhatBreaks(node.id)}
                className="group block w-full rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2.5 text-left transition-colors duration-150 hover:border-[#333D54] hover:bg-[#161A24]"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="truncate font-medium text-[#F3F3EF] group-hover:text-[#93C5FD]">
                    {node.file_path}
                  </span>
                  <span className="shrink-0 text-[#8E8E9A]">
                    in:{node.in_degree} · out:{node.out_degree} ·{" "}
                    <strong style={{ color: risk.hex }}>
                      {Math.round(node.risk_score)}
                    </strong>
                  </span>
                </div>
                <div className="mt-1.5">
                  <svg
                    viewBox="0 0 100 4"
                    preserveAspectRatio="none"
                    className="h-1.5 w-full overflow-hidden rounded-[1px] bg-[#09090B]"
                  >
                    <motion.rect
                      x={0}
                      y={0}
                      height={4}
                      rx={0}
                      fill={risk.hex}
                      initial={{ width: 0 }}
                      animate={{ width: barPct }}
                      transition={{
                        duration: 0.45,
                        delay: idx * 0.05,
                        ease: "easeOut",
                      }}
                    />
                  </svg>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Critical Modules Table */}
      <div className="overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14]">
        <div className="flex flex-col gap-3 border-b border-[#1E2330] px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <div>
              <h2 className="text-sm font-semibold text-[#F3F3EF]">
                Critical Modules (&ldquo;Handle With Care&rdquo;)
              </h2>
              <p className="text-xs text-[#8E8E9A]">
                Ranked by incoming callers and PageRank centrality
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E9A]" />
              <input
                type="text"
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filter files or symbols..."
                className="w-48 rounded-[2px] border border-[#232938] bg-[#12151D] py-1.5 pl-8 pr-2.5 font-mono text-xs text-[#F3F3EF] placeholder:text-[#8E8E9A]/70 focus:border-[#3B82F6] focus:outline-none sm:w-56"
              />
            </div>

            <div className="inline-flex rounded-[2px] border border-[#232938] bg-[#12151D] p-0.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setScopeMode("files")}
                className={`rounded-[2px] px-2.5 py-1 transition-colors ${
                  scopeMode === "files"
                    ? "bg-[#1D2434] text-[#F3F3EF]"
                    : "text-[#8E8E9A] hover:text-[#F3F3EF]"
                }`}
              >
                Files Only
              </button>
              <button
                type="button"
                onClick={() => setScopeMode("all")}
                className={`rounded-[2px] px-2.5 py-1 transition-colors ${
                  scopeMode === "all"
                    ? "bg-[#1D2434] text-[#F3F3EF]"
                    : "text-[#8E8E9A] hover:text-[#F3F3EF]"
                }`}
              >
                All Symbols
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1E2330] bg-[#12151D] font-mono text-[11px] font-medium uppercase tracking-wider text-[#8E8E9A]">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">File / Function</th>
                <th className="px-4 py-3">Used By</th>
                <th className="px-4 py-3">Impact Risk</th>
                <th className="px-4 py-3 text-right">Explore</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2330]">
              {filteredHotspots.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center font-mono text-xs text-[#8E8E9A]"
                  >
                    No files or symbols match &ldquo;{tableFilter}&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredHotspots.map((node, index) => {
                  const risk = getRiskMeta(node.risk_score);
                  const impactNote = formatImpactNote(node.in_degree, node.risk_score);
                  const usedByLabel =
                    node.in_degree === 1
                      ? "1 caller"
                      : `${node.in_degree} callers`;

                  return (
                    <tr
                      key={node.id}
                      className="group relative transition-colors duration-150 hover:bg-[#12151D]"
                    >
                      <td className="relative px-4 py-3.5 font-mono text-[#8E8E9A]">
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 w-[3px] origin-center scale-y-0 bg-[#3B82F6] transition-transform duration-150 group-hover:scale-y-100"
                        />
                        {String(index + 1).padStart(2, "0")}
                      </td>
                      <td className="max-w-[340px] px-4 py-3.5">
                        <div className="flex items-center gap-2 transition-transform duration-150 group-hover:translate-x-1">
                          <span
                            className="truncate font-mono text-xs font-semibold text-[#F3F3EF]"
                            title={node.qualified_name}
                          >
                            {node.name}
                          </span>
                          <span className="shrink-0 rounded-[2px] border border-[#232938] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#8E8E9A]">
                            {node.type}
                          </span>
                        </div>
                        <div
                          className="mt-0.5 truncate font-mono text-[11px] text-[#8E8E9A] transition-transform duration-150 group-hover:translate-x-1"
                          title={`${node.file_path}:${node.start_line}`}
                        >
                          {node.file_path}:{node.start_line}
                        </div>
                      </td>
                      <td className="max-w-[260px] px-4 py-3.5">
                        <span className="inline-flex rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-0.5 font-mono text-[11px] font-medium text-[#F3F3EF]">
                          {usedByLabel}
                        </span>
                        <div
                          className="mt-1 truncate text-[11px] text-[#8E8E9A]"
                          title={impactNote}
                        >
                          {impactNote}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 w-20 overflow-hidden rounded-[1px] bg-[#1E2330]">
                            <motion.div
                              className={`h-full rounded-[1px] ${risk.barClass}`}
                              style={{
                                width: `${Math.max(6, node.risk_score)}%`,
                                transformOrigin: "left",
                              }}
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{
                                duration: 0.45,
                                delay: index * 0.025,
                                ease: "easeOut",
                              }}
                            />
                          </div>
                          <span className="w-7 font-mono font-medium text-[#F3F3EF]">
                            {Math.round(node.risk_score)}
                          </span>
                          <span
                            className={`rounded-[2px] border px-2 py-0.5 text-[10px] font-medium ${risk.badgeClass}`}
                          >
                            {risk.label}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <MagneticButton
                          variant="secondary"
                          label="See What Breaks"
                          onClick={() => onSeeWhatBreaks(node.id)}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
