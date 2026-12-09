#!/usr/bin/env bash
# Deploy gt-apps.co.uk: publish this checkout's commit on GitHub Pages and prove it's live.
#
# The site is static and has no build step. GitHub Pages publishes the `main`
# branch of github.com/aXGAZXa/gt-apps-site (custom domain in CNAME, DNS on
# Cloudflare), so deploying is pushing that commit to origin/main and waiting
# until the live site serves it.
#
#   1. Fast-forward origin/main to this commit (never forces; refuses if origin
#      has commits this one doesn't).
#   2. Wait for Pages: poll the live files listed in LIVE_FILES (with a cache
#      buster) until each one is byte-for-byte this commit's copy.
#   3. Check the URLs the stores and ad networks rely on answer 200.
#
# Runs from the repository's root (Calder's trunk checkout, or by hand from a
# clean checkout of main). No secrets: git's own credentials push.
# Exit codes: 0 live, 1 not live in time, 2 refused before pushing.
# Environment (optional): DEPLOY_COMMIT (default HEAD), SITE (https://gt-apps.co.uk),
# WAIT_SECONDS (600), DRY=1 (checks only, no push).
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
SITE="${SITE:-https://gt-apps.co.uk}"
WAIT_SECONDS="${WAIT_SECONDS:-600}"
COMMIT="$(git rev-parse "${DEPLOY_COMMIT:-HEAD}^{commit}")"
SHORT="${COMMIT:0:8}"

# Files compared byte for byte with the commit once Pages has published it.
LIVE_FILES=(index.html style.css assets/site.css assets/refresh.css assets/js/contact.js assets/js/trailer.js
            pulse/index.html pulse/support/index.html pulse/privacy/index.html pulse/listen/index.html
            who-goes-first/index.html who-goes-first/privacy.html who-goes-first/support.html
            privacy/index.html support/index.html press/index.html robots.txt sitemap.xml app-ads.txt)
# URLs that must answer 200 (README "URLs that must keep working").
MUST_WORK=(/ /app-ads.txt /who-goes-first/ /who-goes-first/privacy.html /who-goes-first/support.html
           /pulse/ /pulse /pulse/support/ /pulse/support /pulse/privacy/ /pulse/privacy /pulse/icon.png
           /favicon.png /apple-touch-icon.png /who-goes-first/icon.png /pulse/listen/ /pulse/listen
           /privacy/ /support/ /press/ /robots.txt /sitemap.xml /who-goes-first/index.html
           /who-goes-first/apple-touch-icon.png /who-goes-first/privacy-previous.html)

say() { printf '%s\n' "$*"; }
progress() { printf '::deploy progress step=%s done=%s total=3 note="%s"\n' "$1" "$2" "$3"; }

progress push 0 "publishing $SHORT"
if [ -n "$(git status --porcelain)" ]; then
  say "!! the checkout has uncommitted changes; deploy a clean checkout"; exit 2
fi
git fetch --quiet origin main
REMOTE="$(git rev-parse origin/main)"
if [ "$REMOTE" = "$COMMIT" ]; then
  say "origin/main is already $SHORT"
elif git merge-base --is-ancestor "$REMOTE" "$COMMIT"; then
  if [ "${DRY:-}" = "1" ]; then
    say "DRY: would fast-forward origin/main ${REMOTE:0:8} -> $SHORT"; exit 0
  fi
  git push origin "$COMMIT:refs/heads/main"
  say "pushed: origin/main ${REMOTE:0:8} -> $SHORT"
else
  say "!! origin/main (${REMOTE:0:8}) has commits $SHORT doesn't: merge them first, never force"; exit 2
fi
printf '::deploy fact commit=%s site=%s\n' "$COMMIT" "$SITE"

progress pages 1 "waiting for GitHub Pages to serve $SHORT"
SCRATCH="$(mktemp -d)"
trap 'rm -f "$SCRATCH"/want "$SCRATCH"/got; rmdir "$SCRATCH"' EXIT
deadline=$(( $(date +%s) + WAIT_SECONDS ))
while :; do
  stale=()
  for f in "${LIVE_FILES[@]}"; do
    git show "$COMMIT:$f" > "$SCRATCH/want"
    if ! curl -fsS --max-time 20 -o "$SCRATCH/got" "$SITE/$f?deploy=$SHORT-$(date +%s)" \
       || ! cmp -s "$SCRATCH/want" "$SCRATCH/got"; then
      stale+=("$f")
    fi
  done
  [ ${#stale[@]} -eq 0 ] && break
  if [ "$(date +%s)" -ge "$deadline" ]; then
    say "!! after ${WAIT_SECONDS}s the live site still differs from $SHORT in: ${stale[*]}"; exit 1
  fi
  say "not live yet (${stale[*]}); checking again in 20 s"
  sleep 20
done
say "live: every checked file matches $SHORT"

progress urls 2 "checking the URLs that must keep working"
failed=()
for u in "${MUST_WORK[@]}"; do
  code="$(curl -sS -L -o /dev/null --max-time 20 -w '%{http_code}' "$SITE$u" || echo 000)"
  say "  $code $SITE$u"
  [ "$code" = "200" ] || failed+=("$u")
done
if [ ${#failed[@]} -ne 0 ]; then
  say "!! not answering 200: ${failed[*]}"; exit 1
fi
progress done 3 "$SHORT is live on $SITE"
