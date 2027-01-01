from __future__ import annotations

import os
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.graph_engine import GraphEngine
from app.impact_explainer import count_tokens, explain_impact
from app.ingestor import SourceFile, scan
from app.main import app
from app.parser import _parse_python_ast_fallback, parse_repository
from app.semantic_search import SemanticIndex


def _create_fixture_repo(root: Path) -> Path:
    (root / "auth").mkdir(parents=True)
    (root / "services").mkdir(parents=True)
    (root / "routes").mkdir(parents=True)
    (root / "web").mkdir(parents=True)
    (root / "analytics").mkdir(parents=True)

    (root / "auth" / "__init__.py").write_text("", encoding="utf-8")
    (root / "auth" / "tokens.py").write_text(
        '''"""JWT verification utilities."""

def decode_payload(raw: str) -> dict[str, str]:
    """Decode raw token payload."""
    return {"sub": raw.strip()}


def verify_token(token: str) -> dict[str, str]:
    """Validate an incoming bearer token and return claims."""
    if not token or not token.startswith("tok_"):
        raise ValueError("Invalid token")
    return decode_payload(token[4:])
''',
        encoding="utf-8",
    )

    (root / "services" / "__init__.py").write_text("", encoding="utf-8")
    (root / "services" / "session.py").write_text(
        '''"""Session service layer."""

from auth.tokens import verify_token as check_jwt


def service_layer(header: str) -> str:
    """Authenticate request header via JWT verification."""
    claims = check_jwt(header)
    return claims["sub"]
''',
        encoding="utf-8",
    )

    (root / "routes" / "__init__.py").write_text("", encoding="utf-8")
    (root / "routes" / "api.py").write_text(
        '''"""HTTP route handlers."""

from services.session import service_layer


def route_handler(auth_header: str) -> dict[str, str]:
    """Handle authenticated profile request."""
    user_id = service_layer(auth_header)
    return {"user": user_id, "status": "ok"}
''',
        encoding="utf-8",
    )

    # Circular dependency pair
    (root / "services" / "cycle_a.py").write_text(
        '''from services.cycle_b import step_b

def step_a(flag: bool) -> str:
    if flag:
        return step_b(False)
    return "a"
''',
        encoding="utf-8",
    )
    (root / "services" / "cycle_b.py").write_text(
        '''from services.cycle_a import step_a

def step_b(flag: bool) -> str:
    if flag:
        return step_a(False)
    return "b"
''',
        encoding="utf-8",
    )

    # Unrelated module to represent rest-of-repo baseline tokens
    (root / "analytics" / "metrics.py").write_text(
        '''"""Reporting and aggregation helpers unrelated to auth."""

def compute_histogram(values: list[float], buckets: int = 10) -> list[int]:
    if not values or buckets <= 0:
        return []
    low = min(values)
    high = max(values)
    span = (high - low) or 1.0
    counts = [0] * buckets
    for val in values:
        idx = min(buckets - 1, int(((val - low) / span) * buckets))
        counts[idx] += 1
    return counts


def summarize_latency(samples: list[float]) -> dict[str, float]:
    if not samples:
        return {"min": 0.0, "max": 0.0, "avg": 0.0}
    ordered = sorted(samples)
    total = sum(ordered)
    return {
        "min": ordered[0],
        "max": ordered[-1],
        "avg": total / len(ordered),
        "p95": ordered[int(0.95 * (len(ordered) - 1))],
    }
''',
        encoding="utf-8",
    )

    # TypeScript multi-file fixture
    (root / "web" / "billing.ts").write_text(
        '''/** Format cents into USD string. */
export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
''',
        encoding="utf-8",
    )
    (root / "web" / "checkout.ts").write_text(
        '''import { formatPrice } from './billing';

export function renderTotal(amountCents: number): string {
  return `Total: ${formatPrice(amountCents)}`;
}
''',
        encoding="utf-8",
    )
    return root


def test_import_alias_and_ts_resolution(tmp_path: Path) -> None:
    repo = _create_fixture_repo(tmp_path)
    sources = scan(repo)
    nodes, edges = parse_repository(sources)
    edge_keys = {(e.source, e.target, e.type) for e in edges}

    assert ("file::services/session.py", "file::auth/tokens.py", "IMPORTS") in edge_keys
    assert ("func::services/session.py::service_layer", "func::auth/tokens.py::verify_token", "CALLS") in edge_keys
    assert ("func::routes/api.py::route_handler", "func::services/session.py::service_layer", "CALLS") in edge_keys

    assert ("file::web/checkout.ts", "file::web/billing.ts", "IMPORTS") in edge_keys
    assert ("func::web/checkout.ts::renderTotal", "func::web/billing.ts::formatPrice", "CALLS") in edge_keys
    assert any(n.id == "func::auth/tokens.py::verify_token" for n in nodes)


def test_three_hop_blast_radius_and_cycle_safety(tmp_path: Path) -> None:
    repo = _create_fixture_repo(tmp_path)
    sources = scan(repo)
    nodes, edges = parse_repository(sources)
    engine = GraphEngine(nodes, edges)

    upstream, downstream = engine.get_blast_radius("func::auth/tokens.py::verify_token", max_hops=3)
    by_id = {item.node.id: item for item in upstream}

    assert "func::services/session.py::service_layer" in by_id
    assert by_id["func::services/session.py::service_layer"].hop == 1
    assert by_id["func::services/session.py::service_layer"].path == [
        "func::services/session.py::service_layer",
        "func::auth/tokens.py::verify_token",
    ]

    assert "func::routes/api.py::route_handler" in by_id
    assert by_id["func::routes/api.py::route_handler"].hop == 2
    assert by_id["func::routes/api.py::route_handler"].path == [
        "func::routes/api.py::route_handler",
        "func::services/session.py::service_layer",
        "func::auth/tokens.py::verify_token",
    ]

    downstream_ids = {item.node.id for item in downstream}
    assert "func::auth/tokens.py::decode_payload" in downstream_ids

    # Cycle safety: must terminate cleanly and detect circular dependencies
    cycle_up, cycle_down = engine.get_blast_radius("func::services/cycle_a.py::step_a", max_hops=3)
    assert any(item.node.id == "func::services/cycle_b.py::step_b" for item in cycle_up)
    assert any(item.node.id == "func::services/cycle_b.py::step_b" for item in cycle_down)
    cycles = engine.get_circular_dependencies()
    assert any("services/cycle_a.py" in c and "services/cycle_b.py" in c for c in cycles)


def test_python_ast_fallback_consistency(tmp_path: Path) -> None:
    repo = _create_fixture_repo(tmp_path)
    sources = scan(repo)
    sf = next(s for s in sources if s.path == "services/session.py")
    parsed = _parse_python_ast_fallback(sf, {s.path for s in sources})
    assert any(n.id == "func::services/session.py::service_layer" for n in parsed.nodes)
    assert ("auth/tokens.py", 3) in parsed.imported_files
    assert any(c.callee_name == "check_jwt" for c in parsed.pending_calls)


def test_hybrid_search_and_token_reduction(tmp_path: Path, monkeypatch) -> None:
    # Ensure deterministic offline fallback in unit test if no keys are wanted
    for var in ("GEMINI_API_KEY", "OPENAI_API_KEY", "OLLAMA_BASE_URL"):
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("HF_HUB_OFFLINE", os.getenv("HF_HUB_OFFLINE", "1"))

    repo = _create_fixture_repo(tmp_path)
    sources = scan(repo)
    nodes, edges = parse_repository(sources)
    engine = GraphEngine(nodes, edges)
    index = SemanticIndex(list(engine.nodes.values()))
    full_tokens = sum(count_tokens(sf.text) for sf in sources)

    result = explain_impact(
        query="What breaks if verify_token changes?",
        graph_engine=engine,
        semantic_index=index,
        full_repo_tokens=full_tokens,
        max_hops=3,
    )

    assert result.target_node.id == "func::auth/tokens.py::verify_token"
    assert "services/session.py" in result.affected_files
    assert "routes/api.py" in result.affected_files
    assert result.pruned_subgraph_tokens < result.full_repo_tokens
    assert result.token_reduction_pct > 0
    assert result.synthesizer_mode == "deterministic_structural"
    assert "verify_token" in result.explanation_markdown


def test_fastapi_endpoints_end_to_end(tmp_path: Path) -> None:
    repo = _create_fixture_repo(tmp_path)
    client = TestClient(app)

    ingest_res = client.post("/api/ingest", json={"source": str(repo)})
    assert ingest_res.status_code == 200
    ingest_data = ingest_res.json()
    assert ingest_data["files_parsed"] >= 8
    assert ingest_data["functions_mapped"] >= 7

    overview_res = client.get("/api/overview")
    assert overview_res.status_code == 200
    assert len(overview_res.json()["high_risk_nodes"]) > 0

    graph_res_h1 = client.get(
        "/api/graph",
        params={"granularity": "function", "focus_node": "func::auth/tokens.py::verify_token", "hops": 1},
    )
    assert graph_res_h1.status_code == 200
    roles_h1 = {n["id"]: n["role"] for n in graph_res_h1.json()["nodes"]}
    assert "func::services/session.py::service_layer" in roles_h1
    assert "func::routes/api.py::route_handler" not in roles_h1

    graph_res = client.get(
        "/api/graph",
        params={"granularity": "symbol", "focus_node": "func::auth/tokens.py::verify_token", "hops": 2},
    )
    assert graph_res.status_code == 200
    roles = {n["id"]: n["role"] for n in graph_res.json()["nodes"]}
    assert roles["func::auth/tokens.py::verify_token"] == "target"
    assert roles["func::services/session.py::service_layer"] == "upstream_breakage"
    assert roles["func::routes/api.py::route_handler"] == "upstream_breakage"
    assert any(e.get("is_blast_path") for e in graph_res.json()["edges"])

    node_res = client.get("/api/node/func::auth/tokens.py::verify_token")
    assert node_res.status_code == 200
    assert len(node_res.json()["direct_callers"]) >= 1

    impact_res = client.post("/api/impact", json={"query": "What breaks if verify_token changes?"})
    assert impact_res.status_code == 200
    imp_data = impact_res.json()
    assert imp_data["target_node"]["id"] == "func::auth/tokens.py::verify_token"
    assert len(imp_data["candidate_explanations"]) >= 1
    assert imp_data["candidate_explanations"][0]["node_id"] == "func::auth/tokens.py::verify_token"
    assert len(imp_data["edge_proof_chains"]) >= 2
    assert any(step["edge_type"] == "CALLS" for step in imp_data["edge_proof_chains"])
    assert "verify_token" in imp_data["pruned_context_preview"]
    assert len(imp_data["static_blind_spots"]) >= 1


def test_windows_readonly_rmtree_and_lexical_fallback(tmp_path: Path, monkeypatch) -> None:
    import stat
    from app import semantic_search
    from app.ingestor import _rmtree_safe

    ro_dir = tmp_path / ".git" / "objects" / "pack"
    ro_dir.mkdir(parents=True)
    ro_file = ro_dir / "pack-test.idx"
    ro_file.write_bytes(b"readonly")
    os.chmod(ro_file, stat.S_IREAD)
    _rmtree_safe(str(tmp_path / ".git"))
    assert not (tmp_path / ".git").exists()

    monkeypatch.setattr(semantic_search, "_get_bge_model", lambda: None)
    idx = SemanticIndex([])
    assert idx.embedding_mode == "lexical"


def test_byok_routing_and_github_auth_endpoints(tmp_path: Path, monkeypatch) -> None:
    import httpx
    from app.ingestor import _sanitize_git_error

    # Verify token redaction never exposes secrets
    redacted = _sanitize_git_error("fatal: failed auth ghp_secret123 basic_abc", "ghp_secret123", "basic_abc")
    assert "ghp_secret123" not in redacted
    assert "basic_abc" not in redacted
    assert "[REDACTED]" in redacted

    repo = _create_fixture_repo(tmp_path)
    client = TestClient(app)
    assert client.post("/api/ingest", json={"source": str(repo)}).status_code == 200

    # Mock httpx.Client.post for BYOK provider verification without external calls
    captured_urls: list[str] = []

    def fake_post(self, url, **kwargs):  # type: ignore[no-untyped-def]
        captured_urls.append(str(url))
        req = httpx.Request("POST", url)
        if "generativelanguage.googleapis.com" in str(url):
            return httpx.Response(200, request=req, json={"candidates": [{"content": {"parts": [{"text": "Gemini OK"}]}}]})
        if "api.groq.com" in str(url):
            return httpx.Response(200, request=req, json={"choices": [{"message": {"content": "Groq OK"}}]})
        if "api.openai.com" in str(url):
            return httpx.Response(401, request=req, json={"error": {"message": "bad key"}})
        return httpx.Response(404, request=req)

    monkeypatch.setattr(httpx.Client, "post", fake_post)

    res_gemini = client.post(
        "/api/impact",
        json={
            "query": "What breaks if verify_token changes?",
            "llm_provider": "gemini",
            "llm_api_key": "AIza_test_key",
            "llm_model": "gemini-2.5-flash",
        },
    )
    assert res_gemini.status_code == 200
    assert res_gemini.json()["synthesizer_mode"] == "gemini"
    assert res_gemini.json()["explanation_markdown"] == "Gemini OK"

    res_groq = client.post(
        "/api/impact",
        json={
            "query": "What breaks if verify_token changes?",
            "llm_provider": "groq",
            "llm_api_key": "gsk_test_key",
            "llm_model": "llama-3.3-70b-versatile",
        },
    )
    assert res_groq.status_code == 200
    assert res_groq.json()["synthesizer_mode"] == "groq"
    assert res_groq.json()["explanation_markdown"] == "Groq OK"

    # Auth error (401) falls back cleanly to deterministic_structural with feedback notice
    res_openai_bad = client.post(
        "/api/impact",
        json={
            "query": "What breaks if verify_token changes?",
            "llm_provider": "openai",
            "llm_api_key": "sk-bad-secret",
        },
    )
    assert res_openai_bad.status_code == 200
    assert res_openai_bad.json()["synthesizer_mode"] == "deterministic_structural"
    assert "sk-bad-secret" not in res_openai_bad.json()["explanation_markdown"]
    assert "401/403" in res_openai_bad.json()["explanation_markdown"]

    assert any("generativelanguage.googleapis.com" in u for u in captured_urls)
    assert any("api.groq.com" in u for u in captured_urls)

    # Stateless GitHub token repo-listing endpoint
    repos_missing = client.get("/api/github/repos")
    assert repos_missing.status_code == 401

    def fake_get(self, url, **kwargs):  # type: ignore[no-untyped-def]
        req = httpx.Request("GET", url)
        auth_hdr = (kwargs.get("headers") or {}).get("Authorization", "")
        if auth_hdr == "Bearer bad_tok":
            return httpx.Response(401, request=req, json={"message": "Bad credentials"})
        if str(url).endswith("/user"):
            return httpx.Response(200, request=req, json={"login": "octocat", "avatar_url": "https://example.com/a.png", "name": "Octo"})
        if "/user/repos" in str(url):
            return httpx.Response(
                200,
                request=req,
                json=[
                    {
                        "id": 1,
                        "full_name": "octocat/private-app",
                        "private": True,
                        "language": "Python",
                        "updated_at": "2027-01-01T00:00:00Z",
                        "clone_url": "https://github.com/octocat/private-app.git",
                        "description": "Secret",
                    }
                ],
            )
        return httpx.Response(404, request=req)

    monkeypatch.setattr(httpx.Client, "get", fake_get)

    repos_bad = client.get("/api/github/repos", headers={"X-GitHub-Token": "bad_tok"})
    assert repos_bad.status_code == 401
    assert "Invalid or expired GitHub token" in repos_bad.json()["detail"]

    repos_ok = client.get("/api/github/repos", headers={"X-GitHub-Token": "good_tok"})
    assert repos_ok.status_code == 200
    assert repos_ok.json()["user"]["login"] == "octocat"
    assert repos_ok.json()["repos"][0]["private"] is True


def test_byte_weighted_language_percentages() -> None:
    from app.ingestor import compute_language_percentages

    sources = [
        SourceFile(path="app/core.py", language="python", text="x = 1\n" * 500),  # 3000 bytes
        SourceFile(path="static/widget.js", language="javascript", text="const a=1;" * 10),  # 100 bytes
        SourceFile(path="tailwind.config.js", language="javascript", text="module.exports = {};\n" * 300),  # excluded config
        SourceFile(path="vendor/legacy.js", language="javascript", text="var x=1;\n" * 500),  # excluded vendor
    ]
    langs = compute_language_percentages(sources)
    assert list(langs.keys()) == ["python", "javascript"]
    assert langs["python"] == 96.8
    assert langs["javascript"] == 3.2


def test_unimported_call_not_falsely_linked_and_max_nodes_cap(tmp_path: Path) -> None:
    # Two unrelated files defining/calling a similarly named helper `run_cli` without importing each other
    sources = [
        SourceFile(path="cli/runner.py", language="python", text="def run_cli():\n    return 1\n"),
        SourceFile(path="tests/unrelated_test.py", language="python", text="def test_other():\n    return run_cli()\n"),
    ]
    for i in range(40):
        sources.append(
            SourceFile(
                path=f"pkg/mod_{i}.py",
                language="python",
                text=f"from cli.runner import run_cli\n\ndef caller_{i}():\n    return run_cli()\n",
            )
        )
    nodes, edges = parse_repository(sources)
    call_sources = {e.source for e in edges if e.target == "func::cli/runner.py::run_cli" and e.type == "CALLS"}
    assert "func::tests/unrelated_test.py::test_other" not in call_sources
    assert "func::pkg/mod_0.py::caller_0" in call_sources

    engine = GraphEngine(nodes, edges)
    resp = engine.get_graph(granularity="function", focus_node="func::cli/runner.py::run_cli", hops=2, max_nodes=35)
    assert len(resp.nodes) <= 35
    assert resp.total_upstream_count >= 40
    assert resp.is_truncated is True

