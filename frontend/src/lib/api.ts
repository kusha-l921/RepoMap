import type {
  CodeNode,
  GitHubReposResponse,
  Granularity,
  GraphResponse,
  HealthResponse,
  ImpactRequest,
  ImpactResponse,
  IngestResponse,
  NodeDetailResponse,
  OverviewResponse,
} from "@/types/repomap";

function resolveApiBase(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  if (!raw) return "http://localhost:8000";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

const API_BASE = resolveApiBase();

const REQUEST_TIMEOUT_MS = 180_000;

/**
 * Normalize shorthand `owner/repo` or full GitHub URLs into a canonical `.git` URL.
 */
export function normalizeGitHubSource(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Please enter a public GitHub repository URL or owner/repo.");
  }

  // Handle shorthand like "pallets/flask"
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    const clean = trimmed.replace(/\.git$/i, "");
    return `https://github.com/${clean}.git`;
  }

  // Normalize full GitHub URLs (including /tree/... or trailing slashes)
  const ghMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i
  );
  if (ghMatch) {
    const [, owner, repo] = ghMatch;
    if (owner === "." || owner === ".." || repo === "." || repo === "..") {
      throw new Error("That GitHub repository path is invalid.");
    }
    return `https://github.com/${owner}/${repo}.git`;
  }

  throw new Error(
    "Please enter a valid public GitHub URL (e.g. https://github.com/pallets/flask) or owner/repo shorthand."
  );
}

function toFriendlyErrorMessage(rawMessage: string, status?: number): string {
  const lower = rawMessage.toLowerCase();
  if (
    lower.includes("not found") ||
    lower.includes("repository '") ||
    lower.includes("404")
  ) {
    return "Repository not found. Make sure the repository exists and is public.";
  }
  if (
    lower.includes("authentication failed") ||
    lower.includes("could not read username") ||
    lower.includes("permission denied") ||
    lower.includes("403")
  ) {
    return "This repository appears to be private or requires GitHub authentication. Connect GitHub in the top bar to map private repos.";
  }
  if (lower.includes("no supported python, javascript, or typescript")) {
    return "No Python, JavaScript, or TypeScript source files were found in this repository.";
  }
  if (lower.includes("timed out")) {
    return "This repository took too long to download or analyze. Try a smaller repository or retry in a moment.";
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
    return `Could not reach the RepoMap server at ${API_BASE}. Make sure the backend service is running.`;
  }
  if (status && status >= 500) {
    return `The server ran into an unexpected error (${status}). Please retry or try another repository.`;
  }
  return rawMessage;
}

export class ApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });

    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const data = (await res.json()) as { detail?: string };
        if (data?.detail) detail = data.detail;
      } catch {
        // ignore json parse errors
      }
      throw new ApiError(toFriendlyErrorMessage(detail, res.status), res.status);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(
        "The request timed out while processing this repository. Try a smaller public repository or retry."
      );
    }
    if (err instanceof Error) {
      throw new ApiError(toFriendlyErrorMessage(err.message));
    }
    throw new ApiError("An unexpected network error occurred.");
  } finally {
    clearTimeout(timer);
  }
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function fetchGitHubRepos(token: string): Promise<GitHubReposResponse> {
  return requestJson<GitHubReposResponse>("/api/github/repos", {
    headers: {
      "X-GitHub-Token": token.trim(),
    },
  });
}

export function ingestRepository(
  source: string,
  githubToken?: string | null
): Promise<IngestResponse> {
  const normalized = normalizeGitHubSource(source);
  const headers: Record<string, string> = {};
  if (githubToken && githubToken.trim()) {
    headers["X-GitHub-Token"] = githubToken.trim();
  }
  return requestJson<IngestResponse>("/api/ingest", {
    method: "POST",
    headers,
    body: JSON.stringify({ source: normalized }),
  });
}

export function fetchOverview(): Promise<OverviewResponse> {
  return requestJson<OverviewResponse>("/api/overview");
}

export function fetchGraph(params: {
  granularity: Granularity;
  focusNode?: string | null;
  hops?: number;
  maxNodes?: number;
}): Promise<GraphResponse> {
  const qs = new URLSearchParams({
    granularity: params.granularity,
    hops: String(params.hops ?? 2),
    max_nodes: String(params.maxNodes ?? 35),
  });
  if (params.focusNode) {
    qs.set("focus_node", params.focusNode);
  }
  return requestJson<GraphResponse>(`/api/graph?${qs.toString()}`);
}

export function fetchSymbols(): Promise<CodeNode[]> {
  return requestJson<CodeNode[]>("/api/symbols");
}

export function fetchNodeDetail(nodeId: string, hops = 2): Promise<NodeDetailResponse> {
  const encoded = nodeId.split("/").map(encodeURIComponent).join("/");
  return requestJson<NodeDetailResponse>(`/api/node/${encoded}?hops=${hops}`);
}

export function analyzeImpact(payload: ImpactRequest): Promise<ImpactResponse> {
  return requestJson<ImpactResponse>("/api/impact", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
