import type { GitHubRepoItem, GitHubUser } from "@/types/repomap";

export interface LocalGitHubSession {
  token: string;
  user: GitHubUser;
  repos: GitHubRepoItem[];
}

export const GITHUB_TOKEN_STORAGE_KEY = "repomap_github_token_v1";

export function loadGitHubSession(): LocalGitHubSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(GITHUB_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalGitHubSession>;
    if (!parsed.token || !parsed.user?.login) return null;
    return {
      token: parsed.token,
      user: parsed.user,
      repos: Array.isArray(parsed.repos) ? parsed.repos : [],
    };
  } catch {
    return null;
  }
}

export function saveGitHubSession(session: LocalGitHubSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(GITHUB_TOKEN_STORAGE_KEY, JSON.stringify(session));
}

export function clearGitHubSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(GITHUB_TOKEN_STORAGE_KEY);
}
