#!/usr/bin/env bash
# Run on the deployment server. Docker access is required; no public admin API.
set -Eeuo pipefail
umask 077
fail() { printf '%s\n' "$*" >&2; exit 1; }
usage='Usage: site-access.sh create BASE_URL [INVITE_TTL_SECONDS] | revoke INVITATION_ID'
[[ $# -ge 2 && $# -le 3 ]] || fail "$usage"
action=$1
case "$action" in
  create)
    base_url=${2%/}
    [[ $base_url =~ ^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?$ ]] || fail 'Use the website origin, e.g. https://travel.example.com'
    ttl=${3:-86400}
    [[ $ttl =~ ^[0-9]{1,6}$ ]] && (( 10#$ttl >= 60 && 10#$ttl <= 604800 )) || fail 'Invite lifetime must be 60 to 604800 seconds'
    ;;
  revoke)
    [[ $# == 2 && $2 =~ ^[a-f0-9]{64}$ ]] || fail 'Invalid invitation ID'
    ;;
  *) fail "$usage" ;;
esac

app_root=${TRAVELAPP_DEPLOY_ROOT:-/opt/travelapp/app}
[[ -r $app_root/current-release && -r $app_root/../.env ]] || fail 'No successful deployment or readable production .env'
read -r IMAGE_PREFIX IMAGE_TAG < "$app_root/current-release"
export IMAGE_PREFIX IMAGE_TAG
[[ $IMAGE_PREFIX =~ ^ghcr\.io/[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*$ && $IMAGE_TAG =~ ^[a-f0-9]{40}-[0-9]+$ ]] || fail 'Invalid release coordinates'
compose=(docker compose --project-name travelapp --project-directory "$app_root"
  --env-file "$app_root/../.env" -f "$app_root/releases/$IMAGE_TAG/compose.yaml"
  -f "$app_root/releases/$IMAGE_TAG/compose.production.yaml")
redis=("${compose[@]}" exec -T redis redis-cli --raw)

if [[ $action == create ]]; then
  "${compose[@]}" exec -T userservice bash -ec 'test "${SITE_ACCESS_ENABLED:-false}" = true' \
    || fail 'Enable SITE_ACCESS_ENABLED=true and deploy before creating invitations'
  code=$(openssl rand -hex 32)
  invite_id=$(printf '%s' "$code" | sha256sum)
  invite_id=${invite_id%% *}
  result=$("${redis[@]}" SET "travelapp:v1:site:invite:$invite_id" 1 NX EX "$((10#$ttl))")
  [[ $result == OK ]] || fail 'Could not create invitation'
  printf 'Link: %s/invite#%s\nInvitation ID: %s\nUnused link expires in %s seconds.\n' "$base_url" "$code" "$invite_id" "$((10#$ttl))"
  if [[ $base_url == http://* ]]; then
    printf 'HTTP is unencrypted. Use HTTPS when sharing real access.\n' >&2
  fi
else
  result=$("${redis[@]}" DEL "travelapp:v1:site:invite:$2" "travelapp:v1:site:grant:$2")
  [[ $result =~ ^[0-2]$ ]] || fail 'Could not revoke access'
  printf 'Invitation and its browser access have been revoked.\n'
fi
