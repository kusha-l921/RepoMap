"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, AlertCircle, GitFork, MessageSquareCode } from "lucide-react";
import {
  analyzeImpact,
  fetchGraph,
  fetchNodeDetail,
  fetchOverview,
  fetchSymbols,
  ingestRepository,
} from "@/lib/api";
import {
  clearGitHubSession,
  loadGitHubSession,
  saveGitHubSession,
  type LocalGitHubSession,
} from "@/lib/githubAuth";
import {
  clearLocalLlmConfig,
  EMPTY_LLM_CONFIG,
  loadLocalLlmConfig,
  saveLocalLlmConfig,
  type LocalLlmConfig,
} from "@/lib/llmConfig";
import {
  loadRecentRepos,
  recordRecentRepo,
  type RecentRepoEntry,
} from "@/lib/recentRepos";
import { ArchitectureOverview } from "@/components/ArchitectureOverview";
import { BlastRadiusGraph } from "@/components/BlastRadiusGraph";
import { ByokModal } from "@/components/ByokModal";
import { CommandPalette } from "@/components/CommandPalette";
import { ImpactAssistant } from "@/components/ImpactAssistant";
import { OnboardingHero } from "@/components/OnboardingHero";
import { RepoIngestBar } from "@/components/RepoIngestBar";
import { RepoIngestLoader } from "@/components/RepoIngestLoader";
import type {
  CodeNode,
  Granularity,
  GraphResponse,
  ImpactResponse,
  IngestResponse,
  NodeDetailResponse,
  OverviewResponse,
} from "@/types/repomap";

type TabId = "overview" | "graph" | "impact";

const TABS: Array<{
  id: TabId;
  indexTag: string;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "overview",
    indexTag: "01 / HOTSPOTS",
    label: "1. Overview & Hotspots",
    title: "Find the most critical files in this project",
    icon: Activity,
  },
  {
    id: "graph",
    indexTag: "02 / TOPOLOGY",
    label: "2. Dependency Map",
    title: "Click any file or function to see what it connects to",
    icon: GitFork,
  },
  {
    id: "impact",
    indexTag: "03 / SIMULATOR",
    label: '3. Ask "What Breaks?"',
    title: "Ask a plain-English question before editing code",
    icon: MessageSquareCode,
  },
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [repoInput, setRepoInput] = useState("");
  const [activeRepo, setActiveRepo] = useState<IngestResponse | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [symbols, setSymbols] = useState<CodeNode[]>([]);
  const [ingestLoading, setIngestLoading] = useState(false);
  const [loadingRepoLabel, setLoadingRepoLabel] = useState("");
  const [ingestError, setIngestError] = useState<string | null>(null);

  // Dependency Map tab state
  const [granularity, setGranularity] = useState<Granularity>("file");
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [hops, setHops] = useState(2);
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<NodeDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Ask "What Breaks?" tab state
  const [impactTargetId, setImpactTargetId] = useState<string | null>(null);
  const [impactResult, setImpactResult] = useState<ImpactResponse | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [openKeyPanelSignal, setOpenKeyPanelSignal] = useState(0);

  // Browser-local BYOK, GitHub token, Recent Repos, and Command Palette state
  const [llmConfig, setLlmConfig] = useState<LocalLlmConfig>(EMPTY_LLM_CONFIG);
  const [githubSession, setGithubSession] = useState<LocalGitHubSession | null>(null);
  const [recentRepos, setRecentRepos] = useState<RecentRepoEntry[]>([]);
  const [openPickerSignal, setOpenPickerSignal] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [byokModalOpen, setByokModalOpen] = useState(false);

  useEffect(() => {
    setLlmConfig(loadLocalLlmConfig());
    setGithubSession(loadGitHubSession());
    setRecentRepos(loadRecentRepos());
  }, []);

  const handleSaveLlmConfig = useCallback((next: LocalLlmConfig) => {
    const saved = saveLocalLlmConfig(next);
    setLlmConfig(saved);
  }, []);

  const handleClearLlmConfig = useCallback(() => {
    const cleared = clearLocalLlmConfig();
    setLlmConfig(cleared);
  }, []);

  const handleConnectedGitHub = useCallback((session: LocalGitHubSession) => {
    saveGitHubSession(session);
    setGithubSession(session);
  }, []);

  const handleDisconnectGitHub = useCallback(() => {
    clearGitHubSession();
    setGithubSession(null);
  }, []);

  const handleIngest = useCallback(
    async (source: string) => {
      setRepoInput(source);
      setLoadingRepoLabel(source);
      setIngestLoading(true);
      setIngestError(null);
      try {
        const res = await ingestRepository(source, githubSession?.token ?? null);
        setActiveRepo(res);
        setRecentRepos(
          recordRecentRepo({
            source,
            repoName: res.repo_name,
            filesParsed: res.files_parsed,
          })
        );
        setGranularity("file");
        setFocusNodeId(null);
        setSelectedDetail(null);
        setImpactTargetId(null);
        setImpactResult(null);
        setImpactError(null);
        setActiveTab("overview");

        const [ov, syms, gr] = await Promise.all([
          fetchOverview(),
          fetchSymbols(),
          fetchGraph({ granularity: "file", focusNode: null, hops: 2 }),
        ]);
        setOverview(ov);
        setSymbols(syms);
        setGraph(gr);
      } catch (err) {
        setIngestError(
          err instanceof Error
            ? err.message
            : "Could not map that repository. Please verify the URL and try again."
        );
      } finally {
        setIngestLoading(false);
      }
    },
    [githubSession]
  );

  const handleResetHome = () => {
    setActiveRepo(null);
    setOverview(null);
    setSymbols([]);
    setGraph(null);
    setFocusNodeId(null);
    setSelectedDetail(null);
    setImpactResult(null);
    setIngestError(null);
    setImpactError(null);
    setRepoInput("");
  };

  useEffect(() => {
    if (!overview) return;
    let cancelled = false;

    setGraphLoading(true);
    fetchGraph({ granularity, focusNode: focusNodeId, hops })
      .then((gr) => {
        if (!cancelled) {
          setGraph(gr);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGraphLoading(false);
        }
      });

    if (focusNodeId) {
      setDetailLoading(true);
      fetchNodeDetail(focusNodeId, hops)
        .then((detail) => {
          if (!cancelled) {
            setSelectedDetail(detail);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSelectedDetail(null);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setDetailLoading(false);
          }
        });
    } else {
      setSelectedDetail(null);
    }

    return () => {
      cancelled = true;
    };
  }, [overview, granularity, focusNodeId, hops]);

  const jumpToNodeInMap = useCallback((nodeId: string) => {
    if (nodeId.startsWith("func::") || nodeId.startsWith("class::")) {
      setGranularity("function");
    } else if (nodeId.startsWith("file::")) {
      setGranularity("file");
    }
    setFocusNodeId(nodeId);
    setActiveTab("graph");
  }, []);

  const handleGranularityChange = useCallback(
    (nextGran: Granularity) => {
      setGranularity(nextGran);
      if (
        nextGran === "file" &&
        focusNodeId &&
        (focusNodeId.startsWith("func::") || focusNodeId.startsWith("class::"))
      ) {
        const matched = symbols.find((s) => s.id === focusNodeId);
        if (matched) {
          setFocusNodeId(`file::${matched.file_path}`);
        }
      }
    },
    [focusNodeId, symbols]
  );

  const handleAnalyzeImpact = async (
    query: string,
    targetNodeId: string | null,
    maxHops: number
  ) => {
    setImpactLoading(true);
    setImpactError(null);
    try {
      const hasByok = llmConfig.provider !== "none" && Boolean(llmConfig.apiKey.trim());
      const res = await analyzeImpact({
        query,
        target_node_id: targetNodeId,
        max_hops: maxHops,
        llm_provider: hasByok ? llmConfig.provider : "none",
        llm_api_key: hasByok ? llmConfig.apiKey.trim() : null,
        llm_model: hasByok ? llmConfig.model.trim() || null : null,
      });
      setImpactResult(res);
    } catch (err) {
      setImpactError(
        err instanceof Error ? err.message : "Could not analyze impact right now."
      );
    } finally {
      setImpactLoading(false);
    }
  };

  const handleAskWhatBreaksFromNode = (nodeId: string) => {
    const node = symbols.find((s) => s.id === nodeId);
    const defaultQuery = node
      ? `What breaks if I modify ${node.type === "file" ? node.file_path : node.name}?`
      : "What breaks if I modify this code?";
    setImpactTargetId(nodeId);
    setActiveTab("impact");
    void handleAnalyzeImpact(defaultQuery, nodeId, 3);
  };

  const topRiskNodeId = overview?.high_risk_nodes[0]?.id ?? null;

  const showBlueprintLanding = !overview && !ingestLoading;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#09090B] text-[#F4F4F6]">
      {!showBlueprintLanding && (
        <RepoIngestBar
          hasOverview={Boolean(overview) && !ingestLoading}
          activeRepo={activeRepo}
          inputValue={repoInput}
          loading={ingestLoading}
          githubSession={githubSession}
          llmConfig={llmConfig}
          openPickerSignal={openPickerSignal}
          onInputChange={setRepoInput}
          onIngest={handleIngest}
          onResetHome={handleResetHome}
          onConnectedGitHub={handleConnectedGitHub}
          onDisconnectGitHub={handleDisconnectGitHub}
          onOpenAiSettings={() => setByokModalOpen(true)}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />
      )}

      <ByokModal
        open={byokModalOpen}
        llmConfig={llmConfig}
        onClose={() => setByokModalOpen(false)}
        onSave={handleSaveLlmConfig}
        onClear={handleClearLlmConfig}
      />

      <CommandPalette
        open={paletteOpen}
        repoLoaded={Boolean(overview)}
        symbols={symbols}
        granularity={granularity}
        onClose={() => setPaletteOpen(false)}
        onJumpToNode={jumpToNodeInMap}
        onSwitchTab={setActiveTab}
        onToggleGranularity={() =>
          handleGranularityChange(granularity === "file" ? "function" : "file")
        }
        onOpenByokSettings={() => {
          if (overview) {
            setActiveTab("impact");
            setOpenKeyPanelSignal((n) => n + 1);
          } else {
            setByokModalOpen(true);
          }
        }}
        onOpenGitHubConnect={() => {
          if (githubSession) {
            setOpenPickerSignal((n) => n + 1);
          } else {
            const connectBtn = Array.from(
              document.querySelectorAll<HTMLButtonElement>("header button")
            ).find((b) => b.textContent?.includes("Connect GitHub"));
            connectBtn?.click();
          }
        }}
      />

      {/* Gliding Electric Cobalt Tab Navigation */}
      {(overview || ingestLoading) && (
        <div className="border-b border-[#1E2330] bg-[#09090B]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-6">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = !ingestLoading && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={ingestLoading}
                  onClick={() => setActiveTab(tab.id)}
                  title={tab.title}
                  className={`relative inline-flex items-center gap-2 px-4 py-3 text-xs font-medium transition-colors ${
                    ingestLoading
                      ? "cursor-not-allowed text-[#8E8E9A]/45"
                      : isActive
                      ? "text-[#F3F3EF]"
                      : "text-[#8E8E9A] hover:text-[#F3F3EF]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      ingestLoading
                        ? "text-[#8E8E9A]/45"
                        : isActive
                        ? "text-[#3B82F6]"
                        : "text-[#8E8E9A]"
                    }`}
                  />
                  <span
                    className={`hidden font-mono text-[10px] sm:inline ${
                      ingestLoading ? "text-[#8E8E9A]/45" : "text-[#3B82F6]"
                    }`}
                  >
                    {tab.indexTag}
                  </span>
                  <span>{tab.label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-bar"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[#3B82F6]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          showBlueprintLanding
            ? "h-screen w-full overflow-hidden"
            : "mx-auto max-w-7xl px-6 py-6"
        }
      >
        {!showBlueprintLanding && ingestError && (
          <div className="mb-4 flex items-center gap-2.5 rounded-[2px] border border-[#EF4444]/40 bg-[#1C1114] px-4 py-3 text-xs text-[#FCA5A5]">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{ingestError}</span>
          </div>
        )}

        <AnimatePresence mode="wait">
          {ingestLoading ? (
            <motion.div
              key="loader"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            >
              <RepoIngestLoader repoLabel={loadingRepoLabel} />
            </motion.div>
          ) : !overview ? (
            <motion.div
              key="onboarding"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            >
              <OnboardingHero
                inputValue={repoInput}
                ingestError={ingestError}
                githubSession={githubSession}
                llmConfig={llmConfig}
                recentRepos={recentRepos}
                onInputChange={setRepoInput}
                onIngest={handleIngest}
                onResetHome={handleResetHome}
                onConnectedGitHub={handleConnectedGitHub}
                onDisconnectGitHub={handleDisconnectGitHub}
                onOpenAiSettings={() => setByokModalOpen(true)}
              />
            </motion.div>
          ) : (
            <motion.div
              key={`workspace-${activeTab}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.32, ease: "easeOut" }}
            >
              {activeTab === "overview" ? (
                <ArchitectureOverview
                  overview={overview}
                  symbols={symbols}
                  onSeeWhatBreaks={jumpToNodeInMap}
                />
              ) : activeTab === "graph" ? (
                <BlastRadiusGraph
                  graph={graph}
                  symbols={symbols}
                  topRiskNodeId={topRiskNodeId}
                  granularity={granularity}
                  focusNodeId={focusNodeId}
                  hops={hops}
                  selectedDetail={selectedDetail}
                  detailLoading={detailLoading}
                  graphLoading={graphLoading}
                  onGranularityChange={handleGranularityChange}
                  onFocusChange={setFocusNodeId}
                  onJumpToNode={jumpToNodeInMap}
                  onHopsChange={setHops}
                  onCloseDrawer={() => setSelectedDetail(null)}
                  onAskWhatBreaks={handleAskWhatBreaksFromNode}
                  onOpenCommandPalette={() => setPaletteOpen(true)}
                />
              ) : (
                <ImpactAssistant
                  overview={overview}
                  symbols={symbols}
                  selectedTargetId={impactTargetId}
                  impactResult={impactResult}
                  loading={impactLoading}
                  error={impactError}
                  llmConfig={llmConfig}
                  openKeyPanelSignal={openKeyPanelSignal}
                  onLlmConfigSave={handleSaveLlmConfig}
                  onLlmConfigClear={handleClearLlmConfig}
                  onTargetChange={setImpactTargetId}
                  onAnalyze={handleAnalyzeImpact}
                  onInspectNode={jumpToNodeInMap}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
