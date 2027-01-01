from __future__ import annotations

import ast
import posixpath
import re
from dataclasses import dataclass, field
from typing import Iterable

from .config import JS_EXTENSIONS
from .ingestor import SourceFile
from .models import CodeEdge, CodeNode, EdgeType, Language, NodeType

try:
    import tree_sitter_javascript as ts_javascript
    import tree_sitter_python as ts_python
    import tree_sitter_typescript as ts_typescript
    from tree_sitter import Language as TSLanguage
    from tree_sitter import Node as TSNode
    from tree_sitter import Parser as TSParser

    TREE_SITTER_AVAILABLE = True
except Exception:  # pragma: no cover - fallback tested independently
    TSLanguage = None  # type: ignore[assignment]
    TSNode = object  # type: ignore[assignment]
    TSParser = None  # type: ignore[assignment]
    TREE_SITTER_AVAILABLE = False


_TS_LANGUAGES: dict[str, object] = {}


def _get_ts_parser(ext_or_lang: str) -> TSParser | None:
    if not TREE_SITTER_AVAILABLE:
        return None
    key = ext_or_lang.lower()
    if key not in _TS_LANGUAGES:
        if key in {"python", ".py"}:
            _TS_LANGUAGES[key] = TSLanguage(ts_python.language())
        elif key in {"javascript", ".js", ".jsx"}:
            _TS_LANGUAGES[key] = TSLanguage(ts_javascript.language())
        elif key == ".tsx":
            _TS_LANGUAGES[key] = TSLanguage(ts_typescript.language_tsx())
        elif key in {"typescript", ".ts"}:
            _TS_LANGUAGES[key] = TSLanguage(ts_typescript.language_typescript())
        else:
            return None
    lang = _TS_LANGUAGES[key]
    try:
        return TSParser(lang)
    except TypeError:  # pragma: no cover
        parser = TSParser()
        parser.language = lang
        return parser


@dataclass
class _ImportBinding:
    target_file: str
    target_symbol: str | None  # None means module/namespace import
    line_number: int


@dataclass
class _PendingCall:
    caller_id: str
    callee_name: str
    qualifier: str | None
    line_number: int
    inferred_class: str | None = None


@dataclass
class _ParsedFileData:
    source: SourceFile
    nodes: list[CodeNode] = field(default_factory=list)
    edges: list[CodeEdge] = field(default_factory=list)
    defined_symbols: dict[str, str] = field(default_factory=dict)  # short/class.method -> node_id
    imports: dict[str, _ImportBinding] = field(default_factory=dict)  # local_alias -> binding
    imported_files: list[tuple[str, int]] = field(default_factory=list)  # (target_file_path, line)
    pending_calls: list[_PendingCall] = field(default_factory=list)


def _file_node_id(file_path: str) -> str:
    return f"file::{file_path}"


def _class_node_id(file_path: str, class_name: str) -> str:
    return f"class::{file_path}::{class_name}"


def _func_node_id(file_path: str, qual_name: str) -> str:
    return f"func::{file_path}::{qual_name}"


def _clean_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _slice_lines(lines: list[str], start_line: int, end_line: int) -> str:
    start_idx = max(0, start_line - 1)
    end_idx = min(len(lines), end_line)
    return "\n".join(lines[start_idx:end_idx])


def _extract_leading_comment(lines: list[str], start_line: int) -> str:
    """Collect contiguous JSDoc or // comments immediately preceding start_line (1-based)."""
    idx = start_line - 2
    if idx < 0:
        return ""
    collected: list[str] = []
    in_block = False
    while idx >= 0:
        stripped = lines[idx].strip()
        if not stripped:
            if collected:
                break
            idx -= 1
            continue
        if in_block:
            collected.append(stripped)
            if stripped.startswith("/*"):
                break
            idx -= 1
            continue
        if stripped.endswith("*/"):
            in_block = True
            collected.append(stripped)
            if stripped.startswith("/*"):
                break
            idx -= 1
            continue
        if stripped.startswith("//"):
            collected.append(stripped)
            idx -= 1
            continue
        break
    if not collected:
        return ""
    collected.reverse()
    cleaned = []
    for line in collected:
        line = re.sub(r"^/\*\*?|\*/$", "", line).strip()
        line = re.sub(r"^\*\s?", "", line)
        line = re.sub(r"^//\s?", "", line)
        if line:
            cleaned.append(line)
    return " ".join(cleaned)


def _node_text(node: TSNode, source_bytes: bytes) -> str:
    return source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def _extract_python_signature(source_text: str) -> str:
    lines = source_text.splitlines()
    buf: list[str] = []
    for line in lines[:8]:
        buf.append(line.strip())
        if line.rstrip().endswith(":"):
            break
    sig = " ".join(buf)
    if sig.endswith(":"):
        sig = sig[:-1].strip()
    return _clean_whitespace(sig)


def _extract_python_docstring_from_ts(body_node: TSNode | None, source_bytes: bytes) -> str:
    if body_node is None:
        return ""
    for child in body_node.named_children:
        if child.type == "expression_statement":
            for inner in child.named_children:
                if inner.type == "string":
                    raw = _node_text(inner, source_bytes)
                    try:
                        val = ast.literal_eval(raw)
                        return str(val).strip() if isinstance(val, str) else ""
                    except Exception:
                        return raw.strip("\"' \n")
            break
        if child.type != "comment":
            break
    return ""


def _resolve_python_module(
    current_file: str,
    module_name: str | None,
    level: int,
    all_files: set[str],
) -> str | None:
    """Resolve a Python import module path against repo files."""
    candidates: list[str] = []
    if level > 0:
        cur_dir = posixpath.dirname(current_file)
        for _ in range(level - 1):
            cur_dir = posixpath.dirname(cur_dir)
        mod_rel = module_name.replace(".", "/") if module_name else ""
        joined = posixpath.normpath(posixpath.join(cur_dir, mod_rel)) if mod_rel else cur_dir
        if joined and joined != ".":
            candidates.extend([f"{joined}.py", f"{joined}/__init__.py"])
        else:
            candidates.append("__init__.py")
    elif module_name:
        mod_path = module_name.replace(".", "/")
        candidates.extend([f"{mod_path}.py", f"{mod_path}/__init__.py"])

    for cand in candidates:
        if cand in all_files:
            return cand

    # Fallback: repo root might wrap a sub-package (e.g. backend/app/foo.py vs app.foo)
    if level == 0 and module_name:
        mod_path = module_name.replace(".", "/")
        suffixes = (f"/{mod_path}.py", f"/{mod_path}/__init__.py")
        matches = sorted(f for f in all_files if f.endswith(suffixes))
        if len(matches) == 1:
            return matches[0]
        if matches:
            return matches[0]
    return None


def _resolve_js_module(
    current_file: str,
    specifier: str,
    all_files: set[str],
) -> str | None:
    """Resolve relative or @/ JS/TS import specifiers against repo files."""
    if not specifier:
        return None
    bases: list[str] = []
    if specifier.startswith("."):
        cur_dir = posixpath.dirname(current_file)
        bases.append(posixpath.normpath(posixpath.join(cur_dir, specifier)))
    elif specifier.startswith("@/"):
        sub = specifier[2:]
        bases.extend([posixpath.normpath(f"src/{sub}"), posixpath.normpath(sub)])
    else:
        return None

    for base in bases:
        if base in all_files:
            return base
        for ext in JS_EXTENSIONS:
            if f"{base}{ext}" in all_files:
                return f"{base}{ext}"
        for ext in JS_EXTENSIONS:
            if f"{base}/index{ext}" in all_files:
                return f"{base}/index{ext}"
    return None


# ---------------------------------------------------------------------------
# Python parser (Tree-sitter + stdlib ast fallback)
# ---------------------------------------------------------------------------


def _parse_python_ast_fallback(sf: SourceFile, all_files: set[str]) -> _ParsedFileData:
    data = _ParsedFileData(source=sf)
    lines = sf.text.splitlines()
    file_id = _file_node_id(sf.path)
    total_lines = max(1, len(lines))

    try:
        tree = ast.parse(sf.text, filename=sf.path)
    except SyntaxError:
        data.nodes.append(
            CodeNode(
                id=file_id,
                name=posixpath.basename(sf.path),
                qualified_name=sf.path,
                type="file",
                language="python",
                file_path=sf.path,
                start_line=1,
                end_line=total_lines,
                signature=sf.path,
                docstring="",
                source_code=sf.text,
            )
        )
        return data

    module_doc = ast.get_docstring(tree) or ""
    data.nodes.append(
        CodeNode(
            id=file_id,
            name=posixpath.basename(sf.path),
            qualified_name=sf.path,
            type="file",
            language="python",
            file_path=sf.path,
            start_line=1,
            end_line=total_lines,
            signature=sf.path,
            docstring=module_doc,
            source_code=sf.text,
        )
    )

    def record_import(target_file: str, line_no: int) -> None:
        if target_file != sf.path:
            data.imported_files.append((target_file, line_no))

    def collect_calls(stmt_list: Iterable[ast.AST], caller_id: str, var_types: dict[str, str] | None = None) -> None:
        local_types = dict(var_types or {})
        stack = list(stmt_list)
        while stack:
            node = stack.pop(0)
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                for dec in node.decorator_list:
                    stack.append(dec)
                continue
            if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and isinstance(node.annotation, ast.Name):
                local_types[node.target.id] = node.annotation.id
            elif isinstance(node, ast.Assign) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name):
                for tgt in node.targets:
                    if isinstance(tgt, ast.Name):
                        local_types[tgt.id] = node.value.func.id
            elif isinstance(node, ast.Call):
                line_no = getattr(node, "lineno", 1)
                func = node.func
                if isinstance(func, ast.Name):
                    data.pending_calls.append(_PendingCall(caller_id, func.id, None, line_no))
                elif isinstance(func, ast.Attribute):
                    if isinstance(func.value, ast.Name):
                        q = func.value.id
                        data.pending_calls.append(_PendingCall(caller_id, func.attr, q, line_no, local_types.get(q)))
                    elif isinstance(func.value, ast.Attribute):
                        q = func.value.attr
                        data.pending_calls.append(_PendingCall(caller_id, func.attr, q, line_no, local_types.get(q)))
            stack.extend(ast.iter_child_nodes(node))

    def extract_py_arg_types(fn_node: ast.FunctionDef | ast.AsyncFunctionDef) -> dict[str, str]:
        arg_types: dict[str, str] = {}
        all_args = list(fn_node.args.posonlyargs) + list(fn_node.args.args) + list(fn_node.args.kwonlyargs)
        for arg in all_args:
            if isinstance(arg.annotation, ast.Name):
                arg_types[arg.arg] = arg.annotation.id
        return arg_types

    module_types: dict[str, str] = {}
    for stmt in tree.body:
        if isinstance(stmt, ast.Assign) and isinstance(stmt.value, ast.Call) and isinstance(stmt.value.func, ast.Name):
            for tgt in stmt.targets:
                if isinstance(tgt, ast.Name):
                    module_types[tgt.id] = stmt.value.func.id
        elif isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name) and isinstance(stmt.annotation, ast.Name):
            module_types[stmt.target.id] = stmt.annotation.id

    for stmt in tree.body:
        if isinstance(stmt, ast.Import):
            for alias in stmt.names:
                resolved = _resolve_python_module(sf.path, alias.name, 0, all_files)
                if resolved:
                    local_name = alias.asname or alias.name.split(".")[0]
                    data.imports[local_name] = _ImportBinding(resolved, None, stmt.lineno)
                    record_import(resolved, stmt.lineno)
        elif isinstance(stmt, ast.ImportFrom):
            resolved = _resolve_python_module(sf.path, stmt.module, stmt.level, all_files)
            if resolved:
                record_import(resolved, stmt.lineno)
                for alias in stmt.names:
                    if alias.name == "*":
                        continue
                    local_name = alias.asname or alias.name
                    data.imports[local_name] = _ImportBinding(resolved, alias.name, stmt.lineno)
            elif stmt.level > 0:
                # Handle `from . import tokens` or `from . import auth`
                for alias in stmt.names:
                    if alias.name == "*":
                        continue
                    sub_mod = f"{stmt.module}.{alias.name}" if stmt.module else alias.name
                    sub_resolved = _resolve_python_module(sf.path, sub_mod, stmt.level, all_files)
                    if sub_resolved:
                        local_name = alias.asname or alias.name
                        data.imports[local_name] = _ImportBinding(sub_resolved, None, stmt.lineno)
                        record_import(sub_resolved, stmt.lineno)
        elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            start = stmt.lineno
            end = stmt.end_lineno or start
            src = _slice_lines(lines, start, end)
            func_id = _func_node_id(sf.path, stmt.name)
            data.nodes.append(
                CodeNode(
                    id=func_id,
                    name=stmt.name,
                    qualified_name=f"{sf.path}::{stmt.name}",
                    type="function",
                    language="python",
                    file_path=sf.path,
                    start_line=start,
                    end_line=end,
                    signature=_extract_python_signature(src),
                    docstring=ast.get_docstring(stmt) or "",
                    source_code=src,
                )
            )
            data.defined_symbols[stmt.name] = func_id
            data.edges.append(
                CodeEdge(id=f"DEFINES::{file_id}::{func_id}", source=file_id, target=func_id, type="DEFINES", line_number=start)
            )
            collect_calls(stmt.body, func_id, {**module_types, **extract_py_arg_types(stmt)})
            collect_calls(stmt.decorator_list, file_id, module_types)
        elif isinstance(stmt, ast.ClassDef):
            c_start = stmt.lineno
            c_end = stmt.end_lineno or c_start
            c_src = _slice_lines(lines, c_start, c_end)
            class_id = _class_node_id(sf.path, stmt.name)
            c_sig = _extract_python_signature(c_src)
            data.nodes.append(
                CodeNode(
                    id=class_id,
                    name=stmt.name,
                    qualified_name=f"{sf.path}::{stmt.name}",
                    type="class",
                    language="python",
                    file_path=sf.path,
                    start_line=c_start,
                    end_line=c_end,
                    signature=c_sig,
                    docstring=ast.get_docstring(stmt) or "",
                    source_code=c_src,
                )
            )
            data.defined_symbols[stmt.name] = class_id
            data.edges.append(
                CodeEdge(id=f"DEFINES::{file_id}::{class_id}", source=file_id, target=class_id, type="DEFINES", line_number=c_start)
            )
            collect_calls(stmt.bases + stmt.decorator_list, file_id)
            for member in stmt.body:
                if isinstance(member, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    m_start = member.lineno
                    m_end = member.end_lineno or m_start
                    m_src = _slice_lines(lines, m_start, m_end)
                    qual = f"{stmt.name}.{member.name}"
                    m_id = _func_node_id(sf.path, qual)
                    data.nodes.append(
                        CodeNode(
                            id=m_id,
                            name=member.name,
                            qualified_name=f"{sf.path}::{qual}",
                            type="function",
                            language="python",
                            file_path=sf.path,
                            start_line=m_start,
                            end_line=m_end,
                            signature=_extract_python_signature(m_src),
                            docstring=ast.get_docstring(member) or "",
                            source_code=m_src,
                        )
                    )
                    data.defined_symbols[qual] = m_id
                    data.edges.append(
                        CodeEdge(id=f"DEFINES::{class_id}::{m_id}", source=class_id, target=m_id, type="DEFINES", line_number=m_start)
                    )
                    collect_calls(member.body, m_id, {**module_types, **extract_py_arg_types(member)})
                    collect_calls(member.decorator_list, file_id, module_types)
        else:
            collect_calls([stmt], file_id, module_types)

    return data


def _parse_python_tree_sitter(sf: SourceFile, all_files: set[str]) -> _ParsedFileData:
    parser = _get_ts_parser("python")
    if parser is None:
        return _parse_python_ast_fallback(sf, all_files)

    source_bytes = sf.text.encode("utf-8", errors="replace")
    tree = parser.parse(source_bytes)
    root = tree.root_node
    if root.has_error:
        # Let ast fallback inspect syntax-valid constructs or gracefully emit file node
        return _parse_python_ast_fallback(sf, all_files)

    data = _ParsedFileData(source=sf)
    lines = sf.text.splitlines()
    file_id = _file_node_id(sf.path)
    total_lines = max(1, len(lines))

    module_doc = _extract_python_docstring_from_ts(root, source_bytes)
    data.nodes.append(
        CodeNode(
            id=file_id,
            name=posixpath.basename(sf.path),
            qualified_name=sf.path,
            type="file",
            language="python",
            file_path=sf.path,
            start_line=1,
            end_line=total_lines,
            signature=sf.path,
            docstring=module_doc,
            source_code=sf.text,
        )
    )

    def handle_import_stmt(node: TSNode) -> None:
        line_no = node.start_point[0] + 1
        for child in node.named_children:
            if child.type == "dotted_name":
                mod_name = _node_text(child, source_bytes)
                resolved = _resolve_python_module(sf.path, mod_name, 0, all_files)
                if resolved:
                    local_name = mod_name.split(".")[0]
                    data.imports[local_name] = _ImportBinding(resolved, None, line_no)
                    if resolved != sf.path:
                        data.imported_files.append((resolved, line_no))
            elif child.type == "aliased_import":
                name_node = child.child_by_field_name("name")
                alias_node = child.child_by_field_name("alias")
                if name_node:
                    mod_name = _node_text(name_node, source_bytes)
                    resolved = _resolve_python_module(sf.path, mod_name, 0, all_files)
                    if resolved:
                        local_name = _node_text(alias_node, source_bytes) if alias_node else mod_name.split(".")[0]
                        data.imports[local_name] = _ImportBinding(resolved, None, line_no)
                        if resolved != sf.path:
                            data.imported_files.append((resolved, line_no))

    def handle_import_from_stmt(node: TSNode) -> None:
        line_no = node.start_point[0] + 1
        mod_node = node.child_by_field_name("module_name")
        level = 0
        mod_name: str | None = None
        if mod_node is not None:
            raw_mod = _node_text(mod_node, source_bytes)
            stripped = raw_mod.lstrip(".")
            level = len(raw_mod) - len(stripped)
            mod_name = stripped or None

        resolved = _resolve_python_module(sf.path, mod_name, level, all_files)
        if resolved and resolved != sf.path:
            data.imported_files.append((resolved, line_no))

        for child in node.named_children:
            if child == mod_node or child.type == "relative_import":
                if child.type == "relative_import" and mod_node is None:
                    raw_rel = _node_text(child, source_bytes)
                    stripped = raw_rel.lstrip(".")
                    level = len(raw_rel) - len(stripped)
                    mod_name = stripped or None
                    resolved = _resolve_python_module(sf.path, mod_name, level, all_files)
                    if resolved and resolved != sf.path:
                        data.imported_files.append((resolved, line_no))
                continue
            if child.type in {"dotted_name", "identifier"}:
                sym = _node_text(child, source_bytes)
                if resolved:
                    data.imports[sym] = _ImportBinding(resolved, sym, line_no)
                elif level > 0:
                    sub_mod = f"{mod_name}.{sym}" if mod_name else sym
                    sub_res = _resolve_python_module(sf.path, sub_mod, level, all_files)
                    if sub_res:
                        data.imports[sym] = _ImportBinding(sub_res, None, line_no)
                        if sub_res != sf.path:
                            data.imported_files.append((sub_res, line_no))
            elif child.type == "aliased_import":
                name_node = child.child_by_field_name("name")
                alias_node = child.child_by_field_name("alias")
                if name_node:
                    sym = _node_text(name_node, source_bytes)
                    local_name = _node_text(alias_node, source_bytes) if alias_node else sym
                    if resolved:
                        data.imports[local_name] = _ImportBinding(resolved, sym, line_no)
                    elif level > 0:
                        sub_mod = f"{mod_name}.{sym}" if mod_name else sym
                        sub_res = _resolve_python_module(sf.path, sub_mod, level, all_files)
                        if sub_res:
                            data.imports[local_name] = _ImportBinding(sub_res, None, line_no)
                            if sub_res != sf.path:
                                data.imported_files.append((sub_res, line_no))

    module_types: dict[str, str] = {}

    def _record_ts_type_hint(node: TSNode, target_map: dict[str, str]) -> None:
        if node.type == "typed_parameter" or node.type == "typed_default_parameter":
            id_n = next((c for c in node.named_children if c.type == "identifier"), None)
            type_n = node.child_by_field_name("type")
            if id_n is not None and type_n is not None:
                t_txt = _node_text(type_n, source_bytes).strip()
                if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", t_txt):
                    target_map[_node_text(id_n, source_bytes)] = t_txt
        elif node.type == "assignment":
            left = node.child_by_field_name("left")
            right = node.child_by_field_name("right")
            type_n = node.child_by_field_name("type")
            if left is not None and left.type == "identifier":
                lname = _node_text(left, source_bytes)
                if type_n is not None:
                    t_txt = _node_text(type_n, source_bytes).strip()
                    if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", t_txt):
                        target_map[lname] = t_txt
                elif right is not None and right.type == "call":
                    fn_n = right.child_by_field_name("function")
                    if fn_n is not None and fn_n.type == "identifier":
                        target_map[lname] = _node_text(fn_n, source_bytes)

    def collect_calls_ts(node: TSNode, caller_id: str, var_types: dict[str, str] | None = None) -> None:
        local_types = dict(var_types or {})
        stack = list(node.named_children)
        while stack:
            cur = stack.pop(0)
            _record_ts_type_hint(cur, local_types)
            if cur.type == "call":
                fn_node = cur.child_by_field_name("function")
                line_no = cur.start_point[0] + 1
                if fn_node is not None:
                    if fn_node.type == "identifier":
                        data.pending_calls.append(_PendingCall(caller_id, _node_text(fn_node, source_bytes), None, line_no))
                    elif fn_node.type == "attribute":
                        obj_node = fn_node.child_by_field_name("object")
                        attr_node = fn_node.child_by_field_name("property" if False else "attribute")
                        if obj_node is not None and attr_node is not None:
                            q: str | None = None
                            if obj_node.type == "identifier":
                                q = _node_text(obj_node, source_bytes)
                            elif obj_node.type == "attribute":
                                sub_attr = obj_node.child_by_field_name("attribute")
                                if sub_attr is not None:
                                    q = _node_text(sub_attr, source_bytes)
                            if q is not None:
                                data.pending_calls.append(
                                    _PendingCall(
                                        caller_id,
                                        _node_text(attr_node, source_bytes),
                                        q,
                                        line_no,
                                        local_types.get(q),
                                    )
                                )
            stack.extend(cur.named_children)

    def extract_function(fn_node: TSNode, parent_id: str, class_name: str | None = None) -> None:
        name_node = fn_node.child_by_field_name("name")
        if name_node is None:
            return
        fn_name = _node_text(name_node, source_bytes)
        qual = f"{class_name}.{fn_name}" if class_name else fn_name
        start = fn_node.start_point[0] + 1
        end = fn_node.end_point[0] + 1
        src = _slice_lines(lines, start, end)
        body_node = fn_node.child_by_field_name("body")
        doc = _extract_python_docstring_from_ts(body_node, source_bytes)
        func_id = _func_node_id(sf.path, qual)
        data.nodes.append(
            CodeNode(
                id=func_id,
                name=fn_name,
                qualified_name=f"{sf.path}::{qual}",
                type="function",
                language="python",
                file_path=sf.path,
                start_line=start,
                end_line=end,
                signature=_extract_python_signature(src),
                docstring=doc,
                source_code=src,
            )
        )
        data.defined_symbols[qual] = func_id
        data.edges.append(
            CodeEdge(id=f"DEFINES::{parent_id}::{func_id}", source=parent_id, target=func_id, type="DEFINES", line_number=start)
        )
        fn_types = dict(module_types)
        params_node = fn_node.child_by_field_name("parameters")
        if params_node is not None:
            for p in params_node.named_children:
                _record_ts_type_hint(p, fn_types)
        if body_node is not None:
            collect_calls_ts(body_node, func_id, fn_types)

    def process_top_node(node: TSNode) -> None:
        ntype = node.type
        if ntype == "decorated_definition":
            for child in node.named_children:
                if child.type == "decorator":
                    collect_calls_ts(child, file_id)
                else:
                    process_top_node(child)
            return
        if ntype == "import_statement":
            handle_import_stmt(node)
            return
        if ntype == "import_from_statement":
            handle_import_from_stmt(node)
            return
        if ntype == "function_definition":
            extract_function(node, file_id)
            return
        if ntype == "class_definition":
            name_node = node.child_by_field_name("name")
            if name_node is None:
                return
            c_name = _node_text(name_node, source_bytes)
            c_start = node.start_point[0] + 1
            c_end = node.end_point[0] + 1
            c_src = _slice_lines(lines, c_start, c_end)
            body_node = node.child_by_field_name("body")
            c_doc = _extract_python_docstring_from_ts(body_node, source_bytes)
            class_id = _class_node_id(sf.path, c_name)
            data.nodes.append(
                CodeNode(
                    id=class_id,
                    name=c_name,
                    qualified_name=f"{sf.path}::{c_name}",
                    type="class",
                    language="python",
                    file_path=sf.path,
                    start_line=c_start,
                    end_line=c_end,
                    signature=_extract_python_signature(c_src),
                    docstring=c_doc,
                    source_code=c_src,
                )
            )
            data.defined_symbols[c_name] = class_id
            data.edges.append(
                CodeEdge(id=f"DEFINES::{file_id}::{class_id}", source=file_id, target=class_id, type="DEFINES", line_number=c_start)
            )
            if body_node is not None:
                for member in body_node.named_children:
                    if member.type == "decorated_definition":
                        for dec_child in member.named_children:
                            if dec_child.type == "function_definition":
                                extract_function(dec_child, class_id, c_name)
                            elif dec_child.type == "decorator":
                                collect_calls_ts(dec_child, file_id)
                    elif member.type == "function_definition":
                        extract_function(member, class_id, c_name)
            return
        collect_calls_ts(node, file_id)

    for top in root.named_children:
        if top.type == "expression_statement":
            for child in top.named_children:
                _record_ts_type_hint(child, module_types)
        process_top_node(top)

    return data


# ---------------------------------------------------------------------------
# JS / TS / JSX / TSX parser (Tree-sitter)
# ---------------------------------------------------------------------------


def _extract_js_signature(source_text: str) -> str:
    first_lines = " ".join(line.strip() for line in source_text.splitlines()[:6])
    for sep in ("{", "=>"):
        if sep in first_lines:
            head = first_lines.split(sep, 1)[0].strip()
            if sep == "=>":
                head = f"{head} =>"
            return _clean_whitespace(head)
    return _clean_whitespace(first_lines[:120])


def _parse_js_ts(sf: SourceFile, all_files: set[str]) -> _ParsedFileData:
    ext = posixpath.splitext(sf.path)[1].lower()
    parser = _get_ts_parser(ext)
    data = _ParsedFileData(source=sf)
    lines = sf.text.splitlines()
    file_id = _file_node_id(sf.path)
    total_lines = max(1, len(lines))

    data.nodes.append(
        CodeNode(
            id=file_id,
            name=posixpath.basename(sf.path),
            qualified_name=sf.path,
            type="file",
            language=sf.language,
            file_path=sf.path,
            start_line=1,
            end_line=total_lines,
            signature=sf.path,
            docstring=_extract_leading_comment(lines, 1),
            source_code=sf.text,
        )
    )

    if parser is None:
        return data

    source_bytes = sf.text.encode("utf-8", errors="replace")
    tree = parser.parse(source_bytes)
    root = tree.root_node

    def unquote(text: str) -> str:
        return text.strip("\"'`")

    def handle_import_decl(node: TSNode) -> None:
        line_no = node.start_point[0] + 1
        src_node = node.child_by_field_name("source")
        if src_node is None:
            return
        spec = unquote(_node_text(src_node, source_bytes))
        resolved = _resolve_js_module(sf.path, spec, all_files)
        if not resolved:
            return
        if resolved != sf.path:
            data.imported_files.append((resolved, line_no))

        # Walk import_clause
        stack = list(node.named_children)
        while stack:
            cur = stack.pop(0)
            if cur == src_node:
                continue
            if cur.type == "import_specifier":
                name_n = cur.child_by_field_name("name")
                alias_n = cur.child_by_field_name("alias")
                if name_n is not None:
                    orig = _node_text(name_n, source_bytes)
                    local = _node_text(alias_n, source_bytes) if alias_n else orig
                    data.imports[local] = _ImportBinding(resolved, orig, line_no)
            elif cur.type == "namespace_import":
                for c in cur.named_children:
                    if c.type == "identifier":
                        data.imports[_node_text(c, source_bytes)] = _ImportBinding(resolved, None, line_no)
            elif cur.type == "identifier" and cur.parent and cur.parent.type == "import_clause":
                data.imports[_node_text(cur, source_bytes)] = _ImportBinding(resolved, None, line_no)
            else:
                stack.extend(cur.named_children)

    def handle_require_in_var(decl: TSNode) -> None:
        line_no = decl.start_point[0] + 1
        name_node = decl.child_by_field_name("name")
        value_node = decl.child_by_field_name("value")
        if name_node is None or value_node is None or value_node.type != "call_expression":
            return
        fn_node = value_node.child_by_field_name("function")
        args_node = value_node.child_by_field_name("arguments")
        if fn_node is None or args_node is None or _node_text(fn_node, source_bytes) != "require":
            return
        first_arg = next((c for c in args_node.named_children if c.type == "string"), None)
        if first_arg is None:
            return
        resolved = _resolve_js_module(sf.path, unquote(_node_text(first_arg, source_bytes)), all_files)
        if not resolved:
            return
        if resolved != sf.path:
            data.imported_files.append((resolved, line_no))
        if name_node.type == "identifier":
            data.imports[_node_text(name_node, source_bytes)] = _ImportBinding(resolved, None, line_no)
        elif name_node.type == "object_pattern":
            for prop in name_node.named_children:
                if prop.type == "shorthand_property_identifier_pattern":
                    sym = _node_text(prop, source_bytes)
                    data.imports[sym] = _ImportBinding(resolved, sym, line_no)
                elif prop.type == "pair_pattern":
                    key_n = prop.child_by_field_name("key")
                    val_n = prop.child_by_field_name("value")
                    if key_n and val_n:
                        data.imports[_node_text(val_n, source_bytes)] = _ImportBinding(
                            resolved, _node_text(key_n, source_bytes), line_no
                        )

    def collect_js_calls(node: TSNode, caller_id: str) -> None:
        stack = list(node.named_children)
        while stack:
            cur = stack.pop(0)
            if cur.type == "call_expression":
                fn_node = cur.child_by_field_name("function")
                line_no = cur.start_point[0] + 1
                if fn_node is not None:
                    if fn_node.type == "identifier":
                        data.pending_calls.append(_PendingCall(caller_id, _node_text(fn_node, source_bytes), None, line_no))
                    elif fn_node.type == "member_expression":
                        obj_node = fn_node.child_by_field_name("object")
                        prop_node = fn_node.child_by_field_name("property")
                        if obj_node is not None and prop_node is not None:
                            qualifier = (
                                "this"
                                if obj_node.type == "this"
                                else _node_text(obj_node, source_bytes)
                                if obj_node.type == "identifier"
                                else None
                            )
                            if qualifier is not None:
                                data.pending_calls.append(
                                    _PendingCall(caller_id, _node_text(prop_node, source_bytes), qualifier, line_no)
                                )
            elif cur.type in {"jsx_opening_element", "jsx_self_closing_element"}:
                tag_node = cur.child_by_field_name("name")
                if tag_node is not None and tag_node.type == "identifier":
                    tag_name = _node_text(tag_node, source_bytes)
                    if tag_name[:1].isupper():
                        data.pending_calls.append(_PendingCall(caller_id, tag_name, None, cur.start_point[0] + 1))
            stack.extend(cur.named_children)

    def add_function_node(
        fn_name: str,
        node_for_span: TSNode,
        body_node: TSNode | None,
        parent_id: str,
        class_name: str | None = None,
    ) -> None:
        qual = f"{class_name}.{fn_name}" if class_name else fn_name
        start = node_for_span.start_point[0] + 1
        end = node_for_span.end_point[0] + 1
        src = _slice_lines(lines, start, end)
        func_id = _func_node_id(sf.path, qual)
        data.nodes.append(
            CodeNode(
                id=func_id,
                name=fn_name,
                qualified_name=f"{sf.path}::{qual}",
                type="function",
                language=sf.language,
                file_path=sf.path,
                start_line=start,
                end_line=end,
                signature=_extract_js_signature(src),
                docstring=_extract_leading_comment(lines, start),
                source_code=src,
            )
        )
        data.defined_symbols[qual] = func_id
        data.edges.append(
            CodeEdge(id=f"DEFINES::{parent_id}::{func_id}", source=parent_id, target=func_id, type="DEFINES", line_number=start)
        )
        if body_node is not None:
            collect_js_calls(body_node, func_id)

    def handle_class(cls_node: TSNode, span_node: TSNode) -> None:
        name_node = cls_node.child_by_field_name("name")
        if name_node is None:
            return
        c_name = _node_text(name_node, source_bytes)
        c_start = span_node.start_point[0] + 1
        c_end = span_node.end_point[0] + 1
        c_src = _slice_lines(lines, c_start, c_end)
        class_id = _class_node_id(sf.path, c_name)
        data.nodes.append(
            CodeNode(
                id=class_id,
                name=c_name,
                qualified_name=f"{sf.path}::{c_name}",
                type="class",
                language=sf.language,
                file_path=sf.path,
                start_line=c_start,
                end_line=c_end,
                signature=_extract_js_signature(c_src),
                docstring=_extract_leading_comment(lines, c_start),
                source_code=c_src,
            )
        )
        data.defined_symbols[c_name] = class_id
        data.edges.append(
            CodeEdge(id=f"DEFINES::{file_id}::{class_id}", source=file_id, target=class_id, type="DEFINES", line_number=c_start)
        )
        body_node = cls_node.child_by_field_name("body")
        if body_node is None:
            return
        for member in body_node.named_children:
            if member.type == "method_definition":
                m_name_node = member.child_by_field_name("name")
                if m_name_node is not None:
                    add_function_node(
                        _node_text(m_name_node, source_bytes),
                        member,
                        member.child_by_field_name("body"),
                        class_id,
                        c_name,
                    )
            elif member.type in {"public_field_definition", "field_definition"}:
                m_name_node = member.child_by_field_name("name")
                val_node = member.child_by_field_name("value")
                if m_name_node is not None and val_node is not None and val_node.type in {"arrow_function", "function_expression"}:
                    add_function_node(
                        _node_text(m_name_node, source_bytes),
                        member,
                        val_node.child_by_field_name("body"),
                        class_id,
                        c_name,
                    )

    def handle_var_statement(var_node: TSNode, span_node: TSNode) -> None:
        for child in var_node.named_children:
            if child.type != "variable_declarator":
                continue
            handle_require_in_var(child)
            name_node = child.child_by_field_name("name")
            val_node = child.child_by_field_name("value")
            if name_node is not None and name_node.type == "identifier" and val_node is not None:
                if val_node.type in {"arrow_function", "function_expression", "function"}:
                    add_function_node(
                        _node_text(name_node, source_bytes),
                        span_node,
                        val_node.child_by_field_name("body"),
                        file_id,
                    )
                    continue
            collect_js_calls(child, file_id)

    def process_top_js(node: TSNode, span_node: TSNode | None = None) -> None:
        span = span_node or node
        ntype = node.type
        if ntype == "import_statement":
            handle_import_decl(node)
            return
        if ntype == "export_statement":
            src_node = node.child_by_field_name("source")
            if src_node is not None:
                resolved = _resolve_js_module(sf.path, unquote(_node_text(src_node, source_bytes)), all_files)
                if resolved and resolved != sf.path:
                    data.imported_files.append((resolved, node.start_point[0] + 1))
            for child in node.named_children:
                if child != src_node:
                    process_top_js(child, span_node=node)
            return
        if ntype in {"function_declaration", "generator_function_declaration"}:
            name_node = node.child_by_field_name("name")
            if name_node is not None:
                add_function_node(
                    _node_text(name_node, source_bytes),
                    span,
                    node.child_by_field_name("body"),
                    file_id,
                )
            return
        if ntype == "class_declaration":
            handle_class(node, span)
            return
        if ntype in {"lexical_declaration", "variable_declaration"}:
            handle_var_statement(node, span)
            return
        collect_js_calls(node, file_id)

    for top in root.named_children:
        process_top_js(top)

    return data


def _resolve_call_target(
    call: _PendingCall,
    file_data: _ParsedFileData,
    by_file: dict[str, _ParsedFileData],
) -> str | None:
    caller_id = call.caller_id
    # Extract owning class if caller is ClassName.method
    caller_class: str | None = None
    if caller_id.startswith("func::"):
        parts = caller_id.split("::", 2)
        if len(parts) == 3 and "." in parts[2]:
            caller_class = parts[2].split(".", 1)[0]

    if call.qualifier is None:
        # 1. Same-file symbol
        if call.callee_name in file_data.defined_symbols:
            return file_data.defined_symbols[call.callee_name]
        # 2. Explicitly imported symbol alias (no blind cross-file fallback)
        binding = file_data.imports.get(call.callee_name)
        if binding is not None:
            target_file_data = by_file.get(binding.target_file)
            if target_file_data is not None:
                lookup_name = binding.target_symbol or call.callee_name
                if lookup_name in target_file_data.defined_symbols:
                    return target_file_data.defined_symbols[lookup_name]
        return None

    # Qualified call: obj.method(...)
    if call.qualifier in {"self", "this"} and caller_class:
        qual_key = f"{caller_class}.{call.callee_name}"
        if qual_key in file_data.defined_symbols:
            return file_data.defined_symbols[qual_key]
        return None

    binding = file_data.imports.get(call.qualifier)
    if binding is not None:
        target_file_data = by_file.get(binding.target_file)
        if target_file_data is not None:
            if call.callee_name in target_file_data.defined_symbols:
                return target_file_data.defined_symbols[call.callee_name]
            if binding.target_symbol:
                cls_method = f"{binding.target_symbol}.{call.callee_name}"
                if cls_method in target_file_data.defined_symbols:
                    return target_file_data.defined_symbols[cls_method]

    # Local class static/method call: ClassName.method()
    local_cls_method = f"{call.qualifier}.{call.callee_name}"
    if local_cls_method in file_data.defined_symbols:
        return file_data.defined_symbols[local_cls_method]

    # Type-inferred instance call: `engine = GraphEngine(...)` or `graph_engine: GraphEngine`
    if call.inferred_class:
        inferred_local = f"{call.inferred_class}.{call.callee_name}"
        if inferred_local in file_data.defined_symbols:
            return file_data.defined_symbols[inferred_local]
        cls_binding = file_data.imports.get(call.inferred_class)
        if cls_binding is not None:
            target_file_data = by_file.get(cls_binding.target_file)
            if target_file_data is not None:
                sym = cls_binding.target_symbol or call.inferred_class
                inferred_remote = f"{sym}.{call.callee_name}"
                if inferred_remote in target_file_data.defined_symbols:
                    return target_file_data.defined_symbols[inferred_remote]

    return None


def parse_repository(sources: list[SourceFile]) -> tuple[list[CodeNode], list[CodeEdge]]:
    """Parse all repository source files into CodeNode and CodeEdge collections."""
    all_files = {sf.path for sf in sources}
    parsed_files: list[_ParsedFileData] = []
    for sf in sources:
        if sf.language == "python":
            parsed_files.append(_parse_python_tree_sitter(sf, all_files))
        else:
            parsed_files.append(_parse_js_ts(sf, all_files))

    by_file = {pf.source.path: pf for pf in parsed_files}

    nodes: list[CodeNode] = []
    seen_edges: dict[tuple[str, str, EdgeType], CodeEdge] = {}

    def add_edge(source: str, target: str, edge_type: EdgeType, line_number: int | None) -> None:
        if source == target:
            return
        key = (source, target, edge_type)
        if key not in seen_edges:
            seen_edges[key] = CodeEdge(
                id=f"{edge_type}::{source}::{target}",
                source=source,
                target=target,
                type=edge_type,
                line_number=line_number,
            )

    for pf in parsed_files:
        nodes.extend(pf.nodes)
        for edge in pf.edges:
            add_edge(edge.source, edge.target, edge.type, edge.line_number)

        src_file_id = _file_node_id(pf.source.path)
        for imported_path, line_no in pf.imported_files:
            add_edge(src_file_id, _file_node_id(imported_path), "IMPORTS", line_no)

    for pf in parsed_files:
        for call in pf.pending_calls:
            target_id = _resolve_call_target(call, pf, by_file)
            if target_id is not None:
                add_edge(call.caller_id, target_id, "CALLS", call.line_number)

    return nodes, list(seen_edges.values())
