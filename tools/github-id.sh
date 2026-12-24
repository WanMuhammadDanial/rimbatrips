#!/usr/bin/env bash
# Prints how a repository identifies itself to AWS:  bash tools/github-id.sh your-name/rimbatrips
# Uses the GitHub CLI (gh) if you are logged in, needed for private repositories.
set -euo pipefail
repo=${1:?Give owner/repository}
[[ $repo =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || { echo "That is not owner/repository" >&2; exit 1; }
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then data=$(gh api "repos/$repo"); else data=$(curl -fsS "https://api.github.com/repos/$repo"); fi
node -e '
  const r = JSON.parse(require("fs").readFileSync(0, "utf8"));
  const isNew = new Date(r.created_at) > new Date("2026-07-15T23:59:59Z");
  if (!isNew) console.error("Older repository: using the name only. If you renamed or moved it after 15 July 2026, use " + `${r.owner.login}@${r.owner.id}/${r.name}@${r.id}`);
  console.log(isNew ? `${r.owner.login}@${r.owner.id}/${r.name}@${r.id}` : r.full_name);
' <<<"$data"
