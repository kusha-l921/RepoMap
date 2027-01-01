from __future__ import annotations

import threading
import time
from dataclasses import dataclass

from .graph_engine import GraphEngine
from .impact_explainer import count_tokens
from .ingestor import acquire, compute_language_percentages
from .models import IngestResponse, OverviewResponse
from .parser import parse_repository
from .semantic_search import SemanticIndex


@dataclass
class ActiveRepository:
    repo_name: str
    source: str
    files_parsed: int
    classes_mapped: int
    functions_mapped: int
    total_edges: int
    full_repo_tokens: int
    languages: dict[str, float]
    elapsed_ms: float
    graph_engine: GraphEngine
    semantic_index: SemanticIndex


class RepoStore:
    """Thread-safe active repository state and indexing orchestrator."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._active: ActiveRepository | None = None
        self._bg_cancel: threading.Event | None = None

    def is_loaded(self) -> bool:
        with self._lock:
            return self._active is not None

    def active_name(self) -> str | None:
        with self._lock:
            return self._active.repo_name if self._active else None

    def get_active(self) -> ActiveRepository:
        with self._lock:
            if self._active is None:
                raise LookupError("No repository has been ingested yet. Call POST /api/ingest first.")
            return self._active

    def ingest(self, source: str, github_token: str | None = None) -> IngestResponse:
        t0 = time.perf_counter()
        repo_name, sources = acquire(source, github_token=github_token)
        if not sources:
            raise ValueError("No supported Python, JavaScript, or TypeScript files found in repository.")

        print(f"[ingestor] Parsing {len(sources)} files from {repo_name}...", flush=True)
        nodes, edges = parse_repository(sources)
        graph_engine = GraphEngine(nodes, edges)
        with self._lock:
            if self._bg_cancel is not None:
                self._bg_cancel.set()
            cancel_event = threading.Event()
            self._bg_cancel = cancel_event

        print(f"[ingestor] Building embeddings for {len(graph_engine.nodes)} nodes...", flush=True)
        semantic_index = SemanticIndex(list(graph_engine.nodes.values()), cancel_event=cancel_event)

        full_repo_tokens = sum(count_tokens(sf.text) for sf in sources)
        languages = compute_language_percentages(sources)

        classes_mapped = sum(1 for n in graph_engine.nodes.values() if n.type == "class")
        functions_mapped = sum(1 for n in graph_engine.nodes.values() if n.type == "function")
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        active = ActiveRepository(
            repo_name=repo_name,
            source=source.strip(),
            files_parsed=len(sources),
            classes_mapped=classes_mapped,
            functions_mapped=functions_mapped,
            total_edges=len(graph_engine.edges),
            full_repo_tokens=full_repo_tokens,
            languages=languages,
            elapsed_ms=elapsed_ms,
            graph_engine=graph_engine,
            semantic_index=semantic_index,
        )
        with self._lock:
            self._active = active

        return IngestResponse(
            repo_name=active.repo_name,
            source=active.source,
            files_parsed=active.files_parsed,
            classes_mapped=active.classes_mapped,
            functions_mapped=active.functions_mapped,
            total_edges=active.total_edges,
            full_repo_tokens=active.full_repo_tokens,
            languages=active.languages,
            elapsed_ms=active.elapsed_ms,
            embedding_mode=semantic_index.embedding_mode,
        )

    def get_overview(self) -> OverviewResponse:
        active = self.get_active()
        return OverviewResponse(
            repo_name=active.repo_name,
            files_parsed=active.files_parsed,
            classes_mapped=active.classes_mapped,
            functions_mapped=active.functions_mapped,
            total_edges=active.total_edges,
            full_repo_tokens=active.full_repo_tokens,
            languages=active.languages,
            circular_dependencies=active.graph_engine.get_circular_dependencies(),
            high_risk_nodes=active.graph_engine.get_high_risk_nodes(limit=12),
        )


store = RepoStore()
