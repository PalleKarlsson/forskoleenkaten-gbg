#!/usr/bin/env bash
# Opens a GitHub issue (label new-data) when enkater.goteborg.se publishes a
# preschool survey year newer than the newest one in the exported data.
# Runs from a home machine: the city's site answers 403 to GitHub's runners.
# Scheduled by the systemd user timer in scripts/systemd/ (see README there).
set -euo pipefail
repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
repo="PalleKarlsson/forskoleenkaten-gbg"
# The repo owner's login, whichever gh account is active
export GH_TOKEN="${GH_TOKEN:-$(gh auth token -u PalleKarlsson)}"

latest=$(jq '[.schools[].year] | max' "$repo_dir/frontend/public/data/index.json")
next=$((latest + 1))
url="https://enkater.goteborg.se/ListEnkater.aspx?Kat=$next"

page=$(mktemp); trap 'rm -f "$page"' EXIT
code=$(curl -sL --retry 3 -o "$page" -w '%{http_code}' -A "forskoleenkaten-gbg new-survey check" "$url") || code="curl exit $?"
if [ "$code" != "200" ]; then
  echo "enkater.goteborg.se answered '$code'" >&2
  exit 1
fi

# The year page links to a preschool category ("…förskola…", URL-encoded or not)
if ! grep -qiE 'href="[^"]*ListEnkater[^"]*(f%c3%b6rskola|förskola)' "$page"; then
  echo "$(date -Is) no $next survey yet (latest exported: $latest)"
  exit 0
fi

echo "$(date -Is) $next is published"
if [ "$(gh issue list -R "$repo" --label new-data --state open --json number --jq length)" -gt 0 ]; then
  echo "an open new-data issue already exists"
  exit 0
fi
gh label create new-data -R "$repo" --color 0E8A16 --description "New survey data published" 2>/dev/null || true
gh issue create -R "$repo" --label new-data \
  --title "Förskoleenkäten $next is published" \
  --body "enkater.goteborg.se now has a preschool category for **$next**: $url

To update the site:

\`\`\`bash
cd pipeline
npm run crawl $next && npm run download $next && npm run parse $next
npm run geocode:scb && npm run geocode && npm run geocode:osm   # new preschools
npm run export && npm run validate:export -- --pdf-sample=60
\`\`\`

Then check new names against existing schools (CLAUDE.md, step 4b), commit \`frontend/public/data\` and push.

The site may publish the year in batches — re-crawl with \`--force\` if more reports appear later."
