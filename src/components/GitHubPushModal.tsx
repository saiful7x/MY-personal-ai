import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, GitBranch, LogOut, Upload, X } from 'lucide-react';
import type { GeneratedFile } from '../types/studio';

interface GitHubPushModalProps {
  isOpen: boolean;
  files: GeneratedFile[];
  onClose: () => void;
}

interface GitHubStatus {
  oauthConfigured: boolean;
  connected: boolean;
  username: string | null;
  callbackUrl: string;
}

export function GitHubPushModal({ isOpen, files, onClose }: GitHubPushModalProps) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [repoName, setRepoName] = useState('saiful69x-app');
  const [commitMessage, setCommitMessage] = useState('Auto-update files from SAIFUL 69X');
  const [isPrivate, setIsPrivate] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState('');
  const [pushedResult, setPushedResult] = useState<{
    repoUrl: string;
    filesPushed: Array<{ path: string; status: string }>;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/github/status');
      if (resp.ok) {
        const data = (await resp.json()) as GitHubStatus;
        setStatus(data);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    loadStatus();

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        loadStatus();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, loadStatus]);

  if (!isOpen) return null;

  const handleConnectGitHub = async () => {
    setError('');
    try {
      const resp = await fetch('/api/github/auth-url');
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setError(data.error || 'Failed to get GitHub OAuth URL.');
        return;
      }
      const popup = window.open(data.url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setError('Popup was blocked by the browser. Please allow popups and try again.');
      }
    } catch {
      setError('Failed to start GitHub connection.');
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/github/disconnect', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    setPushedResult(null);
    loadStatus();
  };

  const handlePush = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPushedResult(null);
    setPushing(true);
    try {
      const resp = await fetch('/api/github/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoName,
          isPrivate,
          commitMessage,
          files: files.map((f) => ({ path: f.path, content: f.content })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'GitHub push failed.');
        return;
      }
      setPushedResult(data);
    } catch {
      setError('Network error while pushing to GitHub.');
    } finally {
      setPushing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="max-w-lg w-full rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Push Files to GitHub
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub modal"
            className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!status?.oauthConfigured ? (
          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <p>
              To enable live GitHub OAuth auto-push, configure <code className="font-mono text-emerald-300">GITHUB_CLIENT_ID</code> and <code className="font-mono text-emerald-300">GITHUB_CLIENT_SECRET</code> in Settings &gt; Secrets with this callback URL:
            </p>
            <div className="p-2.5 rounded-md bg-[#0B0F17] border border-slate-800 font-mono text-[11px] text-amber-300 break-all">
              {status?.callbackUrl || `${window.location.origin}/auth/callback`}
            </div>
            <p className="text-slate-400">
              In the meantime, you can download any generated file directly from the Code view.
            </p>
          </div>
        ) : !status.connected ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              Connect your GitHub account to automatically create public repositories or update existing files directly from SAIFUL 69X.
            </p>
            <button
              type="button"
              onClick={handleConnectGitHub}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Connect GitHub Account
            </button>
          </div>
        ) : (
          <form onSubmit={handlePush} className="space-y-3.5">
            <div className="flex items-center justify-between text-xs bg-[#0B0F17] border border-slate-800 rounded-lg px-3 py-2">
              <span className="text-slate-300">
                Connected as <strong className="text-emerald-300">@{status.username}</strong>
              </span>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>

            <div className="space-y-1">
              <label htmlFor="gh-repo-name" className="block text-xs font-medium text-slate-300">
                Repository Name (creates automatically if new)
              </label>
              <input
                id="gh-repo-name"
                type="text"
                required
                value={repoName}
                onChange={(e) => setRepoName(e.target.value)}
                className="w-full bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 rounded-md px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="gh-commit-msg" className="block text-xs font-medium text-slate-300">
                Commit Message
              </label>
              <input
                id="gh-commit-msg"
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="w-full bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!isPrivate}
                  onChange={(e) => setIsPrivate(!e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                />
                Public repository
              </label>
              <span className="text-xs font-mono text-slate-400">
                {files.length} file(s) ready
              </span>
            </div>

            <button
              type="submit"
              disabled={pushing || files.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {pushing ? 'Pushing to GitHub...' : 'Push & Auto-Update Files'}
            </button>
          </form>
        )}

        {error && (
          <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-md px-3 py-2">
            {error}
          </p>
        )}

        {pushedResult && (
          <div className="rounded-lg border border-emerald-800/70 bg-emerald-950/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                Repository Updated
              </span>
              <a
                href={pushedResult.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:underline"
              >
                Open Repo
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <ul className="text-[11px] font-mono text-slate-300 space-y-0.5">
              {pushedResult.filesPushed.map((f) => (
                <li key={f.path}>
                  {f.status}: {f.path}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
