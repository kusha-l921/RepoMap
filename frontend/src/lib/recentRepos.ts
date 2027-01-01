export interface RecentRepoEntry {
  slug: string;
  repoName: string;
  filesParsed: number;
  timestamp: number;
}

export const RECENT_REPOS_STORAGE_KEY = "repomap_recent_repos_v1";
const MAX_RECENT_REPOS = 4;

export function loadRecentRepos(): RecentRepoEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_REPOS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentRepoEntry =>
          Boolean(item) &&
          typeof item.slug === "string" &&
          typeof item.repoName === "string" &&
          typeof item.filesParsed === "number"
      )
      .slice(0, MAX_RECENT_REPOS);
  } catch {
    return [];
  }
}

export function recordRecentRepo(entry: {
  source: string;
  repoName: string;
  filesParsed: number;
}): RecentRepoEntry[] {
  if (typeof window === "undefined") return [];
  const cleanSlug = entry.source
    .trim()
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "");
  const nextItem: RecentRepoEntry = {
    slug: cleanSlug || entry.repoName,
    repoName: entry.repoName,
    filesParsed: entry.filesParsed,
    timestamp: Date.now(),
  };
  const existing = loadRecentRepos().filter(
    (item) => item.slug.toLowerCase() !== nextItem.slug.toLowerCase()
  );
  const nextList = [nextItem, ...existing].slice(0, MAX_RECENT_REPOS);
  try {
    window.localStorage.setItem(RECENT_REPOS_STORAGE_KEY, JSON.stringify(nextList));
  } catch {
    // ignore storage quota errors
  }
  return nextList;
}
