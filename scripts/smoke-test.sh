#!/usr/bin/env bash
# Checks a running Vinux before its image is published. Needs no outside service.
# Usage: smoke-test.sh [BASE_URL]
set -uo pipefail
base="${1:-http://localhost:3000}"
status=0

check() {
  local code
  code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$base$1")
  if [ "$code" = "$2" ]; then echo "ok    $code  $1"; else echo "FAIL  $code  $1 (expected $2)"; status=1; fi
}

for _ in $(seq 1 30); do
  curl -fs -m 5 -o /dev/null "$base/" && break
  sleep 2
done

home=$(curl -s -m 15 "$base/")
if grep -q '<title>Vinux' <<<"$home"; then echo "ok    home page title"; else echo "FAIL  home page title"; status=1; fi

# A page can answer 200 and still be blank if its scripts or styles are missing.
assets=$(grep -oE '/_next/static/[^"\\ <>?]+\.(js|css)' <<<"$home" | sort -u)
if [ -z "$assets" ]; then echo "FAIL  no script or style in the home page"; status=1; fi
while read -r asset; do [ -n "$asset" ] && check "$asset" 200; done <<<"$assets"

check /api/songs 200
check /api/favorites 200
check /api/lyrics 400
check /api/admin/access-log 404
check /no-such-page 404
exit "$status"
