#!/bin/bash
# Railway Deploy Watcher - CLI Installer

set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
RESET='\033[0m'
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAW_BASE_URL="https://raw.githubusercontent.com/kivimedia/railway-deploy-watcher/main/cli"

echo ""
echo -e "${BOLD}${CYAN}Railway Deploy Watcher - Installer${RESET}"
echo -e "${CYAN}=================================${RESET}"
echo ""

echo -e "${YELLOW}[1/5]${RESET} Creating hooks directories..."
mkdir -p ~/.claude/hooks ~/.git-hooks

install_file() {
  local local_name="$1"
  local dest="$2"

  if [ -f "${SCRIPT_DIR}/${local_name}" ]; then
    cp "${SCRIPT_DIR}/${local_name}" "$dest"
  else
    curl -fsSL "${RAW_BASE_URL}/${local_name}" -o "$dest"
  fi
}

echo -e "${YELLOW}[2/5]${RESET} Installing deploy monitor script..."
install_file "railway-deploy-check.sh" ~/.claude/hooks/railway-deploy-check.sh

echo -e "${YELLOW}[3/5]${RESET} Installing global pre-push hook..."
install_file "pre-push" ~/.git-hooks/pre-push

echo -e "${YELLOW}[4/5]${RESET} Setting permissions..."
chmod +x ~/.claude/hooks/railway-deploy-check.sh
chmod +x ~/.git-hooks/pre-push

echo -e "${YELLOW}[5/5]${RESET} Configuring git global hooks path..."
git config --global core.hooksPath ~/.git-hooks

echo ""
echo -e "${GREEN}${BOLD}=== INSTALLATION COMPLETE ===${RESET}"
echo ""
echo -e "  Monitor script:  ${CYAN}~/.claude/hooks/railway-deploy-check.sh${RESET}"
echo -e "  Pre-push hook:   ${CYAN}~/.git-hooks/pre-push${RESET}"
echo -e "  Deploy logs:     ${CYAN}/tmp/railway-deploy-*.log${RESET}"
echo ""
echo -e "${YELLOW}Set these environment variables before use:${RESET}"
echo ""
echo "  RAILWAY_TOKEN"
echo "  RAILWAY_PROJECT_ID"
echo "  RAILWAY_ENVIRONMENT_ID"
echo "  RAILWAY_SERVICE_ID"
echo ""
echo "Every git push will now trigger Railway deployment monitoring."
echo "Check results with: cat \$(ls -t /tmp/railway-deploy-*.log 2>/dev/null | head -1)"
echo ""
