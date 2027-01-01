from __future__ import annotations

from contextlib import asynccontextmanager
import threading
import traceback

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .auth_github import fetch_github_repos
from .impact_explainer import explain_impact
from .models import (
    CodeNode,
    GitHubReposResponse,
    Granularity,
    GraphResponse,
    HealthResponse,
    ImpactRequest,
    ImpactResponse,
    IngestRequest,
    IngestResponse,
    NodeDetailResponse,
    OverviewResponse,
)
from .semantic_search import warmup_embedding_model
from .store import store


@asynccontextmanager
async def lifespan(_app: FastAPI):
    threading.Thread(target=warmup_embedding_model, daemon=True).start()
    yield


app = FastAPI(
    title="RepoMap API",
    description="Codebase Dependency & Bug Blast-Radius Explorer",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        repo_loaded=store.is_loaded(),
        repo_name=store.active_name(),
    )


@app.get("/api/github/repos", response_model=GitHubReposResponse)
def list_github_repos(
    x_github_token: str | None = Header(default=None, alias="X-GitHub-Token"),
) -> GitHubReposResponse:
    if not x_github_token or not x_github_token.strip():
        raise HTTPException(status_code=401, detail="Missing X-GitHub-Token header.")
    try:
        return fetch_github_repos(x_github_token)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@app.post("/api/ingest", response_model=IngestResponse)
def ingest_repo(
    payload: IngestRequest,
    x_github_token: str | None = Header(default=None, alias="X-GitHub-Token"),
) -> IngestResponse:
    try:
        return store.ingest(payload.source, github_token=x_github_token)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(exc).__name__}: {exc}") from exc


@app.get("/api/overview", response_model=OverviewResponse)
def get_overview() -> OverviewResponse:
    try:
        return store.get_overview()
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/graph", response_model=GraphResponse)
def get_graph(
    granularity: Granularity = Query(default="file"),
    focus_node: str | None = Query(default=None),
    hops: int = Query(default=2, ge=1, le=3),
    max_nodes: int = Query(default=35, ge=5, le=100),
) -> GraphResponse:
    try:
        active = store.get_active()
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return active.graph_engine.get_graph(
        granularity=granularity, focus_node=focus_node, hops=hops, max_nodes=max_nodes
    )


@app.get("/api/symbols", response_model=list[CodeNode])
def list_symbols() -> list[CodeNode]:
    try:
        active = store.get_active()
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return sorted(
        active.graph_engine.nodes.values(),
        key=lambda n: (n.type != "file", -n.risk_score, n.qualified_name),
    )


@app.get("/api/node/{node_id:path}", response_model=NodeDetailResponse)
def get_node_detail(
    node_id: str,
    hops: int = Query(default=2, ge=1, le=3),
) -> NodeDetailResponse:
    try:
        active = store.get_active()
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    node = active.graph_engine.nodes.get(node_id)
    if node is None:
        raise HTTPException(status_code=404, detail=f"Node '{node_id}' not found.")

    upstream, downstream = active.graph_engine.get_blast_radius(node_id, max_hops=hops)
    return NodeDetailResponse(
        node=node,
        upstream=upstream,
        downstream=downstream,
        direct_callers=[item for item in upstream if item.hop == 1],
        direct_callees=[item for item in downstream if item.hop == 1],
    )


@app.post("/api/impact", response_model=ImpactResponse)
def analyze_impact(payload: ImpactRequest) -> ImpactResponse:
    try:
        active = store.get_active()
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    try:
        return explain_impact(
            query=payload.query,
            graph_engine=active.graph_engine,
            semantic_index=active.semantic_index,
            full_repo_tokens=active.full_repo_tokens,
            target_node_id=payload.target_node_id,
            max_hops=payload.max_hops,
            llm_provider=payload.llm_provider,
            llm_api_key=payload.llm_api_key,
            llm_model=payload.llm_model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
