import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Bot,
  Brain,
  Camera,
  Check,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  Gamepad2,
  GitBranch,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Megaphone,
  Menu,
  Paperclip,
  PhoneCall,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutFirebase,
} from './firebase';
import {
  DEFAULT_NORMAL_PHOTO_LIMIT,
  DEFAULT_NORMAL_PHOTO_WINDOW_HOURS,
  DEFAULT_VIP_PHOTO_LIMIT,
  DEFAULT_VIP_PHOTO_WINDOW_HOURS,
  DEVELOPER_TELEGRAM_HANDLE,
  DEVELOPER_TELEGRAM_URL,
  NORMAL_DAILY_LIMIT,
  type ChatAttachment,
  type GeneratedFile,
  type GeneratedPhoto,
  type SavedPromptTemplate,
  type StudioChat,
  type StudioGlobalConfig,
  type StudioMessage,
  type StudioMode,
  type StudioSessionState,
} from './types/studio';
import { extractGeneratedFiles } from './utils/codeExtractor';
import {
  callFallbackPublicChat,
  isBackendUnreachableError,
  isStandaloneNativeApp,
} from './utils/apiUrl';
import {
  getLocalApkStudioState,
  localRecordTokenUsage,
} from './utils/apkLocalStore';
import { postSseStream } from './utils/sseStream';
import { rasterizeSvgToPng } from './utils/svgRasterizer';
import { StudioSidebar } from './components/StudioSidebar';
import { LivePreviewPanel } from './components/LivePreviewPanel';
import { GitHubPushModal } from './components/GitHubPushModal';
import { HiddenAdminModal } from './components/HiddenAdminModal';
import { VipRedeemModal } from './components/VipRedeemModal';
import { VoiceRecorderBar } from './components/VoiceRecorderBar';
import { AiVoiceCallModal } from './components/AiVoiceCallModal';
import { VipGamesModal } from './components/VipGamesModal';
import { GameDeveloperStudio } from './components/GameDeveloperStudio';
import { AiAgentStudio } from './components/AiAgentStudio';

const PROMPT_VAULT_KEY = 'saiful69x_vip_prompt_vault_v1';

const FALLBACK_CONFIG: StudioGlobalConfig = {
  aiName: 'SAIFUL 69X',
  creatorName: 'Saiful',
  customSystemInstruction: '',
  announcementBanner: '',
  maintenanceMode: false,
  maintenanceMessage: 'SAIFUL 69X is undergoing scheduled maintenance.',
  normalDailyLimit: NORMAL_DAILY_LIMIT,
  vipDailyLimit: 10_000_000,
  voiceInputEnabled: true,
  photoCreateEnabled: true,
  normalPhotoLimit: DEFAULT_NORMAL_PHOTO_LIMIT,
  normalPhotoWindowHours: DEFAULT_NORMAL_PHOTO_WINDOW_HOURS,
  vipPhotoLimit: DEFAULT_VIP_PHOTO_LIMIT,
  vipPhotoWindowHours: DEFAULT_VIP_PHOTO_WINDOW_HOURS,
  gameDeveloperEnabled: true,
  aiAgentEnabled: true,
  defaultThinkingMode: 'fast',
  enabledModes: {
    app_builder: true,
    website_maker: true,
    coding_tutor: true,
    general_chat: true,
    game_developer: true,
    ai_agent: true,
  },
  vipFeatures: {
    ttsVoiceReply: true,
    aiCalling: true,
    aiGames: true,
    royalGoldTheme: true,
    codeBoosters: true,
    promptVault: true,
    fullscreenPreview: true,
    bundleExport: true,
  },
};

const MODE_META: Record<
  StudioMode,
  {
    title: string;
    subtitle: string;
    prompts: Array<{ label: string; prompt: string }>;
  }
> = {
  app_builder: {
    title: 'App Builder',
    subtitle: 'Full interactive web apps with instant live preview, ZIP export & GitHub sync',
    prompts: [
      {
        label: 'Expense & Budget Studio',
        prompt:
          'Build a modern Expense Tracker web app in a single previewable index.html with Tailwind CDN, category analytics, add/delete transactions, and localStorage persistence.',
      },
      {
        label: 'Pomodoro & Task Board',
        prompt:
          'Create a Pomodoro Focus Timer + Task Board app in index.html with custom timer presets, progress ring, and task checklist.',
      },
    ],
  },
  website_maker: {
    title: 'Website Maker',
    subtitle: 'High-craft responsive landing pages, portfolios, and storefronts',
    prompts: [
      {
        label: 'Agency Landing Page',
        prompt:
          'Design a high-craft dark-mode digital agency landing page in index.html with hero section, services grid, pricing tiers, and interactive contact form.',
      },
      {
        label: 'Developer Portfolio',
        prompt:
          'Build a sleek responsive developer portfolio website in index.html with project filter tabs, skills timeline, and smooth navigation.',
      },
    ],
  },
  coding_tutor: {
    title: 'Learn Coding',
    subtitle: 'Step-by-step programming lessons in Bangla, Banglish, or English',
    prompts: [
      {
        label: 'JavaScript Async/Await',
        prompt:
          'Banglay amake JavaScript async/await ar fetch API step-by-step bujhao, ar akta choto runnable HTML demo dao.',
      },
      {
        label: 'React State & Hooks',
        prompt:
          'Explain React useState and useEffect clearly with practical examples and common pitfalls.',
      },
    ],
  },
  general_chat: {
    title: 'AI Chat',
    subtitle: 'Fast daily answers, debugging, planning, and content creation',
    prompts: [
      {
        label: 'API Architecture Plan',
        prompt:
          'Help me design a clean REST API folder structure and authentication checklist for a TypeScript Express app.',
      },
      {
        label: '30-Day Dev Roadmap',
        prompt:
          'Modern full-stack web development sikhbar jonno ekta 30-day structured roadmap dao Banglay.',
      },
    ],
  },
  game_developer: {
    title: 'Game Developer Studio',
    subtitle: 'Build Web Games, 2D Canvas Games & VIP 3D Big Games with custom models',
    prompts: [],
  },
  ai_agent: {
    title: 'AI Agent',
    subtitle: 'Autonomous operator for scheduled tasks, Gmail, Calendar, Tasks, Drive & custom apps',
    prompts: [],
  },
};

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function readTimestampMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeDocId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function readPromptVault(): SavedPromptTemplate[] {
  try {
    const raw = localStorage.getItem(PROMPT_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface ContentSegment {
  type: 'text' | 'code';
  lang?: string;
  body: string;
}

function splitMarkdownSegments(markdown: string): ContentSegment[] {
  const segments: ContentSegment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    if (match.index > lastIdx) {
      const textChunk = markdown.slice(lastIdx, match.index).trim();
      if (textChunk) segments.push({ type: 'text', body: textChunk });
    }
    segments.push({
      type: 'code',
      lang: match[1] || 'code',
      body: match[2].trim(),
    });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < markdown.length) {
    const tail = markdown.slice(lastIdx).trim();
    if (tail) segments.push({ type: 'text', body: tail });
  }

  return segments;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<StudioGlobalConfig>(FALLBACK_CONFIG);
  const [session, setSession] = useState<StudioSessionState | null>(null);
  const [studioReady, setStudioReady] = useState(false);

  const [activeMode, setActiveMode] = useState<StudioMode>('app_builder');
  const [thinkingMode, setThinkingMode] = useState<'fast' | 'deep'>('fast');

  const [chats, setChats] = useState<StudioChat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<StudioMessage[]>([]);

  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [copiedBlockKey, setCopiedBlockKey] = useState('');

  const [ttsLoadingMsgId, setTtsLoadingMsgId] = useState<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

  const [promptVault, setPromptVault] = useState<SavedPromptTemplate[]>(() => readPromptVault());
  const [vaultOpen, setVaultOpen] = useState(false);

  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [mobileView, setMobileView] = useState<'chat' | 'workspace'>('chat');

  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [hiddenAdminOpen, setHiddenAdminOpen] = useState(false);
  const [voiceCallOpen, setVoiceCallOpen] = useState(false);
  const [gamesModalOpen, setGamesModalOpen] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);

  const tapCountRef = useRef(0);
  const lastTapRef = useRef(0);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const isVip = session?.plan === 'vip';
  const vipGold = isVip && config.vipFeatures.royalGoldTheme;

  const loadStudioState = useCallback(async () => {
    try {
      const resp = await fetch('/api/studio/state', { credentials: 'include' });
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && contentType.includes('application/json')) {
        const data = (await resp.json()) as {
          config: StudioGlobalConfig;
          session: StudioSessionState;
        };
        setConfig(data.config);
        setSession(data.session);
        setThinkingMode(data.config.defaultThinkingMode || 'fast');
        return;
      }
      if (isStandaloneNativeApp()) {
        const localData = getLocalApkStudioState();
        setConfig(localData.config);
        setSession(localData.session);
        setThinkingMode(localData.config.defaultThinkingMode || 'fast');
      }
    } catch {
      if (isStandaloneNativeApp()) {
        const localData = getLocalApkStudioState();
        setConfig(localData.config);
        setSession(localData.session);
        setThinkingMode(localData.config.defaultThinkingMode || 'fast');
      }
    } finally {
      setStudioReady(true);
    }
  }, []);

  useEffect(() => {
    loadStudioState();
  }, [loadStudioState]);

  useEffect(() => {
    if (!config.enabledModes[activeMode]) {
      const firstEnabled = (
        [
          'app_builder',
          'website_maker',
          'coding_tutor',
          'general_chat',
          'game_developer',
          'ai_agent',
        ] as StudioMode[]
      ).find((m) => config.enabledModes[m]);
      if (firstEnabled) setActiveMode(firstEnabled);
    }
  }, [config.enabledModes, activeMode]);

  const handleConsecutiveTap = useCallback(
    (forceCount: boolean, e: React.MouseEvent) => {
      if (!forceCount) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          target.closest('button, a, input, textarea, select, label, pre, code, iframe')
        ) {
          return;
        }
      }
      const now = Date.now();
      if (now - lastTapRef.current > 2000) {
        tapCountRef.current = 1;
      } else {
        tapCountRef.current += 1;
      }
      lastTapRef.current = now;

      if (tapCountRef.current >= 5) {
        tapCountRef.current = 0;
        setHiddenAdminOpen(true);
      }
    },
    []
  );

  // Trigger VIP-gate AI reply + Contact Developer button when Normal user requests VIP features
  const handleRequireVipForAction = useCallback(
    (featureLabel: string) => {
      setMobileView('chat');
      const gateMsg: StudioMessage = {
        id: makeDocId('msg'),
        role: 'assistant',
        content: `**${featureLabel}** একটি এক্সক্লুসিভ **VIP** ফিচার।\n\nএই সুবিধাগুলো (Code Copy, ZIP File Download, Live AI Voice Calling এবং AI Games) ব্যবহার করার জন্য অনুগ্রহ করে আমার ডেভেলপার **${config.creatorName} Sir**-এর সাথে কথা বলুন অথবা আপনার কাছে থাকা VIP Key রিডিম করুন।`,
        tokens: 0,
        createdAt: Date.now(),
        showContactDeveloper: true,
      };
      setMessages((prev) => [...prev, gateMsg]);
    },
    [config.creatorName]
  );

  const handleOpenVoiceCall = () => {
    if (!isVip) {
      handleRequireVipForAction('Live AI Voice Calling');
      return;
    }
    setVoiceCallOpen(true);
  };

  const handleOpenGames = () => {
    if (!isVip) {
      handleRequireVipForAction('VIP AI Games Arena');
      return;
    }
    setGamesModalOpen(true);
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });

  const handleAttachFiles = async (
    fileList: FileList | null,
    forcedKind?: 'image' | 'video' | 'file'
  ) => {
    if (!fileList || fileList.length === 0) return;
    setChatError('');
    const next: ChatAttachment[] = [];

    for (const file of Array.from(fileList).slice(0, 6)) {
      const mime = file.type || 'application/octet-stream';
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const kind: 'image' | 'video' | 'file' =
        forcedKind ||
        (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'file');

      const isTextLike =
        mime.startsWith('text/') ||
        [
          'json',
          'js',
          'ts',
          'tsx',
          'jsx',
          'py',
          'html',
          'css',
          'md',
          'txt',
          'csv',
          'xml',
          'yaml',
          'yml',
          'sql',
          'sh',
          'env',
          'c',
          'cpp',
          'java',
          'go',
          'rs',
          'php',
        ].includes(ext);

      let textContent: string | undefined;
      let dataBase64: string | undefined;
      let previewUrl: string | undefined;

      if (kind === 'image' || kind === 'video') {
        previewUrl = URL.createObjectURL(file);
      }

      if (isTextLike && file.size <= 512_000) {
        try {
          textContent = await file.text();
        } catch {
          // fallback below
        }
      } else if (file.size <= 15 * 1024 * 1024) {
        try {
          dataBase64 = await readFileAsBase64(file);
        } catch {
          // attach metadata without blocking
        }
      }

      next.push({
        id: makeDocId('att'),
        name: file.name,
        mimeType: mime,
        kind,
        size: file.size,
        dataBase64,
        textContent,
        previewUrl,
      });
    }

    if (next.length > 0) {
      setPendingAttachments((prev) => [...prev, ...next].slice(0, 6));
    }
  };

  const handleDownloadGeneratedPhoto = (photo: GeneratedPhoto) => {
    const a = document.createElement('a');
    a.href = photo.pngDataUrl;
    a.download = `${photo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'saiful69x-art'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const syncUserProfile = useCallback(async (firebaseUser: User) => {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const today = getTodayDateString();
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
    }

    if (!snap || !snap.exists()) {
      try {
        await setDoc(userRef, {
          uid: firebaseUser.uid,
          displayName: (firebaseUser.displayName || 'SAIFUL 69X User').slice(0, 100),
          plan: 'normal',
          dailyLimit: NORMAL_DAILY_LIMIT,
          tokensUsedToday: 0,
          usageDate: today,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}`);
      }
    }
  }, []);

  const loadUserChats = useCallback(async (uid: string) => {
    const q = query(
      collection(db, 'chats'),
      where('ownerId', '==', uid),
      limit(50)
    );
    let snap;
    try {
      snap = await getDocs(q);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'chats');
    }
    if (!snap) return;

    const list: StudioChat[] = snap.docs
      .map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          title: String(raw.title || 'Untitled Chat'),
          mode: (raw.mode as StudioMode) || 'app_builder',
          tokensUsed: Number(raw.tokensUsed || 0),
          usageDate: String(raw.usageDate || getTodayDateString()),
          updatedAt: readTimestampMs(raw.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    setChats(list);
  }, []);

  const loadChatMessages = useCallback(async (uid: string, chatId: string) => {
    const q = query(
      collection(db, 'chats', chatId, 'messages'),
      where('ownerId', '==', uid),
      limit(120)
    );
    let snap;
    try {
      snap = await getDocs(q);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/messages`);
    }
    if (!snap) return;

    const loaded: StudioMessage[] = snap.docs
      .map((d): StudioMessage => {
        const raw = d.data() as Record<string, unknown>;
        const role: 'user' | 'assistant' =
          raw.role === 'assistant' ? 'assistant' : 'user';
        const content = String(raw.content || '');
        return {
          id: d.id,
          role,
          content,
          tokens: Number(raw.tokens || 0),
          createdAt: readTimestampMs(raw.createdAt),
          generatedFiles: role === 'assistant' ? extractGeneratedFiles(content) : undefined,
        };
      })
      .sort((a, b) => a.createdAt - b.createdAt);

    setMessages(loaded);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser && nextUser.emailVerified) {
        await syncUserProfile(nextUser);
        await loadUserChats(nextUser.uid);
      } else {
        setChats([]);
      }
    });
    return () => unsub();
  }, [syncUserProfile, loadUserChats]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleSignIn = async () => {
    setChatError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    await signOutFirebase();
    setChats([]);
  };

  const handleNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    setChatError('');
    setMobileView('chat');
  };

  const handleSelectChat = async (chatId: string) => {
    setActiveChatId(chatId);
    setChatError('');
    const found = chats.find((c) => c.id === chatId);
    if (found) setActiveMode(found.mode);
    if (user) {
      await loadChatMessages(user.uid, chatId);
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    if (!user) return;
    try {
      const msgQuery = query(
        collection(db, 'chats', chatId, 'messages'),
        where('ownerId', '==', user.uid),
        limit(120)
      );
      const msgSnap = await getDocs(msgQuery);
      const batch = writeBatch(db);
      msgSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'chats', chatId));
      await batch.commit();
    } catch {
      try {
        await deleteDoc(doc(db, 'chats', chatId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `chats/${chatId}`);
      }
    }
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
      setMessages([]);
    }
  };

  const handleSendMessage = async (overridePrompt?: string) => {
    const rawText = (overridePrompt ?? promptInput).trim();
    const attachedNow = overridePrompt ? [] : [...pendingAttachments];
    if ((!rawText && attachedNow.length === 0) || sending) return;

    const text =
      rawText ||
      `Analyze the attached ${attachedNow.map((a) => a.name).join(', ')} without blocking.`;

    if (config.maintenanceMode) {
      setChatError(config.maintenanceMessage);
      return;
    }

    const dailyLimit = session?.dailyLimit ?? config.normalDailyLimit;
    const usedToday = session?.tokensUsedToday ?? 0;
    if (usedToday >= dailyLimit) {
      setChatError(
        `Daily token limit reached (${dailyLimit.toLocaleString()} tokens). ${
          !isVip ? 'Redeem a VIP key or contact Saiful Sir.' : ''
        }`
      );
      return;
    }

    setChatError('');
    if (!overridePrompt) {
      setPromptInput('');
      setPendingAttachments([]);
    }
    setSending(true);

    const today = getTodayDateString();
    const userMsgId = makeDocId('msg');
    const nowMs = Date.now();
    const optimisticUserMsg: StudioMessage = {
      id: userMsgId,
      role: 'user',
      content: text.slice(0, 60000),
      tokens: 0,
      createdAt: nowMs,
      attachments: attachedNow.length > 0 ? attachedNow : undefined,
    };

    const nextThread = [...messages, optimisticUserMsg];
    setMessages(nextThread);

    let chatId = activeChatId;
    const currentChatTokens = chats.find((c) => c.id === chatId)?.tokensUsed ?? 0;

    try {
      if (user && user.emailVerified) {
        if (!chatId) {
          chatId = makeDocId('chat');
          setActiveChatId(chatId);
          const chatTitle = text.slice(0, 72) || 'New Studio Session';
          try {
            await setDoc(doc(db, 'chats', chatId), {
              ownerId: user.uid,
              title: chatTitle,
              mode: activeMode,
              tokensUsed: 0,
              usageDate: today,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `chats/${chatId}`);
          }
          setChats((prev) => [
            {
              id: chatId!,
              title: chatTitle,
              mode: activeMode,
              tokensUsed: 0,
              usageDate: today,
              updatedAt: nowMs,
            },
            ...prev,
          ]);
        }

        try {
          await setDoc(doc(db, 'chats', chatId, 'messages', userMsgId), {
            ownerId: user.uid,
            role: 'user',
            content:
              attachedNow.length > 0
                ? `${optimisticUserMsg.content}\n[Attachments: ${attachedNow.map((a) => a.name).join(', ')}]`
                : optimisticUserMsg.content,
            tokens: 0,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `chats/${chatId}/messages/${userMsgId}`
          );
        }
      }

      const assistantMsgId = makeDocId('msg');
      const placeholderAssistantMsg: StudioMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        thinkingText: thinkingMode === 'deep' ? 'Deep Thinking...' : 'Thinking...',
        isStreaming: true,
        tokens: 0,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, placeholderAssistantMsg]);

      let streamedText = '';
      let streamErrorMsg = '';
      let finalPayload: Record<string, unknown> | null = null;
      let pendingPhotoPromise: Promise<GeneratedPhoto | null> | null = null;

      try {
        await postSseStream(
          '/api/ai/chat/stream',
          {
            mode: activeMode,
            thinkingMode,
            messages: nextThread.map((m) => ({
              role: m.role,
              content: m.content,
              attachments: m.attachments?.map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                kind: a.kind,
                size: a.size,
                dataBase64: a.dataBase64,
                textContent: a.textContent,
              })),
            })),
          },
          {
            onStatus: (st) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, thinkingText: st.label || 'Thinking...' }
                    : m
                )
              );
            },
            onThought: (th) => {
              const snippet = String(th.text || '').trim();
              if (!snippet) return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, thinkingText: snippet.slice(-140) }
                    : m
                )
              );
            },
            onDelta: (delta) => {
              const chunkText = String(delta.text || '');
              if (!chunkText) return;
              streamedText += chunkText;
              const liveContent = streamedText.slice(0, 60000);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: liveContent,
                        thinkingText: undefined,
                      }
                    : m
                )
              );
            },
            onPhoto: (photo) => {
              if (!photo.svgMarkup) return;
              pendingPhotoPromise = rasterizeSvgToPng(
                photo.svgMarkup,
                photo.width,
                photo.height
              )
                .then((pngDataUrl): GeneratedPhoto => {
                  const built: GeneratedPhoto = {
                    id: makeDocId('photo'),
                    title: photo.title || 'AI Artwork',
                    prompt: photo.prompt || text.slice(0, 200),
                    style: photo.style || 'digital_art',
                    aspectRatio: photo.aspectRatio || '1:1',
                    pngDataUrl,
                    createdAt: Date.now(),
                  };
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantMsgId ? { ...m, generatedPhoto: built } : m
                    )
                  );
                  return built;
                })
                .catch(() => null);
            },
            onDone: (payload) => {
              finalPayload = payload;
            },
            onError: (errMsg) => {
              streamErrorMsg = errMsg;
            },
          }
        );
      } catch (streamCatchErr) {
        if (isBackendUnreachableError(streamCatchErr) && isStandaloneNativeApp()) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, thinkingText: 'Connecting APK AI Engine...' }
                : m
            )
          );
          const fallback = await callFallbackPublicChat({
            mode: activeMode,
            messages: nextThread.map((m) => ({ role: m.role, content: m.content })),
            aiName: config.aiName,
            creatorName: config.creatorName,
            customSystemInstruction: config.customSystemInstruction,
            thinkingMode,
          });
          const updatedSession = localRecordTokenUsage(fallback.totalTokens);
          streamedText = fallback.text;
          finalPayload = {
            text: fallback.text,
            totalTokens: fallback.totalTokens,
            session: updatedSession,
          };
        } else {
          throw streamCatchErr;
        }
      }

      const resolvedPhoto = pendingPhotoPromise ? await pendingPhotoPromise : null;

      if (streamErrorMsg && !streamedText && !resolvedPhoto) {
        setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        setChatError(streamErrorMsg);
        setSending(false);
        return;
      }

      const payload = (finalPayload || {}) as {
        text?: string;
        totalTokens?: number;
        session?: StudioSessionState;
        showContactDeveloper?: boolean;
      };

      const finalContent = String(payload.text || streamedText || '').slice(0, 60000);
      if (payload.session) {
        setSession(payload.session);
      }

      const usedTokens = Math.max(0, Math.min(2_000_000, Math.round(payload.totalTokens || 0)));
      const extracted = extractGeneratedFiles(finalContent);

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: finalContent,
                thinkingText: undefined,
                isStreaming: false,
                tokens: usedTokens,
                generatedFiles: extracted,
                generatedPhoto: resolvedPhoto ?? m.generatedPhoto,
                showContactDeveloper: Boolean(payload.showContactDeveloper),
              }
            : m
        )
      );

      if (streamErrorMsg) {
        setChatError(streamErrorMsg);
      }

      if (user && user.emailVerified && chatId && finalContent) {
        try {
          await setDoc(doc(db, 'chats', chatId, 'messages', assistantMsgId), {
            ownerId: user.uid,
            role: 'assistant',
            content: finalContent,
            tokens: usedTokens,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.CREATE,
            `chats/${chatId}/messages/${assistantMsgId}`
          );
        }

        const updatedChatTokens = Math.min(10_000_000, currentChatTokens + usedTokens);
        try {
          await updateDoc(doc(db, 'chats', chatId), {
            tokensUsed: updatedChatTokens,
            usageDate: today,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `chats/${chatId}`);
        }

        setChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? { ...c, tokensUsed: updatedChatTokens, updatedAt: Date.now() }
              : c
          )
        );
      }
    } catch (err) {
      setMessages((prev) =>
        prev.filter((m) => !(m.isStreaming && !m.content))
      );
      if (isBackendUnreachableError(err)) {
        setChatError(
          'সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ চেক করুন অথবা Admin প্যানেল থেকে Live Server URL সেট করুন।'
        );
      } else {
        setChatError(err instanceof Error ? err.message : 'Network error sending request.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleCopyCodeBlock = async (code: string, key: string) => {
    if (!isVip) {
      handleRequireVipForAction('Code Copy');
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopiedBlockKey(key);
      setTimeout(() => setCopiedBlockKey(''), 1500);
    } catch {
      // ignore
    }
  };

  const handlePlayTts = async (msg: StudioMessage) => {
    if (!isVip || !config.vipFeatures.ttsVoiceReply) return;
    setTtsLoadingMsgId(msg.id);
    try {
      const resp = await fetch('/api/ai/tts', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ text: msg.content }),
      });
      const data = (await resp.json()) as { audioBase64?: string; error?: string };
      if (!resp.ok || !data.audioBase64) {
        setChatError(data.error || 'Voice playback failed.');
        return;
      }
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
      }
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
      ttsAudioRef.current = audio;
      await audio.play();
    } catch {
      setChatError('Unable to play studio voice audio.');
    } finally {
      setTtsLoadingMsgId(null);
    }
  };

  const handleSavePromptToVault = () => {
    const clean = promptInput.trim();
    if (!clean) return;
    const item: SavedPromptTemplate = {
      id: makeDocId('tpl'),
      title: clean.slice(0, 44),
      mode: activeMode,
      prompt: clean,
      createdAt: Date.now(),
    };
    const next = [item, ...promptVault].slice(0, 20);
    setPromptVault(next);
    try {
      localStorage.setItem(PROMPT_VAULT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setVaultOpen(true);
  };

  const handleDeleteVaultItem = (id: string) => {
    const next = promptVault.filter((p) => p.id !== id);
    setPromptVault(next);
    try {
      localStorage.setItem(PROMPT_VAULT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const workspaceFiles = useMemo<GeneratedFile[]>(() => {
    const fileMap = new Map<string, GeneratedFile>();
    for (const msg of messages) {
      if (msg.role === 'assistant' && msg.generatedFiles) {
        for (const f of msg.generatedFiles) {
          fileMap.set(f.path, f);
        }
      }
    }
    return Array.from(fileMap.values());
  }, [messages]);

  const modeInfo = MODE_META[activeMode];
  const dailyLimit = session?.dailyLimit ?? config.normalDailyLimit;
  const usedToday = session?.tokensUsedToday ?? 0;
  const remainingTokens = Math.max(0, dailyLimit - usedToday);
  const usedPct = Math.min(100, Math.round((usedToday / Math.max(1, dailyLimit)) * 100));

  const isIsolatedGameStudio =
    activeMode === 'game_developer' && config.gameDeveloperEnabled;
  const isIsolatedAgentStudio =
    activeMode === 'ai_agent' &&
    config.enabledModes.ai_agent &&
    config.aiAgentEnabled !== false;
  const isIsolatedWorkspace = isIsolatedGameStudio || isIsolatedAgentStudio;

  return (
    <div
      onClick={(e) => handleConsecutiveTap(false, e)}
      className={`h-screen w-full overflow-hidden flex flex-col transition-colors duration-300 ${
        vipGold
          ? 'bg-[#07080D] text-amber-50'
          : 'bg-[#080B13] text-slate-100'
      }`}
    >
      {!isIsolatedWorkspace && (
        <>
          {/* Top Bar */}
          <header
            className={`h-13 shrink-0 border-b px-2.5 sm:px-5 flex items-center justify-between gap-2 ${
              vipGold
                ? 'border-amber-500/25 bg-gradient-to-r from-[#0C0D15] via-[#15121B] to-[#0C0D15]'
                : 'border-slate-800/90 bg-[#0E1422]'
            }`}
          >
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-hidden">
          <button
            type="button"
            onClick={() => setSidebarOpenMobile(true)}
            aria-label="Open navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => handleConsecutiveTap(true, e)}
            className="flex items-center gap-1.5 sm:gap-2 text-left select-none focus:outline-none min-w-0"
          >
            <span
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                vipGold
                  ? 'bg-gradient-to-br from-amber-500/25 to-yellow-500/10 border-amber-400/50'
                  : 'bg-emerald-600/20 border-emerald-500/40'
              }`}
            >
              {vipGold ? (
                <Crown className="w-4 h-4 text-amber-300" />
              ) : (
                <Sparkles className="w-4 h-4 text-emerald-400" />
              )}
            </span>
            <span className="text-xs sm:text-sm font-bold tracking-tight truncate">
              {config.aiName}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">

          {/* AI Agent Studio Shortcut */}
          {config.enabledModes.ai_agent && config.aiAgentEnabled !== false && (
            <button
              type="button"
              onClick={() =>
                setActiveMode((prev) => (prev === 'ai_agent' ? 'app_builder' : 'ai_agent'))
              }
              title="AI Agent (Tasks, Gmail, Calendar, Drive & Connected Apps)"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer bg-emerald-500/12 border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/20"
            >
              <Bot className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Agent</span>
            </button>
          )}

          {/* Game Developer Studio Shortcut */}
          {config.gameDeveloperEnabled && config.enabledModes.game_developer && (
            <button
              type="button"
              onClick={() =>
                setActiveMode((prev) =>
                  prev === 'game_developer' ? 'app_builder' : 'game_developer'
                )
              }
              title="Game Developer Studio (Web, 2D, 3D Big Games)"
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeMode === 'game_developer'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:border-slate-500'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Game Dev</span>
            </button>
          )}

          {/* AI Calling Shortcut */}
          {config.vipFeatures.aiCalling && (
            <button
              type="button"
              onClick={handleOpenVoiceCall}
              title={isVip ? 'Live AI Voice Call' : 'VIP AI Calling'}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isVip
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">AI Call</span>
            </button>
          )}

          {/* VIP AI Games Shortcut */}
          {config.vipFeatures.aiGames && (
            <button
              type="button"
              onClick={handleOpenGames}
              title={isVip ? 'VIP AI Games Arena' : 'VIP AI Games'}
              className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isVip
                  ? 'bg-violet-500/15 border-violet-500/40 text-violet-200 hover:bg-violet-500/25'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Games</span>
            </button>
          )}

          {/* Prominent VIP Redeem / Status Button */}
          <button
            type="button"
            onClick={() => setVipModalOpen(true)}
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              isVip
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25'
                : 'bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] hover:brightness-105 border-amber-400 text-slate-950 font-bold'
            }`}
          >
            {isVip ? <Crown className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isVip ? 'VIP' : 'VIP Redeem'}</span>
            <span className="sm:hidden">VIP</span>
          </button>

          {/* Thinking Mode Toggle (Desktop) */}
          <div className="hidden md:flex items-center p-0.5 rounded-lg bg-[#090C13] border border-slate-800">
            <button
              type="button"
              onClick={() => setThinkingMode('fast')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                thinkingMode === 'fast'
                  ? 'bg-slate-800 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Zap className="w-3 h-3" />
              Fast
            </button>
            <button
              type="button"
              onClick={() => setThinkingMode('deep')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                thinkingMode === 'deep'
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Brain className="w-3 h-3" />
              Deep
            </button>
          </div>

          {/* Mobile View Switch */}
          {activeMode !== 'game_developer' && (
            <div className="flex lg:hidden items-center p-0.5 rounded-lg bg-[#090C13] border border-slate-800">
              <button
                type="button"
                onClick={() => setMobileView('chat')}
                className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  mobileView === 'chat'
                    ? vipGold
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-emerald-600 text-white'
                    : 'text-slate-400'
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => setMobileView('workspace')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  mobileView === 'workspace'
                    ? vipGold
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-emerald-600 text-white'
                    : 'text-slate-400'
                }`}
              >
                <Eye className="w-3 h-3" />
                {workspaceFiles.length}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setGithubModalOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GitBranch className={`w-3.5 h-3.5 ${vipGold ? 'text-amber-400' : 'text-emerald-400'}`} />
            GitHub
          </button>
        </div>
      </header>

      {/* Top Live Token & Photo Quota Telemetry Bar */}
      <div
        className={`shrink-0 border-b px-3.5 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums ${
          vipGold
            ? 'border-amber-500/20 bg-[#0B0C13] text-amber-100/90'
            : 'border-slate-800/80 bg-[#0B101C] text-slate-300'
        }`}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span>
            <span className="text-slate-400">Total:</span>{' '}
            <strong className={isVip ? 'text-amber-300' : 'text-slate-100'}>
              {dailyLimit.toLocaleString()}
            </strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            <span className="text-slate-400">Used:</span>{' '}
            <strong className="text-rose-300">{usedToday.toLocaleString()}</strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            <span className="text-slate-400">Remaining:</span>{' '}
            <strong className="text-emerald-300">{remainingTokens.toLocaleString()}</strong>
          </span>
          {config.photoCreateEnabled && session?.photoQuota && (
            <>
              <span className="hidden sm:inline text-slate-600">·</span>
              <span className="hidden sm:inline-flex items-center gap-1 text-sky-300">
                Photos:{' '}
                <strong>
                  {session.photoQuota.limit === 0
                    ? 'Unlimited'
                    : `${session.photoQuota.remaining}/${session.photoQuota.limit}`}
                </strong>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          <div className="w-24 sm:w-32 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                usedPct >= 90
                  ? 'bg-rose-500'
                  : isVip
                  ? 'bg-gradient-to-r from-amber-500 to-yellow-300'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${usedPct}%` }}
            />
          </div>
          <span className="text-slate-400">{usedPct}%</span>
        </div>
      </div>

      {/* Admin Announcement Banner */}
      {config.announcementBanner && (
        <div
          className={`px-4 py-1.5 border-b text-xs flex items-center justify-center gap-2 text-center ${
            vipGold
              ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-200'
          }`}
        >
          <Megaphone className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{config.announcementBanner}</span>
        </div>
      )}
        </>
      )}

      {/* Main 3-Zone Workspace (100% Isolated when Game Dev or AI Agent Studio is active) */}
      <div className="flex-1 min-h-0 flex">
        {!isIsolatedWorkspace && (
          <StudioSidebar
            user={user}
            config={config}
            session={session}
            chats={chats}
            activeChatId={activeChatId}
            activeMode={activeMode}
            onSelectMode={(mode) => {
              setActiveMode(mode);
              setMobileView('chat');
            }}
            onNewChat={handleNewChat}
            onSelectChat={handleSelectChat}
            onDeleteChat={handleDeleteChat}
            onOpenVipModal={() => setVipModalOpen(true)}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            isOpenMobile={sidebarOpenMobile}
            onCloseMobile={() => setSidebarOpenMobile(false)}
          />
        )}

        {/* Isolated Game Developer Studio, AI Agent Studio, OR Chat + Preview Split */}
        {isIsolatedGameStudio ? (
          <GameDeveloperStudio
            config={config}
            session={session}
            onSessionUpdated={(s) => setSession(s)}
            onRequireVipForAction={(label) => {
              setActiveMode('general_chat');
              handleRequireVipForAction(label);
            }}
            onBackToChat={() => {
              setActiveMode('app_builder');
              setMobileView('chat');
            }}
          />
        ) : isIsolatedAgentStudio ? (
          <AiAgentStudio
            config={config}
            session={session}
            onSessionUpdated={(s) => setSession(s)}
            onOpenGitHub={() => setGithubModalOpen(true)}
            onBackToChat={() => {
              setActiveMode('app_builder');
              setMobileView('chat');
            }}
          />
        ) : (
        <>
        {/* Chat Column */}
        <section
          className={`flex-1 min-w-0 flex flex-col border-r ${
            vipGold ? 'border-amber-500/20' : 'border-slate-800/90'
          } ${mobileView === 'workspace' ? 'hidden lg:flex' : 'flex'}`}
        >
          {config.maintenanceMode ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Wrench className="w-10 h-10 text-amber-400" />
              <h1 className="text-lg font-bold text-slate-100">Maintenance Mode</h1>
              <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                {config.maintenanceMessage}
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto term-scroll p-4 sm:p-6 space-y-5">
              {!studioReady ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  Loading {config.aiName}...
                </div>
              ) : messages.length === 0 ? (
                <div className="max-w-2xl mx-auto py-5 sm:py-10 space-y-6">
                  <div className="space-y-2">
                    <p
                      className={`text-xs font-semibold ${
                        vipGold ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {isVip
                        ? `${config.aiName} VIP Royal Studio · Built by ${config.creatorName}`
                        : `${config.aiName} AI Studio · Built by ${config.creatorName}`}
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-100">
                      {modeInfo.title}
                    </h1>
                    <p className="text-sm text-slate-400 leading-relaxed max-w-xl">
                      {modeInfo.subtitle}
                    </p>
                  </div>

                  {/* Quick Starter Prompts */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {modeInfo.prompts.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => handleSendMessage(item.prompt)}
                        className={`p-4 rounded-2xl border text-left transition-all space-y-1.5 cursor-pointer ${
                          vipGold
                            ? 'border-amber-500/25 bg-[#10121B] hover:border-amber-400/60'
                            : 'border-slate-800 bg-[#101624] hover:border-emerald-500/50'
                        }`}
                      >
                        <p
                          className={`text-xs font-semibold ${
                            vipGold ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          {item.label}
                        </p>
                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                          {item.prompt}
                        </p>
                      </button>
                    ))}
                  </div>

                  {/* Interactive VIP Lounge Dock or Upgrade Prompt */}
                  {isVip ? (
                    <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/12 via-[#11131D] to-[#0B0D14] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Crown className="w-4 h-4 text-amber-300" />
                          <span className="text-xs font-bold text-amber-200">
                            VIP Secret Studio Dock
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-amber-300/80 tabular-nums">
                          {dailyLimit.toLocaleString()} tok/day
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        {config.vipFeatures.aiCalling && (
                          <button
                            type="button"
                            onClick={handleOpenVoiceCall}
                            className="p-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-left space-y-1 cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                              <PhoneCall className="w-3.5 h-3.5" />
                              AI Voice Call
                            </span>
                            <p className="text-[11px] text-slate-400">
                              Talk live with {config.aiName}
                            </p>
                          </button>
                        )}
                        {config.vipFeatures.aiGames && (
                          <button
                            type="button"
                            onClick={handleOpenGames}
                            className="p-3 rounded-xl border border-violet-500/35 bg-violet-500/10 hover:bg-violet-500/20 text-left space-y-1 cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                              <Gamepad2 className="w-3.5 h-3.5" />
                              VIP AI Games
                            </span>
                            <p className="text-[11px] text-slate-400">
                              4 live games vs AI
                            </p>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-amber-500/30 bg-[#101421] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-amber-300">
                            Unlock VIP: 10M Tokens/Day, AI Calling, Games, Code Copy & ZIP Export
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Redeem a VIP license key or talk to developer {config.creatorName} Sir on Telegram.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setVipModalOpen(true)}
                            className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] text-xs font-bold text-slate-950 whitespace-nowrap cursor-pointer"
                          >
                            Redeem VIP
                          </button>
                          <a
                            href={DEVELOPER_TELEGRAM_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-300 whitespace-nowrap"
                          >
                            Contact Developer
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="max-w-3xl mx-auto space-y-5">
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const segments = isUser ? [] : splitMarkdownSegments(msg.content);
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[94%] sm:max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            isUser
                              ? vipGold
                                ? 'bg-amber-500/18 border border-amber-500/45 text-amber-50'
                                : 'bg-emerald-600/20 border border-emerald-500/40 text-slate-100'
                              : vipGold
                              ? 'bg-[#10121C] border border-amber-500/20 text-slate-200 w-full'
                              : 'bg-[#111827] border border-slate-800 text-slate-200 w-full'
                          }`}
                        >
                          {isUser ? (
                            <div className="space-y-2.5">
                              {msg.attachments && msg.attachments.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                  {msg.attachments.map((att) =>
                                    att.kind === 'image' && att.previewUrl ? (
                                      <img
                                        key={att.id}
                                        src={att.previewUrl}
                                        alt={att.name}
                                        className="max-h-44 rounded-xl border border-white/15 object-cover"
                                      />
                                    ) : att.kind === 'video' && att.previewUrl ? (
                                      <video
                                        key={att.id}
                                        src={att.previewUrl}
                                        controls
                                        className="max-h-48 max-w-[260px] rounded-xl border border-white/15 bg-black"
                                      />
                                    ) : (
                                      <div
                                        key={att.id}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-black/30 text-xs font-mono"
                                      >
                                        <FileText className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                        <span className="truncate max-w-[180px]">{att.name}</span>
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {msg.isStreaming && !msg.content && (
                                <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  <span>{msg.thinkingText || `${config.aiName} is thinking...`}</span>
                                </div>
                              )}
                              {msg.generatedPhoto && (
                                <div className="rounded-xl border border-slate-700/80 bg-[#090D16] p-3 space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-emerald-300 truncate">
                                      {msg.generatedPhoto.title}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadGeneratedPhoto(msg.generatedPhoto!)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-100 cursor-pointer shrink-0"
                                    >
                                      <Download className="w-3 h-3" />
                                      PNG
                                    </button>
                                  </div>
                                  <img
                                    src={msg.generatedPhoto.pngDataUrl}
                                    alt={msg.generatedPhoto.title}
                                    referrerPolicy="no-referrer"
                                    className="max-h-[340px] w-auto rounded-lg border border-slate-800 object-contain"
                                  />
                                </div>
                              )}
                              {segments.map((seg, idx) =>
                                seg.type === 'text' ? (
                                  <p
                                    key={idx}
                                    className="whitespace-pre-wrap break-words text-[13px] leading-relaxed"
                                  >
                                    {seg.body}
                                    {msg.isStreaming && idx === segments.length - 1 && (
                                      <span className="inline-block w-1.5 h-4 ml-1 align-middle bg-emerald-400 animate-pulse" />
                                    )}
                                  </p>
                                ) : (
                                  <div
                                    key={idx}
                                    className="rounded-xl border border-slate-800 bg-[#090C13] overflow-hidden"
                                  >
                                    <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
                                      <span>{seg.lang}</span>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleCopyCodeBlock(seg.body, `${msg.id}_${idx}`)
                                          }
                                          className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                                        >
                                          {copiedBlockKey === `${msg.id}_${idx}` ? (
                                            <>
                                              <Check className="w-3 h-3 text-emerald-400" />
                                              Copied
                                            </>
                                          ) : isVip ? (
                                            <>
                                              <Copy className="w-3 h-3" />
                                              Copy
                                            </>
                                          ) : (
                                            <>
                                              <Lock className="w-3 h-3 text-amber-400" />
                                              Copy
                                            </>
                                          )}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setMobileView('workspace')}
                                          className="inline-flex items-center gap-1 text-emerald-300 hover:underline lg:hidden cursor-pointer"
                                        >
                                          <Code2 className="w-3 h-3" />
                                          Preview
                                        </button>
                                      </div>
                                    </div>
                                    <pre
                                      onCopy={(e) => {
                                        if (!isVip) {
                                          e.preventDefault();
                                          handleRequireVipForAction('Code Copy');
                                        }
                                      }}
                                      className="p-3 overflow-x-auto term-scroll font-mono text-xs text-slate-200 select-none sm:select-text"
                                    >
                                      <code>{seg.body}</code>
                                    </pre>
                                  </div>
                                )
                              )}

                              {/* Contact Developer Telegram CTA when VIP-gated */}
                              {msg.showContactDeveloper && (
                                <div className="pt-2 flex flex-wrap items-center gap-2">
                                  <a
                                    href={DEVELOPER_TELEGRAM_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:brightness-105 text-xs font-bold text-slate-950 transition-all"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                    Contact Developer ({DEVELOPER_TELEGRAM_HANDLE})
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => setVipModalOpen(true)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-xs font-semibold text-amber-200 cursor-pointer"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                    Redeem VIP Key
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {!isUser && (
                          <div className="mt-1.5 px-1 flex items-center gap-3">
                            {msg.tokens > 0 && (
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {msg.tokens.toLocaleString()} tokens used
                              </span>
                            )}
                            {isVip && config.vipFeatures.ttsVoiceReply && (
                              <button
                                type="button"
                                onClick={() => handlePlayTts(msg)}
                                disabled={ttsLoadingMsgId === msg.id}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 cursor-pointer disabled:opacity-50"
                              >
                                {ttsLoadingMsgId === msg.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Volume2 className="w-3 h-3" />
                                )}
                                Listen (VIP Voice)
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div ref={threadEndRef} />
                </div>
              )}
            </div>
          )}

          {/* Prompt Composer with Voice Recorder & VIP Prompt Vault */}
          <div
            className={`shrink-0 border-t p-3 sm:p-4 ${
              vipGold
                ? 'border-amber-500/20 bg-[#0C0D15]'
                : 'border-slate-800/90 bg-[#0E1422]'
            }`}
          >
            <div className="max-w-3xl mx-auto space-y-2.5">
              {chatError && (
                <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                  {chatError}
                </p>
              )}

              {/* VIP Prompt Vault Drawer */}
              {isVip && config.vipFeatures.promptVault && vaultOpen && (
                <div className="rounded-xl border border-amber-500/30 bg-[#090B12] p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-amber-300">
                      VIP Prompt Power Vault ({promptVault.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setVaultOpen(false)}
                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  {promptVault.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      Type a prompt below and click Save Prompt to keep reusable VIP templates.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {promptVault.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-[#12141E] px-2.5 py-1 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() => setPromptInput(tpl.prompt)}
                            className="text-amber-200 hover:underline max-w-[180px] truncate cursor-pointer"
                          >
                            {tpl.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVaultItem(tpl.id)}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Pending Attachments Preview Strip */}
              {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#090C13] p-2">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-700/80 bg-[#101624] px-2.5 py-1.5 text-xs"
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-6 h-6 rounded object-cover"
                        />
                      ) : att.kind === 'video' ? (
                        <Film className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      )}
                      <span className="max-w-[130px] truncate text-slate-200 font-mono text-[11px]">
                        {att.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (att.previewUrl) URL.revokeObjectURL(att.previewUrl);
                          setPendingAttachments((prev) => prev.filter((p) => p.id !== att.id));
                        }}
                        aria-label={`Remove ${att.name}`}
                        className="text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Voice Recorder, Multimodal Uploads (Photo / Video / File), Create Photo & VIP Vault Row */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {config.voiceInputEnabled && (
                    <VoiceRecorderBar
                      disabled={sending || config.maintenanceMode}
                      isVip={vipGold}
                      onTranscriptReady={(transcript) => {
                        setPromptInput((prev) =>
                          prev.trim() ? `${prev.trim()} ${transcript}` : transcript
                        );
                      }}
                      onError={(msg) => setChatError(msg)}
                    />
                  )}

                  {/* Attach Photo */}
                  <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-700/80 bg-[#090C13] hover:bg-slate-800 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap">
                    <Camera className="w-3.5 h-3.5 text-sky-400" />
                    <span>Photo</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={(e) => {
                        handleAttachFiles(e.target.files, 'image');
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  {/* Attach Video */}
                  <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-700/80 bg-[#090C13] hover:bg-slate-800 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap">
                    <Film className="w-3.5 h-3.5 text-violet-400" />
                    <span>Video</span>
                    <input
                      type="file"
                      multiple
                      accept="video/*"
                      onChange={(e) => {
                        handleAttachFiles(e.target.files, 'video');
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  {/* Attach Any File (zero blocking) */}
                  <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-700/80 bg-[#090C13] hover:bg-slate-800 text-[11px] font-medium text-slate-200 cursor-pointer whitespace-nowrap">
                    <Paperclip className="w-3.5 h-3.5 text-emerald-400" />
                    <span>File</span>
                    <input
                      type="file"
                      multiple
                      onChange={(e) => {
                        handleAttachFiles(e.target.files, 'file');
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                </div>

                {isVip && config.vipFeatures.promptVault && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setVaultOpen((v) => !v)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-amber-500/30 bg-[#090B12] hover:bg-amber-500/15 text-[11px] font-medium text-amber-200 whitespace-nowrap cursor-pointer"
                    >
                      Vault ({promptVault.length})
                    </button>
                    {promptInput.trim() && (
                      <button
                        type="button"
                        onClick={handleSavePromptToVault}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-amber-500/30 bg-[#090B12] hover:bg-amber-500/15 text-[11px] font-medium text-amber-300 whitespace-nowrap cursor-pointer"
                      >
                        <BookmarkPlus className="w-3 h-3" />
                        Save Prompt
                      </button>
                    )}
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-end gap-2"
              >
                <textarea
                  rows={2}
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={`Ask ${config.aiName} (${modeInfo.title}), attach photos/videos/files, or use Voice...`}
                  className={`flex-1 resize-none bg-[#090C13] border rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                    vipGold
                      ? 'border-amber-500/30 focus:border-amber-400'
                      : 'border-slate-700 focus:border-emerald-500'
                  }`}
                />
                <button
                  type="submit"
                  disabled={
                    sending ||
                    (!promptInput.trim() && pendingAttachments.length === 0) ||
                    config.maintenanceMode
                  }
                  aria-label="Send prompt"
                  className={`h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:opacity-50 ${
                    vipGold
                      ? 'bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] text-slate-950 font-bold'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </div>
          </div>
        </section>

        {/* Live Preview & Code Workspace Column */}
        <section
          className={`w-full lg:w-[46%] shrink-0 min-h-0 ${
            mobileView === 'workspace' ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'
          }`}
        >
          <LivePreviewPanel
            files={workspaceFiles}
            isVip={isVip}
            config={config}
            onOpenGitHubPush={() => setGithubModalOpen(true)}
            onRunVipBooster={(instruction) => handleSendMessage(instruction)}
            onRequireVipForAction={handleRequireVipForAction}
          />
        </section>
        </>
        )}
      </div>

      {/* Modals */}
      <VipRedeemModal
        isOpen={vipModalOpen}
        config={config}
        session={session}
        onRedeemed={(nextSession, nextConfig) => {
          setSession(nextSession);
          setConfig(nextConfig);
        }}
        onSyncStatus={loadStudioState}
        onClose={() => setVipModalOpen(false)}
      />

      <AiVoiceCallModal
        isOpen={voiceCallOpen}
        config={config}
        onSessionUpdated={(s) => setSession(s)}
        onClose={() => setVoiceCallOpen(false)}
      />

      <VipGamesModal
        isOpen={gamesModalOpen}
        config={config}
        onSessionUpdated={(s) => setSession(s)}
        onClose={() => setGamesModalOpen(false)}
      />

      <GitHubPushModal
        isOpen={githubModalOpen}
        files={workspaceFiles}
        onClose={() => setGithubModalOpen(false)}
      />

      <HiddenAdminModal
        isOpen={hiddenAdminOpen}
        onConfigUpdated={(nextCfg) => setConfig(nextCfg)}
        onSessionUpdated={(updated) => {
          if (session && updated.sessionId === session.sessionId) {
            setSession(updated);
          }
        }}
        onClose={() => setHiddenAdminOpen(false)}
      />
    </div>
  );
}
