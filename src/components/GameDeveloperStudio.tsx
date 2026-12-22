import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  Box,
  Camera,
  Check,
  Code2,
  Copy,
  Crown,
  ExternalLink,
  FileArchive,
  Flame,
  FolderOpen,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  DEVELOPER_TELEGRAM_HANDLE,
  DEVELOPER_TELEGRAM_URL,
  type GameAssetRole,
  type GameCharacterAction,
  type GameDevChatMessage,
  type GameDevImageAttachment,
  type GameTrack,
  type GameVipRank,
  type StudioGlobalConfig,
  type StudioSessionState,
  type ThreeGameConfig,
  type UploadedGameAsset,
} from '../types/studio';
import {
  callFallbackPublicChat,
  isBackendUnreachableError,
  isStandaloneNativeApp,
} from '../utils/apiUrl';
import { localRedeemGameVipKey } from '../utils/apkLocalStore';
import { postSseStream } from '../utils/sseStream';
import { ThreeGameViewport } from './ThreeGameViewport';

interface GameDeveloperStudioProps {
  config: StudioGlobalConfig;
  session: StudioSessionState | null;
  onSessionUpdated: (session: StudioSessionState) => void;
  onRequireVipForAction: (featureLabel: string) => void;
  onBackToChat: () => void;
}

const WEB_GAME_STARTERS = [
  {
    label: 'Cyber Trivia Duel',
    prompt:
      'Create a fast-paced dark-mode Tech & Coding Quiz Duel web game with combo multipliers, 15s countdown timer, sound effects, and high score tracker.',
  },
  {
    label: 'Neon Memory Matrix',
    prompt:
      'Build a sleek cyber memory pattern sequence game with progressive difficulty levels, streak bonus, Web Audio synth tones, and restart button.',
  },
  {
    label: 'Typing Speed Arena',
    prompt:
      'Create a coding & Banglish speed typing battle game with live WPM counter, accuracy percentage, and finish celebration.',
  },
];

const TWO_D_STARTERS = [
  {
    label: '2D Space Defender',
    prompt:
      'Build an HTML5 Canvas 2D arcade Space Shooter game with starfield background, laser blasts, enemy waves, boss ship, HP bar, Web Audio lasers, and mobile touch controls.',
  },
  {
    label: 'Neon Runner 2D',
    prompt:
      'Create an endless 2D cyber runner platformer on Canvas with double jump, sliding obstacles, glowing coins, speed ramp, and mobile jump button.',
  },
  {
    label: 'Top-Down Survival',
    prompt:
      'Build a 2D top-down survival arena game on Canvas with WASD/touch movement, auto-aim blaster, chasing enemy waves, and score HUD.',
  },
];

const THREE_D_STARTERS = [
  {
    label: 'Build with My Models',
    prompt:
      'Amar upload kora Game Files (Hero, Map, Enemy) diye ekta 3D Cyber Arena survival game banao, character dance/backflip action dao ar live preview dekhao.',
  },
  {
    label: 'Neon Boss + Laser Battle',
    prompt:
      'Make a Neon Night 3D Boss Arena with rain weather, laser blaster combat, Ally Drone pet, jumping platforms, ramps, and ninja dash movement.',
  },
  {
    label: 'Fix Model Grounding Bug',
    prompt:
      'Fix any bug where my hero or map model sinks/floats, balance enemy patrol speed, and optimize camera & lighting.',
  },
];

const DEFAULT_THREE_CONFIG: ThreeGameConfig = {
  title: 'SAIFUL 69X 3D Arena',
  genre: 'arena',
  environment: 'valley',
  objective: 'Collect all golden power cores while dodging patrolling enemies',
  playerSpeed: 11,
  enemyCount: 4,
  collectibleCount: 8,
  gravity: 22,
  fogDensity: 0.01,
  accentColor: '#F59E0B',
  skyColor: '#0B1324',
  groundColor: '#172033',
  hudTip: 'WASD to move · Space jump · E attack · Shift dash',
  movementStyle: 'walk_run',
  characterAction: 'none',
  jumpForce: 11,
  enableDash: true,
  weaponStyle: 'laser_blaster',
  bossEnabled: false,
  allyPetEnabled: false,
  platformsEnabled: true,
  platformCount: 5,
  weather: 'clear',
  lightingPreset: 'daylight',
  cameraMode: 'chase',
  timeScale: 1,
  godMode: false,
  customObjects: [],
};

const RANK_META: Record<
  Exclude<GameVipRank, 'none'>,
  {
    name: string;
    badge: string;
    maxModels: number;
    maxObjects: number;
    aiTier: string;
    border: string;
    pill: string;
    perks: string[];
  }
> = {
  vip: {
    name: 'VIP',
    badge: '3D VIP',
    maxModels: 3,
    maxObjects: 8,
    aiTier: 'Standard Fast 3D AI',
    border: 'border-emerald-500/45',
    pill: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
    perks: [
      'Up to 3 custom 3D models',
      '8 AI-placed world objects',
      'Jumping platforms & movement styles',
      'Chase & Isometric cameras',
    ],
  },
  vip_max: {
    name: 'VIP Max',
    badge: '3D VIP MAX',
    maxModels: 10,
    maxObjects: 20,
    aiTier: 'Pro Reasoning 3D AI',
    border: 'border-amber-400/55',
    pill: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
    perks: [
      'Up to 10 custom 3D models',
      '20 AI world objects + Boss Enemy',
      'Laser/Sword Combat + Ally Drone Pet',
      'Rain/Snow/Ember Weather & 4 Cameras',
    ],
  },
  ultra_vip: {
    name: 'Ultra VIP',
    badge: 'ULTRA VIP',
    maxModels: 99,
    maxObjects: 40,
    aiTier: 'Max Deep Thinking Engine',
    border: 'border-fuchsia-400/65',
    pill: 'bg-gradient-to-r from-fuchsia-500/30 to-amber-500/30 text-amber-100 border-fuchsia-400/60',
    perks: [
      'Unlimited custom 3D models & 40 objects',
      'Max Deep Thinking 3D AI Architect',
      'Secret Engine Dock (God Mode & Time Scale)',
      'Instant Emotes (Dance/Flip/Fly) & Cyber Storm',
    ],
  },
};

function formatExpiryRemaining(expiresAt: number | null | undefined): string {
  if (!expiresAt) return 'Lifetime Access';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expired';
  const hours = Math.floor(diff / 3600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h left`;
  const mins = Math.floor((diff % 3600_000) / 60_000);
  return hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`;
}

function makeMsgId(): string {
  return `gd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface Segment {
  type: 'text' | 'code';
  lang?: string;
  body: string;
}

function splitChatSegments(markdown: string): Segment[] {
  const clean = markdown.replace(/<<<THREE_GAME_STATE>>>[\s\S]*$/g, '').trim();
  const segments: Segment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(clean)) !== null) {
    if (match.index > lastIdx) {
      const txt = clean.slice(lastIdx, match.index).trim();
      if (txt) segments.push({ type: 'text', body: txt });
    }
    segments.push({ type: 'code', lang: match[1] || 'html', body: match[2].trim() });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < clean.length) {
    const tail = clean.slice(lastIdx).trim();
    if (tail) segments.push({ type: 'text', body: tail });
  }
  return segments;
}

function extractLiveHtmlFromMarkdown(markdown: string): string {
  const closed = markdown.match(/```html\s*([\s\S]*?)```/i);
  if (closed) return closed[1].trim();
  const anyClosed = markdown.match(/```(?:htm|xml)?\s*(<!DOCTYPE[\s\S]*?<\/html>)/i);
  return anyClosed ? anyClosed[1].trim() : '';
}

export function GameDeveloperStudio({
  config,
  session,
  onSessionUpdated,
  onRequireVipForAction,
  onBackToChat,
}: GameDeveloperStudioProps) {
  const [track, setTrack] = useState<GameTrack>('web');
  const [mobileTab, setMobileTab] = useState<'studio' | 'preview'>('studio');

  // Separate conversational histories per track
  const [trackMessages, setTrackMessages] = useState<Record<GameTrack, GameDevChatMessage[]>>({
    web: [],
    '2d': [],
    '3d': [],
  });
  const [trackHtml, setTrackHtml] = useState<Record<GameTrack, string>>({
    web: '',
    '2d': '',
    '3d': '',
  });
  const [promptInput, setPromptInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');

  // Right preview tab (Play vs Live Code)
  const [previewTab, setPreviewTab] = useState<'play' | 'code'>('play');
  const [copied, setCopied] = useState(false);

  // 3D VIP unlock state
  const [gameKeyInput, setGameKeyInput] = useState('');
  const [redeemingKey, setRedeemingKey] = useState(false);
  const [redeemError, setRedeemError] = useState('');

  // 3D Left sub-panel ('chat' vs 'files') + AI-detected Game Files + Secret Ultra Dock
  const [threePanelTab, setThreePanelTab] = useState<'chat' | 'files'>('chat');
  const [threeConfig, setThreeConfig] = useState<ThreeGameConfig>(DEFAULT_THREE_CONFIG);
  const [assets, setAssets] = useState<UploadedGameAsset[]>([]);
  const [pendingImages, setPendingImages] = useState<GameDevImageAttachment[]>([]);
  const [secretDockOpen, setSecretDockOpen] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const isChatVip = session?.plan === 'vip';
  const gameRank: GameVipRank =
    session?.gameVipRank && session.gameVipRank !== 'none'
      ? session.gameVipRank
      : session?.gameVipPlan
      ? 'vip'
      : 'none';
  const hasGameVip = gameRank !== 'none';
  const activeRankInfo = gameRank !== 'none' ? RANK_META[gameRank] : null;
  const shieldId = (session?.sessionId || '099ACDC254FE').slice(0, 12).toUpperCase();

  const currentMessages = trackMessages[track];
  const currentHtml = trackHtml[track];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, streaming, track]);

  useEffect(() => {
    return () => {
      assets.forEach((a) => URL.revokeObjectURL(a.objectUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRedeemGameKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setRedeemError('');
    const clean = gameKeyInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (clean.length < 6) {
      setRedeemError('Enter a valid 3D Game VIP key (at least 6 characters).');
      return;
    }

    setRedeemingKey(true);
    try {
      const resp = await fetch('/api/game-dev/redeem', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ keyCode: clean }),
      });

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (
        isStandaloneNativeApp() &&
        (resp.status === 404 || resp.status === 405 || !contentType.includes('application/json'))
      ) {
        const localRes = localRedeemGameVipKey(clean);
        setGameKeyInput('');
        onSessionUpdated(localRes.session);
        return;
      }

      const data = (await resp.json()) as {
        ok?: boolean;
        session?: StudioSessionState;
        error?: string;
      };
      if (!resp.ok || !data.session) {
        setRedeemError(data.error || 'Could not verify 3D Game VIP key.');
        return;
      }
      setGameKeyInput('');
      onSessionUpdated(data.session);
    } catch (err) {
      if (isStandaloneNativeApp() && isBackendUnreachableError(err)) {
        try {
          const localRes = localRedeemGameVipKey(clean);
          setGameKeyInput('');
          onSessionUpdated(localRes.session);
          return;
        } catch (localErr) {
          setRedeemError(
            localErr instanceof Error ? localErr.message : 'Invalid 3D Game VIP key.'
          );
          return;
        }
      }
      setRedeemError('Network error validating 3D Game VIP key.');
    } finally {
      setRedeemingKey(false);
    }
  };

  // Upload 3D models/textures and let AI auto-detect what the file is & save it under AI-detected name
  const handleUploadAndDetectFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    const maxModels = activeRankInfo?.maxModels ?? 3;
    const currentModelCount = assets.filter((a) => a.role !== 'texture').length;

    for (const file of Array.from(fileList)) {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      const isImage = ['png', 'jpg', 'jpeg', 'webp'].includes(ext);
      const isModel = ['glb', 'gltf', 'obj', 'stl', 'fbx'].includes(ext);
      if (!isImage && !isModel) {
        setError(
          `Unsupported file "${file.name}". Upload .glb, .gltf, .fbx, .obj, .stl 3D models or .png/.jpg/.webp textures.`
        );
        continue;
      }
      if (isModel && currentModelCount >= maxModels) {
        setError(
          `Your ${activeRankInfo?.name || 'VIP'} plan supports up to ${maxModels} custom 3D models. Upgrade to VIP Max or Ultra VIP for more.`
        );
        break;
      }

      const objectUrl = URL.createObjectURL(file);
      const assetId = `ast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      // Insert immediately with detecting=true state
      const initialAsset: UploadedGameAsset = {
        id: assetId,
        originalName: file.name,
        name: file.name.replace(/\.[^.]+$/, ''),
        ext,
        role: isImage ? 'texture' : 'player',
        aiCategoryLabel: 'AI Scanning File...',
        aiSummary: 'Detecting file structure and assigning role...',
        detecting: true,
        size: file.size,
        scale: 1,
        yOffset: 0,
        objectUrl,
        previewThumbUrl: isImage ? objectUrl : undefined,
      };
      setAssets((prev) => [...prev, initialAsset]);

      // Extract small header snippet for AI classification (non-blocking)
      let textSnippet = '';
      let imageDataUrl = '';
      if (ext === 'gltf' || ext === 'obj') {
        try {
          textSnippet = (await file.slice(0, 4096).text()).replace(/[^\x20-\x7E\n\r\t]/g, ' ');
        } catch {
          // ignore
        }
      } else if (isImage && file.size <= 2 * 1024 * 1024) {
        try {
          imageDataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => resolve('');
            reader.readAsDataURL(file);
          });
        } catch {
          // ignore
        }
      }

      try {
        const resp = await fetch('/api/game-dev/detect-asset', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            fileName: file.name,
            ext,
            size: file.size,
            textSnippet,
            imageDataUrl,
          }),
        });

        const detected = (await resp.json()) as {
          role?: GameAssetRole;
          detectedName?: string;
          categoryLabel?: string;
          summary?: string;
          suggestedScale?: number;
        };

        const finalName = detected.detectedName || initialAsset.name;
        const finalRole = detected.role || initialAsset.role;

        setAssets((prev) =>
          prev.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  name: finalName,
                  role: finalRole,
                  aiCategoryLabel: detected.categoryLabel || 'Detected 3D Asset',
                  aiSummary: detected.summary || 'Ready in 3D project.',
                  scale: detected.suggestedScale || 1,
                  detecting: false,
                }
              : a
          )
        );

        // Announce AI auto-save inside 3D Chat so user sees what AI detected & saved!
        setTrackMessages((prev) => ({
          ...prev,
          '3d': [
            ...prev['3d'],
            {
              id: makeMsgId(),
              role: 'assistant',
              content: `Game File Detected & Saved!\n- **Original File:** \`${file.name}\`\n- **AI-Saved Name:** \`${finalName}\`\n- **Detected Type:** ${detected.categoryLabel || finalRole}\n- **Note:** ${detected.summary || 'Loaded into live 3D engine.'}\n\nএখন চ্যাটে বলুন এই ফাইল দিয়ে কেমন গেম বানাবো বা কী পরিবর্তন করতে হবে!`,
              createdAt: Date.now(),
            },
          ],
        }));
      } catch {
        setAssets((prev) =>
          prev.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  aiCategoryLabel: isImage ? 'Surface Texture' : '3D Model',
                  aiSummary: 'Saved in Game Files.',
                  detecting: false,
                }
              : a
          )
        );
      }
    }
  };

  const handleAttachReferenceImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    const nextImages: GameDevImageAttachment[] = [];

    for (const file of Array.from(fileList).slice(0, 4)) {
      if (!file.type.startsWith('image/')) {
        setError(`"${file.name}" is not an image. Please select PNG, JPG, or WEBP reference pictures.`);
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError(`Image "${file.name}" is larger than 10MB.`);
        continue;
      }
      const dataBase64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          const idx = res.indexOf(',');
          resolve(idx >= 0 ? res.slice(idx + 1) : res);
        };
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      if (!dataBase64) continue;
      const previewUrl = URL.createObjectURL(file);
      nextImages.push({
        id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        mimeType: file.type || 'image/png',
        dataBase64,
        previewUrl,
      });
    }

    if (nextImages.length > 0) {
      setPendingImages((prev) => [...prev, ...nextImages].slice(0, 4));
    }
  };

  const handleSendGameChat = async (overridePrompt?: string) => {
    const rawText = (overridePrompt ?? promptInput).trim();
    const attachedNow = overridePrompt ? [] : [...pendingImages];
    if ((!rawText && attachedNow.length === 0) || streaming) return;

    const text =
      rawText ||
      'Analyze the attached reference UI & game design picture(s) and build the game matching this exact visual style, layout, colors, and gameplay.';

    if (track === '3d' && !hasGameVip) {
      setError('3D Big Games requires an active 3D Game VIP Key.');
      return;
    }

    setError('');
    if (!overridePrompt) {
      setPromptInput('');
      setPendingImages([]);
    }
    setStreaming(true);

    const activeTrack = track;
    const userMsg: GameDevChatMessage = {
      id: makeMsgId(),
      role: 'user',
      content: text,
      images: attachedNow.length > 0 ? attachedNow : undefined,
      createdAt: Date.now(),
    };
    const assistantMsgId = makeMsgId();
    const assistantPlaceholder: GameDevChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      thinkingText:
        activeTrack === '3d' ? 'Architecting 3D Game & Assets...' : 'Thinking & Writing Game Code...',
      isStreaming: true,
      createdAt: Date.now(),
    };

    const nextHistory = [...trackMessages[activeTrack], userMsg];
    setTrackMessages((prev) => ({
      ...prev,
      [activeTrack]: [...nextHistory, assistantPlaceholder],
    }));

    let accumulated = '';
    let streamErr = '';
    let donePayload: Record<string, unknown> | null = null;

    try {
      try {
        await postSseStream(
          '/api/game-dev/chat/stream',
          {
            track: activeTrack,
            messages: nextHistory.map((m) => ({
              role: m.role,
              content: m.content,
              images: m.images?.map((img) => ({
                name: img.name,
                mimeType: img.mimeType,
                dataBase64: img.dataBase64,
              })),
            })),
            currentHtml: trackHtml[activeTrack],
            currentThreeConfig: activeTrack === '3d' ? threeConfig : null,
            assets:
              activeTrack === '3d'
                ? assets.map((a) => ({
                    id: a.id,
                    name: a.name,
                    originalName: a.originalName,
                    role: a.role,
                    ext: a.ext,
                    scale: a.scale,
                    yOffset: a.yOffset,
                  }))
                : [],
          },
          {
            onStatus: (st) => {
              setTrackMessages((prev) => ({
                ...prev,
                [activeTrack]: prev[activeTrack].map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, thinkingText: st.label || 'Thinking...' }
                    : m
                ),
              }));
            },
            onThought: (th) => {
              const snippet = String(th.text || '').trim();
              if (!snippet) return;
              setTrackMessages((prev) => ({
                ...prev,
                [activeTrack]: prev[activeTrack].map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, thinkingText: snippet.slice(-130) }
                    : m
                ),
              }));
            },
            onDelta: (delta) => {
              const chunk = String(delta.text || '');
              if (!chunk) return;
              accumulated += chunk;
              const visibleLive = accumulated.replace(/<<<THREE_GAME_STATE>>>[\s\S]*$/g, '');
              setTrackMessages((prev) => ({
                ...prev,
                [activeTrack]: prev[activeTrack].map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: visibleLive, thinkingText: undefined }
                    : m
                ),
              }));
            },
            onDone: (payload) => {
              donePayload = payload;
            },
            onError: (errMsg) => {
              streamErr = errMsg;
            },
          }
        );
      } catch (streamCatchErr) {
        if (isBackendUnreachableError(streamCatchErr) && isStandaloneNativeApp()) {
          setTrackMessages((prev) => ({
            ...prev,
            [activeTrack]: prev[activeTrack].map((m) =>
              m.id === assistantMsgId
                ? { ...m, thinkingText: 'Connecting APK Game AI...' }
                : m
            ),
          }));
          const fallback = await callFallbackPublicChat({
            mode: 'game_developer',
            gameTrack: activeTrack,
            messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
            aiName: config.aiName,
            creatorName: config.creatorName,
            customSystemInstruction: config.customSystemInstruction,
          });
          accumulated = fallback.text;
          donePayload = {
            text: fallback.text,
            totalTokens: fallback.totalTokens,
          };
        } else {
          throw streamCatchErr;
        }
      }

      if (streamErr && !accumulated) {
        setTrackMessages((prev) => ({
          ...prev,
          [activeTrack]: prev[activeTrack].filter((m) => m.id !== assistantMsgId),
        }));
        setError(streamErr);
        return;
      }

      const payload = (donePayload || {}) as {
        text?: string;
        html?: string;
        threeConfig?: ThreeGameConfig | null;
        assetAdjustments?: Array<{
          id?: string;
          role?: GameAssetRole;
          scale?: number;
          yOffset?: number;
          name?: string;
        }>;
        totalTokens?: number;
        session?: StudioSessionState;
      };

      if (payload.session) onSessionUpdated(payload.session);

      const finalText = String(
        payload.text || accumulated.replace(/<<<THREE_GAME_STATE>>>[\s\S]*$/g, '').trim()
      );
      const nextHtml = String(payload.html || extractLiveHtmlFromMarkdown(finalText) || '');

      if (nextHtml) {
        setTrackHtml((prev) => ({ ...prev, [activeTrack]: nextHtml }));
      }

      if (activeTrack === '3d') {
        if (payload.threeConfig) {
          setThreeConfig(payload.threeConfig);
        }
        if (Array.isArray(payload.assetAdjustments) && payload.assetAdjustments.length > 0) {
          setAssets((prev) =>
            prev.map((a) => {
              const adj = payload.assetAdjustments!.find((x) => x.id === a.id || x.name === a.name);
              if (!adj) return a;
              return {
                ...a,
                role: adj.role || a.role,
                scale: typeof adj.scale === 'number' ? Math.max(0.2, Math.min(4, adj.scale)) : a.scale,
                yOffset: typeof adj.yOffset === 'number' ? Math.max(-5, Math.min(5, adj.yOffset)) : a.yOffset,
                name: typeof adj.name === 'string' && adj.name.trim() ? adj.name.trim() : a.name,
              };
            })
          );
        }
      }

      setTrackMessages((prev) => ({
        ...prev,
        [activeTrack]: prev[activeTrack].map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: finalText,
                thinkingText: undefined,
                isStreaming: false,
                tokens: Number(payload.totalTokens || 0),
              }
            : m
        ),
      }));

      if (nextHtml || payload.threeConfig) {
        setPreviewTab('play');
      }

      if (streamErr) setError(streamErr);
    } catch (err) {
      setTrackMessages((prev) => ({
        ...prev,
        [activeTrack]: prev[activeTrack].filter((m) => m.id !== assistantMsgId),
      }));
      setError(
        isBackendUnreachableError(err)
          ? 'Game server unreachable. Check your internet connection or Live Server URL in Admin.'
          : 'Network error communicating with Game AI.'
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleCopyCode = async () => {
    if (!currentHtml) return;
    if (!isChatVip) {
      onRequireVipForAction('Game Source Code Copy');
      return;
    }
    try {
      await navigator.clipboard.writeText(currentHtml);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleDownloadZip = async () => {
    if (!currentHtml) return;
    if (!isChatVip) {
      onRequireVipForAction('Game ZIP Download');
      return;
    }
    const zip = new JSZip();
    zip.file('index.html', currentHtml);
    zip.file(
      'README.md',
      `# ${threeConfig.title || 'SAIFUL 69X Game'}\n\nBuilt with ${config.aiName} Game Developer Studio.\n`
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `saiful69x-${track}-game.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const starters =
    track === 'web' ? WEB_GAME_STARTERS : track === '2d' ? TWO_D_STARTERS : THREE_D_STARTERS;

  return (
    <div className="flex-1 h-full min-h-0 flex flex-col bg-[#080B13] overflow-hidden">
      {/* Standalone Fullscreen Game Studio Top Bar */}
      <div className="shrink-0 border-b border-slate-800/90 bg-[#0D1320] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToChat}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-700 bg-[#080B13] hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
            Back to Chat
          </button>

          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500/25 to-emerald-500/20 border border-violet-400/40 hidden sm:flex items-center justify-center text-violet-200">
            <Gamepad2 className="w-4 h-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-slate-100">Game Developer Studio</h1>
              {activeRankInfo && (
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${activeRankInfo.pill}`}>
                  {activeRankInfo.badge}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 hidden md:block">
              {activeRankInfo
                ? `${activeRankInfo.aiTier} · Live 3D Action Engine`
                : 'AI Game Chat · Web, 2D Canvas & 3D Big Games'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 3 Track Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080B12] border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTrack('web');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                track === 'web'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Web Game
            </button>

            <button
              type="button"
              onClick={() => {
                setTrack('2d');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                track === '2d'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              2D Game
            </button>

            <button
              type="button"
              onClick={() => {
                setTrack('3d');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                track === '3d'
                  ? gameRank === 'ultra_vip'
                    ? 'bg-gradient-to-r from-fuchsia-500 via-amber-400 to-yellow-300 text-slate-950 font-bold'
                    : 'bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] text-slate-950 font-bold'
                  : 'text-amber-300 hover:bg-amber-500/10'
              }`}
            >
              {hasGameVip ? <Crown className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              3D Big Games
            </button>
          </div>

          {/* Mobile Chat / Game Output Toggle */}
          {(track !== '3d' || hasGameVip) && (
            <div className="flex lg:hidden items-center p-1 rounded-xl bg-[#080B12] border border-slate-800">
              <button
                type="button"
                onClick={() => setMobileTab('studio')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  mobileTab === 'studio' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400'
                }`}
              >
                AI Chat
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('preview')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  mobileTab === 'preview' ? 'bg-slate-800 text-amber-300' : 'text-slate-400'
                }`}
              >
                Preview
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Track Body */}
      {track === '3d' && !hasGameVip ? (
        /* 3-Tier 3D Big Games VIP Showcase & Key Redemption */
        <div className="flex-1 overflow-y-auto term-scroll p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl border border-amber-400/45 bg-amber-500/15 flex items-center justify-center text-amber-300">
                <Box className="w-6 h-6" />
              </div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-amber-300">
                3 TIERS OF 3D GAME ENGINE ACCESS
              </p>
              <h2 className="text-xl sm:text-2xl font-bold text-amber-50">
                Choose Your 3D Big Games Rank
              </h2>
              <p className="text-xs text-slate-300 max-w-xl mx-auto leading-relaxed">
                প্রতিটি র‍্যাঙ্ক অনুযায়ী আলাদা 3D ফিচার, কাস্টম মডেল লিমিট ও AI পাওয়ার পাবেন — <strong className="text-fuchsia-300">Ultra VIP</strong>-তে আনলক হবে সব সিক্রেট ইঞ্জিন ফিচার!
              </p>
            </div>

            {/* 3 VIP Ranks Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {(['vip', 'vip_max', 'ultra_vip'] as const).map((tierKey) => {
                const info = RANK_META[tierKey];
                return (
                  <div
                    key={tierKey}
                    className={`rounded-2xl border ${info.border} bg-gradient-to-b from-[#131726] to-[#090B12] p-4 space-y-3`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${info.pill}`}>
                        {info.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {info.aiTier}
                      </span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {info.perks.map((perk) => (
                        <li key={perk} className="flex items-start gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            {/* Key Activation Card */}
            <div className="max-w-lg mx-auto rounded-2xl border border-amber-400/40 bg-[#0D111C] p-5 space-y-4">
              <div className="rounded-xl border border-slate-800 bg-[#090C14] px-3.5 py-2 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-slate-300">
                  <Shield className="w-4 h-4 text-sky-400" />
                  Session Shield ID
                </span>
                <span className="font-mono font-semibold text-cyan-300 tabular-nums">{shieldId}</span>
              </div>

              <form onSubmit={handleRedeemGameKey} className="space-y-3">
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-amber-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={gameKeyInput}
                    onChange={(e) => setGameKeyInput(e.target.value.toUpperCase())}
                    placeholder="Enter Key (VIP / VIP Max / Ultra VIP)"
                    className="w-full bg-[#121622] border border-slate-700 focus:border-amber-400 rounded-xl pl-10 pr-3.5 py-3 text-sm font-mono uppercase tracking-wider text-slate-100 placeholder:text-slate-500 focus:outline-none"
                  />
                </div>

                {redeemError && (
                  <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                    {redeemError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={redeemingKey}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] hover:brightness-105 disabled:opacity-50 text-sm font-bold text-slate-950 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {redeemingKey ? 'Activating 3D Rank...' : 'Activate 3D VIP Key'}
                </button>
              </form>

              <div className="text-center">
                <a
                  href={DEVELOPER_TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:brightness-105 text-xs font-bold text-slate-950"
                >
                  <Send className="w-3.5 h-3.5" />
                  Buy Key · Contact Developer ({DEVELOPER_TELEGRAM_HANDLE})
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Unified Split Workspace: Conversational AI Chat (+ Game Files Tab for 3D) | Live Playable Preview & Code */
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* LEFT COLUMN: AI Chat & (for 3D) Game Files Auto-Detector */}
          <div
            className={`w-full lg:w-[46%] xl:w-[44%] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800/90 bg-[#0B101B] flex flex-col min-h-0 ${
              mobileTab === 'preview' ? 'hidden lg:flex' : 'flex flex-1 lg:flex-none'
            }`}
          >
            {/* 3D Sub-Navigation: AI Chat vs Game Files (Auto-Detect Vault) */}
            {track === '3d' && hasGameVip && (
              <div className="shrink-0 px-3 py-2 border-b border-slate-800/80 bg-[#090D16] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0D1320] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setThreePanelTab('chat')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      threePanelTab === 'chat'
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    3D AI Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setThreePanelTab('files')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      threePanelTab === 'files'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Game Files ({assets.length})
                  </button>
                </div>

                <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                  {formatExpiryRemaining(session?.gameVipExpiresAt)}
                </span>
              </div>
            )}

            {/* 3D GAME FILES PANEL (Upload & AI Auto-Detect / Save) */}
            {track === '3d' && threePanelTab === 'files' ? (
              <div className="flex-1 overflow-y-auto term-scroll p-4 space-y-4">
                <div className="rounded-2xl border border-amber-500/30 bg-[#080B13] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xs font-bold text-amber-200">
                        Game Files · AI Auto-Detect & Save
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        আপনার ৩ডি মডেল (`.glb`, `.gltf`, `.fbx`, `.obj`, `.stl`) বা টেক্সচার আপলোড করুন — AI অটো ডিটেক্ট করবে এটি Hero, Map, Enemy নাকি Prop, এবং সেই নামে সেভ করবে!
                      </p>
                    </div>
                  </div>

                  <label className="w-full py-3 px-4 rounded-xl border border-dashed border-amber-400/50 bg-amber-500/10 hover:bg-amber-500/18 text-xs font-bold text-amber-200 flex items-center justify-center gap-2 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4" />
                    Upload 3D Models (.glb/.fbx/.obj/.stl) & Textures
                    <input
                      type="file"
                      multiple
                      accept=".glb,.gltf,.fbx,.obj,.stl,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => {
                        handleUploadAndDetectFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {assets.length === 0 ? (
                  <div className="rounded-2xl border border-slate-800 bg-[#080B13] p-6 text-center space-y-2">
                    <Box className="w-8 h-8 text-slate-600 mx-auto" />
                    <p className="text-xs font-semibold text-slate-300">No Game Files Uploaded Yet</p>
                    <p className="text-[11px] text-slate-500">
                      Upload characters, maps, vehicles, or textures above. AI will auto-classify and bind them to your 3D world.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {assets.map((asset) => (
                      <div
                        key={asset.id}
                        className="rounded-xl border border-slate-800 bg-[#080B13] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {asset.previewThumbUrl ? (
                              <img
                                src={asset.previewThumbUrl}
                                alt={asset.name}
                                className="w-9 h-9 rounded-lg object-cover border border-slate-700 shrink-0"
                              />
                            ) : (
                              <span className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
                                {asset.detecting ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : asset.role === 'texture' ? (
                                  <ImageIcon className="w-4 h-4 text-sky-400" />
                                ) : (
                                  <Box className="w-4 h-4" />
                                )}
                              </span>
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <input
                                type="text"
                                value={asset.name}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setAssets((prev) =>
                                    prev.map((a) => (a.id === asset.id ? { ...a, name: val } : a))
                                  );
                                }}
                                className="bg-transparent border-b border-transparent focus:border-amber-400 text-xs font-mono font-bold text-slate-100 focus:outline-none w-full"
                              />
                              <p className="text-[11px] text-emerald-300">
                                {asset.aiCategoryLabel || asset.role} · .{asset.ext.toUpperCase()}
                              </p>
                              {asset.aiSummary && (
                                <p className="text-[11px] text-slate-400 leading-snug">
                                  {asset.aiSummary}
                                </p>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(asset.objectUrl);
                              setAssets((prev) => prev.filter((a) => a.id !== asset.id));
                            }}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {asset.role !== 'texture' && (
                          <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-800/80 text-[11px]">
                            <select
                              value={asset.role}
                              onChange={(e) => {
                                const nextRole = e.target.value as GameAssetRole;
                                setAssets((prev) =>
                                  prev.map((a) => (a.id === asset.id ? { ...a, role: nextRole } : a))
                                );
                              }}
                              className="bg-[#0F1523] border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200"
                            >
                              <option value="player">Hero / Character</option>
                              <option value="map">Map / Terrain</option>
                              <option value="enemy">Enemy / Boss</option>
                              <option value="prop">Prop / Vehicle</option>
                            </select>

                            <label className="flex items-center gap-1.5 text-slate-400 font-mono">
                              Scale {asset.scale.toFixed(1)}x
                              <input
                                type="range"
                                min={0.3}
                                max={3.5}
                                step={0.1}
                                value={asset.scale}
                                onChange={(e) => {
                                  const sc = Number(e.target.value);
                                  setAssets((prev) =>
                                    prev.map((a) => (a.id === asset.id ? { ...a, scale: sc } : a))
                                  );
                                }}
                                className="w-16 accent-amber-400"
                              />
                            </label>

                            <label className="flex items-center gap-1.5 text-slate-400 font-mono">
                              Y {asset.yOffset.toFixed(1)}
                              <input
                                type="range"
                                min={-3}
                                max={3}
                                step={0.2}
                                value={asset.yOffset}
                                onChange={(e) => {
                                  const yo = Number(e.target.value);
                                  setAssets((prev) =>
                                    prev.map((a) => (a.id === asset.id ? { ...a, yOffset: yo } : a))
                                  );
                                }}
                                className="w-14 accent-sky-400"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setThreePanelTab('chat')}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] text-xs font-bold text-slate-950 cursor-pointer"
                >
                  Go to 3D AI Chat & Build Game
                </button>
              </div>
            ) : (
              /* CONVERSATIONAL AI GAME CHAT (Web, 2D, and 3D) */
              <>
                <div className="flex-1 overflow-y-auto term-scroll p-3.5 sm:p-4 space-y-4">
                  {currentMessages.length === 0 ? (
                    <div className="space-y-4 py-2">
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold text-emerald-300">
                          {track === '3d'
                            ? '3D Big Games AI Architect · Real-Time Code & Bug Fixer'
                            : track === '2d'
                            ? '2D Canvas Game AI · Interactive Chat Builder'
                            : 'Web Game AI · Interactive Chat Builder'}
                        </p>
                        <h2 className="text-base font-bold text-slate-100">
                          {track === '3d'
                            ? 'Chat to Build & Fix Your 3D Game'
                            : track === '2d'
                            ? 'Chat to Build & Fix Your 2D Game'
                            : 'Chat to Build & Fix Your Web Game'}
                        </h2>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {track === '3d'
                            ? 'Game Files-এ মডেল আপলোড করুন, AI অটো ডিটেক্ট করে সেভ করবে। তারপর চ্যাটে বলে গেম বানান বা কোনো বাগ থাকলে বলুন—AI লাইভ কোড লিখে প্রিভিউ আপডেট করবে!'
                            : 'আপনার মনের মতো গেম আইডিয়া লিখুন বা কোনো বাগ ফিক্স/পরিবর্তন করতে বলুন—AI চ্যাটে লাইভ কোড লিখে ডানপাশে গেম চালিয়ে দেবে!'}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        {starters.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => handleSendGameChat(s.prompt)}
                            className="p-3 rounded-xl border border-slate-800 bg-[#080B13] hover:border-emerald-500/50 text-left space-y-1 transition-colors cursor-pointer"
                          >
                            <p className="text-xs font-semibold text-emerald-300">{s.label}</p>
                            <p className="text-[11px] text-slate-400 line-clamp-2">{s.prompt}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    currentMessages.map((msg) => {
                      const isUser = msg.role === 'user';
                      const segments = isUser ? [] : splitChatSegments(msg.content);
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[95%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                              isUser
                                ? 'bg-emerald-600/20 border border-emerald-500/40 text-slate-100'
                                : 'bg-[#080B13] border border-slate-800 text-slate-200 w-full'
                            }`}
                          >
                            {isUser ? (
                              <div className="space-y-2">
                                {msg.images && msg.images.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {msg.images.map((img) =>
                                      img.previewUrl ? (
                                        <img
                                          key={img.id}
                                          src={img.previewUrl}
                                          alt={img.name}
                                          className="max-h-36 rounded-lg border border-white/15 object-cover"
                                        />
                                      ) : (
                                        <span
                                          key={img.id}
                                          className="px-2 py-1 rounded bg-black/30 text-[10px] font-mono"
                                        >
                                          {img.name}
                                        </span>
                                      )
                                    )}
                                  </div>
                                )}
                                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {msg.isStreaming && !msg.content && (
                                  <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                    <span>{msg.thinkingText || 'Thinking & Coding...'}</span>
                                  </div>
                                )}

                                {segments.map((seg, idx) =>
                                  seg.type === 'text' ? (
                                    <p
                                      key={idx}
                                      className="whitespace-pre-wrap break-words text-xs leading-relaxed"
                                    >
                                      {seg.body}
                                      {msg.isStreaming && idx === segments.length - 1 && (
                                        <span className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-emerald-400 animate-pulse" />
                                      )}
                                    </p>
                                  ) : (
                                    <div
                                      key={idx}
                                      className="rounded-xl border border-slate-800 bg-[#05080F] overflow-hidden"
                                    >
                                      <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-400">
                                        <span>
                                          {seg.lang} {msg.isStreaming ? '· writing live...' : ''}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPreviewTab('play');
                                            setMobileTab('preview');
                                          }}
                                          className="text-emerald-300 hover:underline cursor-pointer"
                                        >
                                          Play Output
                                        </button>
                                      </div>
                                      <pre
                                        onCopy={(e) => {
                                          if (!isChatVip) {
                                            e.preventDefault();
                                            onRequireVipForAction('Game Source Code Copy');
                                          }
                                        }}
                                        className="p-2.5 max-h-56 overflow-auto term-scroll font-mono text-[11px] text-slate-300 select-none sm:select-text"
                                      >
                                        <code>{seg.body}</code>
                                      </pre>
                                    </div>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Chat Composer */}
                <div className="shrink-0 border-t border-slate-800/90 bg-[#090D16] p-3 space-y-2">
                  {error && (
                    <p className="text-xs text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg px-3 py-2">
                      {error}
                    </p>
                  )}

                  {/* Pending Reference UI/Game Pictures Strip */}
                  {pendingImages.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#080B13] p-2">
                      {pendingImages.map((img) => (
                        <div
                          key={img.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0D1320] px-2 py-1 text-[11px]"
                        >
                          {img.previewUrl && (
                            <img
                              src={img.previewUrl}
                              alt={img.name}
                              className="w-6 h-6 rounded object-cover"
                            />
                          )}
                          <span className="max-w-[110px] truncate text-slate-200 font-mono text-[10px]">
                            {img.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (img.previewUrl) URL.revokeObjectURL(img.previewUrl);
                              setPendingImages((prev) => prev.filter((p) => p.id !== img.id));
                            }}
                            aria-label={`Remove ${img.name}`}
                            className="text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick Bug-Fix, Reference Picture & 3D Upload Toolbar */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sky-400/40 bg-sky-500/12 hover:bg-sky-500/22 text-[11px] font-semibold text-sky-200 cursor-pointer">
                      <Camera className="w-3 h-3" />
                      Reference Pic
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        onChange={(e) => {
                          handleAttachReferenceImages(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>

                    {track === '3d' && (
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400/40 bg-amber-500/12 hover:bg-amber-500/22 text-[11px] font-semibold text-amber-200 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        Add 3D (.glb/.fbx)
                        <input
                          type="file"
                          multiple
                          accept=".glb,.gltf,.fbx,.obj,.stl,.png,.jpg,.jpeg,.webp"
                          onChange={(e) => {
                            handleUploadAndDetectFiles(e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    )}

                    {(currentHtml || track === '3d') && (
                      <button
                        type="button"
                        onClick={() =>
                          setPromptInput((prev) =>
                            prev.trim()
                              ? prev
                              : 'Fix any gameplay/physics bugs and polish controls & graphics.'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 bg-[#0D1320] hover:border-emerald-400/50 text-[11px] text-slate-300 cursor-pointer"
                      >
                        <Wrench className="w-3 h-3 text-emerald-400" />
                        Fix Bugs
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendGameChat();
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
                          handleSendGameChat();
                        }
                      }}
                      placeholder={
                        track === '3d'
                          ? 'Bolun ki game banabo, reference pic din, ba bug fix likhun...'
                          : `Describe your ${track === '2d' ? '2D' : 'Web'} game or attach a UI/game picture...`
                      }
                      className="flex-1 resize-none bg-[#080B13] border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={streaming || (!promptInput.trim() && pendingImages.length === 0)}
                      className={`h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        track === '3d'
                          ? 'bg-gradient-to-r from-[#FDE68A] via-[#FBBF24] to-[#F59E0B] text-slate-950'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {streaming ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {streaming ? 'Coding...' : 'Build'}
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>

          {/* RIGHT COLUMN: Live Playable Game Output & Source Code */}
          <div
            className={`flex-1 min-h-0 flex flex-col bg-[#070A11] ${
              mobileTab === 'studio' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="px-4 py-2 border-b border-slate-800 bg-[#0E1420] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#080B12] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewTab('play')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    previewTab === 'play'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  {track === '3d' ? 'Live 3D Output' : 'Play Output'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('code')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    previewTab === 'code'
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Code
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {track === '3d' && gameRank === 'ultra_vip' && (
                  <button
                    type="button"
                    onClick={() => setSecretDockOpen((o) => !o)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                      secretDockOpen
                        ? 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200'
                        : 'bg-gradient-to-r from-fuchsia-500/20 to-amber-500/20 border-fuchsia-400/45 text-amber-200'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    Secret Engine
                  </button>
                )}

                {currentHtml && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : isChatVip ? (
                        <Copy className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadZip}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
                    >
                      {isChatVip ? (
                        <FileArchive className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      ZIP
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Ultra VIP Secret Engine Dock */}
            {track === '3d' && gameRank === 'ultra_vip' && secretDockOpen && previewTab === 'play' && (
              <div className="shrink-0 border-b border-fuchsia-500/35 bg-[#120D1E] px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() =>
                    setThreeConfig((prev) => ({ ...prev, godMode: !prev.godMode }))
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                    threeConfig.godMode
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  God Mode: {threeConfig.godMode ? 'ON' : 'OFF'}
                </button>

                <div className="flex items-center gap-1">
                  {(['none', 'dance_groove', 'backflip_spin', 'fly_patrol'] as GameCharacterAction[]).map((act) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setThreeConfig((prev) => ({ ...prev, characterAction: act }))}
                      className={`px-2 py-1 rounded-lg border font-medium cursor-pointer ${
                        (threeConfig.characterAction || 'none') === act
                          ? 'bg-fuchsia-500/30 border-fuchsia-400 text-fuchsia-100'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {act === 'none'
                        ? 'Normal'
                        : act === 'dance_groove'
                        ? 'Dance'
                        : act === 'backflip_spin'
                        ? 'Flip'
                        : 'Fly'}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1.5 text-slate-300 font-mono">
                  Speed {(threeConfig.timeScale || 1).toFixed(1)}x
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.2}
                    value={threeConfig.timeScale || 1}
                    onChange={(e) =>
                      setThreeConfig((prev) => ({ ...prev, timeScale: Number(e.target.value) }))
                    }
                    className="w-16 accent-fuchsia-400"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setThreeConfig((prev) => ({
                      ...prev,
                      bossEnabled: true,
                      allyPetEnabled: true,
                      weather: 'neon_embers',
                      lightingPreset: 'cyber_storm',
                      weaponStyle: 'shockwave',
                      godMode: true,
                    }))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-fuchsia-500 to-amber-400 text-slate-950 font-bold cursor-pointer ml-auto"
                >
                  <Zap className="w-3 h-3" />
                  Secret Overdrive
                </button>
              </div>
            )}

            {previewTab === 'code' ? (
              !currentHtml ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <Code2 className="w-9 h-9 text-slate-600" />
                  <p className="text-xs text-slate-400">
                    Chat with AI on the left to watch live game code appear here.
                  </p>
                </div>
              ) : (
                <div className="flex-1 overflow-auto term-scroll p-4 font-mono text-xs text-slate-200 select-none sm:select-text">
                  <pre
                    onCopy={(e) => {
                      if (!isChatVip) {
                        e.preventDefault();
                        onRequireVipForAction('Game Source Code Copy');
                      }
                    }}
                    className="whitespace-pre-wrap break-words"
                  >
                    {currentHtml}
                  </pre>
                </div>
              )
            ) : track === '3d' ? (
              <div className="flex-1 min-h-0 relative">
                <ThreeGameViewport
                  gameConfig={threeConfig}
                  assets={assets}
                  onQuickConfigPatch={(patch) =>
                    setThreeConfig((prev) => ({ ...prev, ...patch }))
                  }
                />
              </div>
            ) : !currentHtml ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
                <Gamepad2 className="w-10 h-10 text-slate-600" />
                <p className="text-sm font-semibold text-slate-200">
                  {track === '2d' ? '2D Game Output Ready' : 'Web Game Output Ready'}
                </p>
                <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                  Chat with AI on the left to build your game, fix bugs, or tweak rules—your playable game will launch live right here!
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 bg-white">
                <iframe
                  title={`${track} game output`}
                  srcDoc={currentHtml}
                  sandbox="allow-scripts allow-forms allow-modals"
                  className="w-full h-full border-0"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
