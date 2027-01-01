from __future__ import annotations

import sys
import time
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.graph_engine import GraphEngine
from app.impact_explainer import count_tokens, explain_impact
from app.ingestor import acquire
from app.parser import parse_repository
from app.semantic_search import SemanticIndex


def run_benchmark(target: str = "./backend") -> None:
    t0 = time.perf_counter()
    repo_name, sources = acquire(target)
    if not sources:
        raise SystemExit(f"No supported source files found in '{target}'.")

    t_parse0 = time.perf_counter()
    nodes, edges = parse_repository(sources)
    parse_ms = (time.perf_counter() - t_parse0) * 1000.0

    t_graph0 = time.perf_counter()
    engine = GraphEngine(nodes, edges)
    graph_ms = (time.perf_counter() - t_graph0) * 1000.0

    total_index_ms = (time.perf_counter() - t0) * 1000.0
    throughput = len(sources) / max(0.001, total_index_ms / 1000.0)

    t_emb0 = time.perf_counter()
    semantic_index = SemanticIndex(list(engine.nodes.values()))
    emb_ms = (time.perf_counter() - t_emb0) * 1000.0

    full_repo_tokens = sum(count_tokens(sf.text) for sf in sources)
    classes_count = sum(1 for n in engine.nodes.values() if n.type == "class")
    funcs_count = sum(1 for n in engine.nodes.values() if n.type == "function")
    top_risk = engine.get_high_risk_nodes(limit=5)

    queries = [
        "What breaks if I change how AST parsing or imports are resolved?",
        "Which modules are affected if I modify the graph blast-radius traversal?",
        "What depends on the repository ingestor?",
    ]
    query_results = [
        explain_impact(
            query=q,
            graph_engine=engine,
            semantic_index=semantic_index,
            full_repo_tokens=full_repo_tokens,
            max_hops=3,
        )
        for q in queries
    ]
    avg_reduction = round(
        sum(r.token_reduction_pct for r in query_results) / max(1, len(query_results)),
        1,
    )

    print(f"# RepoMap Benchmark Report — `{repo_name}` (`{target}`)\n")
    print("## Indexing & Graph Topology Summary\n")
    print("| Metric | Measured Value |")
    print("| --- | --- |")
    print(f"| Files Parsed | {len(sources)} |")
    print(f"| Classes & Functions Mapped | {classes_count + funcs_count} ({classes_count} classes, {funcs_count} functions) |")
    print(f"| Dependency Edges | {len(engine.edges)} |")
    print(f"| Parse + Graph Build Latency | {total_index_ms:.1f} ms (parse: {parse_ms:.1f} ms, graph: {graph_ms:.1f} ms) |")
    print(f"| Indexing Throughput | {throughput:.1f} files/sec |")
    print(f"| Semantic Index Build (`{semantic_index.embedding_mode}`) | {emb_ms:.1f} ms |")
    print(f"| Full-Repo Baseline Tokens (`cl100k_base`) | {full_repo_tokens:,} |")
    print(f"| Avg Context Token Reduction | **{avg_reduction}%** |")
    print()

    print("## Top 5 Highest-Risk Nodes\n")
    print("| Rank | Node | Type | File | Fan-In | Risk Score |")
    print("| --- | --- | --- | --- | --- | --- |")
    for idx, node in enumerate(top_risk, start=1):
        print(
            f"| {idx} | `{node.name}` | {node.type} | `{node.file_path}` | "
            f"{node.in_degree} | **{node.risk_score}/100** |"
        )
    print()

    print("## Impact Query Context Compression\n")
    print("| Query | Matched Target | Affected Files | Pruned Tokens | Full Repo Tokens | Reduction |")
    print("| --- | --- | --- | --- | --- | --- |")
    for r in query_results:
        print(
            f"| {r.query} | `{r.target_node.qualified_name}` | {len(r.affected_files)} | "
            f"{r.pruned_subgraph_tokens:,} | {r.full_repo_tokens:,} | **{r.token_reduction_pct}%** |"
        )


if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else "./backend"
    run_benchmark(arg)
