'use client';

import { useCallback, useEffect, useState } from 'react';

interface Deployment {
  id: string;
  status:
    | 'BUILDING'
    | 'DEPLOYING'
    | 'INITIALIZING'
    | 'WAITING'
    | 'QUEUED'
    | 'SUCCESS'
    | 'FAILED'
    | 'CRASHED'
    | 'SLEEPING'
    | 'SKIPPED'
    | 'REMOVED'
    | 'UNKNOWN';
  createdAt: string | null;
  updatedAt: string | null;
  url: string | null;
  gitSource?: {
    sha?: string | null;
    message?: string | null;
    ref?: string | null;
  };
}

interface DeploymentContext {
  projectId: string | null;
  environmentId: string | null;
  serviceId: string | null;
  serviceName: string | null;
}

interface LogLine {
  message?: string;
  severity?: string;
  timestamp?: string;
}

const STATE_STYLES: Record<string, { bg: string; text: string; dot: string; animate?: boolean }> = {
  SUCCESS: { bg: 'bg-emerald-100 dark:bg-emerald-900/30', text: 'text-emerald-700 dark:text-emerald-400', dot: 'bg-emerald-500' },
  SLEEPING: { bg: 'bg-emerald-100 dark:bg-emerald-900/20', text: 'text-emerald-700 dark:text-emerald-300', dot: 'bg-emerald-400' },
  BUILDING: { bg: 'bg-amber-100 dark:bg-amber-900/30', text: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500', animate: true },
  DEPLOYING: { bg: 'bg-amber-100 dark:bg-amber-900/30', text: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500', animate: true },
  INITIALIZING: { bg: 'bg-amber-100 dark:bg-amber-900/30', text: 'text-amber-700 dark:text-amber-400', dot: 'bg-amber-500', animate: true },
  WAITING: { bg: 'bg-blue-100 dark:bg-blue-900/30', text: 'text-blue-700 dark:text-blue-400', dot: 'bg-blue-500', animate: true },
  QUEUED: { bg: 'bg-blue-100 dark:bg-blue-900/30', text: 'text-blue-700 dark:text-blue-400', dot: 'bg-blue-500', animate: true },
  FAILED: { bg: 'bg-red-100 dark:bg-red-900/30', text: 'text-red-700 dark:text-red-400', dot: 'bg-red-500' },
  CRASHED: { bg: 'bg-red-100 dark:bg-red-900/30', text: 'text-red-700 dark:text-red-400', dot: 'bg-red-500' },
  SKIPPED: { bg: 'bg-gray-100 dark:bg-gray-800/50', text: 'text-gray-500 dark:text-gray-400', dot: 'bg-gray-400' },
  REMOVED: { bg: 'bg-gray-100 dark:bg-gray-800/50', text: 'text-gray-500 dark:text-gray-400', dot: 'bg-gray-400' },
  UNKNOWN: { bg: 'bg-gray-100 dark:bg-gray-800/50', text: 'text-gray-500 dark:text-gray-400', dot: 'bg-gray-400' },
};

function timeAgo(value: string | null): string {
  if (!value) return '-';
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return '-';
  const diff = Date.now() - timestamp;
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function deployDuration(d: Deployment): string {
  if (!d.createdAt || !d.updatedAt) return '-';
  const start = new Date(d.createdAt).getTime();
  const end = new Date(d.updatedAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '-';
  const secs = Math.floor((end - start) / 1000);
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

export default function DeploymentsPage() {
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [context, setContext] = useState<DeploymentContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);
  const [buildLogs, setBuildLogs] = useState<Record<string, string>>({});
  const [logLoading, setLogLoading] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchBuildLog = useCallback(async (deploymentId: string) => {
    setLogLoading(deploymentId);
    try {
      const res = await fetch(`/api/deployments?deploymentId=${deploymentId}`);
      if (!res.ok) throw new Error(`${res.status}`);
      const data = await res.json();
      const events: LogLine[] = data.logs || [];
      const lines = events
        .map((line: LogLine) => {
          const prefix = line.timestamp ? `[${new Date(line.timestamp).toLocaleTimeString()}] ` : '';
          return `${prefix}${line.message || ''}`.trim();
        })
        .filter(Boolean);
      const output = lines.slice(-200).join('\n');
      setBuildLogs(prev => ({ ...prev, [deploymentId]: output || 'No build logs available' }));
    } catch {
      setBuildLogs(prev => ({ ...prev, [deploymentId]: 'Failed to load build logs' }));
    } finally {
      setLogLoading(null);
    }
  }, []);

  const fetchDeployments = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`/api/deployments?${params}`);
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`${res.status}: ${body}`);
      }
      const data = await res.json();
      const deps: Deployment[] = data.deployments || [];
      setDeployments(deps);
      setContext(data.context || null);
      setLastUpdated(new Date());
      setError(null);

      const firstError = deps.find(d => d.status === 'FAILED' || d.status === 'CRASHED');
      if (firstError && !expandedLog) {
        setExpandedLog(firstError.id);
        fetchBuildLog(firstError.id);
      } else if (expandedLog) {
        fetchBuildLog(expandedLog);
      }
    } catch (e) {
      setError(`Failed to load deployments: ${e}`);
    } finally {
      setLoading(false);
    }
  }, [expandedLog, fetchBuildLog, statusFilter]);

  useEffect(() => {
    setLoading(true);
    fetchDeployments();
    const interval = setInterval(fetchDeployments, 15000);
    return () => clearInterval(interval);
  }, [fetchDeployments]);

  function toggleBuildLog(deploymentId: string) {
    if (expandedLog === deploymentId) {
      setExpandedLog(null);
      return;
    }
    setExpandedLog(deploymentId);
    fetchBuildLog(deploymentId);
  }

  function copyLogs(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const hasActiveBuilds = deployments.some(d =>
    d.status === 'BUILDING' ||
    d.status === 'DEPLOYING' ||
    d.status === 'INITIALIZING' ||
    d.status === 'WAITING' ||
    d.status === 'QUEUED',
  );
  const errorCount = deployments.filter(d => d.status === 'FAILED' || d.status === 'CRASHED').length;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 text-slate-900 dark:text-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold">Deployments</h1>
              {errorCount > 0 && (
                <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-xs font-medium px-2.5 py-1 rounded-full">
                  {errorCount} error{errorCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {lastUpdated ? `Updated ${timeAgo(lastUpdated.toISOString())}` : 'Loading...'}
              {hasActiveBuilds && (
                <span className="ml-2 text-amber-600 dark:text-amber-400 font-medium">
                  - Deployments in progress
                </span>
              )}
            </p>
            {context?.serviceName && (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                Service: {context.serviceName}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
            >
              <option value="">All States</option>
              <option value="BUILDING">Building</option>
              <option value="DEPLOYING">Deploying</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILED">Failed</option>
              <option value="CRASHED">Crashed</option>
              <option value="WAITING">Waiting</option>
              <option value="QUEUED">Queued</option>
              <option value="SLEEPING">Sleeping</option>
              <option value="SKIPPED">Skipped</option>
            </select>
            <button
              onClick={() => { setLoading(true); fetchDeployments(); }}
              className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700 rounded-lg p-4 mb-4 text-red-700 dark:text-red-400 text-sm font-mono whitespace-pre-wrap break-all">
            {error}
          </div>
        )}

        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="hidden md:flex items-center border-b border-gray-200 dark:border-slate-700 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            <div className="px-5 py-3 w-[120px] shrink-0">Status</div>
            <div className="px-5 py-3 w-[100px] shrink-0">Branch</div>
            <div className="px-5 py-3 flex-1 min-w-0">Commit</div>
            <div className="px-5 py-3 w-[180px] shrink-0">URL</div>
            <div className="px-5 py-3 w-[80px] shrink-0">Age</div>
            <div className="px-5 py-3 w-[80px] shrink-0">Duration</div>
            <div className="px-5 py-3 w-[60px] shrink-0">Logs</div>
          </div>

          {loading && deployments.length === 0 ? (
            <div className="px-5 py-12 text-center text-slate-400 dark:text-slate-500">Loading deployments...</div>
          ) : deployments.length === 0 ? (
            <div className="px-5 py-12 text-center text-slate-400 dark:text-slate-500">No deployments found</div>
          ) : deployments.map(d => {
            const style = STATE_STYLES[d.status] || STATE_STYLES.UNKNOWN;
            const isExpanded = expandedLog === d.id;
            const isError = d.status === 'FAILED' || d.status === 'CRASHED';
            return (
              <div key={d.id} className={`border-b border-gray-200 dark:border-slate-700 last:border-b-0 ${isError ? 'bg-red-50/50 dark:bg-red-900/10' : ''}`}>
                <div
                  className={`hidden md:flex items-center hover:bg-gray-50 dark:hover:bg-slate-700/50 transition-colors cursor-pointer ${isExpanded ? 'bg-gray-50/50 dark:bg-slate-700/30' : ''}`}
                  onClick={() => toggleBuildLog(d.id)}
                >
                  <div className="px-5 py-3 w-[120px] shrink-0">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${style.bg} ${style.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${style.dot} ${style.animate ? 'animate-pulse' : ''}`} />
                      {d.status}
                    </span>
                  </div>
                  <div className="px-5 py-3 text-sm w-[100px] shrink-0">
                    <code className="bg-gray-100 dark:bg-slate-700 px-1.5 py-0.5 rounded text-xs">
                      {d.gitSource?.ref || '-'}
                    </code>
                  </div>
                  <div className="px-5 py-3 text-sm text-slate-500 dark:text-slate-400 flex-1 min-w-0 truncate">
                    {d.gitSource?.sha && (
                      <code className="text-blue-500 text-xs mr-1.5">{d.gitSource.sha.slice(0, 7)}</code>
                    )}
                    {d.gitSource?.message || '-'}
                  </div>
                  <div className="px-5 py-3 w-[180px] shrink-0 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {d.url ? (
                      <a href={d.url} target="_blank" rel="noreferrer" className="text-blue-500 hover:underline">
                        {d.url.replace(/^https?:\/\//, '')}
                      </a>
                    ) : (
                      '-'
                    )}
                  </div>
                  <div className="px-5 py-3 text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap w-[80px] shrink-0">{timeAgo(d.createdAt)}</div>
                  <div className="px-5 py-3 text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap w-[80px] shrink-0">{deployDuration(d)}</div>
                  <div className="px-5 py-3 w-[60px] shrink-0 flex items-center justify-center">
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>

                <div className="md:hidden p-4 cursor-pointer" onClick={() => toggleBuildLog(d.id)}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-sm">{d.status}</span>
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${style.bg} ${style.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${style.dot} ${style.animate ? 'animate-pulse' : ''}`} />
                      {d.status}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex justify-between">
                      <span>Branch</span>
                      <code className="bg-gray-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">{d.gitSource?.ref || '-'}</code>
                    </div>
                    <div className="flex justify-between">
                      <span>URL</span>
                      <span className="truncate max-w-[200px]">{d.url ? d.url.replace(/^https?:\/\//, '') : '-'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Age</span>
                      <span>{timeAgo(d.createdAt)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Duration</span>
                      <span>{deployDuration(d)}</span>
                    </div>
                    {d.gitSource?.message && (
                      <p className="pt-1 text-slate-400 truncate">{d.gitSource.message}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-end mt-2">
                    <span className="text-slate-400 text-xs">
                      {isExpanded ? 'tap to collapse' : 'tap for logs'}
                    </span>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-gray-200 dark:border-slate-700 bg-slate-900 p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-slate-400 text-xs font-medium uppercase tracking-wider">Build Output</span>
                      <button
                        onClick={(e) => { e.stopPropagation(); copyLogs(buildLogs[d.id] || ''); }}
                        className="text-slate-400 hover:text-white text-xs transition-colors flex items-center gap-1"
                      >
                        {copied ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                    <div className="font-mono text-xs leading-relaxed max-h-[500px] overflow-auto rounded-lg bg-slate-950 p-3">
                      {logLoading === d.id ? (
                        <div className="text-slate-400 animate-pulse">Loading build logs...</div>
                      ) : (
                        <pre className="whitespace-pre-wrap break-all text-green-400">
                          {buildLogs[d.id] || 'No logs available'}
                        </pre>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 text-center text-xs text-slate-400 dark:text-slate-600">
          Auto-refreshes every 15s - {deployments.length} deployments - click any row for build logs
        </div>
      </div>
    </div>
  );
}
