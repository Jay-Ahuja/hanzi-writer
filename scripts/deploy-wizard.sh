#!/usr/bin/env bash
# Deploy wizard: puts the app on Cloudflare Workers (static files only). It walks YOU through the steps only you can do
# in the browser, then checks the live site. The app needs no secrets, variables or database.
#
#   bash scripts/deploy-wizard.sh            run it
#   bash scripts/deploy-wizard.sh --dry-run  print the steps, open nothing, check nothing
set -euo pipefail
cd "$(dirname "$0")/.."

DRY_RUN=false
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=true

bold() { printf '\n\033[1m%s\033[0m\n' "$*"; }
info() { printf '  %s\n' "$*"; }
stop() { printf '  Stopped: %s\n  Re-run the wizard when ready; finished steps are safe to repeat.\n' "$*"; exit 1; }
confirm() {
  if [[ "$DRY_RUN" == true ]]; then return 0; fi
  local reply
  read -r -p "  $1 [y/N] " reply || stop "no answer."
  [[ "$reply" =~ ^[Yy]$ ]] || stop "not confirmed."
}
show() {
  info "$1"
  if [[ "$DRY_RUN" == false ]] && command -v open >/dev/null 2>&1; then open "$1"; fi
}

bold "Step 1/4  GitHub has the latest code"
if [[ "$DRY_RUN" == false ]]; then
  git fetch --quiet origin main || stop "couldn't reach GitHub."
  [[ "$(git rev-parse main)" == "$(git rev-parse origin/main)" ]] ||
    stop "local main and GitHub's main differ. Push first (Claude does it with your approval)."
  info "Local main matches GitHub."
else
  info "Checks that local main and GitHub's main match."
fi

bold "Step 2/4  Cloudflare account"
info "Sign up (free) or sign in, and confirm your email address."
show "https://dash.cloudflare.com/sign-up"
confirm "Signed in?"

bold "Step 3/4  Create the Worker (it only serves files; settings are in wrangler.jsonc)"
info "1. Workers & Pages > Account details > Subdomain: edit it to a name you'll keep. The address is"
info "   https://hanzi-writer.<subdomain>.workers.dev, and your study data belongs to that address."
info "2. Create application > From Git repository > Continue with GitHub, and select hanzi-writer."
info "   (Already have the hanzi-writer Worker? Open it > Settings > Build instead.)"
info "3. Check these settings:"
info "     Name            hanzi-writer (must match wrangler.jsonc)"
info "     Branch          main"
info "     Build command   npm run build"
info "     Deploy command  npx wrangler deploy"
info "     Variables       none"
info "4. Deploy, and wait for Success."
show "https://dash.cloudflare.com/?to=/:account/workers-and-pages"
confirm "Deployed with Success?"

bold "Step 4/4  Check the live site"
if [[ "$DRY_RUN" == true ]]; then
  info "Asks for the address, checks its files, then runs the live tests against it."
  exit 0
fi
read -r -p "  Address (https://hanzi-writer.<subdomain>.workers.dev): " url || stop "no address."
url="${url%/}"
[[ "$url" =~ ^https://[A-Za-z0-9.-]+$ ]] || stop "that isn't an https:// address without a path."
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$1" || true; }
[[ "$(status "$url/")" == 200 ]] || stop "$url/ doesn't answer 200 yet. A new address can take a few minutes."
[[ "$(status "$url/strokes/%E7%88%B1.json")" == 200 ]] || stop "stroke files are missing: is the build command 'npm run build'?"
[[ "$(status "$url/strokes/missing.json")" == 404 ]] || stop "a missing file doesn't answer 404: is wrangler.jsonc being used?"
info "Files are in place. Running the live tests (about a minute, in a throwaway browser)..."
E2E_BASE_URL="$url" npm run e2e -- --grep @live || stop "a live test failed. Show Claude the output above."

bold "Done"
info "Tell Claude the address: $url"
