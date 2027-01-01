export type Language = "python" | "javascript" | "typescript";
export type NodeType = "file" | "class" | "function";
export type EdgeType = "DEFINES" | "IMPORTS" | "CALLS";
export type Granularity = "file" | "function";
export type Role = "target" | "upstream_breakage" | "downstream_dep" | "neutral";
export type Synthesizer = "gemini" | "groq" | "openai" | "ollama" | "deterministic_structural";
export type LlmProvider = "none" | "gemini" | "groq" | "openai";

export interface CodeNode {
  id: string;
  name: string;
  qualified_name: string;
  type: NodeType;
  language: Language;
  file_path: string;
  start_line: number;
  end_line: number;
  signature: string;
  docstring: string;
  source_code: string;
  in_degree: number;
  out_degree: number;
  pagerank: number;
  risk_score: number;
}

export interface CodeEdge {
  id: string;
  source: string;
  target: string;
  type: EdgeType;
  line_number: number | null;
  is_blast_path?: boolean;
}

export interface BlastRadiusNode {
  node: CodeNode;
  hop: number;
  path: string[];
  edge_types: EdgeType[];
  line_number: number | null;
}

export interface IngestResponse {
  repo_name: string;
  source: string;
  files_parsed: number;
  classes_mapped: number;
  functions_mapped: number;
  total_edges: number;
  full_repo_tokens: number;
  languages: Record<string, number>;
  elapsed_ms: number;
  embedding_mode: "bge" | "lexical";
}

export interface OverviewResponse {
  repo_name: string;
  files_parsed: number;
  classes_mapped: number;
  functions_mapped: number;
  total_edges: number;
  full_repo_tokens: number;
  languages: Record<string, number>;
  circular_dependencies: string[][];
  high_risk_nodes: CodeNode[];
}

export interface GraphNodePayload {
  id: string;
  name: string;
  qualified_name: string;
  type: NodeType;
  language: Language;
  file_path: string;
  risk_score: number;
  in_degree?: number;
  role: Role;
  hop: number | null;
}

export interface GraphResponse {
  nodes: GraphNodePayload[];
  edges: CodeEdge[];
  total_available_nodes: number;
  total_upstream_count?: number;
  total_downstream_count?: number;
  is_truncated: boolean;
  resolved_granularity: Granularity;
}

export interface NodeDetailResponse {
  node: CodeNode;
  upstream: BlastRadiusNode[];
  downstream: BlastRadiusNode[];
  direct_callers: BlastRadiusNode[];
  direct_callees: BlastRadiusNode[];
}

export interface ImpactRequest {
  query: string;
  target_node_id?: string | null;
  max_hops?: number;
  llm_provider?: LlmProvider | null;
  llm_api_key?: string | null;
  llm_model?: string | null;
}

export interface CandidateExplanation {
  node_id: string;
  qualified_name: string;
  file_path: string;
  start_line: number;
  semantic_score: number;
  lexical_bonus: number;
  combined_score: number;
  match_reason: string;
}

export interface EdgeProofStep {
  from_node: string;
  from_file: string;
  from_line: number | null;
  edge_type: string;
  to_node: string;
  to_file: string;
  hop: number;
}

export interface ImpactResponse {
  query: string;
  target_node: CodeNode;
  candidate_nodes: CodeNode[];
  candidate_explanations: CandidateExplanation[];
  edge_proof_chains: EdgeProofStep[];
  match_score: number | null;
  embedding_mode: "bge" | "lexical";
  upstream_impact: BlastRadiusNode[];
  downstream_dependencies: BlastRadiusNode[];
  affected_files: string[];
  full_repo_tokens: number;
  pruned_subgraph_tokens: number;
  token_reduction_pct: number;
  pruned_context_preview: string;
  static_blind_spots: string[];
  synthesizer_mode: Synthesizer;
  explanation_markdown: string;
}

export interface HealthResponse {
  status: "ok";
  repo_loaded: boolean;
  repo_name: string | null;
}

export interface GitHubUser {
  login: string;
  avatar_url: string;
  name?: string | null;
}

export interface GitHubRepoItem {
  id?: number;
  full_name: string;
  private: boolean;
  language?: string | null;
  updated_at: string;
  clone_url: string;
  description?: string | null;
}

export interface GitHubReposResponse {
  user: GitHubUser;
  repos: GitHubRepoItem[];
}
