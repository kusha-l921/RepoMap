from __future__ import annotations

import httpx

from .models import (
    GitHubRepoItem,
    GitHubReposResponse,
    GitHubUser,
)


def fetch_github_repos(token: str) -> GitHubReposResponse:
    """Statelessly validate a user-supplied GitHub token and list accessible repositories."""
    clean_token = token.strip()
    if not clean_token:
        raise ValueError("Missing GitHub token.")

    headers = {
        "Authorization": f"Bearer {clean_token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "RepoMap-Explorer",
    }

    try:
        with httpx.Client(timeout=20.0) as client:
            user_resp = client.get("https://api.github.com/user", headers=headers)
            if user_resp.status_code in (401, 403):
                raise ValueError(
                    "Invalid or expired GitHub token. Make sure the 'repo' scope is checked."
                )
            user_resp.raise_for_status()
            user_data = user_resp.json()

            repos_resp = client.get(
                "https://api.github.com/user/repos",
                headers=headers,
                params={
                    "per_page": 100,
                    "sort": "updated",
                    "affiliation": "owner,collaborator,organization_member",
                },
            )
            if repos_resp.status_code in (401, 403):
                raise ValueError(
                    "Invalid or expired GitHub token. Make sure the 'repo' scope is checked."
                )
            repos_resp.raise_for_status()
            repos_data = repos_resp.json()
    except httpx.HTTPError as exc:
        raise ValueError(f"Failed to contact GitHub API: {type(exc).__name__}") from exc

    user = GitHubUser(
        login=str(user_data.get("login") or ""),
        avatar_url=str(user_data.get("avatar_url") or ""),
        name=user_data.get("name"),
    )

    repos: list[GitHubRepoItem] = []
    for item in repos_data:
        if not isinstance(item, dict):
            continue
        repos.append(
            GitHubRepoItem(
                id=int(item.get("id") or 0),
                full_name=str(item.get("full_name") or ""),
                private=bool(item.get("private", False)),
                language=item.get("language"),
                updated_at=str(item.get("updated_at") or ""),
                clone_url=str(item.get("clone_url") or ""),
                description=item.get("description"),
            )
        )

    return GitHubReposResponse(user=user, repos=repos)
