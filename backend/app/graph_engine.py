from __future__ import annotations

from collections import deque

import networkx as nx

from .models import (
    BlastRadiusNode,
    CodeEdge,
    CodeNode,
    EdgeType,
    Granularity,
    GraphEdgePayload,
    GraphNodePayload,
    GraphResponse,
    Role,
)


class GraphEngine:
    """Directed codebase dependency graph with PageRank risk scoring and multi-hop blast radius."""

    def __init__(self, nodes: list[CodeNode], edges: list[CodeEdge]) -> None:
        self.full_graph: nx.DiGraph = nx.DiGraph()
        self.dep_graph: nx.DiGraph = nx.DiGraph()
        self.nodes: dict[str, CodeNode] = {}
        self.edges: list[CodeEdge] = list(edges)
        self.file_symbols: dict[str, set[str]] = {}
        self.class_methods: dict[str, set[str]] = {}
        self._edge_lookup: dict[tuple[str, str], CodeEdge] = {}

        for node in nodes:
            self.nodes[node.id] = node
            self.full_graph.add_node(node.id)
            self.dep_graph.add_node(node.id)
            if node.type != "file":
                self.file_symbols.setdefault(f"file::{node.file_path}", set()).add(node.id)

        for edge in edges:
            self.full_graph.add_edge(edge.source, edge.target, type=edge.type, line_number=edge.line_number)
            if edge.type == "DEFINES":
                src_node = self.nodes.get(edge.source)
                if src_node and src_node.type == "class":
                    self.class_methods.setdefault(edge.source, set()).add(edge.target)
            else:
                self.dep_graph.add_edge(edge.source, edge.target, type=edge.type, line_number=edge.line_number)
                self._edge_lookup.setdefault((edge.source, edge.target), edge)

        self._compute_metrics()

    def _compute_metrics(self) -> None:
        if not self.nodes:
            return

        in_degrees = {nid: int(self.dep_graph.in_degree(nid)) for nid in self.nodes}
        out_degrees = {nid: int(self.dep_graph.out_degree(nid)) for nid in self.nodes}

        if self.dep_graph.number_of_edges() > 0:
            pagerank = nx.pagerank(self.dep_graph, alpha=0.85)
        else:
            pagerank = {nid: 0.0 for nid in self.nodes}

        pr_vals = list(pagerank.values())
        min_pr = min(pr_vals) if pr_vals else 0.0
        max_pr = max(pr_vals) if pr_vals else 0.0
        max_in = max(in_degrees.values(), default=0)

        updated: dict[str, CodeNode] = {}
        for nid, node in self.nodes.items():
            in_deg = in_degrees[nid]
            out_deg = out_degrees[nid]
            pr = float(pagerank.get(nid, 0.0))
            pr_norm = ((pr - min_pr) / (max_pr - min_pr)) if max_pr > min_pr else 0.0
            in_norm = (in_deg / max_in) if max_in > 0 else 0.0
            risk = round(min(100.0, max(0.0, (0.6 * pr_norm + 0.4 * in_norm) * 100.0)), 1)
            updated[nid] = node.model_copy(
                update={
                    "in_degree": in_deg,
                    "out_degree": out_deg,
                    "pagerank": round(pr, 6),
                    "risk_score": float(risk),
                }
            )
        self.nodes = updated

    def get_circular_dependencies(self, limit: int = 10) -> list[list[str]]:
        file_graph = nx.DiGraph()
        for nid, node in self.nodes.items():
            if node.type == "file":
                file_graph.add_node(nid)
        for edge in self.edges:
            if edge.type in {"IMPORTS", "CALLS"}:
                src = self.nodes.get(edge.source)
                tgt = self.nodes.get(edge.target)
                if src and tgt and src.file_path != tgt.file_path:
                    file_graph.add_edge(f"file::{src.file_path}", f"file::{tgt.file_path}")

        cycles: list[list[str]] = []
        seen_signatures: set[tuple[str, ...]] = set()
        for cycle in nx.simple_cycles(file_graph):
            if len(cycle) < 2:
                continue
            rel_cycle = [self.nodes[nid].file_path for nid in cycle if nid in self.nodes]
            if not rel_cycle:
                continue
            # Canonicalize rotation to avoid duplicates
            min_idx = min(range(len(rel_cycle)), key=lambda i: rel_cycle[i])
            rotated = tuple(rel_cycle[min_idx:] + rel_cycle[:min_idx])
            if rotated in seen_signatures:
                continue
            seen_signatures.add(rotated)
            cycles.append(list(rotated) + [rotated[0]])
            if len(cycles) >= limit:
                break
        return cycles

    def get_high_risk_nodes(self, limit: int = 12) -> list[CodeNode]:
        ranked = sorted(
            self.nodes.values(),
            key=lambda n: (n.risk_score, n.in_degree, n.pagerank, n.type != "file"),
            reverse=True,
        )
        return ranked[:limit]

    def _seed_set_for_node(self, node_id: str) -> set[str]:
        node = self.nodes.get(node_id)
        if node is None:
            return set()
        if node.type == "file":
            return {node_id} | self.file_symbols.get(node_id, set())
        if node.type == "class":
            return {node_id} | self.class_methods.get(node_id, set())
        return {node_id}

    def get_blast_radius(
        self, node_id: str, max_hops: int = 3
    ) -> tuple[list[BlastRadiusNode], list[BlastRadiusNode]]:
        """Return (upstream_callers, downstream_dependencies) within max_hops."""
        if node_id not in self.nodes:
            return [], []

        seeds = self._seed_set_for_node(node_id)
        rev_graph = self.dep_graph.reverse(copy=False)

        def bfs(graph: nx.DiGraph, reverse_dir: bool) -> list[BlastRadiusNode]:
            visited: set[str] = set(seeds)
            queue: deque[tuple[str, int, list[str], list[EdgeType]]] = deque()
            for s in sorted(seeds):
                queue.append((s, 0, [s], []))

            results: list[BlastRadiusNode] = []
            while queue:
                curr, dist, path, etypes = queue.popleft()
                if dist >= max_hops:
                    continue
                for nxt in sorted(graph.successors(curr)):
                    if nxt in visited:
                        continue
                    visited.add(nxt)
                    edge_data = graph.get_edge_data(curr, nxt) or {}
                    etype: EdgeType = edge_data.get("type", "CALLS")
                    next_dist = dist + 1
                    if reverse_dir:
                        next_path = [nxt] + path
                        next_etypes = [etype] + etypes
                        first_edge = self._edge_lookup.get((next_path[0], next_path[1]))
                    else:
                        next_path = path + [nxt]
                        next_etypes = etypes + [etype]
                        first_edge = self._edge_lookup.get((curr, nxt))

                    line_no = first_edge.line_number if first_edge else edge_data.get("line_number")
                    results.append(
                        BlastRadiusNode(
                            node=self.nodes[nxt],
                            hop=next_dist,
                            path=next_path,
                            edge_types=next_etypes,
                            line_number=line_no,
                        )
                    )
                    queue.append((nxt, next_dist, next_path, next_etypes))

            results.sort(key=lambda item: (item.hop, -item.node.risk_score, item.node.qualified_name))
            return results

        upstream = bfs(rev_graph, reverse_dir=True)
        downstream = bfs(self.dep_graph, reverse_dir=False)
        return upstream, downstream

    def get_graph(
        self,
        granularity: Granularity = "file",
        focus_node: str | None = None,
        hops: int = 2,
        max_nodes: int = 35,
    ) -> GraphResponse:
        effective_gran: str = "file" if granularity == "file" else "function"
        focus_id = focus_node if (focus_node and focus_node in self.nodes) else None
        total_upstream_count = 0
        total_downstream_count = 0

        # Precompute file-level lifted edges for file view
        file_nodes = [n for n in self.nodes.values() if n.type == "file"]
        symbol_nodes = [n for n in self.nodes.values() if n.type in {"function", "class"}]

        file_edges_seen: dict[tuple[str, str], CodeEdge] = {}
        for edge in self.edges:
            if edge.type not in {"IMPORTS", "CALLS"}:
                continue
            src_node = self.nodes.get(edge.source)
            tgt_node = self.nodes.get(edge.target)
            if not src_node or not tgt_node:
                continue
            src_file = f"file::{src_node.file_path}"
            tgt_file = f"file::{tgt_node.file_path}"
            if src_file == tgt_file:
                continue
            key = (src_file, tgt_file)
            if key not in file_edges_seen:
                file_edges_seen[key] = CodeEdge(
                    id=f"{edge.type}::{src_file}::{tgt_file}",
                    source=src_file,
                    target=tgt_file,
                    type=edge.type,
                    line_number=edge.line_number,
                )

        if focus_id is not None:
            focus_obj = self.nodes[focus_id]
            upstream, downstream = self.get_blast_radius(focus_id, max_hops=hops)
            downstream_cap = min(hops, 2)
            downstream = [d for d in downstream if d.hop <= downstream_cap]

            target_ids: set[str] = set()
            upstream_map: dict[str, int] = {}
            downstream_map: dict[str, int] = {}
            blast_pairs: set[tuple[str, str]] = set()

            if effective_gran == "file":
                target_file_id = f"file::{focus_obj.file_path}"
                target_ids.add(target_file_id)
                for item in upstream:
                    fid = f"file::{item.node.file_path}"
                    if fid != target_file_id:
                        upstream_map[fid] = min(upstream_map.get(fid, item.hop), item.hop)
                    for u, v in zip(item.path, item.path[1:]):
                        un, vn = self.nodes.get(u), self.nodes.get(v)
                        if un and vn and un.file_path != vn.file_path:
                            blast_pairs.add((f"file::{un.file_path}", f"file::{vn.file_path}"))
                for item in downstream:
                    fid = f"file::{item.node.file_path}"
                    if fid != target_file_id and fid not in upstream_map:
                        downstream_map[fid] = min(downstream_map.get(fid, item.hop), item.hop)

                total_upstream_count = len(upstream_map)
                total_downstream_count = len(downstream_map)

                remaining = max(0, max_nodes - len(target_ids))
                up_cap = min(22, remaining)
                sorted_up = sorted(
                    upstream_map.items(),
                    key=lambda kv: (
                        kv[1],
                        -(self.nodes[kv[0]].risk_score if kv[0] in self.nodes else 0.0),
                        -(self.nodes[kv[0]].in_degree if kv[0] in self.nodes else 0),
                        kv[0],
                    ),
                )[:up_cap]
                kept_up_map = dict(sorted_up)

                down_cap = min(12, max(0, max_nodes - len(target_ids) - len(kept_up_map)))
                sorted_down = sorted(
                    downstream_map.items(),
                    key=lambda kv: (
                        kv[1],
                        -(self.nodes[kv[0]].risk_score if kv[0] in self.nodes else 0.0),
                        kv[0],
                    ),
                )[:down_cap]
                kept_down_map = dict(sorted_down)

                upstream_map = kept_up_map
                downstream_map = kept_down_map
                allowed_ids = target_ids | set(upstream_map) | set(downstream_map)
                selected_nodes = [self.nodes[nid] for nid in allowed_ids if nid in self.nodes]
                total_available = len(file_nodes)
                is_truncated = (
                    total_upstream_count > len(upstream_map)
                    or total_downstream_count > len(downstream_map)
                )
                selected_edges = [
                    GraphEdgePayload(
                        id=e.id,
                        source=e.source,
                        target=e.target,
                        type=e.type,
                        line_number=e.line_number,
                        is_blast_path=(e.source, e.target) in blast_pairs,
                    )
                    for e in file_edges_seen.values()
                    if e.source in allowed_ids and e.target in allowed_ids
                ]
            else:
                if focus_obj.type == "file":
                    raw_targets = [
                        self.nodes[nid]
                        for nid in self.file_symbols.get(focus_id, set())
                        if nid in self.nodes and self.nodes[nid].type in {"function", "class"}
                    ]
                    raw_targets.sort(key=lambda n: (-n.risk_score, -n.in_degree, n.qualified_name))
                    target_ids = {n.id for n in raw_targets[: max(1, max_nodes - 10)]}
                else:
                    target_ids = {focus_id} if focus_obj.type in {"function", "class"} else set()

                for item in upstream:
                    if item.node.type not in {"function", "class"}:
                        continue
                    if item.node.id not in target_ids:
                        upstream_map[item.node.id] = min(
                            upstream_map.get(item.node.id, item.hop), item.hop
                        )
                    for u, v in zip(item.path, item.path[1:]):
                        blast_pairs.add((u, v))
                for item in downstream:
                    if item.node.type not in {"function", "class"}:
                        continue
                    if item.node.id not in target_ids and item.node.id not in upstream_map:
                        downstream_map[item.node.id] = min(
                            downstream_map.get(item.node.id, item.hop), item.hop
                        )

                total_upstream_count = len(upstream_map)
                total_downstream_count = len(downstream_map)

                remaining = max(0, max_nodes - len(target_ids))
                up_cap = min(22, remaining)
                sorted_up = sorted(
                    upstream_map.items(),
                    key=lambda kv: (
                        kv[1],
                        -(self.nodes[kv[0]].risk_score if kv[0] in self.nodes else 0.0),
                        -(self.nodes[kv[0]].in_degree if kv[0] in self.nodes else 0),
                        kv[0],
                    ),
                )[:up_cap]
                kept_up_map = dict(sorted_up)

                down_cap = min(12, max(0, max_nodes - len(target_ids) - len(kept_up_map)))
                sorted_down = sorted(
                    downstream_map.items(),
                    key=lambda kv: (
                        kv[1],
                        -(self.nodes[kv[0]].risk_score if kv[0] in self.nodes else 0.0),
                        kv[0],
                    ),
                )[:down_cap]
                kept_down_map = dict(sorted_down)

                upstream_map = kept_up_map
                downstream_map = kept_down_map
                allowed_ids = target_ids | set(upstream_map) | set(downstream_map)
                selected_nodes = [
                    self.nodes[nid]
                    for nid in allowed_ids
                    if nid in self.nodes and self.nodes[nid].type in {"function", "class"}
                ]

                # Barrel/re-export files (e.g. __init__.py) define no functions locally;
                # expand to functions in directly connected files or top repo functions so Function View is never empty.
                if not selected_nodes and focus_obj.type == "file":
                    connected_files = [
                        item.node.id
                        for item in (upstream + downstream)
                        if item.node.type == "file"
                    ]
                    fallback_ids: list[str] = []
                    for cf in connected_files[:5]:
                        for sid in sorted(self.file_symbols.get(cf, set())):
                            if sid not in fallback_ids:
                                fallback_ids.append(sid)
                                downstream_map.setdefault(sid, 1)
                    if not fallback_ids:
                        ranked_syms = sorted(
                            symbol_nodes,
                            key=lambda n: (n.risk_score, n.in_degree, n.out_degree),
                            reverse=True,
                        )[: min(25, max_nodes)]
                        selected_nodes = ranked_syms
                    else:
                        selected_nodes = [
                            self.nodes[nid]
                            for nid in fallback_ids[: min(30, max_nodes)]
                            if nid in self.nodes
                        ]
                selected_id_set = {n.id for n in selected_nodes}
                total_available = len(symbol_nodes)
                is_truncated = (
                    total_upstream_count > len(upstream_map)
                    or total_downstream_count > len(downstream_map)
                )
                selected_edges = [
                    GraphEdgePayload(
                        id=e.id,
                        source=e.source,
                        target=e.target,
                        type=e.type,
                        line_number=e.line_number,
                        is_blast_path=(e.source, e.target) in blast_pairs,
                    )
                    for e in self.edges
                    if e.type == "CALLS"
                    and e.source in selected_id_set
                    and e.target in selected_id_set
                ]
        else:
            upstream_map = {}
            downstream_map = {}
            target_ids = set()

            if effective_gran == "file":
                total_available = len(file_nodes)
                ranked = sorted(
                    file_nodes,
                    key=lambda n: (n.risk_score, n.in_degree, n.out_degree, n.qualified_name),
                    reverse=True,
                )
                selected_nodes = ranked[:30]
                is_truncated = total_available > len(selected_nodes)
                selected_ids = {n.id for n in selected_nodes}
                selected_edges = [
                    GraphEdgePayload(
                        id=e.id,
                        source=e.source,
                        target=e.target,
                        type=e.type,
                        line_number=e.line_number,
                        is_blast_path=False,
                    )
                    for e in file_edges_seen.values()
                    if e.source in selected_ids and e.target in selected_ids
                ]
            else:
                total_available = len(symbol_nodes)
                ranked = sorted(
                    symbol_nodes,
                    key=lambda n: (n.risk_score, n.in_degree, n.out_degree, n.qualified_name),
                    reverse=True,
                )
                selected_nodes = list(ranked[:25])
                selected_ids = {n.id for n in selected_nodes}
                calls_edges = [
                    e
                    for e in self.edges
                    if e.type == "CALLS" and e.source in selected_ids and e.target in selected_ids
                ]
                if len(calls_edges) < 3 and symbol_nodes:
                    top_files = sorted(
                        file_nodes,
                        key=lambda n: (n.risk_score, n.in_degree, n.out_degree),
                        reverse=True,
                    )[:5]
                    extra_ids: list[str] = []
                    for tf in top_files:
                        for sid in sorted(self.file_symbols.get(tf.id, set())):
                            if sid not in selected_ids:
                                extra_ids.append(sid)
                                selected_ids.add(sid)
                    for sid in extra_ids:
                        if len(selected_nodes) >= 35:
                            break
                        if sid in self.nodes:
                            selected_nodes.append(self.nodes[sid])
                    selected_ids = {n.id for n in selected_nodes}
                    calls_edges = [
                        e
                        for e in self.edges
                        if e.type == "CALLS" and e.source in selected_ids and e.target in selected_ids
                    ]

                is_truncated = total_available > len(selected_nodes)
                selected_edges = [
                    GraphEdgePayload(
                        id=e.id,
                        source=e.source,
                        target=e.target,
                        type=e.type,
                        line_number=e.line_number,
                        is_blast_path=False,
                    )
                    for e in calls_edges
                ]

        payload_nodes: list[GraphNodePayload] = []
        for n in sorted(selected_nodes, key=lambda x: (-x.risk_score, x.qualified_name)):
            role: Role = "neutral"
            hop_val: int | None = None
            if n.id in target_ids:
                role = "target"
                hop_val = 0
            elif n.id in upstream_map:
                role = "upstream_breakage"
                hop_val = upstream_map[n.id]
            elif n.id in downstream_map:
                role = "downstream_dep"
                hop_val = downstream_map[n.id]
            payload_nodes.append(
                GraphNodePayload(
                    id=n.id,
                    name=n.name,
                    qualified_name=n.qualified_name,
                    type=n.type,
                    language=n.language,
                    file_path=n.file_path,
                    risk_score=n.risk_score,
                    in_degree=n.in_degree,
                    role=role,
                    hop=hop_val,
                )
            )

        return GraphResponse(
            nodes=payload_nodes,
            edges=selected_edges,
            total_available_nodes=total_available,
            total_upstream_count=total_upstream_count,
            total_downstream_count=total_downstream_count,
            is_truncated=is_truncated,
            resolved_granularity="file" if effective_gran == "file" else "function",
        )
