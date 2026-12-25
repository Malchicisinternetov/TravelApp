#!/bin/sh
set -eu
case "${SITE_ACCESS_ENABLED:-false}" in
  true) printf 'auth_request /_site-access-check;\n' > /etc/nginx/site-access.conf ;;
  false) printf 'auth_request off;\n' > /etc/nginx/site-access.conf ;;
  *) printf 'SITE_ACCESS_ENABLED must be true or false\n' >&2; exit 1 ;;
esac
