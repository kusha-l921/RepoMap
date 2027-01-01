"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Box,
  CornerDownLeft,
  FileCode2,
  FunctionSquare,
  GitFork,
  KeyRound,
  Layers,
  MessageSquareCode,
  Search,
  X,
} from "lucide-react";
import type { CodeNode, Granularity } from "@/types/repomap";

type PaletteActionItem =
  | {
      kind: "action";
      id: string;
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      run: () => void;
    }
  | {
      kind: "symbol";
      id: string;
      node: CodeNode;
      run: () => void;
    };

interface CommandPaletteProps {
  open: boolean;
  repoLoaded: boolean;
  symbols: CodeNode[];
  granularity: Granularity;
  onClose: () => void;
  onJumpToNode: (nodeId: string) => void;
  onSwitchTab: (tab: "overview" | "graph" | "impact") => void;
  onToggleGranularity: () => void;
  onOpenByokSettings: () => void;
  onOpenGitHubConnect: () => void;
}

function fuzzyMatches(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  return qi === q.length;
}

function getRiskBadge(score: number) {
  if (score >= 70) {
    return "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]";
  }
  if (score >= 40) {
    return "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]";
  }
  return "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]";
}

export function CommandPalette({
  open,
  repoLoaded,
  symbols,
  granularity,
  onClose,
  onJumpToNode,
  onSwitchTab,
  onToggleGranularity,
  onOpenByokSettings,
  onOpenGitHubConnect,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  const items: PaletteActionItem[] = useMemo(() => {
    const q = query.trim();

    const quickActions: PaletteActionItem[] = [];
    if (repoLoaded) {
      quickActions.push(
        {
          kind: "action",
          id: "act-overview",
          title: "Switch to Overview",
          subtitle: "01 / HOTSPOTS · KPI metrics, chart & critical files",
          icon: Activity,
          run: () => {
            onSwitchTab("overview");
            onClose();
          },
        },
        {
          kind: "action",
          id: "act-graph",
          title: "Switch to Dependency Map",
          subtitle: "02 / TOPOLOGY · Interactive blast-radius canvas",
          icon: GitFork,
          run: () => {
            onSwitchTab("graph");
            onClose();
          },
        },
        {
          kind: "action",
          id: "act-impact",
          title: "Switch to What-If Simulator",
          subtitle: "03 / SIMULATOR · Ask what breaks with XAI citations",
          icon: MessageSquareCode,
          run: () => {
            onSwitchTab("impact");
            onClose();
          },
        },
        {
          kind: "action",
          id: "act-granularity",
          title: "Toggle Files / Functions View",
          subtitle: `Currently in ${
            granularity === "file" ? "Files View" : "Functions View"
          }`,
          icon: Layers,
          run: () => {
            onToggleGranularity();
            onSwitchTab("graph");
            onClose();
          },
        }
      );
    }

    quickActions.push(
      {
        kind: "action",
        id: "act-byok",
        title: "Configure AI Key (BYOK)",
        subtitle: "Manage Gemini, Groq, or OpenAI key in localStorage",
        icon: KeyRound,
        run: () => {
          onOpenByokSettings();
          onClose();
        },
      },
      {
        kind: "action",
        id: "act-github",
        title: "Connect GitHub",
        subtitle: "Open GitHub token & private repository access",
        icon: GitFork,
        run: () => {
          onOpenGitHubConnect();
          onClose();
        },
      }
    );

    const matchedActions = quickActions.filter(
      (a) =>
        a.kind === "action" &&
        (fuzzyMatches(q, a.title) || fuzzyMatches(q, a.subtitle))
    );

    const matchedSymbols: PaletteActionItem[] = repoLoaded
      ? symbols
          .filter(
            (s) =>
              fuzzyMatches(q, s.name) ||
              fuzzyMatches(q, s.qualified_name) ||
              fuzzyMatches(q, s.file_path)
          )
          .slice(0, q ? 16 : 8)
          .map((node) => ({
            kind: "symbol",
            id: `sym-${node.id}`,
            node,
            run: () => {
              onJumpToNode(node.id);
              onClose();
            },
          }))
      : [];

    return q ? [...matchedSymbols, ...matchedActions] : [...matchedActions, ...matchedSymbols];
  }, [
    query,
    repoLoaded,
    symbols,
    granularity,
    onClose,
    onJumpToNode,
    onSwitchTab,
    onToggleGranularity,
    onOpenByokSettings,
    onOpenGitHubConnect,
  ]);

  useEffect(() => {
    setSelectedIndex((prev) =>
      items.length === 0 ? 0 : Math.min(prev, items.length - 1)
    );
  }, [items.length]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        items.length === 0 ? 0 : (prev + 1) % items.length
      );
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
      );
      return;
    }
    if (e.key === "Enter" && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onKeyDown={handleKeyDown}
        className="w-full max-w-2xl overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14] shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-[#1E2330] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#3B82F6]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={
              repoLoaded
                ? "Jump to any file, function, or command..."
                : "Search quick actions..."
            }
            className="min-w-0 flex-1 bg-transparent text-sm text-[#F3F3EF] placeholder:text-[#8E8E9A] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#232938] bg-[#12151D] px-1.5 py-0.5 font-mono text-[10px] text-[#8E8E9A] hover:border-[#333D54] hover:text-[#F3F3EF]"
            aria-label="Close command palette"
          >
            ESC
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] p-1 text-[#8E8E9A] hover:text-[#F3F3EF]"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[56vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#8E8E9A]">
              No matching files, functions, or commands found.
            </div>
          ) : (
            <div className="space-y-1">
              {items.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                if (item.kind === "action") {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={item.run}
                      className={`flex w-full items-center justify-between gap-3 rounded-[2px] px-3 py-2.5 text-left transition-colors duration-150 ${
                        isSelected
                          ? "border border-[#3B82F6]/50 border-l-2 border-l-[#3B82F6] bg-[#12151D]"
                          : "border border-transparent hover:border-[#232938] hover:bg-[#12151D]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[#232938] bg-[#09090B] text-[#3B82F6]">
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[#F3F3EF]">
                            {item.title}
                          </div>
                          <div className="truncate font-mono text-[11px] text-[#8E8E9A]">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-[#8E8E9A]">
                        ACTION
                      </span>
                    </button>
                  );
                }

                const node = item.node;
                const Icon =
                  node.type === "file"
                    ? FileCode2
                    : node.type === "class"
                    ? Box
                    : FunctionSquare;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={item.run}
                    className={`flex w-full items-center justify-between gap-3 rounded-[2px] px-3 py-2 text-left transition-colors duration-150 ${
                      isSelected
                        ? "border border-[#3B82F6]/50 border-l-2 border-l-[#3B82F6] bg-[#12151D]"
                        : "border border-transparent hover:border-[#232938] hover:bg-[#12151D]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[#232938] bg-[#09090B] text-[#8E8E9A]">
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-mono text-xs font-medium text-[#F3F3EF]">
                            {node.name}
                          </span>
                          <span className="rounded-[2px] border border-[#232938] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#8E8E9A]">
                            {node.type}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[11px] text-[#8E8E9A]">
                          {node.file_path}:{node.start_line}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium ${getRiskBadge(
                          node.risk_score
                        )}`}
                      >
                        Risk {Math.round(node.risk_score)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#3B82F6]">
                        Jump to Map
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#1E2330] bg-[#09090B] px-4 py-2 font-mono text-[10px] text-[#8E8E9A]">
          <span>↑↓ Navigate · Enter to jump · Esc to close</span>
          <span className="inline-flex items-center gap-1">
            <CornerDownLeft className="h-3 w-3" />
            Quick Jump
          </span>
        </div>
      </div>
    </div>
  );
}
