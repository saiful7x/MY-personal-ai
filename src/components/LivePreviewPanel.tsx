import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileArchive,
  GitBranch,
  Lock,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import type { GeneratedFile, StudioGlobalConfig } from '../types/studio';
import { buildPreviewHtml } from '../utils/codeExtractor';

interface LivePreviewPanelProps {
  files: GeneratedFile[];
  isVip: boolean;
  config: StudioGlobalConfig;
  onOpenGitHubPush: () => void;
  onRunVipBooster: (instruction: string) => void;
  onRequireVipForAction: (featureLabel: string) => void;
}

export function LivePreviewPanel({
  files,
  isVip,
  config,
  onOpenGitHubPush,
  onRunVipBooster,
  onRequireVipForAction,
}: LivePreviewPanelProps) {
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [viewTab, setViewTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [zipping, setZipping] = useState(false);

  const previewHtml = useMemo(() => buildPreviewHtml(files), [files]);
  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0] ?? null;
  const effectiveTab = viewTab === 'preview' && previewHtml ? 'preview' : 'code';

  const vipGold = isVip && config.vipFeatures.royalGoldTheme;

  const handleCopy = async () => {
    if (!activeFile) return;
    if (!isVip) {
      onRequireVipForAction('Code Copy');
      return;
    }
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    if (!activeFile) return;
    if (!isVip) {
      onRequireVipForAction('File Download');
      return;
    }
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop() || 'code.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    if (files.length === 0) return;
    if (!isVip) {
      onRequireVipForAction('ZIP Project Download');
      return;
    }
    setZipping(true);
    try {
      const zip = new JSZip();
      for (const f of files) {
        const cleanPath = f.path.replace(/^\/+/, '');
        zip.file(cleanPath, f.content);
      }
      zip.file(
        'README.md',
        `# ${config.aiName} Project Export\n\nGenerated with ${config.aiName} (Created by ${config.creatorName}).\nFiles included: ${files.map((f) => f.path).join(', ')}\n`
      );
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${config.aiName.toLowerCase().replace(/\s+/g, '-')}-project.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setZipping(false);
    }
  };

  if (files.length === 0) {
    return (
      <div
        className={`h-full flex flex-col items-center justify-center p-6 text-center ${
          vipGold ? 'bg-[#08090E]' : 'bg-[#0B0F17]'
        }`}
      >
        <div
          className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-3.5 ${
            vipGold
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}
        >
          <Code2 className="w-6 h-6" />
        </div>
        <p className="text-sm font-semibold text-slate-100">
          Live App & Code Workspace
        </p>
        <p className="text-xs text-slate-400 max-w-xs mt-1.5 leading-relaxed">
          Ask {config.aiName} to build an app or website. Live preview, code viewer, VIP ZIP export, and GitHub auto-push appear here.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`${
        fullscreen ? 'fixed inset-0 z-50 flex flex-col' : 'h-full flex flex-col'
      } ${vipGold ? 'bg-[#08090E]' : 'bg-[#0B0F17]'}`}
    >
      {/* Top Toolbar */}
      <div
        className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
          vipGold ? 'bg-[#0E1018] border-amber-500/20' : 'bg-[#111827] border-slate-800'
        }`}
      >
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#090C13] border border-slate-800">
          {previewHtml && (
            <button
              type="button"
              onClick={() => setViewTab('preview')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                effectiveTab === 'preview'
                  ? vipGold
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Live Preview
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewTab('code')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              effectiveTab === 'code'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Files ({files.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {config.vipFeatures.bundleExport && (
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={zipping}
              title={isVip ? 'Download full project as .zip' : 'VIP required to download ZIP'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isVip
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200'
                  : 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              {isVip ? <FileArchive className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}
              {zipping ? 'Zipping...' : 'Download ZIP'}
            </button>
          )}

          {isVip && config.vipFeatures.fullscreenPreview && previewHtml && (
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              title={fullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 cursor-pointer"
            >
              {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGitHubPush}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GitBranch className={`w-3.5 h-3.5 ${vipGold ? 'text-amber-400' : 'text-emerald-400'}`} />
            GitHub
          </button>
        </div>
      </div>

      {/* VIP Secret Code Boosters Bar */}
      {isVip && config.vipFeatures.codeBoosters && (
        <div className="px-3.5 py-2 border-b border-amber-500/20 bg-amber-500/[0.05] flex items-center gap-2 overflow-x-auto term-scroll shrink-0">
          <span className="text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
            VIP Boosters:
          </span>
          <button
            type="button"
            onClick={() =>
              onRunVipBooster(
                'Upgrade the UI design of the current app/website to make it ultra-modern, animated, crisp, and visually balanced while keeping all features working.'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#12141E] hover:bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            Polish UI
          </button>
          <button
            type="button"
            onClick={() =>
              onRunVipBooster(
                'Audit the current code for any bugs, edge cases, or security flaws, fix them cleanly, and return the updated runnable files.'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#12141E] hover:bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldAlert className="w-3 h-3" />
            Bug & Security Fix
          </button>
          <button
            type="button"
            onClick={() =>
              onRunVipBooster(
                'Make the current app 100% mobile-responsive with touch-friendly controls and clean desktop layout.'
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#12141E] hover:bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="w-3 h-3" />
            Mobile Fix
          </button>
        </div>
      )}

      {/* Main Content */}
      {effectiveTab === 'preview' && previewHtml ? (
        <div className="flex-1 min-h-0 bg-white">
          <iframe
            title={`${config.aiName} Live App Preview`}
            srcDoc={previewHtml}
            sandbox="allow-scripts allow-forms allow-modals"
            className="w-full h-full border-0"
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* File Tabs */}
          <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 bg-[#0E1420] shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto term-scroll">
              {files.map((f) => {
                const isActive = activeFile?.path === f.path;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => setSelectedPath(f.path)}
                    className={`px-2.5 py-1 rounded font-mono text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? vipGold
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'bg-slate-800 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f.path}
                  </button>
                );
              })}
            </div>

            {activeFile && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  title={isVip ? 'Copy file code' : 'VIP required to copy code'}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : isVip ? (
                    <Copy className="w-3.5 h-3.5" />
                  ) : (
                    <Lock className="w-3 h-3 text-amber-400" />
                  )}
                  Copy
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  title={isVip ? 'Download file' : 'VIP required to download file'}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  {isVip ? (
                    <Download className="w-3.5 h-3.5" />
                  ) : (
                    <Lock className="w-3 h-3 text-amber-400" />
                  )}
                  File
                </button>
              </div>
            )}
          </div>

          {/* Code Viewer */}
          <div className="flex-1 overflow-auto term-scroll p-4 font-mono text-xs leading-relaxed text-slate-200 select-none sm:select-text">
            <pre
              onCopy={(e) => {
                if (!isVip) {
                  e.preventDefault();
                  onRequireVipForAction('Code Copy');
                }
              }}
              className="whitespace-pre-wrap break-words"
            >
              {activeFile?.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
