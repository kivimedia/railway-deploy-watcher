'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

/** How often to poll the status endpoint (ms). */
const POLL_MS = 30_000;

/** Shape returned by GET /api/deployments/status. */
export type RailwayDeploymentStatusPayload = {
  ok: boolean;
  /** Railway state: SUCCESS, FAILED, CRASHED, BUILDING, DEPLOYING, WAITING, QUEUED, ... */
  status: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  url: string | null;
  gitSource?: { ref?: string; sha?: string; message?: string } | null;
  deploymentId?: string | null;
  error?: string;
};

const RailwayDeploymentStatusContext = createContext<{
  status: RailwayDeploymentStatusPayload | null;
} | null>(null);

export type RailwayDeployStatusProviderProps = {
  children: ReactNode;
  /** Set to true to disable polling (e.g. on public pages). */
  disabled?: boolean;
  /** Override the default polling interval in milliseconds. */
  pollMs?: number;
};

/**
 * Wraps your app and polls /api/deployments/status every 30s.
 * All <RailwayDeployStatus /> components read from this context.
 */
export function RailwayDeployStatusProvider({
  children,
  disabled = false,
  pollMs = POLL_MS,
}: RailwayDeployStatusProviderProps) {
  const [status, setStatus] = useState<RailwayDeploymentStatusPayload | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/deployments/status', { credentials: 'include' });
      if (!res.ok) return;
      const json = await res.json();
      if (json.data) setStatus(json.data as RailwayDeploymentStatusPayload);
    } catch {
      /* network error - silently ignore */
    }
  }, []);

  useEffect(() => {
    if (disabled) return;
    loadStatus();
    const t = setInterval(loadStatus, pollMs);
    return () => clearInterval(t);
  }, [disabled, pollMs, loadStatus]);

  return (
    <RailwayDeploymentStatusContext.Provider value={{ status }}>
      {children}
    </RailwayDeploymentStatusContext.Provider>
  );
}

/**
 * Access the current Railway deployment status from any component.
 * Must be used within a <RailwayDeployStatusProvider>.
 */
export function useRailwayDeploymentStatus() {
  const ctx = useContext(RailwayDeploymentStatusContext);
  if (!ctx) {
    throw new Error('useRailwayDeploymentStatus must be used within <RailwayDeployStatusProvider>');
  }
  return ctx;
}
