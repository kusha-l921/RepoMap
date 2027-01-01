"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  X,
} from "lucide-react";
import { fetchGitHubRepos } from "@/lib/api";
import type { LocalGitHubSession } from "@/lib/githubAuth";
import { RepoMapLogo } from "./RepoMapLogo";

interface GitHubAuthButtonProps {
  session: LocalGitHubSession | null;
  onConnected: (session: LocalGitHubSession) => void;
  onDisconnect: () => void;
}

function GitHubOctocatIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

export function GitHubAuthButton({
  session,
  onConnected,
  onDisconnect,
}: GitHubAuthButtonProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tokenInput.trim();
    if (!clean) {
      setError("Paste your GitHub Personal Access Token.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchGitHubRepos(clean);
      onConnected({
        token: clean,
        user: data.user,
        repos: data.repos,
      });
      setTokenInput("");
      setShowToken(false);
      setModalOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Invalid or expired GitHub token. Make sure the 'repo' scope is checked."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshRepos = async () => {
    if (!session?.token || refreshing) return;
    setRefreshing(true);
    try {
      const data = await fetchGitHubRepos(session.token);
      onConnected({
        token: session.token,
        user: data.user,
        repos: data.repos,
      });
    } catch {
      // keep existing session if refresh fails transiently
    } finally {
      setRefreshing(false);
      setMenuOpen(false);
    }
  };

  if (session) {
    return (
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1.5 text-xs transition-colors hover:border-[#38BDF8]/60"
          aria-expanded={menuOpen}
        >
          {session.user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={session.user.avatar_url}
              alt={session.user.login}
              className="h-5 w-5 rounded-[2px] border border-[#232938]"
            />
          ) : (
            <GitHubOctocatIcon className="h-4 w-4 text-[#F3F3EF]" />
          )}
          <span className="font-mono text-[11px] font-medium text-[#F3F3EF]">
            @{session.user.login}
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-[#9A9AA2]" />
        </button>

        {menuOpen && (
          <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14] p-1.5 shadow-2xl">
            <div className="border-b border-[#1E2330] px-2.5 py-2">
              <div className="truncate text-xs font-semibold text-[#F3F3EF]">
                {session.user.name || session.user.login}
              </div>
              <div className="truncate font-mono text-[11px] text-[#9A9AA2]">
                @{session.user.login} · {session.repos.length} repos
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshRepos()}
              disabled={refreshing}
              className="mt-1 flex w-full items-center gap-2 rounded-[2px] px-2.5 py-2 text-left text-xs text-[#F3F3EF] transition-colors hover:bg-[#12151D] disabled:opacity-60"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#38BDF8]" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-[#38BDF8]" />
              )}
              <span>Refresh Repos</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onDisconnect();
              }}
              className="mt-0.5 flex w-full items-center gap-2 rounded-[2px] px-2.5 py-2 text-left text-xs text-[#FCA5A5] transition-colors hover:bg-[#1C1114]"
            >
              <LogOut className="h-3.5 w-3.5 text-[#EF4444]" />
              <span>Disconnect</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setModalOpen(true);
        }}
        className="flex items-center gap-2 rounded-[2px] bg-[#F3F3EF] px-3.5 py-1.5 text-xs font-medium text-[#09090B] transition-colors hover:bg-white"
      >
        <GitHubOctocatIcon className="h-4 w-4 text-[#09090B]" />
        <span>Connect GitHub</span>
      </button>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="github-token-modal-title"
        >
          <div className="w-full max-w-md rounded-[2px] border border-[#1E2330] bg-[#0D0F14] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1E2330] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#232938] bg-[#12151D]">
                  <RepoMapLogo size={24} interactive={false} />
                </div>
                <div>
                  <h2
                    id="github-token-modal-title"
                    className="text-sm font-semibold text-[#F3F3EF]"
                  >
                    Connect GitHub
                  </h2>
                  <p className="text-xs text-[#9A9AA2]">
                    Browse and map your private &amp; public repositories
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-[2px] p-1.5 text-[#9A9AA2] transition-colors hover:bg-[#12151D] hover:text-[#F3F3EF]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConnectSubmit} className="space-y-4 p-5 text-xs">
              <a
                href="https://github.com/settings/tokens/new?scopes=repo,read:user&description=RepoMap"
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-[2px] border border-[#232938] bg-[#12151D] px-3.5 py-2.5 text-xs font-medium text-[#F3F3EF] transition-colors hover:border-[#38BDF8] hover:bg-[#161B26]"
              >
                <GitHubOctocatIcon className="h-4 w-4" />
                <span>Generate Token on GitHub</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#38BDF8]" />
              </a>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#9A9AA2]">
                  <KeyRound className="h-3 w-3 text-[#38BDF8]" />
                  GitHub Personal Access Token
                </label>
                <div className="relative">
                  <input
                    type={showToken ? "text" : "password"}
                    value={tokenInput}
                    onChange={(e) => {
                      setTokenInput(e.target.value);
                      setError(null);
                    }}
                    placeholder="ghp_... or github_pat_..."
                    autoComplete="off"
                    className="w-full rounded-[2px] border border-[#232938] bg-[#12151D] py-2 pl-3 pr-9 font-mono text-xs text-[#F3F3EF] placeholder:text-[#9A9AA2]/60 focus:border-[#38BDF8] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[2px] p-1 text-[#9A9AA2] hover:text-[#F3F3EF]"
                    aria-label={showToken ? "Hide GitHub token" : "Show GitHub token"}
                  >
                    {showToken ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-[2px] border border-[#EF4444]/40 bg-[#1C1114] px-3 py-2 text-xs text-[#FCA5A5]">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !tokenInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-[2px] bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Connecting...</span>
                  </>
                ) : (
                  <span>Connect &amp; Load My Repos</span>
                )}
              </button>

              <p className="text-[11px] leading-relaxed text-[#9A9AA2]">
                🔒 Saved strictly in your browser&apos;s localStorage. Sent only via
                request headers to list and clone your repositories—never stored on our
                server.
              </p>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
