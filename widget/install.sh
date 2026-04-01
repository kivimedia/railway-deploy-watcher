#!/usr/bin/env bash

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
RESET='\033[0m'
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

info()    { echo -e "${CYAN}[info]${RESET}  $*"; }
success() { echo -e "${GREEN}[done]${RESET}  $*"; }
warn()    { echo -e "${YELLOW}[warn]${RESET}  $*"; }
error()   { echo -e "${RED}[error]${RESET} $*" >&2; }
die()     { error "$*"; exit 1; }

APP_NAME=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --name)
      APP_NAME="$2"
      shift 2
      ;;
    --name=*)
      APP_NAME="${1#*=}"
      shift
      ;;
    -h|--help)
      echo "Usage: bash install.sh [--name \"My App\"]"
      exit 0
      ;;
    *)
      die "Unknown argument: $1"
      ;;
  esac
done

echo ""
echo -e "${BOLD}Railway Deploy Status Widget - Installer${RESET}"
echo "----------------------------------------"
echo ""

if ! command -v curl &>/dev/null; then
  die "curl is required but not found."
fi

if ! ls next.config.* &>/dev/null 2>&1; then
  die "No next.config.* found. Run this script from the root of your Next.js project."
fi
info "Next.js project detected."

if [[ -d "src/app" ]]; then
  COMPONENTS_DIR="src/components"
  API_DIR="src/app/api"
  APP_DIR="src/app"
  info "Detected src/ directory layout."
elif [[ -d "app" ]]; then
  COMPONENTS_DIR="components"
  API_DIR="app/api"
  APP_DIR="app"
  info "Detected root app/ layout."
else
  die "Could not find app/ or src/app/."
fi

if [[ -z "$APP_NAME" ]]; then
  echo -n -e "${CYAN}[input]${RESET}  App name for the widget (default: App): "
  read -r APP_NAME_INPUT
  APP_NAME="${APP_NAME_INPUT:-App}"
fi

APP_NAME="$(echo "$APP_NAME" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
if [[ -z "$APP_NAME" ]]; then
  APP_NAME="App"
fi

BASE_URL="https://raw.githubusercontent.com/kivimedia/railway-deploy-watcher/main/widget"

download_file() {
  local relative_path="$1"
  local dest="$2"
  local dir
  dir="$(dirname "$dest")"

  mkdir -p "$dir"
  if [[ -f "${SCRIPT_DIR}/${relative_path}" ]]; then
    cp "${SCRIPT_DIR}/${relative_path}" "$dest"
  else
    curl -fsSL "${BASE_URL}/${relative_path}" -o "$dest" || die "Failed to download ${BASE_URL}/${relative_path}"
  fi
  success "Downloaded -> $dest"
}

echo ""
echo -e "${BOLD}Step 1/4 - Copying components${RESET}"

download_file \
  "components/RailwayDeployStatus.tsx" \
  "${COMPONENTS_DIR}/RailwayDeployStatus.tsx"

download_file \
  "components/RailwayDeployStatusProvider.tsx" \
  "${COMPONENTS_DIR}/RailwayDeployStatusProvider.tsx"

echo ""
echo -e "${BOLD}Step 2/4 - Copying API routes${RESET}"

download_file \
  "api/deployments/route.ts" \
  "${API_DIR}/deployments/route.ts"

download_file \
  "api/deployments/status/route.ts" \
  "${API_DIR}/deployments/status/route.ts"

echo ""
echo -e "${BOLD}Step 3/4 - Setting app name${RESET}"

STATUS_FILE="${COMPONENTS_DIR}/RailwayDeployStatus.tsx"
ESCAPED_NAME="$(printf '%s\n' "$APP_NAME" | sed 's/[[\.*^$()+?{|]/\\&/g')"

if grep -q "appName = 'App'" "$STATUS_FILE"; then
  sed -i "s/appName = 'App'/appName = '${ESCAPED_NAME}'/" "$STATUS_FILE"
  success "Default app name set to: ${APP_NAME}"
else
  warn "Could not update the default app name automatically."
fi

echo ""
echo -e "${BOLD}Step 4/4 - Deployments page (optional)${RESET}"

DEPLOY_PAGE_DEST="${APP_DIR}/deployments/page.tsx"
if [[ -f "$DEPLOY_PAGE_DEST" ]]; then
  warn "Deployments page already exists at ${DEPLOY_PAGE_DEST} - skipping."
else
  echo -n -e "${CYAN}[input]${RESET}  Install the deployments page? [Y/n]: "
  read -r INSTALL_PAGE
  INSTALL_PAGE="${INSTALL_PAGE:-Y}"
  if [[ "$INSTALL_PAGE" =~ ^[Yy]$ ]]; then
    download_file \
      "app/deployments/page.tsx" \
      "$DEPLOY_PAGE_DEST"
  else
    info "Skipped deployments page."
  fi
fi

echo ""
echo -e "${GREEN}${BOLD}Installation complete!${RESET}"
echo ""
echo "Add these environment variables to .env.local:"
echo ""
echo "  RAILWAY_TOKEN=your_railway_api_token"
echo "  RAILWAY_PROJECT_ID=your_project_id"
echo "  RAILWAY_ENVIRONMENT_ID=your_environment_id"
echo "  RAILWAY_SERVICE_ID=your_service_id"
echo "  RAILWAY_SERVICE_NAME=${APP_NAME}"
echo ""
echo "Wrap your root layout with RailwayDeployStatusProvider and render RailwayDeployStatus where you want it."
echo "Docs: widget/README.md"
echo ""
