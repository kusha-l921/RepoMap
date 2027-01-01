"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  FolderGit2,
  Github,
  KeyRound,
  Loader2,
  Lock,
  Search,
} from "lucide-react";
import type { LocalGitHubSession } from "@/lib/githubAuth";
import { PROVIDER_LABELS, type LocalLlmConfig } from "@/lib/llmConfig";
import type { GitHubRepoItem, IngestResponse } from "@/types/repomap";
import { GitHubAuthButton } from "./GitHubAuthButton";
import { RepoMapBrand } from "./RepoMapLogo";

interface RepoIngestBarProps {
  hasOverview: boolean;
  activeRepo: IngestResponse | null;
  inputValue: string;
  loading: boolean;
  githubSession: LocalGitHubSession | null;
  llmConfig: LocalLlmConfig;
  openPickerSignal?: number;
  onInputChange: (val: string) => void;
  onIngest: (source: string) => Promise<void>;
  onResetHome: () => void;
  onConnectedGitHub: (session: LocalGitHubSession) => void;
  onDisconnectGitHub: () => void;
  onOpenAiSettings: () => void;
  onOpenCommandPalette: () => void;
}

export function RepoIngestBar({
  hasOverview,
  activeRepo,
  inputValue,
  loading,
  githubSession,
  llmConfig,
  openPickerSignal = 0,
  onInputChange,
  onIngest,
  onResetHome,
  onConnectedGitHub,
  onDisconnectGitHub,
  onOpenAiSettings,
  onOpenCommandPalette,
}: RepoIngestBarProps) {
  const [localDraft, setLocalDraft] = useState(inputValue);
  const [reposOpen, setReposOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalDraft(inputValue);
  }, [inputValue]);

  useEffect(() => {
    if (openPickerSignal > 0 && githubSession) {
      setReposOpen(true);
    }
  }, [openPickerSignal, githubSession]);

  useEffect(() => {
    if (!reposOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setReposOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [reposOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localDraft.trim() || loading) return;
    onInputChange(localDraft.trim());
    await onIngest(localDraft.trim());
  };

  const filteredRepos = useMemo(() => {
    const repos = githubSession?.repos ?? [];
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        (r.language ?? "").toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q)
    );
  }, [githubSession, repoSearch]);

  const hasByok = llmConfig.provider !== "none" && Boolean(llmConfig.apiKey.trim());

  const handlePickRepo = (repo: GitHubRepoItem) => {
    const target = repo.clone_url || repo.full_name;
    setReposOpen(false);
    setLocalDraft(repo.full_name);
    onInputChange(repo.full_name);
    void onIngest(target);
  };

  // Minimal ultra-clean top bar when no repository is loaded yet
  if (!hasOverview) {
    return (
      <header className="border-b border-zinc-900/80 bg-[#09090B]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <button
            type="button"
            onClick={onResetHome}
            className="group flex items-center text-left transition-opacity hover:opacity-95"
            title="RepoMap Home"
          >
            <RepoMapBrand />
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAiSettings}
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-3 py-2 text-xs font-medium transition-colors ${
                hasByok
                  ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300 hover:border-emerald-400"
                  : "border-[#232938] bg-[#12151D] text-zinc-300 hover:border-[#333D54] hover:text-[#F4F4F6]"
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
        </div>
      </header>
    );
  }

  // Compact workspace bar once a repository is mapped
  return (
    <header className="sticky top-0 z-30 border-b border-[#1E2330] bg-[#09090B]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-2.5">
        <button
          type="button"
          onClick={onResetHome}
          className="group flex items-center text-left transition-opacity hover:opacity-95"
          title="Back to start screen"
        >
          <RepoMapBrand
            subtitle={
              activeRepo
                ? `${activeRepo.repo_name} · ${activeRepo.files_parsed} files`
                : "CODEBASE TOPOLOGY"
            }
          />
        </button>

        {/* Compact Repo Switcher Input */}
        <form
          onSubmit={handleSubmit}
          className="flex min-w-0 flex-1 items-center gap-2 md:max-w-lg"
        >
          <div className="relative min-w-0 flex-1">
            <Github className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={localDraft}
              onChange={(e) => {
                setLocalDraft(e.target.value);
                onInputChange(e.target.value);
              }}
              placeholder="Switch repository (owner/repo)..."
              className="w-full truncate rounded-[2px] border border-[#232938] bg-[#12151D] py-1.5 pl-8 pr-3 font-mono text-xs text-[#F4F4F6] placeholder:font-sans placeholder:text-zinc-500 focus:border-[#38BDF8] focus:outline-none"
            />
          </div>

          {githubSession && (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setReposOpen((v) => !v)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors hover:border-[#333D54]"
              >
                <FolderGit2 className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span className="hidden sm:inline">
                  My Repos ({githubSession.repos.length})
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              {reposOpen && (
                <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14] shadow-2xl sm:w-96">
                  <div className="border-b border-[#1E2330] p-2.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        value={repoSearch}
                        onChange={(e) => setRepoSearch(e.target.value)}
                        placeholder="Search private and public repos..."
                        autoFocus
                        className="w-full rounded-[2px] border border-[#232938] bg-[#12151D] py-1.5 pl-8 pr-2.5 text-xs text-[#F4F4F6] placeholder:text-zinc-500 focus:border-[#38BDF8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto p-1.5">
                    {filteredRepos.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-zinc-400">
                        No matching repositories found.
                      </div>
                    ) : (
                      filteredRepos.map((repo) => (
                        <button
                          key={repo.full_name}
                          type="button"
                          onClick={() => handlePickRepo(repo)}
                          className="flex w-full items-start justify-between gap-2 rounded-[2px] px-2.5 py-2 text-left transition-colors hover:bg-[#12151D]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-mono text-xs font-medium text-[#F4F4F6]">
                                {repo.full_name}
                              </span>
                              {repo.private && (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-amber-500/40 bg-amber-950/40 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                  <Lock className="h-2.5 w-2.5" />
                                  Private
                                </span>
                              )}
                            </div>
                            {repo.description && (
                              <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                                {repo.description}
                              </p>
                            )}
                          </div>
                          {repo.language && (
                            <span className="shrink-0 rounded-[2px] border border-[#232938] bg-[#12151D] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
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
            disabled={loading || !localDraft.trim()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[2px] bg-[#2563EB] px-3 text-xs font-medium text-white transition-colors hover:bg-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Map"}
          </button>
        </form>

        {/* Right Controls: Search Symbols + AI Key + Connect GitHub */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 transition-colors hover:border-[#333D54] hover:text-[#F4F4F6]"
            title="Search symbols and actions"
          >
            <Search className="h-3 w-3 text-[#38BDF8]" />
            <span>Search Symbols</span>
          </button>

          <button
            type="button"
            onClick={onOpenAiSettings}
            className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
              hasByok
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300 hover:border-emerald-400"
                : "border-[#232938] bg-[#12151D] text-zinc-300 hover:border-[#333D54]"
            }`}
            title="Configure local Gemini, Groq, or OpenAI key"
          >
            <KeyRound className="h-3 w-3" />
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
      </div>
    </header>
  );
}
