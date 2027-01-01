import os
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")
REPO_ROOT = Path(os.getenv("REPOMAP_ROOT") or PROJECT_ROOT).resolve()

LANGUAGES = {".py": "python", ".js": "javascript", ".jsx": "javascript",
             ".ts": "typescript", ".tsx": "typescript"}
JS_EXTENSIONS = (".ts", ".tsx", ".js", ".jsx")
IGNORED_DIRS = frozenset({
    ".git", "node_modules", ".next", "venv", ".venv", "env", "__pycache__",
    ".pytest_cache", ".mypy_cache", "dist", "build", "out", "coverage", ".idea", ".vscode",
})
MAX_FILE_BYTES = 500_000
EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
