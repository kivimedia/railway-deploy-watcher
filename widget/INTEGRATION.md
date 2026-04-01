# Widget Architecture and Integration Guide

This document explains how the Railway deploy widget works internally.

## Architecture

The widget uses a React context:

```text
RailwayDeployStatusProvider
  -> Context
    -> RailwayDeployStatus
```

You can mount multiple `RailwayDeployStatus` instances and they will all share one polling loop.

## Data Flow

1. `RailwayDeployStatusProvider` mounts and calls `loadStatus()`.
2. It fetches `GET /api/deployments/status`.
3. The route calls Railway's GraphQL API for the latest deployments on a specific project/environment/service.
4. The response is normalized to a small payload and stored in context.
5. The provider refreshes every `pollMs` milliseconds.

## Environment Variables

Required:

```text
RAILWAY_TOKEN
RAILWAY_PROJECT_ID
RAILWAY_ENVIRONMENT_ID
RAILWAY_SERVICE_ID
```

Optional:

```text
RAILWAY_SERVICE_NAME
RAILWAY_API_URL
```

## API Routes

### `/api/deployments/status`

Returns the latest deployment in a stable format:

```ts
type DeploymentStatusPayload = {
  ok: boolean;
  status: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  url: string | null;
  gitSource?: {
    ref?: string;
    sha?: string;
    message?: string;
  } | null;
  deploymentId?: string | null;
  error?: string;
};
```

### `/api/deployments`

Supports:

- listing recent deployments for the configured service
- fetching build logs with `?deploymentId=...`
- fetching runtime logs with `?deploymentId=...&logType=runtime`

## Status Mapping

The UI treats Railway statuses like this:

- `SUCCESS`, `SLEEPING`: healthy
- `BUILDING`, `DEPLOYING`, `INITIALIZING`, `WAITING`, `QUEUED`: active
- `FAILED`, `CRASHED`: broken
- `SKIPPED`, `REMOVED`: neutral

## Dashboard Page

`app/deployments/page.tsx` is a standalone client page that:

- fetches `/api/deployments`
- auto-refreshes every 15 seconds
- auto-expands the first broken deployment
- reloads logs for the currently expanded deployment

## Auth

The routes are intentionally open by default so they are easy to drop into an internal app. If you need protection, add your own auth check at the top of each route before the Railway API call.
