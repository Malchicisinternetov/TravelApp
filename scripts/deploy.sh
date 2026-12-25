#!/usr/bin/env bash
# The release bundle lives in APP_ROOT/releases/IMAGE_TAG; ../.env stays on the server.
set -Eeuo pipefail
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $# == 3 ]] || fail "Usage: deploy.sh APP_ROOT IMAGE_PREFIX IMAGE_TAG"
app_root=$(cd -- "$1" && pwd)
export IMAGE_PREFIX=$2 IMAGE_TAG=$3
[[ $IMAGE_PREFIX =~ ^ghcr\.io/[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*$ ]] || fail 'Invalid image prefix'
[[ $IMAGE_TAG =~ ^[a-f0-9]{40}-[0-9]+$ ]] || fail 'Invalid release tag'
release_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ $release_dir == "$app_root/releases/$IMAGE_TAG" ]] || fail 'Unexpected release directory'
env_file="$app_root/../.env"
[[ -r $env_file ]] || fail "Create $env_file before deploying"
env_mode=$(stat -c '%a' "$env_file")
(( (8#$env_mode & 077) == 0 )) || fail 'Production .env must have mode 600 (chmod 600)'

# Also serializes a manual rollback against an Actions deployment.
exec 9>"$app_root/.deploy.lock"
flock -w 600 9 || fail 'Another deployment is running'
compose=(docker compose --project-name travelapp --project-directory "$app_root"
  --env-file "$env_file" -f "$release_dir/compose.yaml" -f "$release_dir/compose.production.yaml")
apps=(userservice tripservice expensesservice weatherservice currencyservice botservice notificationservice frontend)

"${compose[@]}" config --quiet
# Pull every application image before changing any running container.
"${compose[@]}" pull "${apps[@]}"
# Restart frontend too: nginx must resolve the new backend container addresses.
"${compose[@]}" up -d --no-build --force-recreate --wait --wait-timeout 300 "${apps[@]}"

frontend_id=$("${compose[@]}" ps -q frontend)
[[ -n $frontend_id ]] || fail 'Frontend container is missing'
smoke() {
  docker exec "$frontend_id" wget -q -O /dev/null "http://127.0.0.1$1"
}
smoke /health
# Invalid input should reach the real auth controller and return HTTP 400.
status=$(docker exec "$frontend_id" wget -S -O /dev/null \
  --header='Content-Type: application/json' --post-data='{}' \
  http://userservice:8082/auth/login 2>&1 || true)
[[ $status == *'HTTP/1.1 400'* || $status == *'HTTP/1.0 400'* ]] || fail 'Authentication API smoke check failed'

# Verify the public entry point in both open and invitation-only modes.
expected=200
if docker exec "$frontend_id" sh -c 'test "${SITE_ACCESS_ENABLED:-false}" = true'; then expected=403; fi
status=$(docker exec "$frontend_id" wget -S -O /dev/null http://127.0.0.1/ 2>&1 || true)
[[ $status == *"HTTP/1.1 $expected"* || $status == *"HTTP/1.0 $expected"* ]] || fail 'Website access gate smoke check failed'

if [[ -f $app_root/current-release ]]; then
  cp -- "$app_root/current-release" "$app_root/previous-release"
fi
printf '%s %s\n' "$IMAGE_PREFIX" "$IMAGE_TAG" > "$app_root/current-release.tmp"
mv -- "$app_root/current-release.tmp" "$app_root/current-release"
if [[ -f $release_dir/site-access.sh ]]; then cp -- "$release_dir/site-access.sh" "$app_root/site-access.sh"; fi
printf 'Deployed release %s\n' "$IMAGE_TAG"
