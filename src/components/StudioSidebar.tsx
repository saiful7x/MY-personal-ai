import {
  BookOpen,
  Bot,
  Code2,
  Crown,
  Gamepad2,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  StudioChat,
  StudioGlobalConfig,
  StudioMode,
  StudioSessionState,
} from '../types/studio';

interface StudioSidebarProps {
  user: User | null;
  config: StudioGlobalConfig;
  session: StudioSessionState | null;
  chats: StudioChat[];
  activeChatId: string | null;
  activeMode: StudioMode;
  onSelectMode: (mode: StudioMode) => void;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  onOpenVipModal: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const MODE_OPTIONS: Array<{
  id: StudioMode;
  label: string;
  subtitle: string;
  Icon: typeof Code2;
}> = [
  {
    id: 'app_builder',
    label: 'App Builder',
    subtitle: 'Full web apps',
    Icon: Code2,
  },
  {
    id: 'website_maker',
    label: 'Website Maker',
    subtitle: 'Sites & landing',
    Icon: Globe,
  },
  {
    id: 'coding_tutor',
    label: 'Learn Coding',
    subtitle: 'Guided lessons',
    Icon: BookOpen,
  },
  {
    id: 'general_chat',
    label: 'AI Chat',
    subtitle: 'Fast assistant',
    Icon: MessageSquare,
  },
  {
    id: 'game_developer',
    label: 'Game Developer',
    subtitle: 'Web, 2D & 3D',
    Icon: Gamepad2,
  },
  {
    id: 'ai_agent',
    label: 'AI Agent',
    subtitle: 'Tasks & Apps',
    Icon: Bot,
  },
];

export function StudioSidebar({
  user,
  config,
  session,
  chats,
  activeChatId,
  activeMode,
  onSelectMode,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onOpenVipModal,
  onSignIn,
  onSignOut,
  isOpenMobile,
  onCloseMobile,
}: StudioSidebarProps) {
  const isVip = session?.plan === 'vip';
  const vipGold = isVip && config.vipFeatures.royalGoldTheme;
  const dailyLimit = session?.dailyLimit ?? config.normalDailyLimit;
  const usedToday = session?.tokensUsedToday ?? 0;
  const pct = Math.min(100, Math.round((usedToday / Math.max(1, dailyLimit)) * 100));

  return (
    <>
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[276px] shrink-0 flex flex-col border-r transition-transform duration-200 ease-out ${
          vipGold
            ? 'bg-[#0C0D14] border-amber-500/20'
            : 'bg-[#0F1523] border-slate-800/90'
        } ${isOpenMobile ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div
          className={`p-3.5 border-b space-y-3 ${
            vipGold ? 'border-amber-500/20' : 'border-slate-800/90'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              vipGold
                ? 'bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-bold shadow-sm'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            New Studio Session
          </button>

          <div className="grid grid-cols-2 gap-2">
            {MODE_OPTIONS.filter((opt) => config.enabledModes[opt.id]).map((opt) => {
              const active = activeMode === opt.id;
              const Icon = opt.Icon;
              const isGameDev = opt.id === 'game_developer';
              const isAiAgent = opt.id === 'ai_agent';
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelectMode(opt.id);
                    onCloseMobile();
                  }}
                  className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? vipGold
                        ? 'bg-amber-500/12 border-amber-400/55 text-amber-200'
                        : isGameDev
                        ? 'bg-violet-500/15 border-violet-400/55 text-violet-200'
                        : isAiAgent
                        ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                        : 'bg-emerald-500/12 border-emerald-500/50 text-emerald-300'
                      : 'bg-[#090D16] border-slate-800/90 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isAiAgent && !active ? 'text-emerald-400' : isGameDev && !active ? 'text-violet-400' : ''
                      }`}
                    />
                  </div>
                  <span className="text-[11px] font-semibold truncate w-full">
                    {opt.label}
                  </span>
                  <span className="text-[10px] text-slate-500 truncate w-full">
                    {opt.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat History */}
        <div className="flex-1 overflow-y-auto term-scroll p-3 space-y-1">
          <p className="text-[11px] font-medium text-slate-500 px-1.5 mb-1.5">
            Recent Sessions ({chats.length})
          </p>

          {chats.length === 0 ? (
            <p className="text-xs text-slate-500 px-1.5 py-4 leading-relaxed">
              Your sessions appear here. Start building apps, designing websites, or recording voice prompts.
            </p>
          ) : (
            chats.map((chat) => {
              const isSelected = chat.id === activeChatId;
              return (
                <div key={chat.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChat(chat.id);
                      onCloseMobile();
                    }}
                    className={`flex-1 min-w-0 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                      isSelected
                        ? vipGold
                          ? 'bg-amber-500/15 text-amber-100 border border-amber-500/30'
                          : 'bg-slate-800/90 text-slate-100'
                        : 'text-slate-300 hover:bg-slate-800/50'
                    }`}
                  >
                    <p className="text-xs font-medium truncate">{chat.title}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate tabular-nums">
                      {chat.mode.replace('_', ' ')} · {chat.tokensUsed.toLocaleString()} tok
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteChat(chat.id)}
                    aria-label={`Delete ${chat.title}`}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Token Quota & VIP Footer */}
        <div
          className={`p-3.5 border-t space-y-3 ${
            vipGold
              ? 'border-amber-500/20 bg-[#090A10]'
              : 'border-slate-800/90 bg-[#0B101B]'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  isVip ? 'text-amber-300' : 'text-slate-200'
                }`}
              >
                {isVip && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                {isVip ? 'VIP Royal Plan' : 'Normal Plan'}
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {pct}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  pct >= 90
                    ? 'bg-rose-500'
                    : isVip
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-300'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-[11px] font-mono text-slate-400 tabular-nums">
              {usedToday.toLocaleString()} / {dailyLimit.toLocaleString()} tokens today
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenVipModal();
                onCloseMobile();
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isVip
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
                  : 'bg-gradient-to-r from-amber-500/20 to-yellow-500/15 hover:from-amber-500/30 hover:to-yellow-500/25 border-amber-500/45 text-amber-300'
              }`}
            >
              {isVip ? <Crown className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
              {isVip ? 'VIP Perks' : 'Redeem VIP'}
            </button>

            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`Cloud backup signed in as ${user.displayName || user.email}`}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                title="Optional cloud backup with Google"
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sync
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
