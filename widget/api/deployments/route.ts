import { NextResponse } from 'next/server';

const RAILWAY_TOKEN = process.env.RAILWAY_TOKEN;
const PROJECT_ID = process.env.RAILWAY_PROJECT_ID;
const ENVIRONMENT_ID = process.env.RAILWAY_ENVIRONMENT_ID;
const SERVICE_ID = process.env.RAILWAY_SERVICE_ID;
const API_URL = process.env.RAILWAY_API_URL || 'https://backboard.railway.app/graphql/v2';

export const dynamic = 'force-dynamic';

type DeploymentNode = {
  id?: string | null;
  status?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  url?: string | null;
  staticUrl?: string | null;
  meta?: unknown;
  serviceId?: string | null;
  environmentId?: string | null;
  projectId?: string | null;
};

const LIST_DEPLOYMENTS_QUERY = `
  query DashboardDeployments($first: Int!, $input: DeploymentListInput!) {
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
          serviceId
          environmentId
          projectId
        }
      }
    }
  }
`;

const BUILD_LOGS_QUERY = `
  query BuildLogs($deploymentId: String!, $limit: Int) {
    buildLogs(deploymentId: $deploymentId, limit: $limit) {
      message
      severity
      timestamp
    }
  }
`;

const RUNTIME_LOGS_QUERY = `
  query RuntimeLogs($deploymentId: String!, $limit: Int) {
    deploymentLogs(deploymentId: $deploymentId, limit: $limit) {
      message
      severity
      timestamp
    }
  }
`;

function normalizeMeta(meta: unknown): Record<string, unknown> {
  if (!meta) return {};
  if (typeof meta === 'string') {
    try {
      const parsed = JSON.parse(meta);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof meta === 'object' ? (meta as Record<string, unknown>) : {};
}

function normalizeUrl(url: string | null | undefined) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

function extractGitSource(meta: Record<string, unknown>) {
  const ref = [
    meta.githubCommitRef,
    meta.gitBranch,
    meta.branch,
    meta.ref,
  ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);

  const sha = [
    meta.githubCommitSha,
    meta.gitCommitSha,
    meta.commitSha,
    meta.sha,
    meta.sourceSha,
  ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);

  const message = [
    meta.githubCommitMessage,
    meta.gitCommitMessage,
    meta.commitMessage,
    meta.message,
  ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);

  return {
    ref: ref ?? null,
    sha: sha ?? null,
    message: message ?? null,
  };
}

async function fetchRailway<T>(query: string, variables: Record<string, unknown>) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RAILWAY_TOKEN}`,
      'Content-Type': 'application/json',
    },
    cache: 'no-store',
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`Railway API ${response.status}`);
  }

  const payload = (await response.json()) as { data?: T; errors?: Array<{ message?: string }> };
  if (payload.errors?.length) {
    throw new Error(payload.errors[0]?.message || 'Railway GraphQL error');
  }
  if (!payload.data) {
    throw new Error('Railway API returned no data');
  }

  return payload.data;
}

export async function GET(request: Request) {
  if (!RAILWAY_TOKEN || !PROJECT_ID || !ENVIRONMENT_ID || !SERVICE_ID) {
    return NextResponse.json(
      { error: 'Railway credentials not configured (RAILWAY_TOKEN, RAILWAY_PROJECT_ID, RAILWAY_ENVIRONMENT_ID, RAILWAY_SERVICE_ID)' },
      { status: 500 },
    );
  }

  const { searchParams } = new URL(request.url);
  const deploymentId = searchParams.get('deploymentId');

  if (deploymentId) {
    try {
      const logType = searchParams.get('logType') === 'runtime' ? 'runtime' : 'build';
      const limit = Math.min(Math.max(Number(searchParams.get('limit') || 200), 1), 500);
      const data = await fetchRailway<{ buildLogs?: unknown[]; deploymentLogs?: unknown[] }>(
        logType === 'runtime' ? RUNTIME_LOGS_QUERY : BUILD_LOGS_QUERY,
        { deploymentId, limit },
      );

      return NextResponse.json({
        logType,
        logs: logType === 'runtime' ? data.deploymentLogs || [] : data.buildLogs || [],
      });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Failed to fetch deployment logs' },
        { status: 500 },
      );
    }
  }

  try {
    const status = searchParams.get('status');
    const limit = Math.min(Math.max(Number(searchParams.get('limit') || 30), 1), 100);

    const data = await fetchRailway<{
      deployments?: {
        edges?: Array<{ node?: DeploymentNode | null }>;
      };
    }>(LIST_DEPLOYMENTS_QUERY, {
      first: limit,
      input: {
        projectId: PROJECT_ID,
        environmentId: ENVIRONMENT_ID,
        serviceId: SERVICE_ID,
      },
    });

    let deployments = (data.deployments?.edges || [])
      .map(edge => edge.node)
      .filter((node): node is DeploymentNode => Boolean(node))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .map(node => {
        const meta = normalizeMeta(node.meta);
        return {
          id: node.id || '',
          status: node.status || 'UNKNOWN',
          createdAt: node.createdAt || null,
          updatedAt: node.updatedAt || null,
          url: normalizeUrl(node.url || node.staticUrl || null),
          serviceId: node.serviceId || null,
          environmentId: node.environmentId || null,
          projectId: node.projectId || null,
          gitSource: extractGitSource(meta),
        };
      });

    if (status) {
      deployments = deployments.filter(deployment => deployment.status === status);
    }

    return NextResponse.json({
      deployments,
      context: {
        projectId: PROJECT_ID,
        environmentId: ENVIRONMENT_ID,
        serviceId: SERVICE_ID,
        serviceName: process.env.RAILWAY_SERVICE_NAME || null,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch deployments' },
      { status: 500 },
    );
  }
}
