# Railway Deploy Watcher

Monitor Railway deployments from your terminal and your Next.js app.

This repo has two pieces:

## CLI Watcher

Automatically monitors a Railway deployment after every `git push`.

How it works:

1. A global git `pre-push` hook fires on every push.
2. It spawns a background monitor process so the push itself is never blocked.
3. The monitor waits for Railway to create a deployment for the pushed commit.
4. It polls Railway deployment status until it reaches a terminal state.
5. It reports `SUCCESS`, `FAILED`, `CRASHED`, `SKIPPED`, or `TIMEOUT`.

Quick install:

```bash
bash cli/install.sh
```

Or with curl:

```bash
bash <(curl -s https://raw.githubusercontent.com/kivimedia/railway-deploy-watcher/main/cli/install.sh)
```

Requirements:

- Node.js
- `curl`
- `RAILWAY_TOKEN`
- `RAILWAY_PROJECT_ID`
- `RAILWAY_ENVIRONMENT_ID`
- `RAILWAY_SERVICE_ID`

Manual usage:

```bash
# Check the latest commit's deployment
bash ~/.claude/hooks/railway-deploy-check.sh

# Check a specific commit
bash ~/.claude/hooks/railway-deploy-check.sh abc1234def5678

# View the latest monitor log
cat $(ls -t /tmp/railway-deploy-*.log 2>/dev/null | head -1)
```

## Next.js Widget

A live deploy status badge for your app's sidebar or header, plus an optional `/deployments` dashboard.

What it includes:

- `components/RailwayDeployStatus.tsx`
- `components/RailwayDeployStatusProvider.tsx`
- `app/api/deployments/`
- `app/deployments/`

Quick install:

```bash
bash <(curl -s https://raw.githubusercontent.com/kivimedia/railway-deploy-watcher/main/widget/install.sh)
```

Requirements:

- Next.js 14+ with App Router
- Tailwind CSS
- `RAILWAY_TOKEN`
- `RAILWAY_PROJECT_ID`
- `RAILWAY_ENVIRONMENT_ID`
- `RAILWAY_SERVICE_ID`

See [widget/README.md](widget/README.md) for setup details.

## License

MIT - see [LICENSE](LICENSE)
