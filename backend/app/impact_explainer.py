from __future__ import annotations

import os

import httpx
import tiktoken

from .graph_engine import GraphEngine
from .models import (
    BlastRadiusNode,
    CandidateExplanation,
    CodeNode,
    EdgeProofStep,
    ImpactResponse,
    Synthesizer,
)
from .semantic_search import SemanticIndex

try:
    _ENCODING = tiktoken.get_encoding("cl100k_base")
except Exception:  # pragma: no cover
    _ENCODING = None


def count_tokens(text: str) -> int:
    if not text:
        return 0
    if _ENCODING is not None:
        return len(_ENCODING.encode(text, disallowed_special=()))
    return max(1, len(text) // 4)


def _truncate_lines(text: str, max_lines: int) -> str:
    lines = text.splitlines()
    if len(lines) <= max_lines:
        return text
    return "\n".join(lines[:max_lines]) + f"\n... ({len(lines) - max_lines} more lines)"


def _format_chain(path: list[str], nodes: dict[str, CodeNode]) -> str:
    parts: list[str] = []
    for nid in path:
        n = nodes.get(nid)
        parts.append(n.qualified_name if n else nid)
    return " -> ".join(parts)


def build_pruned_context(
    query: str,
    target: CodeNode,
    upstream: list[BlastRadiusNode],
    downstream: list[BlastRadiusNode],
    graph_engine: GraphEngine,
) -> str:
    """Assemble minimal dependency-pruned context for impact synthesis."""
    hop1 = [u for u in upstream if u.hop == 1][:12]
    hop2_plus = [u for u in upstream if u.hop >= 2][:20]

    sections: list[str] = [
        f"Query: {query}",
        f"Target: {target.qualified_name} ({target.type}, {target.language}) "
        f"[{target.file_path}:{target.start_line}-{target.end_line}] "
        f"Risk={target.risk_score}/100, FanIn={target.in_degree}",
        "Target Source:",
        _truncate_lines(target.source_code, 80),
    ]

    if hop1:
        sections.append("Hop 1 Direct Callers:")
        for item in hop1:
            loc = f"{item.node.file_path}:{item.line_number or item.node.start_line}"
            sections.append(
                f"- {item.node.qualified_name} ({loc}) | {item.node.signature}\n"
                f"{_truncate_lines(item.node.source_code, 35)}"
            )

    if hop2_plus:
        sections.append("Hop 2+ Transitive Callers:")
        for item in hop2_plus:
            loc = f"{item.node.file_path}:{item.line_number or item.node.start_line}"
            chain = _format_chain(item.path, graph_engine.nodes)
            sections.append(f"- [Hop {item.hop}] {item.node.qualified_name} ({loc}) | Chain: {chain}")

    if downstream:
        sections.append("Downstream Dependencies:")
        for item in downstream[:15]:
            sections.append(
                f"- [Hop {item.hop}] {item.node.qualified_name} "
                f"({item.node.file_path}:{item.node.start_line})"
            )

    return "\n\n".join(sections)


def _build_edge_proof_chains(
    upstream: list[BlastRadiusNode], graph_engine: GraphEngine
) -> list[EdgeProofStep]:
    proofs: list[EdgeProofStep] = []
    seen: set[tuple[str, str, str, int]] = set()

    for item in upstream:
        path = item.path
        if len(path) < 2:
            continue
        for idx, (u_id, v_id) in enumerate(zip(path, path[1:])):
            u = graph_engine.nodes.get(u_id)
            v = graph_engine.nodes.get(v_id)
            if not u or not v:
                continue
            edge = graph_engine._edge_lookup.get((u_id, v_id))
            etype = (
                edge.type
                if edge is not None
                else (item.edge_types[idx] if idx < len(item.edge_types) else "CALLS")
            )
            step_hop = max(1, len(path) - 1 - idx)
            dedup_key = (u.qualified_name, etype, v.qualified_name, step_hop)
            if dedup_key in seen:
                continue
            seen.add(dedup_key)
            proofs.append(
                EdgeProofStep(
                    from_node=u.qualified_name,
                    from_file=u.file_path,
                    from_line=edge.line_number if edge else (item.line_number or u.start_line),
                    edge_type=etype,
                    to_node=v.qualified_name,
                    to_file=v.file_path,
                    hop=step_hop,
                )
            )

    proofs.sort(key=lambda s: (s.hop, s.from_file, s.from_node))
    return proofs[:40]


def _detect_static_blind_spots(
    target: CodeNode,
    upstream: list[BlastRadiusNode],
    graph_engine: GraphEngine,
) -> list[str]:
    spots: list[str] = [
        "Dynamic attribute lookups (getattr, eval, or bracket indexing obj[key]), runtime dependency injection, and reflection are not resolved by static AST parsing."
    ]
    all_nodes = list(graph_engine.nodes.values())
    languages = {n.language for n in all_nodes}

    has_decorators_or_routes = any(
        "@" in n.source_code or "router." in n.source_code or "app.get(" in n.source_code
        for n in all_nodes[:250]
    )
    if has_decorators_or_routes:
        spots.append(
            "Framework decorators, route registrations, or middleware hooks may invoke symbols indirectly at runtime without an explicit AST call edge."
        )

    has_async_or_events = any(
        ".on(" in n.source_code
        or "addEventListener" in n.source_code
        or "import(" in n.source_code
        or "create_task" in n.source_code
        for n in all_nodes[:250]
    )
    if has_async_or_events:
        spots.append(
            "Event emitters, callback registries, background tasks, and dynamic import() calls can trigger execution paths outside static call graphs."
        )

    if len(languages) > 1:
        spots.append(
            f"Multi-language boundary detected ({', '.join(sorted(languages))}): cross-process HTTP, RPC, or IPC contracts (such as frontend fetch() -> backend route) require manual verification."
        )
    elif not upstream:
        spots.append(
            f"Zero static upstream callers were matched for '{target.name}'; check external entry points, CLI commands, webhooks, or test fixtures."
        )

    return spots


def _classify_failure_mechanism(edge_types: list[str]) -> str:
    if any(t == "CALLS" for t in edge_types):
        return "Signature / Return-Type Mismatch"
    if any(t == "IMPORTS" for t in edge_types):
        return "Symbol / Import Break"
    return "State / Side-Effect Propagation"


def _synthesize_deterministic(
    query: str,
    target: CodeNode,
    upstream: list[BlastRadiusNode],
    downstream: list[BlastRadiusNode],
    affected_files: list[str],
    graph_engine: GraphEngine,
) -> str:
    hop1 = [u for u in upstream if u.hop == 1]
    hop2_plus = [u for u in upstream if u.hop >= 2]
    risk_band = "High" if target.risk_score >= 60 else ("Moderate" if target.risk_score >= 30 else "Low")

    lines: list[str] = [
        "### 1. Impact Verdict & Risk Level",
        f"- **Risk Level:** **{risk_band}** (`{target.risk_score}/100` impact score) for `{target.qualified_name}` at `[{target.file_path}:{target.start_line}]`.",
        f"- **Bottom Line:** Editing `{target.name}` directly touches **{len(hop1)}** caller(s) and propagates across **{len(hop2_plus)}** transitive downstream chain(s) spanning **{len(affected_files)}** file(s).",
        "",
        "### 2. Evidence-Backed Breakage Analysis",
    ]

    if hop1:
        for item in hop1:
            call_line = item.line_number or item.node.start_line
            mechanism = _classify_failure_mechanism(list(item.edge_types))
            snippet_preview = next(
                (ln.strip() for ln in item.node.source_code.splitlines() if ln.strip()),
                item.node.signature,
            )
            lines.append(
                f"- **{mechanism}** — `{item.node.qualified_name}` `[{item.node.file_path}:{call_line}]` depends directly on `{target.name}` (`{'/'.join(item.edge_types)}`). Code context: `{snippet_preview[:100]}`"
            )
    else:
        lines.append(
            f"- **API Contract Change** — No direct internal AST callers detected for `[{target.file_path}:{target.start_line}]`; external entry points or dynamic hooks may still rely on its interface."
        )

    if hop2_plus:
        lines.append("")
        for item in hop2_plus[:12]:
            call_line = item.line_number or item.node.start_line
            chain = _format_chain(item.path, graph_engine.nodes)
            lines.append(
                f"- **State / Side-Effect Propagation (Hop {item.hop})** — `{item.node.qualified_name}` `[{item.node.file_path}:{call_line}]` is impacted via `{chain}`."
            )

    if downstream:
        lines.extend(["", "### Downstream Dependencies (What Target Relies On)"])
        for item in downstream[:8]:
            lines.append(
                f"- `{item.node.qualified_name}` `[{item.node.file_path}:{item.node.start_line}]`"
            )

    test_files = sorted(
        {
            n.file_path
            for n in graph_engine.nodes.values()
            if n.type == "file"
            and (
                "test" in n.file_path.lower()
                or n.file_path.lower().endswith((".test.ts", ".test.tsx", ".spec.ts", ".spec.tsx"))
            )
        }
    )
    lines.extend(["", "### 3. Verification & Safe-Edit Plan"])
    lines.append(f"- **Step 1 (Update Target):** Modify `{target.qualified_name}` at `[{target.file_path}:{target.start_line}]` while preserving `{target.signature}` where possible (for query: _{query}_).")
    if hop1:
        hop1_refs = ", ".join(f"`[{h.node.file_path}:{h.line_number or h.node.start_line}]`" for h in hop1[:6])
        lines.append(f"- **Step 2 (Inspect Direct Callers):** Review parameter types and return expectations at {hop1_refs}.")
    if affected_files:
        formatted_files = ", ".join(f"`{fp}`" for fp in affected_files)
        lines.append(f"- **Step 3 (Affected Files — {len(affected_files)}):** {formatted_files}")
    if test_files:
        formatted_tests = ", ".join(f"`{tf}`" for tf in test_files[:8])
        lines.append(f"- **Step 4 (Run Verification Suites):** {formatted_tests}")
    else:
        lines.append("- **Step 4 (Run Verification Suites):** Execute tests or type checks covering every affected file above before merging.")

    return "\n".join(lines)


def _sanitize_secret(text: str, secret: str) -> str:
    if not secret:
        return text
    return text.replace(secret, "[REDACTED]")


def _call_byok_provider(
    provider: str,
    api_key: str,
    model: str | None,
    system_prompt: str,
    pruned_context: str,
) -> tuple[Synthesizer, str] | tuple[None, str]:
    clean_key = api_key.strip()
    if not clean_key:
        return None, "No API key provided; using built-in deterministic structural analyzer."

    try:
        with httpx.Client(timeout=30.0) as client:
            if provider == "gemini":
                target_model = (model or "gemini-2.5-flash").strip() or "gemini-2.5-flash"
                resp = client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{target_model}:generateContent",
                    params={"key": clean_key},
                    headers={"Content-Type": "application/json"},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": pruned_context}]}],
                        "generationConfig": {"temperature": 0.2},
                    },
                )
                if resp.status_code in (401, 403):
                    return None, "Gemini rejected the API key (HTTP 401/403). Please check that your Gemini key is valid."
                if resp.status_code == 429:
                    return None, "Gemini rate limit reached (HTTP 429). Fell back to the built-in deterministic analyzer."
                resp.raise_for_status()
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                if text:
                    return "gemini", text
                return None, "Gemini returned an empty response; fell back to the built-in deterministic analyzer."

            if provider == "groq":
                target_model = (model or "llama-3.3-70b-versatile").strip() or "llama-3.3-70b-versatile"
                resp = client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {clean_key}", "Content-Type": "application/json"},
                    json={
                        "model": target_model,
                        "temperature": 0.2,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": pruned_context},
                        ],
                    },
                )
                if resp.status_code in (401, 403):
                    return None, "Groq rejected the API key (HTTP 401/403). Please verify your Groq API key."
                if resp.status_code == 429:
                    return None, "Groq rate limit reached (HTTP 429). Fell back to the built-in deterministic analyzer."
                resp.raise_for_status()
                data = resp.json()
                text = data["choices"][0]["message"]["content"].strip()
                if text:
                    return "groq", text
                return None, "Groq returned an empty response; fell back to the built-in deterministic analyzer."

            if provider == "openai":
                target_model = (model or "gpt-4o-mini").strip() or "gpt-4o-mini"
                resp = client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {clean_key}", "Content-Type": "application/json"},
                    json={
                        "model": target_model,
                        "temperature": 0.2,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": pruned_context},
                        ],
                    },
                )
                if resp.status_code in (401, 403):
                    return None, "OpenAI rejected the API key (HTTP 401/403). Please verify your OpenAI API key."
                if resp.status_code == 429:
                    return None, "OpenAI rate limit reached (HTTP 429). Fell back to the built-in deterministic analyzer."
                resp.raise_for_status()
                data = resp.json()
                text = data["choices"][0]["message"]["content"].strip()
                if text:
                    return "openai", text
                return None, "OpenAI returned an empty response; fell back to the built-in deterministic analyzer."

            return None, f"Unsupported provider '{provider}'; fell back to deterministic analyzer."
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        return None, f"{provider.capitalize()} request failed (HTTP {status}). Fell back to the built-in deterministic analyzer."
    except Exception as exc:
        safe_msg = _sanitize_secret(type(exc).__name__, clean_key)
        return None, f"{provider.capitalize()} request error ({safe_msg}). Fell back to the built-in deterministic analyzer."


def _call_llm_provider(
    pruned_context: str,
    llm_provider: str | None = None,
    llm_api_key: str | None = None,
    llm_model: str | None = None,
) -> tuple[Synthesizer | None, str | None]:
    system_prompt = (
        "You are a Principal Software Engineer producing an explainable, evidence-cited blast-radius analysis. "
        "Base every claim strictly on the pruned dependency subgraph provided—never guess or invent symbols. "
        "Every caller claim MUST cite `[file_path:line_number]` from the context and classify its failure mechanism as "
        "**Signature / Return-Type Mismatch**, **Symbol / Import Break**, **State / Side-Effect Propagation**, or **API Contract Change**. "
        "Structure your response with these exact Markdown headings:\n"
        "### 1. Impact Verdict & Risk Level\n"
        "(Specify High, Moderate, or Low risk and a concise 2-sentence bottom-line summary.)\n"
        "### 2. Evidence-Backed Breakage Analysis\n"
        "(Bullet each affected caller with its failure mechanism tag and exact `[file:line]` citation.)\n"
        "### 3. Verification & Safe-Edit Plan\n"
        "(Concrete step-by-step order to update callers and which files/tests to verify first.)"
    )

    if llm_provider == "none":
        return None, None

    if llm_api_key and llm_api_key.strip() and llm_provider in ("gemini", "groq", "openai"):
        mode, payload = _call_byok_provider(
            provider=llm_provider,
            api_key=llm_api_key,
            model=llm_model,
            system_prompt=system_prompt,
            pruned_context=pruned_context,
        )
        return mode, payload

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        try:
            resp = httpx.post(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
                headers={"x-goog-api-key": gemini_key, "Content-Type": "application/json"},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": pruned_context}]}],
                    "generationConfig": {"temperature": 0.2},
                },
                timeout=25.0,
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            if text:
                return "gemini", text
        except Exception:
            pass

    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    if openai_key:
        try:
            resp = httpx.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                json={
                    "model": "gpt-4o-mini",
                    "temperature": 0.2,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": pruned_context},
                    ],
                },
                timeout=25.0,
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["choices"][0]["message"]["content"].strip()
            if text:
                return "openai", text
        except Exception:
            pass

    ollama_url = os.getenv("OLLAMA_BASE_URL", "").strip()
    if ollama_url:
        try:
            model = os.getenv("OLLAMA_MODEL", "qwen2.5-coder:7b").strip() or "qwen2.5-coder:7b"
            resp = httpx.post(
                f"{ollama_url.rstrip('/')}/api/chat",
                json={
                    "model": model,
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": pruned_context},
                    ],
                },
                timeout=30.0,
            )
            resp.raise_for_status()
            data = resp.json()
            text = data["message"]["content"].strip()
            if text:
                return "ollama", text
        except Exception:
            pass

    return None, None


def explain_impact(
    query: str,
    graph_engine: GraphEngine,
    semantic_index: SemanticIndex,
    full_repo_tokens: int,
    target_node_id: str | None = None,
    max_hops: int = 3,
    llm_provider: str | None = None,
    llm_api_key: str | None = None,
    llm_model: str | None = None,
) -> ImpactResponse:
    """Resolve target node, trace blast radius, prune context, and synthesize explanation."""
    candidate_explanations, candidates, match_score, embedding_mode = semantic_index.search_with_explanations(
        query, top_k=5
    )

    if target_node_id:
        target = graph_engine.nodes.get(target_node_id)
        if target is None:
            raise ValueError(f"Target node '{target_node_id}' was not found in the active repository.")
        if all(c.id != target.id for c in candidates):
            candidates = [target] + candidates[:4]
        if all(c.node_id != target.id for c in candidate_explanations):
            candidate_explanations = [
                CandidateExplanation(
                    node_id=target.id,
                    qualified_name=target.qualified_name,
                    file_path=target.file_path,
                    start_line=target.start_line,
                    semantic_score=1.0,
                    lexical_bonus=0.25,
                    combined_score=100.0,
                    match_reason="Explicitly selected target symbol",
                )
            ] + candidate_explanations[:2]
    else:
        if not candidates:
            raise ValueError("No code symbols were found in the active repository.")
        target = candidates[0]

    candidate_explanations = candidate_explanations[:3]
    upstream, downstream = graph_engine.get_blast_radius(target.id, max_hops=max_hops)
    affected_files = sorted({target.file_path} | {item.node.file_path for item in upstream})
    edge_proof_chains = _build_edge_proof_chains(upstream, graph_engine)
    static_blind_spots = _detect_static_blind_spots(target, upstream, graph_engine)

    pruned_context = build_pruned_context(query, target, upstream, downstream, graph_engine)
    pruned_tokens = count_tokens(pruned_context)
    baseline_tokens = max(1, full_repo_tokens)
    reduction_pct = round(max(0.0, (1.0 - (pruned_tokens / baseline_tokens)) * 100.0), 1)

    llm_mode, llm_payload = _call_llm_provider(
        pruned_context,
        llm_provider=llm_provider,
        llm_api_key=llm_api_key,
        llm_model=llm_model,
    )
    if llm_mode is not None and llm_payload is not None:
        synthesizer_mode: Synthesizer = llm_mode
        explanation = llm_payload
    else:
        synthesizer_mode = "deterministic_structural"
        explanation = _synthesize_deterministic(
            query, target, upstream, downstream, affected_files, graph_engine
        )
        if llm_payload:
            explanation = f"> **Provider Notice:** {llm_payload}\n\n{explanation}"

    return ImpactResponse(
        query=query,
        target_node=target,
        candidate_nodes=candidates,
        candidate_explanations=candidate_explanations,
        edge_proof_chains=edge_proof_chains,
        match_score=match_score,
        embedding_mode=embedding_mode,
        upstream_impact=upstream,
        downstream_dependencies=downstream,
        affected_files=affected_files,
        full_repo_tokens=full_repo_tokens,
        pruned_subgraph_tokens=pruned_tokens,
        token_reduction_pct=reduction_pct,
        pruned_context_preview=pruned_context,
        static_blind_spots=static_blind_spots,
        synthesizer_mode=synthesizer_mode,
        explanation_markdown=explanation,
    )
