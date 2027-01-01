from __future__ import annotations

import logging
import os
import re
import threading
from typing import Literal

import numpy as np

from .config import EMBEDDING_MODEL
from .models import CandidateExplanation, CodeNode

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]{2,}")
_STOPWORDS = frozenset({
    "the", "and", "for", "with", "that", "this", "what", "breaks", "break",
    "change", "changes", "modify", "modified", "affect", "affected", "how",
    "which", "modules", "files", "functions", "function", "depends", "depend",
    "impact", "when", "update", "updated", "from", "into", "are", "was",
})

_MODEL_LOCK = threading.Lock()
_CACHED_MODEL: object | None = None
_MODEL_LOAD_ATTEMPTED = False


def _get_bge_model() -> object | None:
    global _CACHED_MODEL, _MODEL_LOAD_ATTEMPTED
    if _CACHED_MODEL is not None:
        return _CACHED_MODEL
    with _MODEL_LOCK:
        if _CACHED_MODEL is not None:
            return _CACHED_MODEL
        if _MODEL_LOAD_ATTEMPTED:
            return None
        try:
            from sentence_transformers import SentenceTransformer

            # Try local cache first so offline/cached runs never block or fail.
            try:
                model = SentenceTransformer(
                    EMBEDDING_MODEL,
                    device="cpu",
                    local_files_only=True,
                )
                model.max_seq_length = 96
                _CACHED_MODEL = model
                return _CACHED_MODEL
            except Exception as local_exc:
                logger.info("Local BGE cache miss (%s); attempting online load.", local_exc)

            # Retry with local_files_only=False (temporarily clearing HF_HUB_OFFLINE if set).
            prev_offline = os.environ.pop("HF_HUB_OFFLINE", None)
            try:
                model = SentenceTransformer(
                    EMBEDDING_MODEL,
                    device="cpu",
                    local_files_only=False,
                )
                model.max_seq_length = 96
                _CACHED_MODEL = model
                return _CACHED_MODEL
            except Exception as remote_exc:
                logger.warning(
                    "Failed to load %s (%s); falling back to lexical search.",
                    EMBEDDING_MODEL,
                    remote_exc,
                )
                return None
            finally:
                if prev_offline is not None:
                    os.environ["HF_HUB_OFFLINE"] = prev_offline
        except Exception as exc:
            logger.warning("sentence-transformers unavailable (%s); falling back to lexical search.", exc)
            return None
        finally:
            _MODEL_LOAD_ATTEMPTED = True


def warmup_embedding_model() -> None:
    """Pre-load the BGE embedding model on startup in a background thread."""
    _get_bge_model()


def _node_search_text(node: CodeNode) -> str:
    return (
        f"{node.qualified_name} | {node.file_path} | "
        f"{node.signature} | {node.docstring[:120]} | {node.source_code[:200]}"
    )


def _tokenize(text: str) -> set[str]:
    parts: set[str] = set()
    for tok in _TOKEN_RE.findall(text):
        low = tok.lower()
        if low not in _STOPWORDS:
            parts.add(low)
        for sub in low.split("_"):
            if len(sub) >= 3 and sub not in _STOPWORDS:
                parts.add(sub)
    return parts


_SYNC_BGE_CAP = 150
_MAX_BGE_NODES = 600


class SemanticIndex:
    """Hybrid BGE-small embedding + lexical symbol retriever."""

    def __init__(self, nodes: list[CodeNode], cancel_event: threading.Event | None = None) -> None:
        symbol_nodes = [n for n in nodes if n.type in {"function", "class"}]
        base_nodes = symbol_nodes if symbol_nodes else list(nodes)
        # Prioritize highest-risk/fan-in symbols first so large repos remain responsive.
        self.nodes: list[CodeNode] = sorted(
            base_nodes,
            key=lambda n: (n.risk_score, n.in_degree + n.out_degree),
            reverse=True,
        )
        self.embedding_mode: Literal["bge", "lexical"] = "lexical"
        self._matrix: np.ndarray | None = None
        self._matrix_lock = threading.Lock()
        self._cancel_event = cancel_event or threading.Event()
        self._node_tokens: list[set[str]] = [_tokenize(_node_search_text(n)) for n in self.nodes]
        self._model = _get_bge_model()

        if self._model is not None and self.nodes:
            try:
                texts = [_node_search_text(n) for n in self.nodes[:_MAX_BGE_NODES]]
                head_texts = texts[:_SYNC_BGE_CAP]
                emb = self._model.encode(  # type: ignore[attr-defined]
                    head_texts,
                    batch_size=64,
                    normalize_embeddings=True,
                    convert_to_numpy=True,
                    show_progress_bar=False,
                )
                self._matrix = np.asarray(emb, dtype=np.float32)
                self.embedding_mode = "bge"
                if len(texts) > _SYNC_BGE_CAP and not self._cancel_event.is_set():
                    tail_texts = texts[_SYNC_BGE_CAP:]
                    threading.Thread(
                        target=self._encode_tail,
                        args=(tail_texts,),
                        daemon=True,
                    ).start()
            except Exception:
                self._matrix = None
                self.embedding_mode = "lexical"

    def _encode_tail(self, tail_texts: list[str]) -> None:
        if self._model is None:
            return
        try:
            for start in range(0, len(tail_texts), 64):
                if self._cancel_event.is_set():
                    return
                chunk = tail_texts[start : start + 64]
                chunk_emb = self._model.encode(  # type: ignore[attr-defined]
                    chunk,
                    batch_size=64,
                    normalize_embeddings=True,
                    convert_to_numpy=True,
                    show_progress_bar=False,
                )
                chunk_arr = np.asarray(chunk_emb, dtype=np.float32)
                with self._matrix_lock:
                    if self._matrix is not None and not self._cancel_event.is_set():
                        self._matrix = np.vstack([self._matrix, chunk_arr])
        except Exception as exc:
            logger.warning("Background BGE tail encoding failed: %s", exc)

    def search_with_explanations(
        self, query: str, top_k: int = 5
    ) -> tuple[list[CandidateExplanation], list[CodeNode], float | None, Literal["bge", "lexical"]]:
        if not self.nodes:
            return [], [], None, self.embedding_mode

        raw_tokens = [t for t in _TOKEN_RE.findall(query) if t.lower() not in _STOPWORDS]
        query_tokens = _tokenize(query)

        with self._matrix_lock:
            matrix = self._matrix

        if self.embedding_mode == "bge" and self._model is not None and matrix is not None:
            q_emb = self._model.encode(  # type: ignore[attr-defined]
                [query],
                normalize_embeddings=True,
                convert_to_numpy=True,
                show_progress_bar=False,
            )
            q_vec = np.asarray(q_emb, dtype=np.float32)[0]
            bge_scores = (matrix @ q_vec).astype(float).tolist()
            base_scores: list[float] = []
            for idx, n_toks in enumerate(self._node_tokens):
                if idx < len(bge_scores):
                    base_scores.append(max(0.0, min(1.0, float(bge_scores[idx]))))
                elif not query_tokens or not n_toks:
                    base_scores.append(0.0)
                else:
                    overlap = len(query_tokens & n_toks)
                    base_scores.append(overlap / max(1.0, (len(query_tokens) ** 0.5) * (len(n_toks) ** 0.5)))
        else:
            base_scores = []
            for n_toks in self._node_tokens:
                if not query_tokens or not n_toks:
                    base_scores.append(0.0)
                else:
                    overlap = len(query_tokens & n_toks)
                    base_scores.append(overlap / max(1.0, (len(query_tokens) ** 0.5) * (len(n_toks) ** 0.5)))

        scored: list[tuple[float, float, float, list[str], CodeNode]] = []
        for idx, node in enumerate(self.nodes):
            semantic_score = round(max(0.0, min(1.0, float(base_scores[idx]))), 4)
            name_low = node.name.lower()
            path_low = node.file_path.lower()

            lexical_bonus = 0.0
            matched_terms: list[str] = []
            for tok in raw_tokens:
                tl = tok.lower()
                if tl == name_low:
                    lexical_bonus = 0.25
                    if tok not in matched_terms:
                        matched_terms.append(tok)
                elif tl in name_low or tl in path_low:
                    lexical_bonus = max(lexical_bonus, 0.15)
                    if tok not in matched_terms:
                        matched_terms.append(tok)

            rank_score = semantic_score + lexical_bonus
            scored.append((rank_score, semantic_score, lexical_bonus, matched_terms, node))

        scored.sort(key=lambda item: (item[0], item[4].risk_score, item[4].in_degree), reverse=True)
        top_items = scored[:top_k]
        top_score = round(float(top_items[0][0]), 4) if top_items else None

        explanations: list[CandidateExplanation] = []
        for _rank, sem, lex, terms, node in top_items:
            combined_pct = round(
                min(100.0, max(0.0, (sem * 0.75 + (lex / 0.25) * 0.25) * 100.0)),
                1,
            )
            sim_pct = round(sem * 100)
            sim_kind = "semantic" if self.embedding_mode == "bge" else "lexical"
            if terms:
                reason = f"Matched symbol '{', '.join(terms[:2])}' + {sim_pct}% {sim_kind} similarity"
            else:
                reason = f"{sim_pct}% {sim_kind} similarity to query"

            explanations.append(
                CandidateExplanation(
                    node_id=node.id,
                    qualified_name=node.qualified_name,
                    file_path=node.file_path,
                    start_line=node.start_line,
                    semantic_score=sem,
                    lexical_bonus=round(lex, 4),
                    combined_score=combined_pct,
                    match_reason=reason,
                )
            )

        return explanations, [item[4] for item in top_items], top_score, self.embedding_mode

    def search(self, query: str, top_k: int = 5) -> tuple[list[CodeNode], float | None, Literal["bge", "lexical"]]:
        _explanations, nodes, top_score, mode = self.search_with_explanations(query, top_k=top_k)
        return nodes, top_score, mode
