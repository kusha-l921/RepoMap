# RepoMap — Codebase Dependency & Bug Blast-Radius Explorer

**RepoMap** maps software repositories into directed dependency graphs using static AST parsing, NetworkX topology analysis, and local CPU neural code search (`BAAI/bge-small-en-v1.5`). Instead of stuffing entire repositories into an LLM prompt, RepoMap deterministically traces multi-hop upstream breakage paths and prunes context down to only the affected call subgraph—achieving **92.6% average token reduction** on its own backend codebase while working **100% offline/free out of the box**.

---

## Core Architecture

1. **Multi-Language Static AST Extraction (`backend/app/parser.py`)**
   - Parses Python (`.py`) and JavaScript/TypeScript (`.js`, `.jsx`, `.ts`, `.tsx`) using `tree-sitter` (`tree-sitter-python`, `tree-sitter-javascript`, `tree-sitter-typescript`) with an automatic Python `ast` fallback.
   - Extracts `file`, `class`, and `function` nodes alongside `DEFINES`, `IMPORTS`, and `CALLS` edges—resolving relative imports, aliased imports, `self`/`this` calls, JSX component references, and type-annotated/constructor-inferred method calls.
2. **Directed Graph & Risk Topology (`backend/app/graph_engine.py`)**
   - Builds a `networkx.DiGraph` over dependency edges (`IMPORTS`, `CALLS`), computes `in_degree`, `out_degree`, `PageRank` (`alpha=0.85`), and normalized **Risk Scores (0–100)** (60% normalized PageRank + 40% normalized fan-in).
   - Detects file-level circular dependencies via `nx.simple_cycles` and computes cycle-safe multi-hop reverse BFS (**what breaks upstream**) and forward BFS (**downstream dependencies**).
3. **Two-Stage Hybrid "What-If" Impact Assistant (`backend/app/semantic_search.py`, `backend/app/impact_explainer.py`)**
   - **Stage 1 (Entry Discovery):** Runs local CPU embeddings (`BAAI/bge-small-en-v1.5` via `sentence-transformers`, with automatic offline lexical fallback) plus deterministic symbol/path matching boosts.
   - **Stage 2 (Subgraph Pruning & Grounded Synthesis):** Extracts only the target symbol, Hop 1 caller snippets, and Hop 2–3 call chains, counts exact `tiktoken` (`cl100k_base`) token savings, and synthesizes an impact report using `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OLLAMA_BASE_URL`, or the built-in **Deterministic Structural Impact Analyzer**.
4. **Interactive Developer Workstation (`frontend/`)**
   - Next.js App Router + TypeScript + Tailwind CSS + `@xyflow/react` + `dagre` LR auto-layout.
   - **Tab 1 — Architecture & Risk Overview:** KPI cards, language distribution bar, circular dependency alerts, and High-Risk Core Modules leaderboard.
   - **Tab 2 — Interactive Blast-Radius Graph:** File & symbol granularity views, hop-depth selector, color-coded blast radius roles, and a slide-over source inspector drawer.
   - **Tab 3 — "What-If" Impact Assistant:** Natural-language blast-radius search, token compression banner, hop-grouped caller chains, and grounded Markdown analysis.

---

## Measured Benchmark Results (`./backend`)

Measured via `python backend/scripts/benchmark.py ./backend`:

### Indexing & Graph Topology Summary

| Metric | Measured Value |
| --- | --- |
| Files Parsed | 12 |
| Classes & Functions Mapped | 82 (23 classes, 59 functions) |
| Dependency Edges | 225 |
| Parse + Graph Build Latency | 962.7 ms (parse: 112.9 ms, graph: 834.3 ms) |
| Indexing Throughput | 12.5 files/sec |
| Semantic Index Build (`bge`) | 61,628.4 ms (first-process model load + CPU encoding) |
| Full-Repo Baseline Tokens (`cl100k_base`) | 24,065 |
| Avg Context Token Reduction | **92.6%** |

### Top 5 Highest-Risk Nodes

| Rank | Node | Type | File | Fan-In | Risk Score |
| --- | --- | --- | --- | --- | --- |
| 1 | `models.py` | file | `app/models.py` | 7 | **100.0/100** |
| 2 | `scan` | function | `app/ingestor.py` | 5 | **53.0/100** |
| 3 | `_create_fixture_repo` | function | `tests/test_pipeline.py` | 5 | **50.2/100** |
| 4 | `config.py` | file | `app/config.py` | 3 | **43.2/100** |
| 5 | `parse_repository` | function | `app/parser.py` | 5 | **39.0/100** |

### Impact Query Context Compression

| Query | Matched Target | Affected Files | Pruned Tokens | Full Repo Tokens | Reduction |
| --- | --- | --- | --- | --- | --- |
| What breaks if I change how AST parsing or imports are resolved? | `app/parser.py::_parse_python_ast_fallback` | 4 | 1,906 | 24,065 | **92.1%** |
| Which modules are affected if I modify the graph blast-radius traversal? | `app/graph_engine.py::GraphEngine.get_blast_radius` | 5 | 2,204 | 24,065 | **90.8%** |
| What depends on the repository ingestor? | `app/ingestor.py::acquire` | 3 | 1,225 | 24,065 | **94.9%** |

---

## Local Setup & Run Instructions

### 1. Environment Variables (Optional)
Copy `.env.example` to `.env` at the repository root. No API key is required; RepoMap defaults to local CPU embeddings and the deterministic structural analyzer when no LLM key is set:

```bash
cp .env.example .env
```

### 2. Backend (FastAPI)

```bash
# From repo root
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r backend/requirements.txt

# Run automated test suite
pytest backend/tests/test_pipeline.py -v

# Run CLI benchmark on any local repo or GitHub URL
python backend/scripts/benchmark.py ./backend

# Start FastAPI server on http://127.0.0.1:8000
uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### 3. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. Next.js automatically proxies `/api/*` requests to `http://127.0.0.1:8000/api/*` (configurable via `REPOMAP_API_URL`).

---

## API Endpoints

- `GET /api/health` — Service health and active repository status
- `POST /api/ingest` — Ingest a GitHub HTTPS URL (`--depth 1`) or local directory path (`{"source": "./backend"}`)
- `GET /api/overview` — Repository summary, language counts, circular dependencies, and top high-risk nodes
- `GET /api/graph?granularity=file|symbol&focus_node=...&hops=2` — Graph payload with blast-radius role annotations
- `GET /api/symbols` — List of all parsed file, class, and function nodes
- `GET /api/node/{node_id}` — Detailed symbol/file metadata, source snippet, direct callers/callees, and blast radius
- `POST /api/impact` — Hybrid semantic discovery + subgraph pruning + grounded impact synthesis
