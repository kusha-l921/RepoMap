"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  FolderGit2,
  KeyRound,
  Lock,
  Search,
} from "lucide-react";
import type { LocalGitHubSession } from "@/lib/githubAuth";
import { PROVIDER_LABELS, type LocalLlmConfig } from "@/lib/llmConfig";
import type { RecentRepoEntry } from "@/lib/recentRepos";
import type { GitHubRepoItem } from "@/types/repomap";
import { BlueprintSchematicCard } from "./BlueprintSchematicCard";
import { GitHubAuthButton } from "./GitHubAuthButton";
import { RepoMapBrand } from "./RepoMapLogo";

interface OnboardingHeroProps {
  inputValue: string;
  ingestError: string | null;
  githubSession: LocalGitHubSession | null;
  llmConfig: LocalLlmConfig;
  recentRepos: RecentRepoEntry[];
  onInputChange: (val: string) => void;
  onIngest: (slug: string) => Promise<void>;
  onResetHome: () => void;
  onConnectedGitHub: (session: LocalGitHubSession) => void;
  onDisconnectGitHub: () => void;
  onOpenAiSettings: () => void;
}

export function OnboardingHero({
  inputValue,
  ingestError,
  githubSession,
  llmConfig,
  recentRepos,
  onInputChange,
  onIngest,
  onResetHome,
  onConnectedGitHub,
  onDisconnectGitHub,
  onOpenAiSettings,
}: OnboardingHeroProps) {
  const [reposOpen, setReposOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!reposOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setReposOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [reposOpen]);

  const filteredRepos = useMemo(() => {
    const list = githubSession?.repos ?? [];
    const q = repoSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        (r.language ?? "").toLowerCase().includes(q)
    );
  }, [githubSession, repoSearch]);

  const hasByok = llmConfig.provider !== "none" && Boolean(llmConfig.apiKey.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;
    await onIngest(inputValue.trim());
  };

  const handlePickRepo = (repo: GitHubRepoItem) => {
    const target = repo.clone_url || repo.full_name;
    setReposOpen(false);
    onInputChange(repo.full_name);
    void onIngest(target);
  };

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#08090C] text-[#F1F5F9]">
      {/* Inset Blueprint Console Frame */}
      <div
        className="relative m-3 flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0B0E14]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(56, 189, 248, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 189, 248, 0.045) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      >
        {/* 4 Corner Precision + Registration Marks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1 top-0.5 z-30 font-mono text-[11px] leading-none text-sky-400/70"
        >
          +
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-1 top-0.5 z-30 font-mono text-[11px] leading-none text-sky-400/70"
        >
          +
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 left-1 z-30 font-mono text-[11px] leading-none text-sky-400/70"
        >
          +
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0.5 right-1 z-30 font-mono text-[11px] leading-none text-sky-400/70"
        >
          +
        </span>

        {/* Top X-Axis Coordinate Ruler Strip */}
        <div
          aria-hidden="true"
          className="flex h-5 shrink-0 items-center justify-between border-b border-[#1A2233] bg-[#080B10]/90 px-6 font-mono text-[9px] tracking-widest text-[#8B95A8]/60"
        >
          <div className="flex items-center gap-8">
            <span>00</span>
            <span>10</span>
            <span>20</span>
            <span>30</span>
          </div>
          <span>X-AXIS // AST</span>
          <div className="hidden items-center gap-8 sm:flex">
            <span>40</span>
            <span>50</span>
            <span>60</span>
          </div>
        </div>

        {/* Left Y-Axis Coordinate Ruler Strip */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-9 left-0 top-5 z-20 hidden w-5 flex-col items-center justify-between border-r border-[#1A2233] bg-[#080B10]/80 py-6 font-mono text-[8px] text-[#8B95A8]/55 sm:flex"
        >
          <span>00</span>
          <span>10</span>
          <span className="-rotate-90 whitespace-nowrap tracking-widest">
            Y-AXIS // GRAPH
          </span>
          <span>20</span>
          <span>30</span>
        </div>

        {/* Slim Console Header */}
        <header className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-[#1D2433] bg-[#0B0E14]/90 px-6 sm:pl-10">
          <button
            type="button"
            onClick={onResetHome}
            className="group flex items-center gap-3 text-left transition-opacity hover:opacity-95"
            title="RepoMap CAD Console"
          >
            <RepoMapBrand showSubtitle={false} />
            <span className="hidden rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-0.5 font-mono text-[10px] tracking-wider text-[#38BDF8] sm:inline-block">
              SYS.V2 // STATIC-AST
            </span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAiSettings}
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-1.5 font-mono text-[11px] font-medium transition-colors ${
                hasByok
                  ? "border-[#10B981]/50 bg-[#0D1A16] text-[#10B981] hover:border-[#10B981]"
                  : "border-[#232938] bg-[#12151D] text-[#8B95A8] hover:border-sky-400/50 hover:text-[#F1F5F9]"
              }`}
              title="Configure local Gemini, Groq, or OpenAI key"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {hasByok ? `AI: ${PROVIDER_LABELS[llmConfig.provider]}` : "AI Key"}
              </span>
            </button>

            <GitHubAuthButton
              session={githubSession}
              onConnected={onConnectedGitHub}
              onDisconnect={onDisconnectGitHub}
            />
          </div>
        </header>

        {/* Center Drafting Body: Precision Command Launcher + 3 Schematic Cards */}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-evenly gap-4 py-3 sm:pl-5">
          {/* Precision Command & Target Launcher */}
          <div className="mx-auto w-full max-w-3xl px-6">
            <div className="mb-2 font-mono text-[11px] tracking-wider text-sky-400/90">
              TARGET REPOSITORY // ENTER PUBLIC GITHUB URL OR SELECT FROM CONNECTED
              ACCOUNT
            </div>

            <form onSubmit={handleSubmit} className="relative">
              <div className="flex items-center gap-2 rounded-[2px] border border-[#232938] bg-[#0F131C] p-1.5 transition-all focus-within:border-sky-400 focus-within:shadow-[0_0_0_3px_rgba(56,189,248,0.12)]">
                <span className="pl-2.5 font-mono text-sm font-bold text-[#38BDF8]">
                  &gt;
                </span>
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => onInputChange(e.target.value)}
                  placeholder="https://github.com/owner/repo or owner/repo"
                  className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-xs text-[#F1F5F9] placeholder:text-[#8B95A8]/60 focus:outline-none sm:text-sm"
                />

                {githubSession && (
                  <div className="relative" ref={dropdownRef}>
                    <button
                      type="button"
                      onClick={() => setReposOpen((v) => !v)}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-3 font-mono text-[11px] font-medium text-[#F1F5F9] transition-colors hover:border-sky-400/60"
                    >
                      <FolderGit2 className="h-3.5 w-3.5 text-[#38BDF8]" />
                      <span className="hidden sm:inline">
                        My Repos ({githubSession.repos.length})
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-[#8B95A8]" />
                    </button>

                    {reposOpen && (
                      <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-3rem)] overflow-hidden rounded-[2px] border border-[#232938] bg-[#0D0F14] text-left shadow-2xl sm:w-96">
                        <div className="border-b border-[#1E2330] p-2.5">
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B95A8]" />
                            <input
                              type="text"
                              value={repoSearch}
                              onChange={(e) => setRepoSearch(e.target.value)}
                              placeholder="Search private and public repos..."
                              autoFocus
                              className="w-full rounded-[2px] border border-[#232938] bg-[#12151D] py-1.5 pl-8 pr-2.5 font-mono text-xs text-[#F1F5F9] placeholder:text-[#8B95A8]/60 focus:border-sky-400 focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="max-h-56 overflow-y-auto p-1.5">
                          {filteredRepos.length === 0 ? (
                            <div className="px-3 py-4 text-center font-mono text-xs text-[#8B95A8]">
                              No matching repositories found.
                            </div>
                          ) : (
                            filteredRepos.map((repo) => (
                              <button
                                key={repo.full_name}
                                type="button"
                                onClick={() => handlePickRepo(repo)}
                                className="flex w-full items-center justify-between gap-2 rounded-[2px] px-2.5 py-2 text-left transition-colors hover:bg-[#12151D]"
                              >
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span className="truncate font-mono text-xs font-medium text-[#F1F5F9]">
                                    {repo.full_name}
                                  </span>
                                  {repo.private && (
                                    <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                                  )}
                                </span>
                                {repo.language && (
                                  <span className="shrink-0 font-mono text-[10px] text-[#8B95A8]">
                                    {repo.language}
                                  </span>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!inputValue.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[2px] bg-sky-500 px-5 text-xs font-semibold text-[#06090F] transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Initialize Map</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>

            {ingestError && (
              <div className="mt-2.5 flex items-center gap-2 rounded-[2px] border border-[#F43F5E]/40 bg-[#1C1114] px-3 py-2 text-xs text-[#FDA4AF]">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#F43F5E]" />
                <span className="truncate">{ingestError}</span>
              </div>
            )}

            {recentRepos.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="text-[#8B95A8]">RECENT:</span>
                {recentRepos.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => void onIngest(item.slug)}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-0.5 text-[#F1F5F9] transition-colors hover:border-sky-400/60 hover:text-[#38BDF8]"
                  >
                    <span>{item.slug}</span>
                    <span className="text-[#8B95A8]">↗</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3 Blueprint Schematic Cards */}
          <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 px-6 md:grid-cols-3 md:gap-5">
            {/* Card 01 // AST EXTRACTION */}
            <BlueprintSchematicCard
              indexTag="01 // AST EXTRACTION"
              title="Deterministic Symbol Wiring"
              description="Parses Python, TypeScript & JS ASTs to map exact imports, aliases, and function call sites."
            >
              <svg
                viewBox="0 0 260 74"
                className="h-[70px] w-full select-none"
                role="img"
                aria-label="AST Symbol Wiring Schematic"
              >
                <rect
                  x="6"
                  y="14"
                  width="82"
                  height="44"
                  rx="5"
                  fill="#0E121B"
                  stroke="#283248"
                  strokeWidth="1.2"
                />
                <text
                  x="14"
                  y="31"
                  fill="#8B95A8"
                  fontSize="8.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  routes.py
                </text>
                <text
                  x="14"
                  y="46"
                  fill="#F1F5F9"
                  fontSize="9"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  login()
                </text>

                <line
                  x1="88"
                  y1="36"
                  x2="168"
                  y2="36"
                  stroke="#283248"
                  strokeWidth="1.5"
                />
                <line
                  x1="88"
                  y1="36"
                  x2="168"
                  y2="36"
                  stroke="#38BDF8"
                  strokeWidth="2"
                  strokeDasharray="6 6"
                  className="opacity-0 transition-opacity duration-200 group-hover:opacity-100 edge-dash-flow"
                />
                <circle
                  cx="128"
                  cy="36"
                  r="3"
                  fill="#38BDF8"
                  className="opacity-30 transition-all duration-300 group-hover:translate-x-5 group-hover:opacity-100"
                />
                <text
                  x="128"
                  y="24"
                  textAnchor="middle"
                  fill="#38BDF8"
                  fontSize="7.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  IMPORTS / CALLS
                </text>

                <rect
                  x="170"
                  y="14"
                  width="84"
                  height="44"
                  rx="5"
                  fill="#0E121B"
                  className="stroke-[#283248] transition-colors duration-200 group-hover:stroke-[#38BDF8]"
                  strokeWidth="1.4"
                />
                <text
                  x="178"
                  y="31"
                  fill="#8B95A8"
                  fontSize="8.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  auth.py
                </text>
                <text
                  x="178"
                  y="46"
                  className="fill-[#F1F5F9] transition-colors duration-200 group-hover:fill-[#38BDF8]"
                  fontSize="9"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  verify()
                </text>
              </svg>
            </BlueprintSchematicCard>

            {/* Card 02 // BLAST RADIUS */}
            <BlueprintSchematicCard
              indexTag="02 // BLAST RADIUS"
              title="Multi-Hop Impact Graph"
              description="Traces direct callers and transitive ripple cascades across 1–3 hops with hotspot risk scoring."
            >
              <svg
                viewBox="0 0 260 74"
                className="h-[70px] w-full select-none"
                role="img"
                aria-label="Multi-Hop Impact Graph Schematic"
              >
                {/* Concentric Radar Rings expanding on hover */}
                <circle
                  cx="52"
                  cy="37"
                  r="16"
                  fill="none"
                  stroke="#38BDF8"
                  strokeOpacity="0.25"
                  strokeWidth="1"
                  className="origin-[52px_37px] transition-transform duration-500 ease-out group-hover:scale-125"
                />
                <circle
                  cx="52"
                  cy="37"
                  r="27"
                  fill="none"
                  stroke="#F43F5E"
                  strokeOpacity="0.2"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                  className="origin-[52px_37px] transition-transform duration-500 ease-out group-hover:scale-110"
                />

                {/* Connector lines */}
                <line
                  x1="74"
                  y1="37"
                  x2="122"
                  y2="20"
                  className="stroke-[#283248] transition-colors duration-200 group-hover:stroke-[#F43F5E]"
                  strokeWidth="1.5"
                />
                <line
                  x1="74"
                  y1="37"
                  x2="122"
                  y2="54"
                  className="stroke-[#283248] transition-colors duration-200 group-hover:stroke-[#F43F5E]"
                  strokeWidth="1.5"
                />
                <line
                  x1="176"
                  y1="20"
                  x2="204"
                  y2="20"
                  className="stroke-[#283248] transition-colors duration-200 group-hover:stroke-[#F59E0B]"
                  strokeWidth="1.4"
                />
                <line
                  x1="176"
                  y1="54"
                  x2="204"
                  y2="54"
                  className="stroke-[#283248] transition-colors duration-200 group-hover:stroke-[#F59E0B]"
                  strokeWidth="1.4"
                />

                {/* HOP 0 Center Node */}
                <rect
                  x="24"
                  y="24"
                  width="52"
                  height="26"
                  rx="4"
                  fill="#0F172A"
                  stroke="#38BDF8"
                  strokeWidth="1.3"
                />
                <text
                  x="50"
                  y="40"
                  textAnchor="middle"
                  fill="#F1F5F9"
                  fontSize="8.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  HOP 0
                </text>

                {/* HOP 1 Coral Nodes */}
                <rect
                  x="122"
                  y="9"
                  width="54"
                  height="22"
                  rx="4"
                  fill="#1C1114"
                  stroke="#F43F5E"
                  strokeWidth="1.2"
                />
                <text
                  x="149"
                  y="23"
                  textAnchor="middle"
                  fill="#FDA4AF"
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  HOP 1
                </text>
                <rect
                  x="122"
                  y="43"
                  width="54"
                  height="22"
                  rx="4"
                  fill="#1C1114"
                  stroke="#F43F5E"
                  strokeWidth="1.2"
                />
                <text
                  x="149"
                  y="57"
                  textAnchor="middle"
                  fill="#FDA4AF"
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  HOP 1
                </text>

                {/* HOP 2 Amber Nodes */}
                <rect
                  x="204"
                  y="9"
                  width="48"
                  height="22"
                  rx="4"
                  fill="#1C160F"
                  stroke="#F59E0B"
                  strokeWidth="1.1"
                />
                <text
                  x="228"
                  y="23"
                  textAnchor="middle"
                  fill="#FCD34D"
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  HOP 2
                </text>
                <rect
                  x="204"
                  y="43"
                  width="48"
                  height="22"
                  rx="4"
                  fill="#1C160F"
                  stroke="#F59E0B"
                  strokeWidth="1.1"
                />
                <text
                  x="228"
                  y="57"
                  textAnchor="middle"
                  fill="#FCD34D"
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  HOP 2
                </text>
              </svg>
            </BlueprintSchematicCard>

            {/* Card 03 // XAI SIMULATOR */}
            <BlueprintSchematicCard
              indexTag="03 // XAI SIMULATOR"
              title="Pruned-Context AI Audit"
              description="Feeds only the minimal caller subgraph to Gemini, Groq, OpenAI, or built-in offline analysis."
            >
              <svg
                viewBox="0 0 260 74"
                className="h-[70px] w-full select-none"
                role="img"
                aria-label="Token Compression Schematic"
              >
                <text
                  x="8"
                  y="18"
                  fill="#8B95A8"
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  100% REPO
                </text>
                <rect
                  x="8"
                  y="24"
                  width="244"
                  height="7"
                  rx="3.5"
                  fill="#1E2638"
                />

                <text
                  x="8"
                  y="48"
                  fill="#10B981"
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  4% SUBGRAPH
                </text>
                <rect
                  x="176"
                  y="38"
                  width="76"
                  height="14"
                  rx="3"
                  fill="#0D1A16"
                  stroke="#10B981"
                  strokeOpacity="0.5"
                  strokeWidth="1"
                />
                <text
                  x="214"
                  y="48"
                  textAnchor="middle"
                  fill="#6EE7B7"
                  fontSize="7.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                  fontWeight="600"
                >
                  96% PRUNED
                </text>

                <rect
                  x="8"
                  y="56"
                  width="244"
                  height="8"
                  rx="4"
                  fill="#0E121B"
                  stroke="#1E2638"
                  strokeWidth="1"
                />
                <rect
                  x="8"
                  y="56"
                  width="42"
                  height="8"
                  rx="4"
                  fill="#10B981"
                  className="transition-all duration-500 ease-out group-hover:w-[14px]"
                />
              </svg>
            </BlueprintSchematicCard>
          </div>
        </div>

        {/* Bottom Blueprint Status Footer */}
        <footer className="relative z-20 flex h-9 shrink-0 items-center justify-between border-t border-[#1D2433] bg-[#080B10]/90 px-6 font-mono text-[11px] text-zinc-500 sm:pl-10">
          <span className="truncate">
            ENGINE: TREE-SITTER + NETWORKX + BGE-SMALL
          </span>
          <span className="hidden truncate sm:inline">
            PRIVACY: KEYS &amp; TOKENS STORED IN BROWSER LOCALSTORAGE ONLY
          </span>
        </footer>
      </div>
    </div>
  );
}
