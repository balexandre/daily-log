#!/usr/bin/env bash
# Puts the Strava function on Supabase, with the two secrets it needs from .env.
# Sign in once first:  npx supabase login
#
#   bash scripts/deploy-strava.sh
#
# Only STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are sent; anything else in .env stays here.
set -euo pipefail
cd "$(dirname "$0")/.."

from_env() { { grep -E "^[[:space:]]*$1[[:space:]]*=" .env || true; } | head -n 1 | cut -d= -f2- | tr -d '\r"'"'" | tr -d '[:space:]'; }
id="$(from_env STRAVA_CLIENT_ID)"
secret="$(from_env STRAVA_CLIENT_SECRET)"
[[ "$id" =~ ^[0-9]+$ ]] || { echo "STRAVA_CLIENT_ID is missing from .env" >&2; exit 1; }
[[ "$secret" =~ ^[0-9a-f]{40}$ ]] || { echo "STRAVA_CLIENT_SECRET is missing from .env, or isn't 40 letters and digits" >&2; exit 1; }

# The project: from .env, or else the one the published site uses.
url="$(from_env SUPABASE_URL)"
[ -n "$url" ] || url="$(curl -fsS https://balexandre.github.io/daily-log/js/config.js | grep -oE 'https://[a-z0-9]+\.supabase\.co')"
project="$(echo "$url" | sed -E 's#https://([a-z0-9]+)\..*#\1#')"
echo "Supabase project: $project"

# In a file only you can read, so the secret never shows up in the list of running commands.
secrets="$(mktemp)"
trap 'rm -f "$secrets"' EXIT
printf 'STRAVA_CLIENT_ID=%s\nSTRAVA_CLIENT_SECRET=%s\n' "$id" "$secret" > "$secrets"

npx -y supabase secrets set --project-ref "$project" --env-file "$secrets"
npx -y supabase functions deploy strava --project-ref "$project" --use-api
