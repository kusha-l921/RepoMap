"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, Sparkles, X } from "lucide-react";
import type { NodeDetailResponse } from "@/types/repomap";
import { KineticButton } from "./ui/KineticButton";

interface NodeInspectorDrawerProps {
  detail: NodeDetailResponse | null;
  loading: boolean;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onAskWhatBreaks: (nodeId: string) => void;
}

function getRiskPill(score: number) {
  if (score >= 70) {
    return {
      label: `High Risk (${Math.round(score)}/100)`,
      cls: "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]",
    };
  }
  if (score >= 40) {
    return {
      label: `Moderate (${Math.round(score)}/100)`,
      cls: "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]",
    };
  }
  return {
    label: `Low Risk (${Math.round(score)}/100)`,
    cls: "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]",
  };
}

const chipContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.02 },
  },
};

const chipItemVariants = {
  hidden: { opacity: 0, y: 4 },
  visible: { opacity: 1, y: 0 },
};

export function NodeInspectorDrawer({
  detail,
  loading,
  onClose,
  onSelectNode,
  onAskWhatBreaks,
}: NodeInspectorDrawerProps) {
  if (!detail && !loading) return null;

  const node = detail?.node;
  const sourceLines = node ? node.source_code.split("\n") : [];
  const riskPill = node ? getRiskPill(node.risk_score) : null;

  const usedByCount = detail?.upstream.length ?? 0;
  const reliesOnCount = detail?.downstream.length ?? 0;

  return (
    <motion.aside
      key="inspector-drawer"
      initial={{ x: 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 40, opacity: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 34 }}
      className="flex h-full w-full max-w-full shrink-0 flex-col overflow-y-auto border-t border-[#1E2330] bg-[#0D0F14] lg:w-[380px] lg:border-l lg:border-t-0"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[#1E2330] px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-[#9A9AA2]">
              {node?.type ?? "loading"}
            </span>
            {riskPill && (
              <span
                className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-medium ${riskPill.cls}`}
              >
                {riskPill.label}
              </span>
            )}
          </div>
          <h3
            className="mt-1.5 truncate font-mono text-sm font-semibold text-[#F3F3EF]"
            title={node?.qualified_name}
          >
            {node?.name ?? "Loading..."}
          </h3>
          {node && (
            <p
              className="mt-0.5 break-all font-mono text-[11px] text-[#9A9AA2]"
              title={`${node.file_path}:${node.start_line}-${node.end_line}`}
            >
              {node.file_path} · Lines {node.start_line}–{node.end_line}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-[2px] p-1.5 text-[#9A9AA2] transition-colors hover:bg-[#12151D] hover:text-[#F3F3EF]"
          aria-label="Close inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {loading && !detail ? (
        <div className="p-5 text-xs text-[#9A9AA2]">
          Loading code &amp; connected files...
        </div>
      ) : detail && node ? (
        <div className="flex-1 space-y-4 p-4">
          {/* Plain-English Impact Summary */}
          <div className="rounded-[2px] border border-[#232938] bg-[#12151D] p-3 text-xs text-[#9A9AA2]">
            <div className="font-medium text-[#F3F3EF]">
              Used by {usedByCount} {usedByCount === 1 ? "caller" : "callers"} · Relies
              on {reliesOnCount} {reliesOnCount === 1 ? "item" : "items"}
            </div>
            <p className="mt-1">
              {usedByCount > 0
                ? `${usedByCount} connected ${
                    usedByCount === 1 ? "place relies" : "places rely"
                  } on this code—editing it could break them.`
                : "Nothing else in this project calls this directly."}
            </p>
          </div>

          <KineticButton
            type="button"
            onClick={() => onAskWhatBreaks(node.id)}
            label='Ask "What Breaks?" About This'
            icon={<Sparkles className="h-3.5 w-3.5" />}
            className="w-full"
          />

          {/* Breaks if you edit this */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span
                className="flex items-center gap-1.5 text-xs font-semibold text-[#EF4444]"
                title="Files & functions that rely on this code"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Breaks if you edit this
              </span>
              <span className="font-mono text-[11px] text-[#9A9AA2]">
                {detail.upstream.length}
              </span>
            </div>
            {detail.upstream.length === 0 ? (
              <p className="rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2 text-xs text-[#9A9AA2]">
                No connected callers detected.
              </p>
            ) : (
              <motion.div
                key={`up-${node.id}`}
                variants={chipContainerVariants}
                initial="hidden"
                animate="visible"
                className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1"
              >
                {detail.upstream.map((item) => {
                  const isDirect = item.hop === 1;
                  return (
                    <motion.button
                      key={item.node.id}
                      variants={chipItemVariants}
                      type="button"
                      onClick={() => onSelectNode(item.node.id)}
                      title={`${item.node.file_path}:${
                        item.line_number ?? item.node.start_line
                      }`}
                      className={`inline-flex max-w-full items-center gap-1.5 rounded-[2px] border px-2 py-1 text-left text-xs transition-colors ${
                        isDirect
                          ? "border-[#EF4444]/40 bg-[#1C1114] text-[#FCA5A5] hover:border-[#EF4444]"
                          : "border-[#F59E0B]/40 bg-[#1C160F] text-[#FCD34D] hover:border-[#F59E0B]"
                      }`}
                    >
                      <span className="truncate font-mono">{item.node.name}</span>
                      <span className="shrink-0 rounded-[2px] bg-black/40 px-1 py-0.5 font-mono text-[10px]">
                        {isDirect ? "1s" : `${item.hop}s`}
                      </span>
                    </motion.button>
                  );
                })}
              </motion.div>
            )}
          </div>

          {/* Relies on these */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span
                className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981]"
                title="Other files & functions this code imports or calls"
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Relies on these
              </span>
              <span className="font-mono text-[11px] text-[#9A9AA2]">
                {detail.downstream.length}
              </span>
            </div>
            {detail.downstream.length === 0 ? (
              <p className="rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2 text-xs text-[#9A9AA2]">
                Doesn&apos;t call or import other project files.
              </p>
            ) : (
              <motion.div
                key={`down-${node.id}`}
                variants={chipContainerVariants}
                initial="hidden"
                animate="visible"
                className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto pr-1"
              >
                {detail.downstream.map((item) => (
                  <motion.button
                    key={item.node.id}
                    variants={chipItemVariants}
                    type="button"
                    onClick={() => onSelectNode(item.node.id)}
                    title={`${item.node.file_path}:${item.node.start_line}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-[2px] border border-[#10B981]/40 bg-[#0D1A16] px-2 py-1 text-left text-xs text-[#6EE7B7] transition-colors hover:border-[#10B981]"
                  >
                    <span className="truncate font-mono">{item.node.name}</span>
                  </motion.button>
                ))}
              </motion.div>
            )}
          </div>

          {/* Source Code Preview */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F3F3EF]">
                Code Preview
              </span>
              <span className="font-mono text-[10px] text-[#9A9AA2]">
                Lines {node.start_line}–{node.end_line}
              </span>
            </div>
            <div className="max-h-72 overflow-auto rounded-[2px] border border-[#232938] bg-[#090B10] p-3 font-mono text-[11px] leading-relaxed">
              {sourceLines.slice(0, 140).map((line, i) => (
                <div key={i} className="flex">
                  <span className="w-8 shrink-0 select-none pr-2.5 text-right text-[#52525B]">
                    {node.start_line + i}
                  </span>
                  <span className="whitespace-pre text-[#F3F3EF]">{line}</span>
                </div>
              ))}
              {sourceLines.length > 140 && (
                <div className="mt-2 text-[#9A9AA2]">
                  ... ({sourceLines.length - 140} more lines)
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </motion.aside>
  );
}
