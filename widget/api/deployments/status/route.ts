import { NextResponse } from 'next/server';

const RAILWAY_TOKEN = process.env.RAILWAY_TOKEN;
const PROJECT_ID = process.env.RAILWAY_PROJECT_ID;
const ENVIRONMENT_ID = process.env.RAILWAY_ENVIRONMENT_ID;
const SERVICE_ID = process.env.RAILWAY_SERVICE_ID;
const API_URL = process.env.RAILWAY_API_URL || 'https://backboard.railway.app/graphql/v2';

export const dynamic = 'force-dynamic';

export type DeploymentStatusPayload = {
  ok: boolean;
  status: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  url: string | null;
  gitSource?: { ref?: string; sha?: string; message?: string } | null;
  deploymentId?: string | null;
};

type DeploymentNode = {
  id?: string | null;
  status?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  url?: string | null;
  staticUrl?: string | null;
  meta?: unknown;
};

const LIST_DEPLOYMENTS_QUERY = `
  query WidgetDeployments($first: Int!, $input: DeploymentListInput!) {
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

  return ref || sha || message ? { ref, sha, message } : null;
}

export async function GET() {
  if (!RAILWAY_TOKEN || !PROJECT_ID || !ENVIRONMENT_ID || !SERVICE_ID) {
    return NextResponse.json({
      data: {
        ok: false,
        status: null,
        createdAt: null,
        updatedAt: null,
        url: null,
        deploymentId: null,
        error: 'Railway env not configured (RAILWAY_TOKEN, RAILWAY_PROJECT_ID, RAILWAY_ENVIRONMENT_ID, RAILWAY_SERVICE_ID)',
      } satisfies DeploymentStatusPayload & { error?: string },
    });
  }

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RAILWAY_TOKEN}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      body: JSON.stringify({
        query: LIST_DEPLOYMENTS_QUERY,
        variables: {
          first: 10,
          input: {
            projectId: PROJECT_ID,
            environmentId: ENVIRONMENT_ID,
            serviceId: SERVICE_ID,
          },
        },
      }),
    });

    if (!response.ok) {
      return NextResponse.json({
        data: {
          ok: false,
          status: null,
          createdAt: null,
          updatedAt: null,
          url: null,
          deploymentId: null,
          error: `Railway API ${response.status}`,
        },
      });
    }

    const payload = (await response.json()) as {
      data?: {
        deployments?: {
          edges?: Array<{ node?: DeploymentNode | null }>;
        };
      };
      errors?: Array<{ message?: string }>;
    };

    if (payload.errors?.length) {
      return NextResponse.json({
        data: {
          ok: false,
          status: null,
          createdAt: null,
          updatedAt: null,
          url: null,
          deploymentId: null,
          error: payload.errors[0]?.message || 'Railway GraphQL error',
        },
      });
    }

    const latest = (payload.data?.deployments?.edges || [])
      .map(edge => edge.node)
      .filter((node): node is DeploymentNode => Boolean(node))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())[0];

    if (!latest) {
      return NextResponse.json({
        data: {
          ok: true,
          status: null,
          createdAt: null,
          updatedAt: null,
          url: null,
        } satisfies DeploymentStatusPayload,
      });
    }

    const meta = normalizeMeta(latest.meta);

    return NextResponse.json({
      data: {
        ok: true,
        status: typeof latest.status === 'string' ? latest.status : null,
        createdAt: typeof latest.createdAt === 'string' ? latest.createdAt : null,
        updatedAt: typeof latest.updatedAt === 'string' ? latest.updatedAt : null,
        url: normalizeUrl(
          typeof latest.url === 'string' && latest.url
            ? latest.url
            : typeof latest.staticUrl === 'string'
              ? latest.staticUrl
              : null,
        ),
        gitSource: extractGitSource(meta),
        deploymentId: typeof latest.id === 'string' ? latest.id : null,
      } satisfies DeploymentStatusPayload,
    });
  } catch (error) {
    return NextResponse.json({
      data: {
        ok: false,
        status: null,
        createdAt: null,
        updatedAt: null,
        url: null,
        deploymentId: null,
        error: error instanceof Error ? error.message : 'fetch failed',
      },
    });
  }
}
