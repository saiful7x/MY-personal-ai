import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Crown,
  ImagePlus,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  GameVipRank,
  KeyType,
  StudioGlobalConfig,
  StudioMode,
  StudioSessionState,
  VipFeatureFlags,
  VipKeyItem,
} from '../types/studio';
import {
  getActiveApiBaseUrl,
  isBackendUnreachableError,
  isStandaloneNativeApp,
  setCustomApiBaseUrl,
} from '../utils/apiUrl';
import {
  localAdminChangePasscode,
  localAdminCreateVipKey,
  localAdminDeleteKey,
  localAdminGetDashboard,
  localAdminLogin,
  localAdminSaveConfig,
  localAdminToggleKeyStatus,
  localAdminUpdateSession,
} from '../utils/apkLocalStore';

interface HiddenAdminModalProps {
  isOpen: boolean;
  onConfigUpdated: (config: StudioGlobalConfig) => void;
  onSessionUpdated: (session: StudioSessionState) => void;
  onClose: () => void;
}

type AdminTab = 'controls' | 'keys' | 'sessions' | 'security';

interface AdminStats {
  totalSessions: number;
  vipSessions: number;
  gameVipSessions?: number;
  activeKeys: number;
  totalTokensToday: number;
}

const MODE_LABELS: Array<{ id: StudioMode; label: string }> = [
  { id: 'app_builder', label: 'App Builder' },
  { id: 'website_maker', label: 'Website Maker' },
  { id: 'coding_tutor', label: 'Learn Coding' },
  { id: 'general_chat', label: 'AI Chat' },
  { id: 'game_developer', label: 'Game Developer' },
  { id: 'ai_agent', label: 'AI Agent' },
];

const VIP_FEATURE_LABELS: Array<{ id: keyof VipFeatureFlags; label: string }> = [
  { id: 'royalGoldTheme', label: 'Royal Obsidian & Gold UI' },
  { id: 'aiCalling', label: 'Live AI Voice Calling' },
  { id: 'aiGames', label: 'VIP AI Games Arena' },
  { id: 'ttsVoiceReply', label: 'AI Studio Voice (TTS)' },
  { id: 'codeBoosters', label: 'Pro Code Boosters' },
  { id: 'promptVault', label: 'Prompt Power Vault' },
  { id: 'fullscreenPreview', label: 'Fullscreen App Preview' },
  { id: 'bundleExport', label: 'ZIP & Bundle Export' },
];

const DURATION_OPTIONS: Array<{ label: string; hours: number | null }> = [
  { label: '1 Hour', hours: 1 },
  { label: '1 Day (24h)', hours: 24 },
  { label: '7 Days', hours: 168 },
  { label: '30 Days', hours: 720 },
  { label: '90 Days', hours: 2160 },
  { label: 'Lifetime (No Expiry)', hours: null },
];

function formatDurationLabel(hours: number | null | undefined): string {
  if (!hours) return 'Lifetime';
  if (hours < 24) return `${hours}h`;
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days}d`;
}

function formatExpiryRemaining(expiresAt: number | null | undefined): string {
  if (!expiresAt) return 'Lifetime';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expired';
  const hours = Math.floor(diff / 3600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h left`;
  const mins = Math.floor((diff % 3600_000) / 60_000);
  return hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`;
}

export function HiddenAdminModal({
  isOpen,
  onConfigUpdated,
  onSessionUpdated,
  onClose,
}: HiddenAdminModalProps) {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [needsClaim, setNeedsClaim] = useState(false);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [loadingAuth, setLoadingAuth] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('controls');
  const [configDraft, setConfigDraft] = useState<StudioGlobalConfig | null>(null);
  const [keys, setKeys] = useState<VipKeyItem[]>([]);
  const [sessions, setSessions] = useState<StudioSessionState[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);

  const [newKeyType, setNewKeyType] = useState<KeyType>('chat_vip');
  const [newGameRank, setNewGameRank] = useState<'vip' | 'vip_max' | 'ultra_vip'>('vip');
  const [keyDurationHours, setKeyDurationHours] = useState<string>('168');
  const [customCode, setCustomCode] = useState('');
  const [keyNote, setKeyNote] = useState('');
  const [keyLimit, setKeyLimit] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');

  const [sessionGrantHours, setSessionGrantHours] = useState<string>('168');

  const [newPasscode, setNewPasscode] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [panelMsg, setPanelMsg] = useState('');
  const [panelError, setPanelError] = useState('');
  const [serverUrlDraft, setServerUrlDraft] = useState(() => getActiveApiBaseUrl());
  const [serverUrlSavedMsg, setServerUrlSavedMsg] = useState('');
  const [apkLocalMode, setApkLocalMode] = useState(false);
  const isNativeApk = isStandaloneNativeApp();

  const checkAdminStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/admin/status', {
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
      });
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && contentType.includes('application/json')) {
        const data = (await resp.json()) as {
          needsClaim: boolean;
          hasEnvPasscode: boolean;
          authenticated: boolean;
        };
        setApkLocalMode(false);
        setNeedsClaim(data.needsClaim);
        setHasEnvPasscode(data.hasEnvPasscode);
        if (!data.authenticated && adminToken && !adminToken.startsWith('apk_local_')) {
          setAdminToken(null);
        }
        return;
      }
      if (isNativeApk) {
        setApkLocalMode(true);
        setNeedsClaim(false);
      }
    } catch {
      if (isNativeApk) {
        setApkLocalMode(true);
        setNeedsClaim(false);
      }
    }
  }, [adminToken, isNativeApk]);

  const loadDashboard = useCallback(async () => {
    if (!adminToken) return;
    setPanelError('');
    if (apkLocalMode || adminToken.startsWith('apk_local_')) {
      const localData = localAdminGetDashboard();
      setConfigDraft(localData.config);
      setKeys(localData.vipKeys);
      setSessions(localData.sessions);
      setStats(localData.stats);
      return;
    }
    try {
      const resp = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!resp.ok) {
        if (resp.status === 401) setAdminToken(null);
        return;
      }
      const data = (await resp.json()) as {
        config: StudioGlobalConfig;
        vipKeys: VipKeyItem[];
        sessions: StudioSessionState[];
        stats: AdminStats;
      };
      setConfigDraft(data.config);
      setKeys(data.vipKeys);
      setSessions(data.sessions);
      setStats(data.stats);
    } catch {
      if (isNativeApk) {
        setApkLocalMode(true);
        const localData = localAdminGetDashboard();
        setConfigDraft(localData.config);
        setKeys(localData.vipKeys);
        setSessions(localData.sessions);
        setStats(localData.stats);
      } else {
        setPanelError('Failed to load admin control dashboard.');
      }
    }
  }, [adminToken, apkLocalMode, isNativeApk]);

  useEffect(() => {
    if (!isOpen) return;
    checkAdminStatus();
  }, [isOpen, checkAdminStatus]);

  useEffect(() => {
    if (isOpen && adminToken) {
      loadDashboard();
    }
  }, [isOpen, adminToken, loadDashboard]);

  if (!isOpen) return null;

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setLoadingAuth(true);
    try {
      if (apkLocalMode) {
        const res = await localAdminLogin(passcode);
        setAdminToken(res.token);
        setPasscode('');
        setNeedsClaim(false);
        return;
      }

      const endpoint = needsClaim ? '/api/admin/claim' : '/api/admin/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ passcode }),
      });

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (
        isNativeApk &&
        (resp.status === 404 || resp.status === 405 || !contentType.includes('application/json'))
      ) {
        setApkLocalMode(true);
        const res = await localAdminLogin(passcode);
        setAdminToken(res.token);
        setPasscode('');
        setNeedsClaim(false);
        return;
      }

      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || 'Invalid passcode.');
        return;
      }
      setAdminToken(data.token);
      setPasscode('');
      setNeedsClaim(false);
    } catch (err) {
      if (isNativeApk && isBackendUnreachableError(err)) {
        try {
          setApkLocalMode(true);
          const res = await localAdminLogin(passcode);
          setAdminToken(res.token);
          setPasscode('');
          setNeedsClaim(false);
          return;
        } catch (localErr) {
          setAuthError(localErr instanceof Error ? localErr.message : 'Invalid passcode.');
          return;
        }
      }
      setAuthError(
        err instanceof Error ? err.message : 'Invalid passcode.'
      );
    } finally {
      setLoadingAuth(false);
    }
  };

  const handleSaveServerUrl = () => {
    setCustomApiBaseUrl(serverUrlDraft);
    setApkLocalMode(false);
    setServerUrlSavedMsg(
      serverUrlDraft.trim()
        ? 'Server URL updated! Checking connection...'
        : 'Cleared! Using Built-in APK Local Mode.'
    );
    setTimeout(() => setServerUrlSavedMsg(''), 2500);
    checkAdminStatus();
  };

  const handleClearServerUrl = () => {
    setServerUrlDraft('');
    setCustomApiBaseUrl('');
    setApkLocalMode(true);
    setAuthError('');
    setServerUrlSavedMsg('Cleared! Built-in APK Mode active — enter SAIFUL above.');
    setTimeout(() => setServerUrlSavedMsg(''), 3000);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !configDraft) return;
    setSavingConfig(true);
    setPanelMsg('');
    setPanelError('');
    try {
      if (apkLocalMode || adminToken.startsWith('apk_local_')) {
        const saved = localAdminSaveConfig(configDraft);
        setConfigDraft(saved);
        onConfigUpdated(saved);
        setPanelMsg('All app settings, photo quotas, and features saved locally in APK.');
        await loadDashboard();
        return;
      }
      const resp = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(configDraft),
      });
      const data = (await resp.json()) as { config?: StudioGlobalConfig; error?: string };
      if (!resp.ok || !data.config) {
        setPanelError(data.error || 'Failed to save configuration.');
        return;
      }
      setConfigDraft(data.config);
      onConfigUpdated(data.config);
      setPanelMsg('All app settings, photo quotas, and features updated live.');
      await loadDashboard();
    } catch {
      setPanelError('Network error saving settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateVipKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setCreatingKey(true);
    setPanelMsg('');
    setPanelError('');
    try {
      const parsedLimit = Number(keyLimit);
      const parsedHours = keyDurationHours === 'lifetime' ? null : Number(keyDurationHours);

      if (apkLocalMode || adminToken.startsWith('apk_local_')) {
        const created = localAdminCreateVipKey({
          keyType: newKeyType,
          gameRank: newKeyType === 'game_vip' ? newGameRank : undefined,
          durationHours:
            parsedHours !== null && Number.isFinite(parsedHours) && parsedHours > 0
              ? parsedHours
              : null,
          customCode: customCode.trim() || undefined,
          note: keyNote.trim() || undefined,
          dailyLimit: Number.isFinite(parsedLimit) && parsedLimit >= 10000 ? parsedLimit : undefined,
        });
        setCustomCode('');
        setKeyNote('');
        setKeyLimit('');
        const createdRankLabel =
          created.gameRank === 'ultra_vip'
            ? '3D Game Ultra VIP'
            : created.gameRank === 'vip_max'
            ? '3D Game VIP Max'
            : '3D Game VIP';
        setPanelMsg(
          `Created ${created.keyType === 'game_vip' ? createdRankLabel : 'Chat VIP'} key: ${created.code} (${formatDurationLabel(created.durationHours)})`
        );
        await loadDashboard();
        return;
      }

      const resp = await fetch('/api/admin/vip-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          keyType: newKeyType,
          gameRank: newKeyType === 'game_vip' ? newGameRank : undefined,
          durationHours:
            parsedHours !== null && Number.isFinite(parsedHours) && parsedHours > 0
              ? parsedHours
              : null,
          customCode: customCode.trim() || undefined,
          note: keyNote.trim() || undefined,
          dailyLimit: Number.isFinite(parsedLimit) && parsedLimit >= 10000 ? parsedLimit : undefined,
        }),
      });
      const data = (await resp.json()) as { key?: VipKeyItem; error?: string };
      if (!resp.ok || !data.key) {
        setPanelError(data.error || 'Failed to create VIP key.');
        return;
      }
      setCustomCode('');
      setKeyNote('');
      setKeyLimit('');
      const createdRankLabel =
        data.key.gameRank === 'ultra_vip'
          ? '3D Game Ultra VIP'
          : data.key.gameRank === 'vip_max'
          ? '3D Game VIP Max'
          : '3D Game VIP';
      setPanelMsg(
        `Created ${data.key.keyType === 'game_vip' ? createdRankLabel : 'Chat VIP'} key: ${data.key.code} (${formatDurationLabel(data.key.durationHours)})`
      );
      await loadDashboard();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Network error creating VIP key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleToggleKeyStatus = async (item: VipKeyItem) => {
    if (!adminToken) return;
    const nextStatus = item.status === 'active' ? 'revoked' : 'active';
    if (apkLocalMode || adminToken.startsWith('apk_local_')) {
      localAdminToggleKeyStatus(item.code, nextStatus);
      await loadDashboard();
      return;
    }
    await fetch(`/api/admin/vip-keys/${encodeURIComponent(item.code)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadDashboard();
  };

  const handleDeleteKey = async (code: string) => {
    if (!adminToken) return;
    if (apkLocalMode || adminToken.startsWith('apk_local_')) {
      localAdminDeleteKey(code);
      await loadDashboard();
      return;
    }
    await fetch(`/api/admin/vip-keys/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    await loadDashboard();
  };

  const handleSessionAction = async (
    sid: string,
    payload: {
      plan?: 'normal' | 'vip';
      vipDurationHours?: number | null;
      gameVipPlan?: boolean;
      gameVipRank?: GameVipRank;
      gameVipDurationHours?: number | null;
      resetTokens?: boolean;
      resetPhotos?: boolean;
    }
  ) => {
    if (!adminToken) return;
    if (apkLocalMode || adminToken.startsWith('apk_local_')) {
      const updated = localAdminUpdateSession(sid, payload);
      onSessionUpdated(updated);
      await loadDashboard();
      return;
    }
    const resp = await fetch(`/api/admin/sessions/${encodeURIComponent(sid)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { session?: StudioSessionState };
      if (data.session) onSessionUpdated(data.session);
      await loadDashboard();
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setPanelMsg('');
    setPanelError('');
    if (apkLocalMode || adminToken.startsWith('apk_local_')) {
      try {
        await localAdminChangePasscode(newPasscode);
        setNewPasscode('');
        setPanelMsg('Local APK admin passcode updated.');
      } catch (err) {
        setPanelError(err instanceof Error ? err.message : 'Could not update passcode.');
      }
      return;
    }
    const resp = await fetch('/api/admin/change-passcode', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ newPasscode }),
    });
    const data = (await resp.json()) as { ok?: boolean; error?: string };
    if (!resp.ok) {
      setPanelError(data.error || 'Could not update passcode.');
      return;
    }
    setNewPasscode('');
    setPanelMsg('Admin passcode updated.');
  };

  const handleLockAdmin = async () => {
    if (adminToken && !apkLocalMode && !adminToken.startsWith('apk_local_')) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // ignore
      }
    }
    setAdminToken(null);
    onClose();
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1500);
    } catch {
      // ignore
    }
  };

  const parsedSessionDuration =
    sessionGrantHours === 'lifetime' ? null : Number(sessionGrantHours) || 168;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="max-w-4xl w-full max-h-[92vh] overflow-y-auto term-scroll rounded-2xl border border-slate-800 bg-[#0F1420] p-5 sm:p-6 space-y-5 shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Lock className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm sm:text-base font-bold text-slate-100">
              Master Control Panel
            </h2>
            {apkLocalMode && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-semibold text-emerald-300">
                APK Local Mode
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {adminToken && (
              <button
                type="button"
                onClick={loadDashboard}
                title="Refresh data"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!adminToken ? (
          <form onSubmit={handlePasscodeSubmit} className="space-y-3.5 max-w-md mx-auto py-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              {apkLocalMode
                ? 'APK Local Mode active: Enter your admin passcode (SAIFUL) to unlock device controls, VIP keys, and 3D Game VIP keys.'
                : needsClaim
                ? 'First-run setup: Set your private admin passcode to control AI settings, VIP keys, photo quotas, and 3D Game VIP keys (or set ADMIN_PASSCODE in Settings > Secrets).'
                : 'Enter your admin passcode to unlock full app control.'}
            </p>
            <input
              type="password"
              required
              autoFocus
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={needsClaim ? 'Create passcode (min 4 chars)' : 'Enter admin passcode'}
              className="w-full bg-[#090C13] border border-slate-700 focus:border-amber-400 rounded-lg px-3.5 py-2.5 text-xs font-mono text-slate-100 focus:outline-none"
            />
            {authError && <p className="text-xs text-rose-400">{authError}</p>}
            <button
              type="submit"
              disabled={loadingAuth}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 transition-colors cursor-pointer"
            >
              {loadingAuth
                ? 'Verifying...'
                : needsClaim
                ? 'Claim Passcode & Open Control Center'
                : 'Unlock Control Center'}
            </button>

            {isNativeApk && (
              <div className="pt-3 mt-2 border-t border-slate-800 space-y-2">
                <label className="block text-[11px] font-semibold text-slate-300">
                  Live Server URL (Optional — Render / Cloud Run / Railway)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="url"
                    value={serverUrlDraft}
                    onChange={(e) => setServerUrlDraft(e.target.value)}
                    placeholder="Leave empty for Built-in APK Mode"
                    className="flex-1 min-w-[180px] bg-[#090C13] border border-slate-700 focus:border-emerald-400 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveServerUrl}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-emerald-300 cursor-pointer shrink-0"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={handleClearServerUrl}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer shrink-0"
                  >
                    Clear
                  </button>
                </div>
                {/github\.io/i.test(serverUrlDraft) && (
                  <p className="text-[11px] text-amber-300 leading-relaxed">
                    GitHub Pages (github.io) শুধু static site, এখানে Node.js server চলে না। এটি Clear করে বিল্ট-ইন APK মোড ব্যবহার করুন (অথবা Render/Cloud Run URL দিন)।
                  </p>
                )}
                {serverUrlSavedMsg && (
                  <p className="text-[11px] text-emerald-400">{serverUrlSavedMsg}</p>
                )}
              </div>
            )}
          </form>
        ) : (
          <div className="space-y-5">
            {/* KPI Summary Row */}
            {stats && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3">
                  <p className="text-[11px] text-slate-400">Sessions</p>
                  <p className="text-base font-mono font-bold text-slate-100 tabular-nums">
                    {stats.totalSessions}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3">
                  <p className="text-[11px] text-slate-400">Chat VIP</p>
                  <p className="text-base font-mono font-bold text-amber-300 tabular-nums">
                    {stats.vipSessions}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3">
                  <p className="text-[11px] text-slate-400">3D Game VIP</p>
                  <p className="text-base font-mono font-bold text-violet-300 tabular-nums">
                    {stats.gameVipSessions ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3">
                  <p className="text-[11px] text-slate-400">Active Keys</p>
                  <p className="text-base font-mono font-bold text-emerald-300 tabular-nums">
                    {stats.activeKeys}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3 col-span-2 sm:col-span-1">
                  <p className="text-[11px] text-slate-400">Tokens Today</p>
                  <p className="text-base font-mono font-bold text-sky-300 tabular-nums">
                    {stats.totalTokensToday.toLocaleString()}
                  </p>
                </div>
              </div>
            )}

            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#090D16] border border-slate-800">
              {(
                [
                  { id: 'controls', label: 'App, AI & Photos', Icon: Settings },
                  { id: 'keys', label: 'VIP & 3D Game Keys', Icon: KeyRound },
                  { id: 'sessions', label: 'Users & Downgrade', Icon: Users },
                  { id: 'security', label: 'Security', Icon: ShieldCheck },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    setPanelMsg('');
                    setPanelError('');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {panelMsg && (
              <p className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/70 rounded-lg px-3 py-2">
                {panelMsg}
              </p>
            )}
            {panelError && (
              <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                {panelError}
              </p>
            )}

            {/* Tab 1: Full App, Photo Quotas & AI Controls */}
            {activeTab === 'controls' && configDraft && (
              <form onSubmit={handleSaveConfig} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-300">
                      AI Brand Name
                    </label>
                    <input
                      type="text"
                      value={configDraft.aiName}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, aiName: e.target.value })
                      }
                      className="w-full bg-[#090D16] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-300">
                      Creator / Owner Name
                    </label>
                    <input
                      type="text"
                      value={configDraft.creatorName}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, creatorName: e.target.value })
                      }
                      className="w-full bg-[#090D16] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-300">
                      Normal Daily Token Limit
                    </label>
                    <input
                      type="number"
                      min={1000}
                      max={100000000}
                      value={configDraft.normalDailyLimit}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          normalDailyLimit: Number(e.target.value) || 200000,
                        })
                      }
                      className="w-full bg-[#090D16] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-300">
                      VIP Daily Token Limit
                    </label>
                    <input
                      type="number"
                      min={10000}
                      max={100000000}
                      value={configDraft.vipDailyLimit}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          vipDailyLimit: Number(e.target.value) || 10000000,
                        })
                      }
                      className="w-full bg-[#090D16] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Photo Creation Quota Controls */}
                <div className="rounded-xl border border-emerald-500/25 bg-[#090D16] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <ImagePlus className="w-3.5 h-3.5" />
                      AI Photo Creation Quotas (Normal vs VIP)
                    </span>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <span>Enabled</span>
                      <input
                        type="checkbox"
                        checked={configDraft.photoCreateEnabled}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            photoCreateEnabled: e.target.checked,
                          })
                        }
                        className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        Normal Max Photos
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={configDraft.normalPhotoLimit}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            normalPhotoLimit: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        Normal Window (Hrs)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={168}
                        value={configDraft.normalPhotoWindowHours}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            normalPhotoWindowHours: Math.max(1, Number(e.target.value) || 5),
                          })
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-amber-300/90">
                        VIP Photos (0=Unlim)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={configDraft.vipPhotoLimit}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            vipPhotoLimit: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-amber-200"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-amber-300/90">
                        VIP Window (Hrs)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={168}
                        value={configDraft.vipPhotoWindowHours}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            vipPhotoWindowHours: Math.max(1, Number(e.target.value) || 5),
                          })
                        }
                        className="w-full bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-amber-200"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-300">
                    Global System Instruction Override (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={configDraft.customSystemInstruction}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        customSystemInstruction: e.target.value,
                      })
                    }
                    placeholder="Add custom rules, tone, or behavior applied to every AI response..."
                    className="w-full bg-[#090D16] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-300">
                    Global Announcement Banner
                  </label>
                  <input
                    type="text"
                    value={configDraft.announcementBanner}
                    onChange={(e) =>
                      setConfigDraft({
                        ...configDraft,
                        announcementBanner: e.target.value,
                      })
                    }
                    placeholder="e.g. Welcome to SAIFUL 69X! Contact admin for VIP & 3D Game keys."
                    className="w-full bg-[#090D16] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                  />
                </div>

                {/* Feature & Mode Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-slate-200">
                      Studio Modes & Voice
                    </p>
                    {MODE_LABELS.map((m) => (
                      <label
                        key={m.id}
                        className="flex items-center justify-between text-xs text-slate-300 cursor-pointer"
                      >
                        <span>{m.label}</span>
                        <input
                          type="checkbox"
                          checked={configDraft.enabledModes[m.id]}
                          onChange={(e) =>
                            setConfigDraft({
                              ...configDraft,
                              enabledModes: {
                                ...configDraft.enabledModes,
                                [m.id]: e.target.checked,
                              },
                            })
                          }
                          className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                        />
                      </label>
                    ))}
                    <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-1 border-t border-slate-800">
                      <span>Voice Recorder & Speech-to-Text</span>
                      <input
                        type="checkbox"
                        checked={configDraft.voiceInputEnabled}
                        onChange={(e) =>
                          setConfigDraft({
                            ...configDraft,
                            voiceInputEnabled: e.target.checked,
                          })
                        }
                        className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3.5 space-y-2">
                    <p className="text-xs font-semibold text-amber-300">
                      VIP Secret Features Control
                    </p>
                    {VIP_FEATURE_LABELS.map((f) => (
                      <label
                        key={f.id}
                        className="flex items-center justify-between text-xs text-slate-300 cursor-pointer"
                      >
                        <span>{f.label}</span>
                        <input
                          type="checkbox"
                          checked={configDraft.vipFeatures[f.id]}
                          onChange={(e) =>
                            setConfigDraft({
                              ...configDraft,
                              vipFeatures: {
                                ...configDraft.vipFeatures,
                                [f.id]: e.target.checked,
                              },
                            })
                          }
                          className="rounded border-slate-700 bg-slate-900 text-amber-500"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Maintenance Toggle */}
                <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3.5 space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold text-rose-300 cursor-pointer">
                    <span>Maintenance Mode (Pause AI chat for all users)</span>
                    <input
                      type="checkbox"
                      checked={configDraft.maintenanceMode}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          maintenanceMode: e.target.checked,
                        })
                      }
                      className="rounded border-slate-700 bg-slate-900 text-rose-500"
                    />
                  </label>
                  {configDraft.maintenanceMode && (
                    <input
                      type="text"
                      value={configDraft.maintenanceMessage}
                      onChange={(e) =>
                        setConfigDraft({
                          ...configDraft,
                          maintenanceMessage: e.target.value,
                        })
                      }
                      className="w-full bg-[#111827] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                    />
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingConfig}
                  className="inline-flex items-center gap-2 py-2.5 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {savingConfig ? 'Saving Settings...' : 'Save & Apply Live Changes'}
                </button>
              </form>
            )}

            {/* Tab 2: VIP Keys & 3D Game VIP Keys with Expiry */}
            {activeTab === 'keys' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateVipKey}
                  className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
                      <KeyRound className="w-4 h-4" />
                      Generate VIP Key with Expiry (Meyad)
                    </span>
                  </div>

                  {/* Key Type Switcher */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewKeyType('chat_vip')}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        newKeyType === 'chat_vip'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#111827] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      VIP Chat Key
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewKeyType('game_vip')}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        newKeyType === 'game_vip'
                          ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                          : 'bg-[#111827] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Box className="w-3.5 h-3.5" />
                      3D Game Build Key
                    </button>
                  </div>

                  {newKeyType === 'game_vip' && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] text-violet-300 font-medium">
                        3D Game VIP Rank Tier
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'vip', label: 'VIP', desc: '3 Models · Fast' },
                            { id: 'vip_max', label: 'VIP Max', desc: '10 Models · Pro' },
                            { id: 'ultra_vip', label: 'Ultra VIP', desc: '99 Models · Secret Dock' },
                          ] as const
                        ).map((tier) => (
                          <button
                            key={tier.id}
                            type="button"
                            onClick={() => setNewGameRank(tier.id)}
                            className={`py-2 px-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                              newGameRank === tier.id
                                ? tier.id === 'ultra_vip'
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                  : tier.id === 'vip_max'
                                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                  : 'bg-violet-500/20 border-violet-400 text-violet-200'
                                : 'bg-[#111827] border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <div className="text-[11px] font-bold">{tier.label}</div>
                            <div className="text-[10px] opacity-80 truncate">{tier.desc}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        Expiry Duration (Meyad)
                      </label>
                      <select
                        value={keyDurationHours}
                        onChange={(e) => setKeyDurationHours(e.target.value)}
                        className="w-full bg-[#111827] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                      >
                        {DURATION_OPTIONS.map((opt) => (
                          <option
                            key={opt.label}
                            value={opt.hours === null ? 'lifetime' : String(opt.hours)}
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-400">
                        Custom Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={customCode}
                        onChange={(e) => setCustomCode(e.target.value)}
                        placeholder={newKeyType === 'game_vip' ? 'e.g. GAME3D-VIP1 (or auto)' : 'e.g. S69X-PRO (or auto)'}
                        className="w-full bg-[#111827] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="number"
                      value={keyLimit}
                      onChange={(e) => setKeyLimit(e.target.value)}
                      placeholder={`Tokens/day (${configDraft?.vipDailyLimit.toLocaleString() || '10,000,000'})`}
                      className="bg-[#111827] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={keyNote}
                      onChange={(e) => setKeyNote(e.target.value)}
                      placeholder="Note / customer name"
                      className="bg-[#111827] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={creatingKey}
                    className="inline-flex items-center gap-1.5 py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {creatingKey
                      ? 'Generating...'
                      : newKeyType === 'game_vip'
                      ? 'Generate 3D Game VIP Key'
                      : 'Generate Chat VIP Key'}
                  </button>
                </form>

                <div className="rounded-xl border border-slate-800 bg-[#090D16] divide-y divide-slate-800/80">
                  {keys.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">
                      No keys generated yet. Create a Chat VIP or 3D Game VIP key above.
                    </p>
                  ) : (
                    keys.map((item) => (
                      <div
                        key={item.code}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-mono font-semibold text-slate-100 truncate">
                              {item.code}
                            </p>
                            <span
                              className={`text-[10px] font-semibold ${
                                item.keyType === 'game_vip'
                                  ? item.gameRank === 'ultra_vip'
                                    ? 'text-amber-300'
                                    : item.gameRank === 'vip_max'
                                    ? 'text-cyan-300'
                                    : 'text-violet-300'
                                  : 'text-amber-300'
                              }`}
                            >
                              {item.keyType === 'game_vip'
                                ? `3D ${
                                    item.gameRank === 'ultra_vip'
                                      ? 'ULTRA VIP'
                                      : item.gameRank === 'vip_max'
                                      ? 'VIP MAX'
                                      : 'VIP'
                                  }`
                                : 'CHAT VIP'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                            {item.status.toUpperCase()} · Meyad: {formatDurationLabel(item.durationHours)} ·{' '}
                            {item.dailyLimit.toLocaleString()} tok/day
                            {item.note ? ` · ${item.note}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyCode(item.code)}
                            className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                            title="Copy key"
                          >
                            {copiedCode === item.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {item.status !== 'redeemed' && (
                            <button
                              type="button"
                              onClick={() => handleToggleKeyStatus(item)}
                              className="px-2 py-1 rounded text-[11px] text-amber-300 hover:bg-slate-800 cursor-pointer"
                            >
                              {item.status === 'active' ? 'Revoke' : 'Activate'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteKey(item.code)}
                            className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                            title="Delete key"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Sessions, Downgrade VIP -> Normal & 3D Game VIP Controls */}
            {activeTab === 'sessions' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-800 bg-[#090D16] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300 font-medium">
                    Duration applied when clicking Make VIP / Grant 3D Game:
                  </span>
                  <select
                    value={sessionGrantHours}
                    onChange={(e) => setSessionGrantHours(e.target.value)}
                    className="bg-[#111827] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                  >
                    {DURATION_OPTIONS.map((opt) => (
                      <option
                        key={opt.label}
                        value={opt.hours === null ? 'lifetime' : String(opt.hours)}
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#090D16] divide-y divide-slate-800/80">
                  {sessions.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">No active sessions recorded yet.</p>
                  ) : (
                    sessions.map((s) => (
                      <div
                        key={s.sessionId}
                        className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-mono text-slate-200 truncate">
                            {s.sessionId.slice(0, 12)} ·{' '}
                            <span className={s.plan === 'vip' ? 'text-amber-300 font-bold' : 'text-slate-400'}>
                              {s.plan.toUpperCase()}
                              {s.plan === 'vip' ? ` (${formatExpiryRemaining(s.vipExpiresAt)})` : ''}
                            </span>
                            {' · '}
                            <span
                              className={
                                s.gameVipRank === 'ultra_vip'
                                  ? 'text-amber-300 font-bold'
                                  : s.gameVipRank === 'vip_max'
                                  ? 'text-cyan-300 font-bold'
                                  : s.gameVipPlan
                                  ? 'text-violet-300 font-bold'
                                  : 'text-slate-500'
                              }
                            >
                              3D:{' '}
                              {s.gameVipPlan || s.gameVipRank !== 'none'
                                ? `${(s.gameVipRank && s.gameVipRank !== 'none'
                                    ? s.gameVipRank
                                    : 'vip'
                                  )
                                    .replace('_', ' ')
                                    .toUpperCase()} (${formatExpiryRemaining(s.gameVipExpiresAt)})`
                                : 'Locked'}
                            </span>
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            Tokens: {s.tokensUsedToday.toLocaleString()} / {s.dailyLimit.toLocaleString()} · Photos used:{' '}
                            {s.photoQuota?.used ?? 0}/{s.photoQuota?.limit ?? configDraft?.normalPhotoLimit ?? 3}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {s.plan === 'vip' ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleSessionAction(s.sessionId, { plan: 'normal' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-800/60 text-[11px] font-semibold text-rose-200 cursor-pointer"
                            >
                              Downgrade to Normal
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleSessionAction(s.sessionId, {
                                  plan: 'vip',
                                  vipDurationHours: parsedSessionDuration,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-semibold text-amber-200 cursor-pointer"
                            >
                              <Crown className="w-3 h-3" />
                              Make VIP
                            </button>
                          )}

                          <select
                            aria-label={`Set 3D Game VIP Rank for ${s.sessionId}`}
                            value={
                              s.gameVipRank && s.gameVipRank !== 'none'
                                ? s.gameVipRank
                                : s.gameVipPlan
                                ? 'vip'
                                : 'none'
                            }
                            onChange={(e) => {
                              const nextRank = e.target.value as GameVipRank;
                              handleSessionAction(s.sessionId, {
                                gameVipRank: nextRank,
                                gameVipPlan: nextRank !== 'none',
                                gameVipDurationHours:
                                  nextRank !== 'none' ? parsedSessionDuration : null,
                              });
                            }}
                            className="bg-[#111827] border border-violet-500/40 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-violet-200 cursor-pointer focus:outline-none"
                          >
                            <option value="none">3D: Locked</option>
                            <option value="vip">3D: VIP</option>
                            <option value="vip_max">3D: VIP Max</option>
                            <option value="ultra_vip">3D: Ultra VIP</option>
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              handleSessionAction(s.sessionId, {
                                resetTokens: true,
                                resetPhotos: true,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-emerald-300 cursor-pointer"
                          >
                            Reset Quotas
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab 4: Passcode Security */}
            {activeTab === 'security' && (
              <div className="space-y-4">
                {hasEnvPasscode ? (
                  <p className="text-xs text-slate-300 bg-[#090D16] border border-slate-800 rounded-xl p-4">
                    Admin passcode is currently locked to <code className="font-mono text-amber-300">ADMIN_PASSCODE</code> in Settings &gt; Secrets. Update it there anytime.
                  </p>
                ) : (
                  <form
                    onSubmit={handleChangePasscode}
                    className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-slate-200">
                      Update Admin Passcode
                    </p>
                    <input
                      type="password"
                      required
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      placeholder="New passcode (min 4 characters)"
                      className="w-full bg-[#111827] border border-slate-700 focus:border-amber-400 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950 cursor-pointer"
                    >
                      Update Passcode
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  onClick={handleLockAdmin}
                  className="py-2 px-4 rounded-lg border border-rose-800/70 bg-rose-950/30 hover:bg-rose-950/60 text-xs font-semibold text-rose-300 cursor-pointer"
                >
                  Lock & Close Admin Panel
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
