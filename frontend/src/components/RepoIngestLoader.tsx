"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { RepoMapLogo } from "./RepoMapLogo";
import { BlueprintCard } from "./ui/BlueprintCard";

interface RepoIngestLoaderProps {
  repoLabel: string;
}

const TOTAL_CELLS = 32;

const STAGES = [
  {
    id: 0,
    tag: "01 // CLONE",
    title: "Shallow Git Fetch",
    description: "Cloning single-branch HEAD tree without tag or history bloat.",
  },
  {
    id: 1,
    tag: "02 // AST PARSE",
    title: "Static AST Extraction",
    description: "Extracting Python, TS & JS symbols, imports, and call edges.",
  },
  {
    id: 2,
    tag: "03 // TOPOLOGY",
    title: "Graph & Risk Index",
    description: "Computing NetworkX centrality, risk scores & local embeddings.",
  },
];

const LOG_LINES = [
  "> Cloning shallow repository tree from remote origin...",
  "> Extracting Tree-sitter & Python AST symbol definitions...",
  "> Resolving cross-file imports and qualified call bindings...",
  "> Computing NetworkX PageRank centrality and blast-radius scores...",
  "> Building local CPU semantic code index (bge-small-en-v1.5)...",
];

export function RepoIngestLoader({ repoLabel }: RepoIngestLoaderProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [logIndex, setLogIndex] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const diff = performance.now() - start;
      setElapsedMs(diff);
      if (diff >= 6000) {
        setStageIndex(2);
      } else if (diff >= 2200) {
        setStageIndex(1);
      } else {
        setStageIndex(0);
      }
      setLogIndex(Math.floor(diff / 2000) % LOG_LINES.length);
    }, 100);
    return () => clearInterval(timer);
  }, [repoLabel]);

  // Smoothly advance percentage inside each stage so the 32-cell matrix steps visibly
  const progressPct =
    stageIndex === 0
      ? Math.min(34, Math.max(8, Math.round(8 + (elapsedMs / 2200) * 26)))
      : stageIndex === 1
      ? Math.min(72, Math.round(34 + ((elapsedMs - 2200) / 3800) * 38))
      : Math.min(95, Math.round(72 + Math.min(1, (elapsedMs - 6000) / 8000) * 23));

  const filledCells = Math.max(
    1,
    Math.min(TOTAL_CELLS, Math.round((progressPct / 100) * TOTAL_CELLS))
  );
  const elapsedSeconds = (elapsedMs / 1000).toFixed(1).padStart(4, "0");

  return (
    <BlueprintCard
      interactive={false}
      className="border-l-2 border-l-[#38BDF8] p-6"
    >
      {/* Top Telemetry Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2330] pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <RepoMapLogo size={24} interactive={false} />
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-[1px] bg-[#38BDF8]" />
          <div className="min-w-0">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
              00 // INITIALIZING TOPOLOGY ENGINE
            </div>
            <h2
              className="mt-0.5 truncate font-mono text-sm font-semibold text-[#F3F3EF]"
              title={repoLabel}
            >
              {repoLabel}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1 text-[11px] text-[#8E8E9A]">
            STAGE 0{stageIndex + 1}/03
          </span>
          <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1 tabular-nums text-[#F3F3EF]">
            {elapsedSeconds}s
          </span>
        </div>
      </div>

      {/* 32-Cell Precision Telemetry Progress Bar */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
          <span className="tracking-wider text-[#8E8E9A]">PIPELINE PROGRESS</span>
          <span className="tabular-nums font-medium text-[#F3F3EF]">
            {progressPct}% · {elapsedSeconds}s
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="flex gap-[3px] rounded-[2px] border border-[#1E2330] bg-[#080A0E] p-1"
        >
          {Array.from({ length: TOTAL_CELLS }).map((_, idx) => {
            const isLeading = idx === filledCells - 1;
            const isReached = idx < filledCells - 1;
            return (
              <div
                key={idx}
                className={`h-3 flex-1 rounded-[1px] transition-colors duration-150 ${
                  isLeading
                    ? "bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.8)]"
                    : isReached
                    ? "bg-sky-500"
                    : "bg-[#151923]"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* 3-Column Unified Stage Grid */}
      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        {STAGES.map((stage) => {
          const isDone = stage.id < stageIndex;
          const isActive = stage.id === stageIndex;

          const borderAccent = isDone
            ? "border-l-2 border-l-[#10B981]"
            : isActive
            ? "border-l-2 border-l-[#38BDF8]"
            : "border-l-2 border-l-[#232938]";

          const statusLabel = isDone ? "DONE" : isActive ? "ACTIVE" : "QUEUED";
          const statusClass = isDone
            ? "border-[#10B981]/40 bg-[#0D1A16] text-[#10B981]"
            : isActive
            ? "border-[#38BDF8]/50 bg-[#0F172A] text-[#38BDF8]"
            : "border-[#232938] bg-[#090B10] text-[#8E8E9A]";

          return (
            <div
              key={stage.id}
              className={`rounded-[2px] border border-[#232938] bg-[#12151D] p-4 transition-colors duration-150 hover:border-[#333D54] ${borderAccent}`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className="font-semibold tracking-wider text-[#8E8E9A]">
                  {stage.tag}
                </span>
                <span
                  className={`rounded-[2px] border px-1.5 py-0.5 font-semibold ${statusClass}`}
                >
                  {statusLabel}
                </span>
              </div>
              <div className="mt-2 text-xs font-semibold text-[#F3F3EF]">
                {stage.title}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#8E8E9A]">
                {stage.description}
              </p>
            </div>
          );
        })}
      </div>

      {/* 1-Line Live Monospace Telemetry Ticker */}
      <div className="mt-4 flex items-center gap-2 overflow-hidden rounded-[2px] border border-[#1B202C] bg-[#090B10] px-3.5 py-2.5 font-mono text-[11px]">
        <AnimatePresence mode="wait">
          <motion.span
            key={logIndex}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.16 }}
            className="truncate text-[#38BDF8]"
          >
            {LOG_LINES[logIndex]}
          </motion.span>
        </AnimatePresence>
        <span aria-hidden="true" className="shrink-0 animate-pulse text-[#38BDF8]">
          ▋
        </span>
      </div>
    </BlueprintCard>
  );
}
