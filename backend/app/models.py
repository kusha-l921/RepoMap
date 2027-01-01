from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Language = Literal["python", "javascript", "typescript"]
NodeType = Literal["file", "class", "function"]
EdgeType = Literal["DEFINES", "IMPORTS", "CALLS"]
Granularity = Literal["file", "function", "symbol"]
Role = Literal["target", "upstream_breakage", "downstream_dep", "neutral"]
Synthesizer = Literal["gemini", "groq", "openai", "ollama", "deterministic_structural"]
ByokProvider = Literal["none", "gemini", "groq", "openai"]


class Model(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", frozen=True)


class CodeNode(Model):
    id: str
    name: str
    qualified_name: str
    type: NodeType
    language: Language
    file_path: str
    start_line: int
    end_line: int
    signature: str
    docstring: str
    source_code: str
    in_degree: int = 0
    out_degree: int = 0
    pagerank: float = 0.0
    risk_score: float = Field(default=0.0, ge=0, le=100)


class CodeEdge(Model):
    id: str
    source: str
    target: str
    type: EdgeType
    line_number: int | None = None


class BlastRadiusNode(Model):
    node: CodeNode
    hop: int
    path: list[str]
    edge_types: list[EdgeType]
    line_number: int | None = None


class IngestRequest(Model):
    source: str = Field(min_length=1, max_length=4096)


class RepoStats(Model):
    repo_name: str
    files_parsed: int
    classes_mapped: int
    functions_mapped: int
    total_edges: int
    full_repo_tokens: int
    languages: dict[str, float]


class IngestResponse(RepoStats):
    source: str
    elapsed_ms: float
    embedding_mode: Literal["bge", "lexical"]


class OverviewResponse(RepoStats):
    circular_dependencies: list[list[str]]
    high_risk_nodes: list[CodeNode]


class GraphNodePayload(Model):
    id: str
    name: str
    qualified_name: str
    type: NodeType
    language: Language
    file_path: str
    risk_score: float
    in_degree: int = 0
    role: Role = "neutral"
    hop: int | None = None


class GraphEdgePayload(CodeEdge):
    is_blast_path: bool = False


class GraphResponse(Model):
    nodes: list[GraphNodePayload]
    edges: list[GraphEdgePayload]
    total_available_nodes: int = 0
    total_upstream_count: int = 0
    total_downstream_count: int = 0
    is_truncated: bool = False
    resolved_granularity: Literal["file", "function"] = "file"


class NodeDetailResponse(Model):
    node: CodeNode
    upstream: list[BlastRadiusNode]
    downstream: list[BlastRadiusNode]
    direct_callers: list[BlastRadiusNode]
    direct_callees: list[BlastRadiusNode]


class ImpactRequest(Model):
    query: str = Field(min_length=1, max_length=4000)
    target_node_id: str | None = None
    max_hops: int = Field(default=3, ge=1, le=3)
    llm_provider: ByokProvider | None = None
    llm_api_key: str | None = None
    llm_model: str | None = None


class CandidateExplanation(Model):
    node_id: str
    qualified_name: str
    file_path: str
    start_line: int
    semantic_score: float
    lexical_bonus: float
    combined_score: float
    match_reason: str


class EdgeProofStep(Model):
    from_node: str
    from_file: str
    from_line: int | None = None
    edge_type: str
    to_node: str
    to_file: str
    hop: int


class ImpactResponse(Model):
    query: str
    target_node: CodeNode
    candidate_nodes: list[CodeNode]
    candidate_explanations: list[CandidateExplanation]
    edge_proof_chains: list[EdgeProofStep]
    match_score: float | None
    embedding_mode: Literal["bge", "lexical"]
    upstream_impact: list[BlastRadiusNode]
    downstream_dependencies: list[BlastRadiusNode]
    affected_files: list[str]
    full_repo_tokens: int
    pruned_subgraph_tokens: int
    token_reduction_pct: float
    pruned_context_preview: str
    static_blind_spots: list[str]
    synthesizer_mode: Synthesizer
    explanation_markdown: str


class HealthResponse(Model):
    status: Literal["ok"] = "ok"
    repo_loaded: bool
    repo_name: str | None


class GitHubUser(Model):
    login: str
    avatar_url: str
    name: str | None = None


class GitHubRepoItem(Model):
    id: int = 0
    full_name: str
    private: bool
    language: str | None = None
    updated_at: str
    clone_url: str
    description: str | None = None


class GitHubReposResponse(Model):
    user: GitHubUser
    repos: list[GitHubRepoItem]
