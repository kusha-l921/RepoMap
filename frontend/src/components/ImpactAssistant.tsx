"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  Eye,
  EyeOff,
  FileWarning,
  GitCommitHorizontal,
  KeyRound,
  Loader2,
  Lock,
  SearchCheck,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  DEFAULT_MODELS,
  PROVIDER_LABELS,
  type LlmProvider,
  type LocalLlmConfig,
} from "@/lib/llmConfig";
import type {
  CodeNode,
  EdgeProofStep,
  ImpactResponse,
  OverviewResponse,
} from "@/types/repomap";
import { AnimatedNumber } from "./ui/AnimatedNumber";
import { BlueprintCard } from "./ui/BlueprintCard";
import { MagneticButton } from "./ui/MagneticButton";

interface ImpactAssistantProps {
  overview: OverviewResponse;
  symbols: CodeNode[];
  selectedTargetId: string | null;
  impactResult: ImpactResponse | null;
  loading: boolean;
  error: string | null;
  llmConfig: LocalLlmConfig;
  openKeyPanelSignal?: number;
  onLlmConfigSave: (next: LocalLlmConfig) => void;
  onLlmConfigClear: () => void;
  onTargetChange: (nodeId: string | null) => void;
  onAnalyze: (query: string, targetNodeId: string | null, maxHops: number) => Promise<void>;
  onInspectNode: (nodeId: string) => void;
}

const MECHANISM_TERMS = new Set([
  "Signature / Return-Type Mismatch",
  "Symbol / Import Break",
  "State / Side-Effect Propagation",
  "API Contract Change",
]);

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+:\d+\])/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      const inner = part.slice(1, -1);
      if (/^\[[^\]]+:\d+\]$/.test(inner)) {
        return (
          <code
            key={idx}
            className="rounded-[2px] border border-[#3B82F6]/40 bg-[#0F172A] px-1.5 py-0.5 font-mono text-[11px] text-[#93C5FD]"
          >
            {inner}
          </code>
        );
      }
      return (
        <code
          key={idx}
          className="rounded-[2px] border border-[#232938] bg-[#12151D] px-1.5 py-0.5 font-mono text-[11px] text-[#3B82F6]"
        >
          {inner}
        </code>
      );
    }
    if (part.startsWith("[") && part.endsWith("]") && /:\d+\]$/.test(part)) {
      return (
        <code
          key={idx}
          className="rounded-[2px] border border-[#3B82F6]/40 bg-[#0F172A] px-1.5 py-0.5 font-mono text-[11px] text-[#93C5FD]"
        >
          {part}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      const inner = part.slice(2, -2);
      if (MECHANISM_TERMS.has(inner)) {
        return (
          <span
            key={idx}
            className="inline-flex items-center rounded-[2px] border border-[#EF4444]/40 bg-[#1C1114] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#FCA5A5]"
          >
            {inner}
          </span>
        );
      }
      return (
        <strong key={idx} className="font-semibold text-[#F3F3EF]">
          {inner}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function MarkdownReport({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[#9A9AA2]">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        if (line.startsWith("> ")) {
          return (
            <div
              key={idx}
              className="rounded-[2px] border border-[#F59E0B]/40 bg-[#1C160F] px-3 py-2 text-xs text-[#FCD34D]"
            >
              {renderInlineMarkdown(line.slice(2))}
            </div>
          );
        }
        if (line.startsWith("### ")) {
          return (
            <h4
              key={idx}
              className="mt-4 border-b border-[#1E2330] pb-1.5 text-sm font-semibold text-[#F3F3EF]"
            >
              {renderInlineMarkdown(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3 key={idx} className="mt-4 text-base font-semibold text-[#F3F3EF]">
              {renderInlineMarkdown(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#3B82F6]" />
              <span className="min-w-0 flex-1 text-[#F3F3EF]/90">
                {renderInlineMarkdown(line.slice(2))}
              </span>
            </div>
          );
        }
        return (
          <p key={idx} className="text-[#F3F3EF]/90">
            {renderInlineMarkdown(line)}
          </p>
        );
      })}
    </div>
  );
}

function formatEngineLabel(mode: ImpactResponse["synthesizer_mode"]): string {
  if (mode === "gemini") return "Gemini";
  if (mode === "groq") return "Groq";
  if (mode === "openai") return "OpenAI";
  if (mode === "ollama") return "Ollama";
  return "Built-in Structural";
}

export function ImpactAssistant({
  overview,
  symbols,
  selectedTargetId,
  impactResult,
  loading,
  error,
  llmConfig,
  openKeyPanelSignal = 0,
  onLlmConfigSave,
  onLlmConfigClear,
  onTargetChange,
  onAnalyze,
  onInspectNode,
}: ImpactAssistantProps) {
  const starterChips = useMemo(() => {
    const uniqueNames: string[] = [];
    for (const node of overview.high_risk_nodes) {
      const label = node.type === "file" ? node.file_path : node.name;
      if (!uniqueNames.includes(label)) {
        uniqueNames.push(label);
      }
      if (uniqueNames.length >= 3) break;
    }
    if (uniqueNames.length === 0) {
      return [
        "What breaks if I modify the core entry point?",
        "Which files depend on configuration or shared helpers?",
        "What happens if I change the main API routes?",
      ];
    }
    const prompts: string[] = [`What breaks if I modify ${uniqueNames[0]}?`];
    if (uniqueNames[1]) {
      prompts.push(`Which files are affected if ${uniqueNames[1]} changes?`);
    }
    if (uniqueNames[2]) {
      prompts.push(`What relies on ${uniqueNames[2]}?`);
    }
    return prompts;
  }, [overview.high_risk_nodes]);

  const [query, setQuery] = useState(starterChips[0] ?? "");
  const [maxHops, setMaxHops] = useState(3);
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [draftProvider, setDraftProvider] = useState<LlmProvider>(llmConfig.provider);
  const [draftKey, setDraftKey] = useState(llmConfig.apiKey);
  const [draftModel, setDraftModel] = useState(
    llmConfig.model || DEFAULT_MODELS[llmConfig.provider]
  );
  const [showSecret, setShowSecret] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  React.useEffect(() => {
    if (openKeyPanelSignal > 0) {
      setKeyPanelOpen(true);
    }
  }, [openKeyPanelSignal]);

  const hasSavedByok = llmConfig.provider !== "none" && Boolean(llmConfig.apiKey.trim());

  const handleProviderSelect = (nextProvider: LlmProvider) => {
    setDraftProvider(nextProvider);
    setDraftModel(DEFAULT_MODELS[nextProvider]);
    setSaveFeedback(null);
    if (nextProvider === "none") {
      setDraftKey("");
    }
  };

  const handleSaveKey = () => {
    if (draftProvider !== "none" && !draftKey.trim()) {
      setSaveFeedback("Enter an API key or switch to Free Built-in.");
      return;
    }
    onLlmConfigSave({
      provider: draftProvider,
      apiKey: draftKey,
      model: draftModel || DEFAULT_MODELS[draftProvider],
    });
    setSaveFeedback(
      draftProvider === "none"
        ? "Switched to Built-in Free Analyzer."
        : `Saved ${PROVIDER_LABELS[draftProvider]} key in browser localStorage.`
    );
  };

  const handleClearKey = () => {
    setDraftProvider("none");
    setDraftKey("");
    setDraftModel("");
    setShowSecret(false);
    onLlmConfigClear();
    setSaveFeedback("Cleared key from localStorage.");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;
    setEvidenceOpen(false);
    await onAnalyze(query.trim(), selectedTargetId, maxHops);
  };

  const symbolByQualified = useMemo(
    () => new Map(symbols.map((s) => [s.qualified_name, s.id])),
    [symbols]
  );

  const directProofs =
    impactResult?.edge_proof_chains.filter((p) => p.hop === 1) ?? [];
  const rippleProofs =
    impactResult?.edge_proof_chains.filter((p) => p.hop >= 2) ?? [];

  const targetConfidence =
    impactResult?.candidate_explanations[0]?.combined_score ??
    (impactResult?.match_score ? Math.min(100, Math.round(impactResult.match_score * 100)) : 85);

  const renderProofRow = (step: EdgeProofStep, idx: number, accent: "red" | "amber") => {
    const callerId = symbolByQualified.get(step.from_node);
    const calleeId = symbolByQualified.get(step.to_node);
    const borderClass =
      accent === "red"
        ? "border-[#EF4444]/35 bg-[#1C1114]"
        : "border-[#F59E0B]/35 bg-[#1C160F]";
    const badgeClass =
      accent === "red"
        ? "border-[#EF4444]/40 bg-black/40 text-[#FCA5A5]"
        : "border-[#F59E0B]/40 bg-black/40 text-[#FCD34D]";

    return (
      <div
        key={`${step.from_node}-${step.edge_type}-${step.to_node}-${step.hop}-${idx}`}
        className={`flex min-w-0 flex-col gap-2 rounded-[2px] border px-3 py-2 sm:flex-row sm:items-center sm:justify-between ${borderClass}`}
      >
        <div className="min-w-0 flex-1 break-words font-mono text-[11px] leading-relaxed text-[#F3F3EF]">
          <span className="font-semibold">{step.from_node}</span>{" "}
          <span className="text-[#9A9AA2]">
            [{step.from_file}:{step.from_line ?? "?"}]
          </span>{" "}
          <span className={`mx-1 inline-block rounded-[2px] border px-1.5 py-0.5 text-[10px] ${badgeClass}`}>
            ──{step.edge_type}──▶
          </span>{" "}
          <span className="font-semibold">{step.to_node}</span>{" "}
          <span className="text-[#9A9AA2]">[{step.to_file}]</span>
        </div>

        <button
          type="button"
          onClick={() => onInspectNode(callerId ?? calleeId ?? impactResult!.target_node.id)}
          className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-1 font-mono text-[10px] text-[#93C5FD] transition-colors hover:border-[#3B82F6] hover:text-white"
        >
          <span>Open in Map</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="min-w-0 space-y-5 overflow-hidden">
      {/* Guided Question Panel */}
      <BlueprintCard interactive={false} className="min-w-0 overflow-hidden border-l-2 border-l-[#3B82F6] p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6]">
              03 / SIMULATOR
            </p>
            <h2 className="mt-1 flex items-center gap-2 text-sm font-semibold text-[#F3F3EF]">
              <Sparkles className="h-4 w-4 text-[#3B82F6]" />
              Ask &ldquo;What Breaks?&rdquo;
            </h2>
            <p className="mt-0.5 text-xs text-[#9A9AA2]">
              Every answer includes full attribution, deterministic graph proof chains,
              and inspectable code evidence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTargetId ?? ""}
              onChange={(e) => onTargetChange(e.target.value || null)}
              className="max-w-xs truncate rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1.5 font-mono text-xs text-[#F3F3EF] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="">Auto-detect from question</option>
              {symbols.slice(0, 150).map((sym) => (
                <option key={sym.id} value={sym.id}>
                  {sym.qualified_name}
                </option>
              ))}
            </select>

            <select
              value={maxHops}
              onChange={(e) => setMaxHops(Number(e.target.value))}
              className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1.5 font-mono text-xs text-[#F3F3EF] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value={1}>Depth: 1 Step</option>
              <option value={2}>Depth: 2 Steps</option>
              <option value={3}>Depth: 3 Steps</option>
            </select>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-4 rounded-[2px] border border-[#232938] bg-[#12151D] p-2.5 focus-within:border-[#3B82F6]/60"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  if (query.trim() && !loading) {
                    setEvidenceOpen(false);
                    void onAnalyze(query.trim(), selectedTargetId, maxHops);
                  }
                }
              }}
              placeholder="e.g., What breaks if I change how user authentication or database connections work?"
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-[#F3F3EF] placeholder:text-[#8E8E9A]/70 focus:outline-none"
            />
            <MagneticButton
              type="submit"
              label="Check What Breaks"
              loadingLabel="Checking Impact..."
              isLoading={loading}
              disabled={loading || !query.trim()}
              icon={
                loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )
              }
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2330] px-2 pt-2 font-mono text-[10px]">
            <span
              className={`inline-flex items-center gap-1.5 ${
                hasSavedByok ? "text-[#6EE7B7]" : "text-[#8E8E9A]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-[1px] ${
                  hasSavedByok ? "bg-[#10B981]" : "bg-[#3B82F6]"
                }`}
              />
              {hasSavedByok
                ? `${PROVIDER_LABELS[llmConfig.provider]} Local Key`
                : "Built-in Structural"}
            </span>
            <span className="text-[#8E8E9A]">⌘ + Enter to run</span>
          </div>
        </form>

        {/* Collapsible BYOK AI Model & Private Key Bar */}
        <div className="mt-4 rounded-[2px] border border-[#232938] bg-[#12151D]">
          <button
            type="button"
            onClick={() => setKeyPanelOpen((v) => !v)}
            className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-[#161A24]"
          >
            <div className="flex flex-wrap items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span className="font-medium text-[#F3F3EF]">
                AI Model &amp; Private Key
              </span>
              {hasSavedByok ? (
                <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#10B981]/40 bg-[#0D1A16] px-2 py-0.5 font-mono text-[10px] text-[#6EE7B7]">
                  <Lock className="h-2.5 w-2.5" />
                  Using Your {PROVIDER_LABELS[llmConfig.provider]} Key · Stored Locally
                </span>
              ) : (
                <span className="rounded-[2px] border border-[#232938] bg-[#0D0F14] px-2 py-0.5 font-mono text-[10px] text-[#9A9AA2]">
                  Built-in Free Analyzer
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#9A9AA2]">
              {keyPanelOpen ? "Hide" : "Configure"}
              {keyPanelOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>

          {keyPanelOpen && (
            <div className="space-y-3 border-t border-[#232938] px-3.5 py-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["none", "gemini", "groq", "openai"] as LlmProvider[]).map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => handleProviderSelect(prov)}
                    className={`rounded-[2px] border px-3 py-1.5 text-xs font-medium transition-colors ${
                      draftProvider === prov
                        ? "border-[#3B82F6] bg-[#1D283A] text-[#F3F3EF]"
                        : "border-[#232938] bg-[#0D0F14] text-[#9A9AA2] hover:border-[#333D54] hover:text-[#F3F3EF]"
                    }`}
                  >
                    {PROVIDER_LABELS[prov]}
                  </button>
                ))}
              </div>

              {draftProvider !== "none" && (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9A9AA2]">
                      {PROVIDER_LABELS[draftProvider]} API Key
                    </label>
                    <div className="relative">
                      <input
                        type={showSecret ? "text" : "password"}
                        value={draftKey}
                        onChange={(e) => {
                          setDraftKey(e.target.value);
                          setSaveFeedback(null);
                        }}
                        placeholder={`Paste your ${PROVIDER_LABELS[draftProvider]} key...`}
                        autoComplete="off"
                        className="w-full rounded-[2px] border border-[#232938] bg-[#09090B] py-1.5 pl-3 pr-9 font-mono text-xs text-[#F3F3EF] placeholder:text-[#9A9AA2]/60 focus:border-[#3B82F6] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[2px] p-1 text-[#9A9AA2] hover:text-[#F3F3EF]"
                        aria-label={showSecret ? "Hide API key" : "Show API key"}
                      >
                        {showSecret ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9A9AA2]">
                      Model Name
                    </label>
                    <input
                      type="text"
                      value={draftModel}
                      onChange={(e) => {
                        setDraftModel(e.target.value);
                        setSaveFeedback(null);
                      }}
                      placeholder={DEFAULT_MODELS[draftProvider]}
                      className="w-full rounded-[2px] border border-[#232938] bg-[#09090B] px-3 py-1.5 font-mono text-xs text-[#F3F3EF] placeholder:text-[#9A9AA2]/60 focus:border-[#3B82F6] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveKey}
                    className="rounded-[2px] bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#3B82F6]"
                  >
                    Save Locally
                  </button>
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#232938] bg-[#0D0F14] px-3 py-1.5 text-xs font-medium text-[#9A9AA2] transition-colors hover:border-[#333D54] hover:text-[#F3F3EF]"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear Key
                  </button>
                  {saveFeedback && (
                    <span className="text-[11px] text-[#6EE7B7]">{saveFeedback}</span>
                  )}
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-[#9A9AA2]">
                🔒 Saved strictly in your browser&apos;s localStorage. Sent directly to
                the selected AI provider only when you run a query and never stored on
                our server.
              </p>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-[#9A9AA2]">TRY ASKING:</span>
          {starterChips.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => {
                setQuery(prompt);
                setEvidenceOpen(false);
                void onAnalyze(prompt, null, maxHops);
              }}
              className="inline-flex max-w-full items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1 text-left text-[11px] text-[#F3F3EF] transition-colors hover:border-[#333D54] hover:bg-[#161A24]"
              title={prompt}
            >
              <Sparkles className="h-3 w-3 shrink-0 text-[#3B82F6]" />
              <span className="truncate">{prompt}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-[2px] border border-[#EF4444]/40 bg-[#1C1114] px-3 py-2 text-xs text-[#FCA5A5]">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{error}</span>
          </div>
        )}
      </BlueprintCard>

      {/* 4-Stage XAI Results Dashboard */}
      {impactResult && (
        <div className="min-w-0 space-y-4">
          {/* Top Explainability Telemetry Strip */}
          <BlueprintCard interactive={false} className="min-w-0 overflow-hidden border-l-2 border-l-[#3B82F6] p-4">
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[11px] font-medium uppercase tracking-wider text-[#3B82F6]">
                  Matched Target
                </div>
                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectNode(impactResult.target_node.id)}
                    className="inline-flex max-w-full min-w-0 items-center gap-1 font-mono text-sm font-semibold text-[#F3F3EF] transition-colors hover:text-[#3B82F6]"
                    title={impactResult.target_node.qualified_name}
                  >
                    <span className="truncate">{impactResult.target_node.name}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  </button>
                  <span className="max-w-full truncate font-mono text-xs text-[#9A9AA2]">
                    ({impactResult.target_node.file_path}:
                    {impactResult.target_node.start_line})
                  </span>
                </div>
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#10B981]/40 bg-[#0D1A16] px-2.5 py-1 text-[#6EE7B7]">
                  <SearchCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Target Confidence:{" "}
                    <strong>{Math.round(targetConfidence)}%</strong>
                  </span>
                </span>
                <span className="shrink-0 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1 text-[#F3F3EF]">
                  Affected Files: <strong>{impactResult.affected_files.length}</strong>
                </span>
                <span
                  className="inline-flex max-w-full items-center gap-1.5 rounded-[2px] border border-[#3B82F6]/40 bg-[#0F172A] px-2.5 py-1 text-[#93C5FD]"
                  title={`${impactResult.pruned_subgraph_tokens.toLocaleString()} pruned tokens vs ${impactResult.full_repo_tokens.toLocaleString()} full-repo tokens`}
                >
                  <Zap className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
                  <span className="truncate">
                    Pruned Evidence:{" "}
                    <strong>
                      {impactResult.pruned_subgraph_tokens.toLocaleString()}
                    </strong>{" "}
                    vs {impactResult.full_repo_tokens.toLocaleString()} tokens (
                    <AnimatedNumber
                      value={impactResult.token_reduction_pct}
                      decimals={1}
                      suffix="%"
                    />{" "}
                    saved)
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1 text-[#F3F3EF]">
                  <Cpu className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
                  <span>
                    Engine: <strong>{formatEngineLabel(impactResult.synthesizer_mode)}</strong>
                  </span>
                </span>
              </div>
            </div>
          </BlueprintCard>

          {/* Panel A — Retrieval Attribution ("Why RepoMap Selected This Target") */}
          <BlueprintCard interactive={false} className="min-w-0 overflow-hidden p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F3F3EF]">
                  <SearchCheck className="h-4 w-4 shrink-0 text-[#3B82F6]" />
                  Why RepoMap Selected This Target
                </h3>
                <p className="mt-0.5 text-[11px] text-[#9A9AA2]">
                  Retrieval attribution splitting semantic code similarity vs. exact
                  symbol matching across top candidates
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {impactResult.candidate_explanations.map((cand, idx) => {
                const semanticShare = Math.min(100, Math.round(cand.semantic_score * 75));
                const lexicalShare = Math.min(
                  100 - semanticShare,
                  Math.round((cand.lexical_bonus / 0.25) * 25)
                );
                return (
                  <div
                    key={cand.node_id}
                    className={`min-w-0 rounded-[2px] border p-3 transition-colors duration-150 ${
                      idx === 0
                        ? "border-[#3B82F6]/50 border-l-2 border-l-[#3B82F6] bg-[#0F172A]/60"
                        : "border-[#232938] bg-[#12151D] hover:border-[#333D54]"
                    }`}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <span className="shrink-0 rounded-[2px] border border-[#232938] bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-[#9A9AA2]">
                          #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => onInspectNode(cand.node_id)}
                          className="min-w-0 truncate font-mono text-xs font-semibold text-[#F3F3EF] hover:text-[#3B82F6]"
                        >
                          {cand.qualified_name}
                        </button>
                        <span className="min-w-0 truncate font-mono text-[11px] text-[#9A9AA2]">
                          [{cand.file_path}:{cand.start_line}]
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-[#93C5FD]">
                        {Math.round(cand.combined_score)}% match
                      </span>
                    </div>

                    <div className="mt-2 h-2 w-full min-w-0 overflow-hidden rounded-[1px] bg-[#18181C]">
                      <div className="flex h-full w-full">
                        <div
                          className="h-full bg-[#3B82F6]"
                          style={{ width: `${semanticShare}%` }}
                          title={`Semantic similarity contribution (${Math.round(
                            cand.semantic_score * 100
                          )}%)`}
                        />
                        <div
                          className="h-full bg-[#10B981]"
                          style={{ width: `${lexicalShare}%` }}
                          title={`Exact symbol/path match bonus (+${cand.lexical_bonus.toFixed(
                            2
                          )})`}
                        />
                      </div>
                    </div>

                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="min-w-0 text-[#9A9AA2]">{cand.match_reason}</span>
                      <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] text-[#9A9AA2]">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-[1px] bg-[#3B82F6]" />
                          Semantic {Math.round(cand.semantic_score * 100)}%
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-[1px] bg-[#10B981]" />
                          Symbol +{Math.round((cand.lexical_bonus / 0.25) * 100)}%
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </BlueprintCard>

          {/* Panel B — Dependency Proof Chain ("Zero-Hallucination Graph Trace") */}
          <BlueprintCard interactive={false} className="min-w-0 overflow-hidden p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F3F3EF]">
                  <GitCommitHorizontal className="h-4 w-4 text-[#EF4444]" />
                  Dependency Proof Chain (Zero-Hallucination Graph Trace)
                </h3>
                <p className="mt-0.5 text-[11px] text-[#9A9AA2]">
                  Exact static AST CALLS / IMPORTS edges linking every impacted file to
                  your target
                </p>
              </div>
              <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-0.5 font-mono text-[11px] text-[#9A9AA2]">
                {impactResult.edge_proof_chains.length} verified edges
              </span>
            </div>

            {impactResult.edge_proof_chains.length === 0 ? (
              <p className="rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-2 text-xs text-[#9A9AA2]">
                No static incoming CALLS or IMPORTS edges point to this symbol.
              </p>
            ) : (
              <div className="space-y-4">
                {directProofs.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#EF4444]">
                      <FileWarning className="h-3.5 w-3.5" />
                      Direct Breakage (1 Step) · {directProofs.length}
                    </div>
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {directProofs.map((step, idx) => renderProofRow(step, idx, "red"))}
                    </div>
                  </div>
                )}

                {rippleProofs.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
                      <GitCommitHorizontal className="h-3.5 w-3.5" />
                      Ripple Effect (2+ Steps) · {rippleProofs.length}
                    </div>
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {rippleProofs.map((step, idx) => renderProofRow(step, idx, "amber"))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </BlueprintCard>

          {/* Panel C — Evidence-Cited Impact Analysis + Blind-Spot Disclosure */}
          <BlueprintCard interactive={false} className="min-w-0 overflow-hidden p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2330] pb-3">
              <h3 className="text-sm font-semibold text-[#F3F3EF]">
                Evidence-Cited Impact Analysis
              </h3>
              <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-0.5 font-mono text-[10px] uppercase text-[#9A9AA2]">
                Engine: {formatEngineLabel(impactResult.synthesizer_mode)}
              </span>
            </div>
            <MarkdownReport content={impactResult.explanation_markdown} />

            {impactResult.static_blind_spots.length > 0 && (
              <div className="mt-5 rounded-[2px] border border-[#F59E0B]/40 border-l-2 border-l-[#F59E0B] bg-[#1C160F] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#FCD34D]">
                  <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
                  Static Analysis Blind Spots (Manual Review Recommended)
                </div>
                <ul className="mt-2 space-y-1.5 text-xs text-[#FCD34D]/90">
                  {impactResult.static_blind_spots.map((spot, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                      <span>{spot}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </BlueprintCard>

          {/* Panel D — Collapsible Inspect Exact Code Evidence Sent to AI */}
          <BlueprintCard interactive={false} className="min-w-0 overflow-hidden">
            <button
              type="button"
              onClick={() => setEvidenceOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left text-xs transition-colors hover:bg-[#12151D]"
            >
              <span className="inline-flex min-w-0 items-center gap-2 font-medium text-[#F3F3EF]">
                <Code2 className="h-4 w-4 shrink-0 text-[#3B82F6]" />
                <span className="truncate">
                  Show Exact Prompt &amp; Code Snippets Sent to AI (
                  {impactResult.pruned_subgraph_tokens.toLocaleString()} tokens)
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-[#9A9AA2]">
                {evidenceOpen ? "Hide Evidence" : "Inspect Evidence"}
                {evidenceOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </span>
            </button>

            {evidenceOpen && (
              <div className="border-t border-[#1E2330] bg-[#09090B] p-4">
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[#F3F3EF]/90">
                  {impactResult.pruned_context_preview}
                </pre>
              </div>
            )}
          </BlueprintCard>
        </div>
      )}
    </div>
  );
}
