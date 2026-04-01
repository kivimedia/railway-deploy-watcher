#!/bin/bash
# Railway deployment monitor.
# Waits for Railway to create a deployment, then polls its status.
# Usage: railway-deploy-check.sh [commit_sha]

set -u

load_env_var() {
  local name="$1"
  local value="${!name:-}"

  if [ -n "$value" ]; then
    printf '%s' "$value"
    return
  fi

  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -Command "[Environment]::GetEnvironmentVariable('$name', 'User')" 2>/dev/null | tr -d '\r'
  fi
}

RAILWAY_TOKEN="${RAILWAY_TOKEN:-$(load_env_var RAILWAY_TOKEN)}"
RAILWAY_PROJECT_ID="${RAILWAY_PROJECT_ID:-$(load_env_var RAILWAY_PROJECT_ID)}"
RAILWAY_ENVIRONMENT_ID="${RAILWAY_ENVIRONMENT_ID:-$(load_env_var RAILWAY_ENVIRONMENT_ID)}"
RAILWAY_SERVICE_ID="${RAILWAY_SERVICE_ID:-$(load_env_var RAILWAY_SERVICE_ID)}"
RAILWAY_API_URL="${RAILWAY_API_URL:-$(load_env_var RAILWAY_API_URL)}"

if [ -z "${RAILWAY_API_URL}" ]; then
  RAILWAY_API_URL="https://backboard.railway.app/graphql/v2"
fi

SHA="${1:-$(git log -1 --format='%H' 2>/dev/null)}"
SHORT_SHA="${SHA:0:7}"

if [ -z "$SHA" ]; then
  echo "ERROR: Could not determine commit SHA"
  exit 1
fi

for name in RAILWAY_TOKEN RAILWAY_PROJECT_ID RAILWAY_ENVIRONMENT_ID RAILWAY_SERVICE_ID; do
  if [ -z "${!name:-}" ]; then
    echo "ERROR: $name is not set"
    exit 1
  fi
done

timestamp() {
  date '+%H:%M:%S'
}

echo "[$(timestamp)] Monitoring Railway deployment for commit $SHORT_SHA..."
echo "[$(timestamp)] Waiting 45s for Railway to create the deployment..."
sleep 45

read -r -d '' QUERY <<'EOF'
query WatchDeployments($first: Int!, $input: DeploymentListInput!) {
  deployments(first: $first, input: $input) {
    edges {
      node {
        id
        status
        createdAt
        updatedAt
        url
        staticUrl
        meta
      }
    }
  }
}
EOF

for i in $(seq 1 12); do
  REQUEST_BODY=$(node - "$RAILWAY_PROJECT_ID" "$RAILWAY_ENVIRONMENT_ID" "$RAILWAY_SERVICE_ID" "$QUERY" <<'EOF'
const [projectId, environmentId, serviceId, query] = process.argv.slice(2);
process.stdout.write(JSON.stringify({
  query,
  variables: {
    first: 20,
    input: {
      projectId,
      environmentId,
      serviceId,
    },
  },
}));
EOF
)

  GRAPHQL_RESPONSE=$(curl -fsS "$RAILWAY_API_URL" \
    -H "Authorization: Bearer $RAILWAY_TOKEN" \
    -H "Content-Type: application/json" \
    --data "$REQUEST_BODY" 2>/dev/null || true)

  RESULT=$(echo "$GRAPHQL_RESPONSE" | node - "$SHA" "$SHORT_SHA" <<'EOF'
const [sha, shortSha] = process.argv.slice(2);

function normalizeMeta(meta) {
  if (!meta) return {};
  if (typeof meta === 'string') {
    try {
      const parsed = JSON.parse(meta);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return { raw: meta };
    }
  }
  return typeof meta === 'object' ? meta : {};
}

function extractCommit(meta) {
  const candidates = [
    meta.githubCommitSha,
    meta.gitCommitSha,
    meta.commitSha,
    meta.sha,
    meta.sourceSha,
    meta.gitsha,
  ];

  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  const raw = JSON.stringify(meta);
  if (raw.includes(sha)) return sha;
  if (raw.includes(shortSha)) return shortSha;
  return '';
}

let raw = '';
process.stdin.on('data', chunk => {
  raw += chunk;
});

process.stdin.on('end', () => {
  try {
    const payload = JSON.parse(raw || '{}');
    if (payload.errors?.length) {
      console.log(JSON.stringify({ state: 'API_ERROR', error: payload.errors[0]?.message || 'GraphQL error' }));
      return;
    }

    const nodes = (payload?.data?.deployments?.edges || [])
      .map(edge => edge?.node)
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const match = nodes.find(node => {
      const meta = normalizeMeta(node.meta);
      const commit = extractCommit(meta);
      return commit === sha || commit.startsWith(shortSha);
    });

    if (!match) {
      console.log(JSON.stringify({ state: 'NOT_FOUND' }));
      return;
    }

    const meta = normalizeMeta(match.meta);
    const branch =
      meta.githubCommitRef ||
      meta.gitBranch ||
      meta.branch ||
      meta.ref ||
      '';

    const url = typeof match.url === 'string' && match.url
      ? match.url
      : typeof match.staticUrl === 'string'
        ? match.staticUrl
        : '';

    console.log(JSON.stringify({
      state: typeof match.status === 'string' ? match.status : 'UNKNOWN',
      url,
      branch,
      error: '',
    }));
  } catch (error) {
    console.log(JSON.stringify({ state: 'API_ERROR', error: error instanceof Error ? error.message : 'Parse failed' }));
  }
});
EOF
)

  STATE=$(echo "$RESULT" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log(JSON.parse(d).state || 'PARSE_ERROR')}catch(e){console.log('PARSE_ERROR')}})")
  URL=$(echo "$RESULT" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log(JSON.parse(d).url || '')}catch(e){console.log('')}})")
  BRANCH=$(echo "$RESULT" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log(JSON.parse(d).branch || '')}catch(e){console.log('')}})")
  ERR_MSG=$(echo "$RESULT" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{console.log(JSON.parse(d).error || '')}catch(e){console.log('')}})")

  case "$STATE" in
    SUCCESS|SLEEPING)
      echo ""
      echo "=== RAILWAY DEPLOY SUCCESS ==="
      if [ -n "$BRANCH" ]; then
        echo "Branch: $BRANCH"
      fi
      if [ -n "$URL" ]; then
        echo "Live at: $URL"
      fi
      echo "[$(timestamp)] Deployment completed successfully."
      exit 0
      ;;
    FAILED|CRASHED)
      echo ""
      echo "=== RAILWAY DEPLOY FAILED ==="
      if [ -n "$BRANCH" ]; then
        echo "Branch: $BRANCH"
      fi
      if [ -n "$URL" ]; then
        echo "URL: $URL"
      fi
      if [ -n "$ERR_MSG" ]; then
        echo "Error: $ERR_MSG"
      fi
      echo "[$(timestamp)] Action needed: check the Railway deployment logs."
      exit 1
      ;;
    BUILDING|DEPLOYING|INITIALIZING|WAITING|QUEUED)
      echo "[$(timestamp)] Check $i/12: deployment is still $STATE..."
      if [ "$i" -lt 12 ]; then
        sleep 10
      fi
      ;;
    SKIPPED|REMOVED)
      echo "[$(timestamp)] Deployment ended with state $STATE."
      exit 1
      ;;
    NOT_FOUND)
      echo "[$(timestamp)] Check $i/12: no deployment found for $SHORT_SHA yet..."
      if [ "$i" -lt 12 ]; then
        sleep 10
      fi
      ;;
    API_ERROR)
      echo "[$(timestamp)] Railway API error: ${ERR_MSG:-unknown error}"
      if [ "$i" -lt 12 ]; then
        sleep 10
      fi
      ;;
    *)
      echo "[$(timestamp)] Check $i/12: state=$STATE"
      if [ "$i" -lt 12 ]; then
        sleep 10
      fi
      ;;
  esac
done

echo ""
echo "=== RAILWAY DEPLOY TIMEOUT ==="
echo "[$(timestamp)] Deployment for $SHORT_SHA did not finish after 12 checks (~165s total)."
echo "Check the Railway dashboard or run railway logs if you have the CLI installed."
exit 2
