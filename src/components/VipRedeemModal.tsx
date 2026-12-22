import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Gamepad2,
  KeyRound,
  PhoneCall,
  RefreshCw,
  Rocket,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  DEVELOPER_TELEGRAM_HANDLE,
  DEVELOPER_TELEGRAM_URL,
  type StudioGlobalConfig,
  type StudioSessionState,
} from '../types/studio';
import { isBackendUnreachableError, isStandaloneNativeApp } from '../utils/apiUrl';
import { localRedeemChatVipKey } from '../utils/apkLocalStore';

interface VipRedeemModalProps {
  isOpen: boolean;
  config: StudioGlobalConfig;
  session: StudioSessionState | null;
  onRedeemed: (nextSession: StudioSessionState, nextConfig: StudioGlobalConfig) => void;
  onSyncStatus: () => Promise<void>;
  onClose: () => void;
}

const VIP_SYSTEM_PERKS = [
  {
    Icon: Rocket,
    ringClass: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
    title: '10M Tokens / Day',
    desc: '50x daily token capacity',
  },
  {
    Icon: PhoneCall,
    ringClass: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
    title: 'Live AI Voice Call',
    desc: 'Real-time voice conversation',
  },
  {
    Icon: Download,
    ringClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    title: 'ZIP & Code Export',
    desc: 'Copy code & download .zip',
  },
  {
    Icon: Gamepad2,
    ringClass: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
    title: 'VIP AI Games Arena',
    desc: 'Play 4 live games with AI',
  },
  {
    Icon: Sparkles,
    ringClass: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300',
    title: 'Royal Wing Studio',
    desc: 'Gold obsidian UI & boosters',
  },
  {
    Icon: Volume2,
    ringClass: 'border-rose-400/50 bg-rose-500/15 text-rose-300',
    title: 'Studio Voice TTS',
    desc: 'Listen to replies in audio',
  },
];

function WingedCrestEmblem() {
  return (
    <div className="relative flex items-center justify-center py-1 select-none" aria-hidden="true">
      <svg
        viewBox="0 0 360 110"
        className="w-72 sm:w-80 h-auto drop-shadow-[0_0_24px_rgba(245,158,11,0.28)]"
        fill="none"
      >
        <defs>
          <linearGradient id="wingGoldL" x1="150" y1="55" x2="10" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="55%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
          <linearGradient id="wingGoldR" x1="210" y1="55" x2="350" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="55%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
          <linearGradient id="ringPrism" x1="145" y1="20" x2="215" y2="90" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="50%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>

        {/* Left Wing Feathers */}
        <path
          d="M142 52 L24 22 L44 37 L138 56 Z"
          fill="url(#wingGoldL)"
          fillOpacity="0.16"
          stroke="url(#wingGoldL)"
          strokeWidth="1.4"
        />
        <path
          d="M140 58 L38 44 L56 56 L138 62 Z"
          fill="url(#wingGoldL)"
          fillOpacity="0.14"
          stroke="url(#wingGoldL)"
          strokeWidth="1.4"
        />
        <path
          d="M140 65 L56 64 L74 73 L142 70 Z"
          fill="url(#wingGoldL)"
          fillOpacity="0.12"
          stroke="url(#wingGoldL)"
          strokeWidth="1.4"
        />
        <path
          d="M144 73 L78 80 L96 87 L148 77 Z"
          fill="url(#wingGoldL)"
          fillOpacity="0.1"
          stroke="url(#wingGoldL)"
          strokeWidth="1.3"
        />

        {/* Right Wing Feathers */}
        <path
          d="M218 52 L336 22 L316 37 L222 56 Z"
          fill="url(#wingGoldR)"
          fillOpacity="0.16"
          stroke="url(#wingGoldR)"
          strokeWidth="1.4"
        />
        <path
          d="M220 58 L322 44 L304 56 L222 62 Z"
          fill="url(#wingGoldR)"
          fillOpacity="0.14"
          stroke="url(#wingGoldR)"
          strokeWidth="1.4"
        />
        <path
          d="M220 65 L304 64 L286 73 L218 70 Z"
          fill="url(#wingGoldR)"
          fillOpacity="0.12"
          stroke="url(#wingGoldR)"
          strokeWidth="1.4"
        />
        <path
          d="M216 73 L282 80 L264 87 L212 77 Z"
          fill="url(#wingGoldR)"
          fillOpacity="0.1"
          stroke="url(#wingGoldR)"
          strokeWidth="1.3"
        />

        {/* Sparkle Stars */}
        <path d="M52 24 L54 29 L59 31 L54 33 L52 38 L50 33 L45 31 L50 29 Z" fill="#FDE68A" />
        <path d="M308 24 L310 29 L315 31 L310 33 L308 38 L306 33 L301 31 L306 29 Z" fill="#FDE68A" />

        {/* Center Medallion Ring */}
        <circle cx="180" cy="55" r="34" fill="#0B0D14" stroke="url(#ringPrism)" strokeWidth="2.5" />
        <circle cx="180" cy="55" r="26" fill="#F59E0B" fillOpacity="0.14" stroke="#FBBF24" strokeOpacity="0.45" strokeWidth="1" />
      </svg>

      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <Award className="w-7 h-7 text-amber-300" />
      </div>
    </div>
  );
}

export function VipRedeemModal({
  isOpen,
  config,
  session,
  onRedeemed,
  onSyncStatus,
  onClose,
}: VipRedeemModalProps) {
  const [keyCode, setKeyCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const isAlreadyVip = session?.plan === 'vip';
  const shieldId = (session?.sessionId || '099ACDC254FE').slice(0, 12).toUpperCase();

  const expiryText = (() => {
    if (!session?.vipExpiresAt) return 'Lifetime License';
    const diff = session.vipExpiresAt - Date.now();
    if (diff <= 0) return 'Expired';
    const hours = Math.floor(diff / 3600_000);
    const days = Math.floor(hours / 24);
    if (days > 0) return `Expires in ${days}d ${hours % 24}h`;
    const mins = Math.floor((diff % 3600_000) / 60_000);
    return hours > 0 ? `Expires in ${hours}h ${mins}m` : `Expires in ${mins}m`;
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanCode = keyCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (cleanCode.length < 6 || cleanCode.length > 64) {
      setError('Enter a valid VIP key (6-64 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/vip/redeem', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ keyCode: cleanCode }),
      });

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (
        isStandaloneNativeApp() &&
        (resp.status === 404 || resp.status === 405 || !contentType.includes('application/json'))
      ) {
        const localRes = localRedeemChatVipKey(cleanCode);
        setSuccessMsg(
          `VIP Activated! Daily limit upgraded to ${localRes.session.dailyLimit.toLocaleString()} tokens/day.`
        );
        setKeyCode('');
        onRedeemed(localRes.session, localRes.config);
        return;
      }

      const data = (await resp.json()) as {
        ok?: boolean;
        session?: StudioSessionState;
        config?: StudioGlobalConfig;
        error?: string;
      };

      if (!resp.ok || !data.session || !data.config) {
        setError(data.error || 'Unable to activate VIP key.');
        return;
      }

      setSuccessMsg(
        `VIP Activated! Daily limit upgraded to ${data.session.dailyLimit.toLocaleString()} tokens/day.`
      );
      setKeyCode('');
      onRedeemed(data.session, data.config);
    } catch (err) {
      if (isStandaloneNativeApp() && isBackendUnreachableError(err)) {
        try {
          const localRes = localRedeemChatVipKey(cleanCode);
          setSuccessMsg(
            `VIP Activated! Daily limit upgraded to ${localRes.session.dailyLimit.toLocaleString()} tokens/day.`
          );
          setKeyCode('');
          onRedeemed(localRes.session, localRes.config);
          return;
        } catch (localErr) {
          setError(localErr instanceof Error ? localErr.message : 'Invalid VIP key.');
          return;
        }
      }
      setError('Network error activating VIP key.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncStatus();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="max-w-lg w-full max-h-[94vh] overflow-y-auto term-scroll rounded-[26px] border border-amber-400/40 bg-gradient-to-b from-[#231C12] via-[#12131B] to-[#0A0B11] p-5 sm:p-6 space-y-4 shadow-[0_0_50px_rgba(245,158,11,0.16)]">
        {/* Winged Crest Header */}
        <div className="text-center space-y-2">
          <WingedCrestEmblem />

          <div className="inline-block px-3.5 py-1 rounded-full border border-amber-400/40 bg-amber-500/10 text-[11px] font-semibold tracking-[0.16em] text-amber-200">
            EXCLUSIVE VIP
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-amber-50">
            Fully VIP Access
          </h2>
          <p className="text-xs text-slate-400">
            {config.aiName} Server-Verified VIP Studio License
          </p>
        </div>

        {/* Device / Session Shield ID */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0A0D15]/90 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-2 text-slate-300">
            <Shield className="w-4 h-4 text-sky-400 shrink-0" />
            Session Shield ID
          </span>
          <span className="font-mono font-semibold text-cyan-300 tracking-wider tabular-nums">
            {shieldId}
          </span>
        </div>

        {/* Key Entry Box */}
        {isAlreadyVip ? (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-200">
                VIP License Active ({session?.vipKeyUsed || 'Admin VIP'}) · {expiryText}
              </p>
              <p className="text-[11px] font-mono text-emerald-300/80 tabular-nums">
                {session?.tokensUsedToday.toLocaleString()} / {session?.dailyLimit.toLocaleString()} tokens used today
              </p>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-800 bg-[#0B0D14]/90 p-3.5 space-y-3"
          >
            <div className="relative">
              <KeyRound className="w-4 h-4 text-amber-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                autoFocus
                value={keyCode}
                onChange={(e) => setKeyCode(e.target.value.toUpperCase())}
                placeholder="VIP Key"
                className="w-full bg-[#121520] border border-slate-700/90 focus:border-amber-400 rounded-xl pl-10 pr-3.5 py-3 text-sm font-mono uppercase tracking-wider text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] hover:brightness-105 disabled:opacity-50 text-sm font-bold text-slate-950 inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting ? 'Activating VIP Key...' : 'Activate VIP Key'}
            </button>

            {error && (
              <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            {successMsg && (
              <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/70 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
          </form>
        )}

        {/* VIP Lounge System Perks Grid */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-[0.14em] text-amber-200/85">
              VIP LOUNGE SYSTEM PERKS
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-amber-400/40 bg-amber-500/10 text-[10px] font-semibold tracking-wider text-amber-300">
              PRO TIER
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {VIP_SYSTEM_PERKS.map((perk) => {
              const Icon = perk.Icon;
              return (
                <div
                  key={perk.title}
                  className="rounded-xl border border-slate-800/90 bg-[#11131D]/90 p-2.5 flex items-center gap-2.5"
                >
                  <span
                    className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 ${perk.ringClass}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100 truncate">
                      {perk.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {perk.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Actions Row */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="py-2.5 px-4 rounded-xl border border-cyan-500/40 bg-[#0D141F] hover:bg-cyan-500/10 text-xs font-semibold text-cyan-300 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync Status
          </button>
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl border border-slate-800 bg-[#12141E] hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Contact Developer for VIP Key */}
        <div className="pt-1 text-center">
          <a
            href={DEVELOPER_TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 hover:underline"
          >
            <Send className="w-3.5 h-3.5" />
            Need a VIP Key? Contact Developer ({DEVELOPER_TELEGRAM_HANDLE})
          </a>
        </div>
      </div>
    </div>
  );
}
