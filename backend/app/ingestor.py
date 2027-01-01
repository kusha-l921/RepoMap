import base64
import io
import os
import re
import shutil
import stat
import subprocess
import tempfile
import tokenize
from dataclasses import dataclass
from pathlib import Path

from .config import IGNORED_DIRS, LANGUAGES, MAX_FILE_BYTES, REPO_ROOT
from .models import Language

GITHUB = re.compile(r"https://github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?/?", re.ASCII)

_LANG_EXCLUDED_DIRS = frozenset({"vendor", "third_party"})
_LANG_CONFIG_BASENAMES = frozenset({
    ".eslintrc.js",
    ".eslintrc.cjs",
    ".eslintrc.mjs",
})
_LANG_CONFIG_PREFIXES = (
    "postcss.config.",
    "tailwind.config.",
    "vite.config.",
    "next.config.",
    "jest.config.",
    "webpack.config.",
)
_LANG_CONFIG_SUFFIXES = (
    ".config.js",
    ".config.mjs",
    ".config.cjs",
    ".config.ts",
)


@dataclass(frozen=True)
class SourceFile:
    path: str
    language: Language
    text: str


def is_excluded_from_language_stats(rel_path: str) -> bool:
    posix = rel_path.replace("\\", "/").lower()
    parts = posix.split("/")
    if any(part in _LANG_EXCLUDED_DIRS for part in parts[:-1]):
        return True
    filename = parts[-1]
    if filename in _LANG_CONFIG_BASENAMES:
        return True
    if filename.startswith(_LANG_CONFIG_PREFIXES):
        return True
    if filename.endswith(_LANG_CONFIG_SUFFIXES):
        return True
    return False


def compute_language_percentages(sources: list[SourceFile]) -> dict[str, float]:
    """Compute UTF-8 byte-weighted language share percentages excluding config/vendor files."""
    language_bytes: dict[str, int] = {}
    for sf in sources:
        if is_excluded_from_language_stats(sf.path):
            continue
        byte_len = len(sf.text.encode("utf-8"))
        if byte_len > 0:
            language_bytes[sf.language] = language_bytes.get(sf.language, 0) + byte_len

    # Fallback if a repo consists solely of config/vendor files
    if not language_bytes:
        for sf in sources:
            byte_len = len(sf.text.encode("utf-8"))
            if byte_len > 0:
                language_bytes[sf.language] = language_bytes.get(sf.language, 0) + byte_len

    total_bytes = sum(language_bytes.values())
    if total_bytes <= 0:
        return {}

    sorted_items = sorted(language_bytes.items(), key=lambda item: (-item[1], item[0]))
    return {
        lang: round((lang_bytes / total_bytes) * 100.0, 1)
        for lang, lang_bytes in sorted_items
    }


def _is_symlink_or_junction(path: Path) -> bool:
    """Return True if *path* is a symlink or (on Windows) an NTFS junction."""
    if path.is_symlink():
        return True
    is_junction = getattr(path, "is_junction", None)
    return bool(is_junction and is_junction())


def scan(root: Path) -> list[SourceFile]:
    sources: list[SourceFile] = []
    for directory, dirs, files in os.walk(root, followlinks=False):
        base = Path(directory)
        dirs[:] = sorted(name for name in dirs if name not in IGNORED_DIRS
                         and not _is_symlink_or_junction(base / name))
        for name in sorted(files):
            path = base / name
            language = LANGUAGES.get(path.suffix.lower())
            if not language or name.endswith((".min.js", ".bundle.js")) or path.is_symlink():
                continue
            try:
                if path.stat().st_size > MAX_FILE_BYTES:
                    continue
                with path.open("rb") as handle:
                    raw = handle.read(MAX_FILE_BYTES + 1)
                if len(raw) > MAX_FILE_BYTES or b"\x00" in raw:
                    continue
                encoding = tokenize.detect_encoding(io.BytesIO(raw).readline)[0] if language == "python" else "utf-8-sig"
                source = raw.decode(encoding)
            except (OSError, UnicodeError, SyntaxError):
                continue
            sources.append(SourceFile(path.relative_to(root).as_posix(), language, source))
    return sources


def _handle_remove_readonly(func, path: str, _exc_info) -> None:
    """Clear read-only attributes on Windows (e.g. .git pack files) before retrying removal."""
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


def _rmtree_safe(target: str) -> None:
    if not os.path.exists(target):
        return
    try:
        shutil.rmtree(target, onexc=_handle_remove_readonly)
    except TypeError:
        shutil.rmtree(target, onerror=_handle_remove_readonly)


def _sanitize_git_error(text: str, *secrets: str) -> str:
    cleaned = text
    for secret in secrets:
        if secret:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    return cleaned


def acquire(source: str, github_token: str | None = None) -> tuple[str, list[SourceFile]]:
    source = source.strip()
    if not source:
        raise ValueError("Enter a GitHub repository URL or local directory.")
    match = GITHUB.fullmatch(source)
    if match and all(part not in {".", ".."} for part in match.groups()):
        owner, name = match.groups()
        url = f"https://github.com/{owner}/{name}.git"
        clone = tempfile.mkdtemp(prefix="repomap-")
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
        clean_token = (github_token or "").strip()
        basic_auth = (
            base64.b64encode(f"x-access-token:{clean_token}".encode("utf-8")).decode("ascii")
            if clean_token
            else ""
        )
        cmd = [
            "git",
            "-c", "credential.helper=",
            "-c", "core.askPass=",
        ]
        if basic_auth:
            cmd.extend(["-c", f"http.https://github.com/.extraheader=AUTHORIZATION: basic {basic_auth}"])
        cmd.extend([
            "clone",
            "--depth", "1",
            "--single-branch",
            "--no-tags",
            url,
            clone,
        ])
        print(f"[ingestor] Cloning {url}...", flush=True)
        try:
            try:
                subprocess.run(
                    cmd,
                    check=True, timeout=90, capture_output=True, text=True, env=env,
                )
            except subprocess.TimeoutExpired as exc:
                raise ValueError(f"GitHub clone timed out after 90s for {owner}/{name}.") from exc
            except subprocess.CalledProcessError as exc:
                stderr = _sanitize_git_error((exc.stderr or "").strip(), clean_token, basic_auth)
                detail = stderr.splitlines()[-1] if stderr else _sanitize_git_error(str(exc), clean_token, basic_auth)
                raise ValueError(f"GitHub clone failed: {detail}") from exc
            except OSError as exc:
                raise ValueError(f"Git executable failed: {type(exc).__name__}") from exc
            return name, scan(Path(clone))
        finally:
            _rmtree_safe(clone)
    if "://" in source:
        raise ValueError("Use a GitHub HTTPS repository URL or a local directory.")
    root = (REPO_ROOT / source).resolve()
    if not root.is_dir():
        raise ValueError("Local repository directory does not exist.")
    return root.name or str(root), scan(root)
