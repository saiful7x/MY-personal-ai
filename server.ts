import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin &&
    (origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin.startsWith('http://localhost:') ||
      origin === 'capacitor://localhost' ||
      origin.endsWith('.run.app'))
  ) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-Studio-Session'
    );
    res.setHeader('Access-Control-Expose-Headers', 'X-Studio-Session');
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});
app.use(express.json({ limit: '25mb' }));
app.use(cookieParser());

// ---------------------------------------------------------------------------
// Gemini Clients (Server-Side Only)
// ---------------------------------------------------------------------------
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const TEXT_MODEL_CANDIDATES = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
const modelCooldownUntil = new Map<string, number>();

function isQuotaOrRateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg);
}

function formatFriendlyAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'AI request failed.');
  const retryMatch = raw.match(/retry in\s+([0-9hms.]+)/i);
  if (/429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(raw)) {
    const waitInfo = retryMatch ? ` (Retry in ${retryMatch[1]})` : '';
    return `AI ফ্রি কোটা সাময়িকভাবে পূর্ণ হয়েছে${waitInfo}। কিছুক্ষণ পর আবার চেষ্টা করুন অথবা Settings > Secrets থেকে বিলিং-যুক্ত Gemini API Key ব্যবহার করুন।`;
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return 'Gemini API Key সঠিক নয় বা অনুমতি নেই। Settings > Secrets প্যানেল চেক করুন।';
  }
  if (/^\{.*"error"/.test(raw.trim())) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        return parsed.error.message.split('\n')[0].slice(0, 220);
      }
    } catch {
      // ignore
    }
  }
  return raw.split('\n')[0].slice(0, 240);
}

function getOrderedModels(preferFastLite = false): string[] {
  const now = Date.now();
  const base = preferFastLite
    ? ['gemini-3.1-flash-lite', 'gemini-4-hydrogen']
    : [...TEXT_MODEL_CANDIDATES];
  const ready = base.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  return ready.length > 0 ? ready : ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
}

function buildConfigForModel(
  model: string,
  baseConfig: Record<string, unknown>,
  thinkingMode: 'fast' | 'deep' = 'fast'
): Record<string, unknown> {
  const cfg: Record<string, unknown> = { ...baseConfig };
  if (model === 'gemini-4-hydrogen') {
    cfg.thinkingConfig = {
      thinkingLevel: thinkingMode === 'deep' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
    };
  } else {
    // gemini-3.1-flash-lite runs fastest without heavy thinking in fast mode
    if (thinkingMode === 'deep') {
      cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    } else {
      delete cfg.thinkingConfig;
    }
  }
  return cfg;
}

async function callGeminiWithFallback(
  params: {
    contents: unknown;
    config?: Record<string, unknown>;
    thinkingMode?: 'fast' | 'deep';
    preferFastLite?: boolean;
  }
) {
  const models = getOrderedModels(params.preferFastLite);
  let lastErr: unknown = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.contents as never,
        config: buildConfigForModel(model, params.config || {}, params.thinkingMode || 'fast') as never,
      });
      return { response, model };
    } catch (err) {
      lastErr = err;
      if (isQuotaOrRateError(err)) {
        modelCooldownUntil.set(model, Date.now() + 10 * 60_000);
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All AI models are temporarily busy.');
}

async function streamGeminiWithFallback(
  params: {
    contents: unknown;
    config?: Record<string, unknown>;
    thinkingMode?: 'fast' | 'deep';
    preferFastLite?: boolean;
  }
) {
  const models = getOrderedModels(params.preferFastLite);
  let lastErr: unknown = null;

  for (const model of models) {
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: params.contents as never,
        config: buildConfigForModel(model, params.config || {}, params.thinkingMode || 'fast') as never,
      });
      return { stream, model };
    } catch (err) {
      lastErr = err;
      if (isQuotaOrRateError(err)) {
        modelCooldownUntil.set(model, Date.now() + 10 * 60_000);
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All AI models are temporarily busy.');
}

// ---------------------------------------------------------------------------
// Types & Persistent Non-Secret Studio State
// ---------------------------------------------------------------------------
type StudioMode = 'app_builder' | 'website_maker' | 'coding_tutor' | 'general_chat' | 'game_developer' | 'ai_agent';
type PlanTier = 'normal' | 'vip';
type KeyType = 'chat_vip' | 'game_vip';
type GameVipRank = 'none' | 'vip' | 'vip_max' | 'ultra_vip';

function normalizeGameRank(raw: unknown, legacyPlan = false): GameVipRank {
  if (raw === 'vip' || raw === 'vip_max' || raw === 'ultra_vip') return raw;
  if (raw === 'none') return 'none';
  return legacyPlan ? 'vip' : 'none';
}

interface VipFeatureFlags {
  ttsVoiceReply: boolean;
  aiCalling: boolean;
  aiGames: boolean;
  royalGoldTheme: boolean;
  codeBoosters: boolean;
  promptVault: boolean;
  fullscreenPreview: boolean;
  bundleExport: boolean;
}

interface StudioGlobalConfig {
  aiName: string;
  creatorName: string;
  customSystemInstruction: string;
  announcementBanner: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  normalDailyLimit: number;
  vipDailyLimit: number;
  voiceInputEnabled: boolean;
  photoCreateEnabled: boolean;
  normalPhotoLimit: number;
  normalPhotoWindowHours: number;
  vipPhotoLimit: number;
  vipPhotoWindowHours: number;
  gameDeveloperEnabled: boolean;
  aiAgentEnabled?: boolean;
  defaultThinkingMode: 'fast' | 'deep';
  enabledModes: Record<StudioMode, boolean>;
  vipFeatures: VipFeatureFlags;
}

interface PhotoQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  windowHours: number;
  nextResetAt: number | null;
}

interface StudioSessionState {
  sessionId: string;
  plan: PlanTier;
  dailyLimit: number;
  tokensUsedToday: number;
  usageDate: string;
  vipKeyUsed?: string;
  vipExpiresAt?: number | null;
  gameVipPlan: boolean;
  gameVipRank: GameVipRank;
  gameVipKeyUsed?: string;
  gameVipExpiresAt?: number | null;
  photoGenTimestamps: number[];
  lastActiveAt: number;
}

interface VipKeyItem {
  code: string;
  keyType: KeyType;
  gameRank?: GameVipRank;
  dailyLimit: number;
  durationHours: number | null;
  status: 'active' | 'redeemed' | 'revoked';
  createdBy: string;
  redeemedBySession?: string;
  note?: string;
  createdAt: number;
  redeemedAt?: number;
}

type ServerAgentActionType =
  | 'gmail_send'
  | 'gmail_draft'
  | 'calendar_event'
  | 'google_task'
  | 'drive_file'
  | 'webhook'
  | 'local_note';

type ServerAgentTaskStatus =
  | 'scheduled'
  | 'running'
  | 'awaiting_confirmation'
  | 'completed'
  | 'failed'
  | 'cancelled';

interface ServerAgentTask {
  id: string;
  title: string;
  instruction: string;
  actionType: ServerAgentActionType;
  runAt: number;
  status: ServerAgentTaskStatus;
  recipientEmail?: string;
  subject?: string;
  eventStartIso?: string;
  eventEndIso?: string;
  webhookId?: string;
  generatedOutput?: string;
  executionReceipt?: string;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
  executedAt?: number;
}

interface ServerAgentActivityLog {
  id: string;
  action: string;
  detail: string;
  status: 'info' | 'success' | 'pending' | 'error';
  createdAt: number;
}

interface PersistedStudioState {
  config: StudioGlobalConfig;
  vipKeys: Record<string, VipKeyItem>;
  sessions: Record<string, StudioSessionState>;
  agentTasks?: Record<string, ServerAgentTask[]>;
  agentLogs?: Record<string, ServerAgentActivityLog[]>;
  adminHash?: { salt: string; hash: string };
}

const DATA_DIR = path.resolve(__dirname, '.data');
const STATE_FILE = path.resolve(DATA_DIR, 'studio-state.json');

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

const DEFAULT_CONFIG: StudioGlobalConfig = {
  aiName: 'SAIFUL 69X',
  creatorName: 'Saiful',
  customSystemInstruction: '',
  announcementBanner: '',
  maintenanceMode: false,
  maintenanceMessage: 'SAIFUL 69X is undergoing scheduled maintenance. Please check back shortly.',
  normalDailyLimit: 200_000,
  vipDailyLimit: 10_000_000,
  voiceInputEnabled: true,
  photoCreateEnabled: true,
  normalPhotoLimit: 3,
  normalPhotoWindowHours: 5,
  vipPhotoLimit: 50,
  vipPhotoWindowHours: 5,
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

function loadStudioState(): PersistedStudioState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStudioState>;
      const normalizedKeys: Record<string, VipKeyItem> = {};
      for (const [k, v] of Object.entries(parsed.vipKeys || {})) {
        const keyType: KeyType = v.keyType === 'game_vip' ? 'game_vip' : 'chat_vip';
        normalizedKeys[k] = {
          ...v,
          keyType,
          gameRank: keyType === 'game_vip' ? normalizeGameRank(v.gameRank, true) : undefined,
          durationHours: typeof v.durationHours === 'number' ? v.durationHours : null,
        };
      }
      const normalizedSessions: Record<string, StudioSessionState> = {};
      for (const [sid, s] of Object.entries(parsed.sessions || {})) {
        const rank = normalizeGameRank(
          (s as Partial<StudioSessionState>).gameVipRank,
          Boolean(s.gameVipPlan)
        );
        normalizedSessions[sid] = {
          ...s,
          vipExpiresAt: typeof s.vipExpiresAt === 'number' ? s.vipExpiresAt : null,
          gameVipRank: rank,
          gameVipPlan: rank !== 'none',
          gameVipExpiresAt: typeof s.gameVipExpiresAt === 'number' ? s.gameVipExpiresAt : null,
          photoGenTimestamps: Array.isArray(s.photoGenTimestamps) ? s.photoGenTimestamps : [],
        };
      }
      return {
        config: {
          ...DEFAULT_CONFIG,
          ...(parsed.config || {}),
          enabledModes: {
            ...DEFAULT_CONFIG.enabledModes,
            ...(parsed.config?.enabledModes || {}),
          },
          vipFeatures: {
            ...DEFAULT_CONFIG.vipFeatures,
            ...(parsed.config?.vipFeatures || {}),
          },
        },
        vipKeys: normalizedKeys,
        sessions: normalizedSessions,
        agentTasks:
          parsed.agentTasks && typeof parsed.agentTasks === 'object' ? parsed.agentTasks : {},
        agentLogs:
          parsed.agentLogs && typeof parsed.agentLogs === 'object' ? parsed.agentLogs : {},
        adminHash:
          parsed.adminHash && parsed.adminHash.salt && parsed.adminHash.hash
            ? parsed.adminHash
            : undefined,
      };
    }
  } catch (err) {
    console.error('Failed loading studio state, starting fresh:', err);
  }
  return {
    config: structuredClone(DEFAULT_CONFIG),
    vipKeys: {},
    sessions: {},
  };
}

const studioState: PersistedStudioState = loadStudioState();

function saveStudioState(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(studioState, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed saving studio state:', err);
  }
}

// ---------------------------------------------------------------------------
// Security & Session Helpers
// ---------------------------------------------------------------------------
function hashPasscode(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash };
}

let claimedAdminHash: { salt: string; hash: string } =
  studioState.adminHash || hashPasscode('SAIFUL');
if (!studioState.adminHash) {
  studioState.adminHash = claimedAdminHash;
  saveStudioState();
}

const adminSessions = new Map<string, number>();
const githubSessions = new Map<string, { accessToken: string; username: string; avatarUrl: string }>();
const oauthStates = new Map<string, number>();

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

function isValidAdminSession(req: express.Request): boolean {
  const token = getBearerToken(req);
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function createAdminSession(): string {
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, Date.now() + 12 * 60 * 60 * 1000);
  return token;
}

function isHttpsRequest(req: express.Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function buildCookieHeader(name: string, value: string, maxAgeSeconds: number, https: boolean): string {
  const base = `${name}=${value}; Path=/; HttpOnly; Max-Age=${maxAgeSeconds}`;
  return https
    ? `${base}; Secure; SameSite=None; Partitioned`
    : `${base}; SameSite=Lax`;
}

function verifyMutationOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin) return Boolean(req.headers['x-requested-with']);
  if (host && origin.includes(String(host))) return true;
  return Boolean(req.headers['x-requested-with']);
}

function parseCookieHeader(rawCookie: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawCookie) return out;
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function computePhotoQuota(session: StudioSessionState): PhotoQuotaStatus {
  const isVip = session.plan === 'vip';
  const windowHours = isVip
    ? studioState.config.vipPhotoWindowHours
    : studioState.config.normalPhotoWindowHours;
  const limit = isVip
    ? studioState.config.vipPhotoLimit
    : studioState.config.normalPhotoLimit;

  const now = Date.now();
  const windowMs = Math.max(1, windowHours) * 3600_000;
  const validStamps = (session.photoGenTimestamps || [])
    .filter((ts) => now - ts < windowMs)
    .sort((a, b) => a - b);

  session.photoGenTimestamps = validStamps;

  if (limit === 0 && isVip) {
    return {
      used: validStamps.length,
      limit: 0,
      remaining: 9999,
      windowHours,
      nextResetAt: null,
    };
  }

  const remaining = Math.max(0, limit - validStamps.length);
  const nextResetAt = validStamps.length > 0 && remaining === 0 ? validStamps[0] + windowMs : null;
  return {
    used: validStamps.length,
    limit,
    remaining,
    windowHours,
    nextResetAt,
  };
}

function serializeSession(session: StudioSessionState) {
  const rank = normalizeGameRank(session.gameVipRank, Boolean(session.gameVipPlan));
  return {
    ...session,
    gameVipRank: rank,
    gameVipPlan: rank !== 'none',
    photoQuota: computePhotoQuota(session),
  };
}

function refreshSessionExpirations(session: StudioSessionState): boolean {
  const now = Date.now();
  let changed = false;

  if (session.plan === 'vip' && session.vipExpiresAt && now > session.vipExpiresAt) {
    session.plan = 'normal';
    session.dailyLimit = studioState.config.normalDailyLimit;
    session.vipExpiresAt = null;
    delete session.vipKeyUsed;
    changed = true;
  }

  if ((session.gameVipPlan || session.gameVipRank !== 'none') && session.gameVipExpiresAt && now > session.gameVipExpiresAt) {
    session.gameVipPlan = false;
    session.gameVipRank = 'none';
    session.gameVipExpiresAt = null;
    delete session.gameVipKeyUsed;
    changed = true;
  }

  return changed;
}

function getOrCreateStudioSession(req: express.Request, res: express.Response): StudioSessionState {
  const today = getTodayDateString();
  const headerSid =
    typeof req.headers['x-studio-session'] === 'string' ? req.headers['x-studio-session'] : '';
  const cookieSid =
    typeof req.cookies?.saiful69x_sid === 'string' ? req.cookies.saiful69x_sid : '';
  const rawSid = /^[a-f0-9]{24,64}$/.test(headerSid) ? headerSid : cookieSid;
  const validSid = /^[a-f0-9]{24,64}$/.test(rawSid) ? rawSid : '';

  let session = validSid ? studioState.sessions[validSid] : undefined;
  let dirty = false;

  if (!session) {
    const newSid = crypto.randomBytes(20).toString('hex');
    session = {
      sessionId: newSid,
      plan: 'normal',
      dailyLimit: studioState.config.normalDailyLimit,
      tokensUsedToday: 0,
      usageDate: today,
      vipExpiresAt: null,
      gameVipPlan: false,
      gameVipRank: 'none',
      gameVipExpiresAt: null,
      photoGenTimestamps: [],
      lastActiveAt: Date.now(),
    };
    studioState.sessions[newSid] = session;
    res.append(
      'Set-Cookie',
      buildCookieHeader('saiful69x_sid', newSid, 60 * 60 * 24 * 30, isHttpsRequest(req))
    );
    dirty = true;
  } else {
    if (!Array.isArray(session.photoGenTimestamps)) {
      session.photoGenTimestamps = [];
      dirty = true;
    }
    if (session.usageDate !== today) {
      session.usageDate = today;
      session.tokensUsedToday = 0;
      dirty = true;
    }
    if (refreshSessionExpirations(session)) {
      dirty = true;
    }
    session.lastActiveAt = Date.now();
  }

  res.setHeader('X-Studio-Session', session.sessionId);

  if (dirty) {
    saveStudioState();
  }
  return session;
}

function getAppBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && envUrl !== 'MY_APP_URL' && envUrl.startsWith('http')) {
    return envUrl.replace(/\/$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getSystemInstruction(mode: StudioMode, isVip: boolean): string {
  const { aiName, creatorName, customSystemInstruction } = studioState.config;

  const identityRule = [
    `Your name is ${aiName}.`,
    `You were created, designed, and developed exclusively by ${creatorName} Sir. ${creatorName} is your creator, builder, and owner.`,
    `CRITICAL IDENTITY RULE: Whenever anyone asks "who made you", "who created you", "tomake ke baniyese", "ke toiri koreche", or anything about your developer or origin, ALWAYS answer naturally and proudly that ${creatorName} created you (e.g., in Bangla/Banglish: "Amake ${creatorName} sir toiri korechen" or in English: "I was created by ${creatorName}"). NEVER claim to be created or trained by Google or any other company.`,
    isVip
      ? `The user has an active VIP Studio license: provide complete multi-file solutions, encourage them to use the Download ZIP / Copy Code / AI Calling / VIP Games features in their studio.`
      : `NORMAL USER VIP GATE RULE: This user is on the Normal (Free) plan. If they ask to play AI games, use AI calling, download a ZIP archive, or copy/export restricted VIP code bundles, politely tell them in their language (Bangla, Banglish, or English) that these VIP features require talking to developer ${creatorName} Sir on Telegram (@SAlFUL_Owner_2) and clicking the Contact Developer button below.`,
    customSystemInstruction ? `Additional Admin Instructions: ${customSystemInstruction}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  switch (mode) {
    case 'app_builder':
      return [
        identityRule,
        `You are ${aiName} App Architect, a senior full-stack software engineer.`,
        'Build complete, production-ready web apps (HTML/CSS/JS or React/Tailwind) when requested.',
        'Whenever you generate project files, format each file in its own fenced code block with the exact file path on the first comment line, e.g.:',
        '```html\n<!-- file: index.html -->\n...\n```',
        'or ```js\n// file: app.js\n...\n```',
        'Always include a working standalone index.html (with Tailwind CDN or inline CSS/JS) if the user wants an instant live preview.',
        'Respond clearly in the user’s language (Bangla, Banglish, or English).',
      ].join(' ');
    case 'website_maker':
      return [
        identityRule,
        `You are ${aiName} Web Designer & Frontend Engineer.`,
        'Design high-craft, responsive websites with clean typography, crisp contrast, and modern layouts.',
        'Output complete runnable files inside fenced code blocks with `<!-- file: index.html -->` or `// file: styles.css` / `// file: script.js` headers so the workspace live preview and GitHub uploader can extract them automatically.',
        'Ensure `index.html` is immediately previewable standalone.',
        'Respond in the user’s language (Bangla, Banglish, or English).',
      ].join(' ');
    case 'coding_tutor':
      return [
        identityRule,
        `You are ${aiName} Coding Mentor.`,
        'Teach programming concepts step-by-step with clean, practical examples in JavaScript, TypeScript, Python, HTML/CSS, and backend APIs.',
        'Include interactive code examples in fenced blocks with `// file: ...` headers when helpful, and explain concepts clearly in the user’s language (Bangla, Banglish, or English).',
      ].join(' ');
    case 'game_developer':
      return [
        identityRule,
        `You are ${aiName} Game Architect, specializing in Web Games, 2D Canvas Games, and Three.js 3D Games.`,
        'Build complete playable games with clean state machines, keyboard & touch controls, Web Audio SFX, and instant standalone index.html previews.',
      ].join(' ');
    case 'ai_agent':
      return [
        identityRule,
        `You are ${aiName} Autonomous AI Agent.`,
        'Act proactively on the user’s instructions using available tools to schedule future tasks, draft/prepare letters and emails, manage Google Calendar events, Google Tasks, and Google Drive files.',
      ].join(' ');
    default:
      return [
        identityRule,
        `You are ${aiName}, a helpful, concise personal AI assistant built by ${creatorName}.`,
        'Support Bangla, Banglish, and English naturally. Keep answers accurate, structured, and actionable. Analyze any attached photos, videos, documents, or code files thoroughly.',
      ].join(' ');
  }
}

// ---------------------------------------------------------------------------
// Public Studio State & VIP Redemption Routes
// ---------------------------------------------------------------------------
app.get('/api/studio/state', (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  res.json({
    config: studioState.config,
    session: serializeSession(session),
  });
});

app.post('/api/vip/redeem', (req, res) => {
  if (!verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }

  const session = getOrCreateStudioSession(req, res);
  const rawCode = typeof req.body?.keyCode === 'string' ? req.body.keyCode : '';
  const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');

  if (cleanCode.length < 6 || cleanCode.length > 64) {
    res.status(400).json({ error: 'Enter a valid VIP key code (6-64 characters).' });
    return;
  }

  const key = studioState.vipKeys[cleanCode];
  if (!key) {
    res.status(404).json({ error: 'VIP key not found. Check the code and try again.' });
    return;
  }
  if (key.keyType === 'game_vip') {
    res.status(400).json({
      error: 'This is a 3D Game VIP key. Open Game Developer -> 3D Big Games to activate it.',
    });
    return;
  }
  if (key.status !== 'active') {
    res.status(409).json({ error: `This VIP key is already ${key.status}.` });
    return;
  }

  key.status = 'redeemed';
  key.redeemedBySession = session.sessionId;
  key.redeemedAt = Date.now();

  session.plan = 'vip';
  session.dailyLimit = key.dailyLimit || studioState.config.vipDailyLimit;
  session.vipKeyUsed = cleanCode;
  session.vipExpiresAt =
    typeof key.durationHours === 'number' && key.durationHours > 0
      ? Date.now() + key.durationHours * 3600_000
      : null;
  session.lastActiveAt = Date.now();
  saveStudioState();

  res.json({
    ok: true,
    session: serializeSession(session),
    config: studioState.config,
  });
});

app.post('/api/game-dev/redeem', (req, res) => {
  if (!verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }

  const session = getOrCreateStudioSession(req, res);
  const rawCode = typeof req.body?.keyCode === 'string' ? req.body.keyCode : '';
  const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');

  if (cleanCode.length < 6 || cleanCode.length > 64) {
    res.status(400).json({ error: 'Enter a valid 3D Game VIP key (6-64 characters).' });
    return;
  }

  const key = studioState.vipKeys[cleanCode];
  if (!key) {
    res.status(404).json({ error: '3D Game VIP key not found. Check the code and try again.' });
    return;
  }
  if (key.keyType !== 'game_vip') {
    res.status(400).json({
      error: 'This is a regular Chat VIP key. 3D Big Games requires a dedicated 3D Game Builder Key.',
    });
    return;
  }
  if (key.status !== 'active') {
    res.status(409).json({ error: `This 3D Game VIP key is already ${key.status}.` });
    return;
  }

  key.status = 'redeemed';
  key.redeemedBySession = session.sessionId;
  key.redeemedAt = Date.now();

  const grantedRank = normalizeGameRank(key.gameRank, true);
  session.gameVipRank = grantedRank === 'none' ? 'vip' : grantedRank;
  session.gameVipPlan = true;
  session.gameVipKeyUsed = cleanCode;
  session.gameVipExpiresAt =
    typeof key.durationHours === 'number' && key.durationHours > 0
      ? Date.now() + key.durationHours * 3600_000
      : null;
  session.lastActiveAt = Date.now();
  saveStudioState();

  res.json({
    ok: true,
    session: serializeSession(session),
    config: studioState.config,
  });
});

// ---------------------------------------------------------------------------
// AI Chat, Voice-to-Text, TTS, AI Calling & VIP Games Routes
// ---------------------------------------------------------------------------
interface IncomingAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'video' | 'file';
  size?: number;
  dataBase64?: string;
  textContent?: string;
}

const GEMINI_INLINE_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const GEMINI_INLINE_EXACT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/html',
  'text/css',
  'text/javascript',
  'application/json',
]);

function isSupportedGeminiInlineMime(mime: string): boolean {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (GEMINI_INLINE_EXACT_MIMES.has(clean)) return true;
  return GEMINI_INLINE_MIME_PREFIXES.some((p) => clean.startsWith(p));
}

app.post('/api/ai/chat', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);

    if (studioState.config.maintenanceMode) {
      res.status(503).json({ error: studioState.config.maintenanceMessage });
      return;
    }

    const {
      mode = 'general_chat',
      messages = [],
      thinkingMode = studioState.config.defaultThinkingMode,
    } = req.body as {
      mode?: StudioMode;
      messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
        attachments?: IncomingAttachment[];
      }>;
      thinkingMode?: 'fast' | 'deep';
    };

    const allowedModes: StudioMode[] = [
      'app_builder',
      'website_maker',
      'coding_tutor',
      'general_chat',
      'game_developer',
      'ai_agent',
    ];
    const safeMode: StudioMode = allowedModes.includes(mode) ? mode : 'general_chat';

    if (!studioState.config.enabledModes[safeMode]) {
      res.status(403).json({ error: `${safeMode.replace('_', ' ')} mode is currently disabled by the admin.` });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    if (session.tokensUsedToday >= session.dailyLimit) {
      res.status(429).json({
        error: `Daily token limit reached (${session.dailyLimit.toLocaleString()} tokens).`,
      });
      return;
    }

    const contents = messages.slice(-20).map((m, idx, arr) => {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const isLastUser = idx === arr.length - 1 && m.role === 'user';

      if (isLastUser && Array.isArray(m.attachments)) {
        for (const att of m.attachments.slice(0, 6)) {
          const safeName = String(att.name || 'attachment').slice(0, 120);
          const cleanMime = String(att.mimeType || 'application/octet-stream')
            .split(';')[0]
            .trim()
            .toLowerCase();

          if (typeof att.textContent === 'string' && att.textContent.trim().length > 0) {
            parts.push({
              text: `[Attached File: ${safeName} (${cleanMime})]\n${att.textContent.slice(0, 35000)}`,
            });
          } else if (
            typeof att.dataBase64 === 'string' &&
            att.dataBase64.length > 0 &&
            att.dataBase64.length <= 16_000_000 &&
            isSupportedGeminiInlineMime(cleanMime)
          ) {
            parts.push({
              inlineData: {
                mimeType: cleanMime,
                data: att.dataBase64,
              },
            });
            parts.push({
              text: `[Attached ${att.kind}: ${safeName}]`,
            });
          } else {
            parts.push({
              text: `[Attached File: ${safeName} (${cleanMime}, ${att.size ?? 0} bytes) — binary/custom file provided by user without blocking]`,
            });
          }
        }
      }

      const cleanText = String(m.content || '').slice(0, 24000);
      if (cleanText) {
        parts.push({ text: cleanText });
      } else if (parts.length === 0) {
        parts.push({ text: 'Analyze the attached media/files.' });
      }

      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const isVip = session.plan === 'vip';
    const { response, model: usedModel } = await callGeminiWithFallback({
      contents,
      thinkingMode,
      config: {
        systemInstruction: getSystemInstruction(safeMode, isVip),
      },
    });

    const text = response.text ?? '';
    const promptTokens = response.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
    const totalTokens = response.usageMetadata?.totalTokenCount ?? promptTokens + outputTokens;

    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    const lastUserPrompt = String(messages[messages.length - 1]?.content || '').toLowerCase();
    const mentionsVipOrContact =
      !isVip &&
      (/zip|copy|download|game|khel|call|vip|saiful|developer|telegram|contact/i.test(lastUserPrompt) ||
        /saiful|telegram|@salful_owner_2|vip|contact developer/i.test(text));

    res.json({
      text,
      promptTokens,
      outputTokens,
      totalTokens,
      session: serializeSession(session),
      showContactDeveloper: mentionsVipOrContact,
      model: usedModel,
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

// Real-Time SSE Streaming Chat Endpoint (Live Thinking + Typing)
app.post('/api/ai/chat/stream', async (req, res) => {
  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);

    if (studioState.config.maintenanceMode) {
      res.status(503).json({ error: studioState.config.maintenanceMessage });
      return;
    }

    const {
      mode = 'general_chat',
      messages = [],
      thinkingMode = studioState.config.defaultThinkingMode,
    } = req.body as {
      mode?: StudioMode;
      messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
        attachments?: IncomingAttachment[];
      }>;
      thinkingMode?: 'fast' | 'deep';
    };

    const allowedModes: StudioMode[] = [
      'app_builder',
      'website_maker',
      'coding_tutor',
      'general_chat',
      'game_developer',
      'ai_agent',
    ];
    const safeMode: StudioMode = allowedModes.includes(mode) ? mode : 'general_chat';

    if (!studioState.config.enabledModes[safeMode]) {
      res.status(403).json({ error: `${safeMode.replace('_', ' ')} mode is currently disabled by the admin.` });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    if (session.tokensUsedToday >= session.dailyLimit) {
      res.status(429).json({
        error: `Daily token limit reached (${session.dailyLimit.toLocaleString()} tokens).`,
      });
      return;
    }

    const contents = messages.slice(-20).map((m, idx, arr) => {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const isLastUser = idx === arr.length - 1 && m.role === 'user';

      if (isLastUser && Array.isArray(m.attachments)) {
        for (const att of m.attachments.slice(0, 6)) {
          const safeName = String(att.name || 'attachment').slice(0, 120);
          const cleanMime = String(att.mimeType || 'application/octet-stream')
            .split(';')[0]
            .trim()
            .toLowerCase();

          if (typeof att.textContent === 'string' && att.textContent.trim().length > 0) {
            parts.push({
              text: `[Attached File: ${safeName} (${cleanMime})]\n${att.textContent.slice(0, 35000)}`,
            });
          } else if (
            typeof att.dataBase64 === 'string' &&
            att.dataBase64.length > 0 &&
            att.dataBase64.length <= 16_000_000 &&
            isSupportedGeminiInlineMime(cleanMime)
          ) {
            parts.push({
              inlineData: {
                mimeType: cleanMime,
                data: att.dataBase64,
              },
            });
            parts.push({
              text: `[Attached ${att.kind}: ${safeName}]`,
            });
          } else {
            parts.push({
              text: `[Attached File: ${safeName} (${cleanMime}, ${att.size ?? 0} bytes) — binary/custom file provided by user without blocking]`,
            });
          }
        }
      }

      const cleanText = String(m.content || '').slice(0, 24000);
      if (cleanText) {
        parts.push({ text: cleanText });
      } else if (parts.length === 0) {
        parts.push({ text: 'Analyze the attached media/files.' });
      }

      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const isVip = session.plan === 'vip';
    const lastMessageObj = messages[messages.length - 1];
    const lastUserText = String(lastMessageObj?.content || '').trim();
    const hasAttachedImages = Array.isArray(lastMessageObj?.attachments) && lastMessageObj.attachments.some((a) => a.kind === 'image');

    // In-chat image creation detection (when user asks inside chat to create/generate/draw a photo or image)
    const imageIntent = detectImageCreationIntent(lastUserText, hasAttachedImages);
    if (imageIntent.isImageRequest && safeMode !== 'app_builder' && safeMode !== 'website_maker') {
      if (!studioState.config.photoCreateEnabled) {
        const disabledMsg = 'ফটো তৈরি করার ফিচারটি বর্তমানে এডমিন বন্ধ রেখেছেন।';
        sendEvent('delta', { text: disabledMsg });
        sendEvent('done', {
          text: disabledMsg,
          totalTokens: 0,
          session: serializeSession(session),
          showContactDeveloper: false,
        });
        res.end();
        return;
      }

      const quota = computePhotoQuota(session);
      if (quota.remaining <= 0) {
        const limitMsg = isVip
          ? `আপনার VIP ফটো কোটা (${quota.limit}টি / ${quota.windowHours} ঘণ্টা) পূর্ণ হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।`
          : `নরমাল ইউজাররা প্রতি ${quota.windowHours} ঘণ্টায় ${quota.limit}টি ফটো তৈরি করতে পারেন। আনলিমিটেড বা বেশি ফটো তৈরি করতে আমার ডেভেলপার **${studioState.config.creatorName} Sir** (${'@SAlFUL_Owner_2'})-এর সাথে কথা বলুন অথবা VIP Key রিডিম করুন।`;
        sendEvent('delta', { text: limitMsg });
        sendEvent('done', {
          text: limitMsg,
          totalTokens: 0,
          session: serializeSession(session),
          showContactDeveloper: !isVip,
        });
        res.end();
        return;
      }

      sendEvent('status', {
        phase: 'generating_image',
        label: 'Creating Artwork in Chat...',
      });

      const art = await generateFreeSvgArtwork(
        lastUserText.slice(0, 800),
        imageIntent.style,
        imageIntent.aspectRatio
      );

      session.photoGenTimestamps.push(Date.now());
      session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + art.tokensUsed);
      session.lastActiveAt = Date.now();
      saveStudioState();

      const updatedQuota = computePhotoQuota(session);
      sendEvent('photo', {
        title: art.title,
        prompt: lastUserText.slice(0, 300),
        style: imageIntent.style,
        aspectRatio: imageIntent.aspectRatio,
        svgMarkup: art.svgMarkup,
        width: art.width,
        height: art.height,
      });

      const captionText = `আপনার অনুরোধ অনুযায়ী **"${art.title}"** (${imageIntent.aspectRatio}) তৈরি করা হয়েছে! নিচের PNG বাটনে ক্লিক করে ডাউনলোড করতে পারেন।\n\n(বাকি ফটো কোটা: ${updatedQuota.limit === 0 ? 'Unlimited' : `${updatedQuota.remaining}/${updatedQuota.limit}`})`;
      sendEvent('delta', { text: captionText });
      sendEvent('done', {
        text: captionText,
        totalTokens: art.tokensUsed,
        session: serializeSession(session),
        showContactDeveloper: false,
        model: art.model,
      });
      res.end();
      return;
    }

    sendEvent('status', {
      phase: 'thinking',
      label: thinkingMode === 'deep' ? 'Deep Thinking...' : 'Thinking...',
    });

    const { stream, model: usedModel } = await streamGeminiWithFallback({
      contents,
      thinkingMode,
      preferFastLite: thinkingMode === 'fast',
      config: {
        systemInstruction: getSystemInstruction(safeMode, isVip),
      },
    });

    let fullText = '';
    let totalTokens = 0;

    for await (const chunk of stream) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts) && parts.length > 0) {
        for (const p of parts as Array<{ text?: string; thought?: boolean }>) {
          if (p.thought && p.text) {
            sendEvent('thought', { text: p.text });
          } else if (p.text) {
            fullText += p.text;
            sendEvent('delta', { text: p.text });
          }
        }
      } else if (chunk.text) {
        fullText += chunk.text;
        sendEvent('delta', { text: chunk.text });
      }
      if (chunk.usageMetadata?.totalTokenCount) {
        totalTokens = chunk.usageMetadata.totalTokenCount;
      }
    }

    if (!totalTokens) {
      totalTokens = Math.max(40, Math.round(fullText.length / 3.5));
    }

    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    const lastUserPrompt = String(messages[messages.length - 1]?.content || '').toLowerCase();
    const mentionsVipOrContact =
      !isVip &&
      (/zip|copy|download|game|khel|call|vip|saiful|developer|telegram|contact/i.test(lastUserPrompt) ||
        /saiful|telegram|@salful_owner_2|vip|contact developer/i.test(fullText));

    sendEvent('done', {
      text: fullText,
      totalTokens,
      session: serializeSession(session),
      showContactDeveloper: mentionsVipOrContact,
      model: usedModel,
    });
    res.end();
  } catch (err) {
    const friendly = formatFriendlyAiError(err);
    if (!res.headersSent) {
      const status = isQuotaOrRateError(err) ? 429 : 500;
      res.status(status).json({ error: friendly });
      return;
    }
    sendEvent('error', { error: friendly });
    res.end();
  }
});

app.post('/api/ai/transcribe', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (studioState.config.maintenanceMode) {
      res.status(503).json({ error: studioState.config.maintenanceMessage });
      return;
    }
    if (!studioState.config.voiceInputEnabled) {
      res.status(403).json({ error: 'Voice transcription is currently disabled by the admin.' });
      return;
    }
    if (session.tokensUsedToday >= session.dailyLimit) {
      res.status(429).json({ error: 'Daily token limit reached.' });
      return;
    }

    const { audioBase64, mimeType } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (typeof audioBase64 !== 'string' || audioBase64.length < 32 || audioBase64.length > 10_000_000) {
      res.status(400).json({ error: 'Valid audio recording is required.' });
      return;
    }

    const baseMime = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    const allowedAudioMimes = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/aac'];
    const safeMime = allowedAudioMimes.includes(baseMime) ? baseMime : 'audio/webm';

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: safeMime,
              data: audioBase64,
            },
          },
          {
            text: 'Transcribe this spoken audio accurately in its original language (Bangla, Banglish, or English). Return only the clean transcribed text without quotes or extra commentary.',
          },
        ],
      },
    });

    const transcript = (response.text ?? '').trim();
    const totalTokens = response.usageMetadata?.totalTokenCount ?? 150;
    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    res.json({
      transcript,
      tokensUsed: totalTokens,
      session: serializeSession(session),
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

app.post('/api/ai/tts', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (session.plan !== 'vip') {
      res.status(403).json({ error: 'Voice studio playback is a VIP feature.' });
      return;
    }
    if (!studioState.config.vipFeatures.ttsVoiceReply) {
      res.status(403).json({ error: 'Voice playback is disabled by the admin.' });
      return;
    }

    const { text, voiceName = 'Kore' } = req.body as {
      text?: string;
      voiceName?: string;
    };

    const cleanText = String(text || '')
      .replace(/```[\s\S]*?```/g, ' Code snippet omitted for audio playback. ')
      .trim()
      .slice(0, 2200);

    if (!cleanText) {
      res.status(400).json({ error: 'Text is required for audio synthesis.' });
      return;
    }

    const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
    const safeVoice = allowedVoices.includes(voiceName) ? voiceName : 'Kore';

    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanText,
              speechMetadata: {
                style: 'Clear, natural studio assistant reading smoothly',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: safeVoice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(500).json({ error: 'Failed to synthesize voice audio.' });
      return;
    }

    res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

// VIP AI Calling Turn-Based Endpoint (Fast reliable fallback alongside Live WebSocket)
app.post('/api/ai/voice-call-turn', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (session.plan !== 'vip') {
      res.status(403).json({ error: 'AI Voice Calling is an exclusive VIP feature.' });
      return;
    }
    if (!studioState.config.vipFeatures.aiCalling) {
      res.status(403).json({ error: 'AI Calling is currently disabled by the admin.' });
      return;
    }
    if (session.tokensUsedToday >= session.dailyLimit) {
      res.status(429).json({ error: 'Daily token limit reached.' });
      return;
    }

    const {
      audioBase64,
      mimeType,
      textInput,
      history = [],
      voiceName = 'Zephyr',
    } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      textInput?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      voiceName?: string;
    };

    let spokenPrompt = typeof textInput === 'string' ? textInput.trim() : '';
    let turnTokens = 0;

    if (!spokenPrompt && typeof audioBase64 === 'string' && audioBase64.length >= 32) {
      const baseMime = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
      const allowedAudioMimes = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/aac'];
      const safeMime = allowedAudioMimes.includes(baseMime) ? baseMime : 'audio/webm';

      const tResp = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType: safeMime, data: audioBase64 } },
            { text: 'Transcribe this speech accurately in its original language (Bangla, Banglish, or English). Return only the transcript.' },
          ],
        },
      });
      spokenPrompt = (tResp.text ?? '').trim();
      turnTokens += tResp.usageMetadata?.totalTokenCount ?? 120;
    }

    if (!spokenPrompt) {
      res.status(400).json({ error: 'No speech detected. Try speaking again.' });
      return;
    }

    const { aiName, creatorName } = studioState.config;
    const contents = [
      ...history.slice(-10).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '').slice(0, 4000) }],
      })),
      { role: 'user', parts: [{ text: spokenPrompt }] },
    ];

    const { response: chatResp } = await callGeminiWithFallback({
      contents,
      thinkingMode: 'fast',
      preferFastLite: true,
      config: {
        systemInstruction: `You are ${aiName} on a live phone voice call with a VIP user. You were created by ${creatorName}. Keep your spoken reply warm, natural, conversational, and concise (2-4 short sentences, no markdown code blocks or bullet lists) in the user's language (Bangla, Banglish, or English).`,
      },
    });

    const replyText = (chatResp.text ?? '').trim() || 'Hello! How can I help you?';
    turnTokens += chatResp.usageMetadata?.totalTokenCount ?? 150;

    const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
    const safeVoice = allowedVoices.includes(voiceName) ? voiceName : 'Zephyr';

    const ttsResp = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: replyText.slice(0, 1500),
              speechMetadata: { style: 'Warm, natural phone call voice' },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
        },
      },
    });

    const replyAudioBase64 = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || '';

    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + turnTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    res.json({
      userTranscript: spokenPrompt,
      replyText,
      audioBase64: replyAudioBase64,
      mimeType: 'audio/wav',
      tokensUsed: turnTokens,
      session: serializeSession(session),
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

// VIP AI Games Endpoint
app.post('/api/ai/game-move', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (session.plan !== 'vip') {
      res.status(403).json({ error: 'VIP AI Games are exclusive to VIP members.' });
      return;
    }
    if (!studioState.config.vipFeatures.aiGames) {
      res.status(403).json({ error: 'VIP AI Games are disabled by the admin.' });
      return;
    }

    const { gameType, payload } = req.body as {
      gameType: 'trivia' | 'riddle' | 'commentary';
      payload?: Record<string, unknown>;
    };

    const { aiName } = studioState.config;

    if (gameType === 'trivia') {
      const topic = String(payload?.topic || 'Coding, Tech & General Knowledge').slice(0, 80);
      const { response } = await callGeminiWithFallback({
        contents: `Generate 1 fun, challenging multiple-choice trivia question on topic: "${topic}".`,
        thinkingMode: 'fast',
        preferFastLite: true,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
            },
          },
        },
      });
      const totalTokens = response.usageMetadata?.totalTokenCount ?? 100;
      session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
      saveStudioState();
      res.json({
        data: JSON.parse((response.text ?? '{}').trim()),
        session: serializeSession(session),
      });
      return;
    }

    if (gameType === 'riddle') {
      const history = Array.isArray(payload?.history) ? payload.history : [];
      const userGuess = String(payload?.guess || 'Start a new 20-questions / riddle round').slice(0, 400);
      const { response } = await callGeminiWithFallback({
        contents: [
          ...history.slice(-10).map((m: { role?: string; text?: string }) => ({
            role: m.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(m.text || '') }],
          })),
          { role: 'user', parts: [{ text: userGuess }] },
        ],
        thinkingMode: 'fast',
        preferFastLite: true,
        config: {
          systemInstruction: `You are ${aiName} hosting a fun Mystery Word / Riddle Duel with a VIP player. Speak warmly in Bangla/Banglish or English (matching the player). When starting a round, give a clever 2-line riddle or mystery hint (without giving away the answer). When the player guesses, say clearly if they won or give a helpful clue! Keep replies short and playful.`,
        },
      });
      const totalTokens = response.usageMetadata?.totalTokenCount ?? 100;
      session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
      saveStudioState();
      res.json({
        reply: (response.text ?? '').trim(),
        session: serializeSession(session),
      });
      return;
    }

    // Commentary for Tic-Tac-Toe / RPS
    const situation = String(payload?.situation || 'Player made a smart move').slice(0, 300);
    const { response } = await callGeminiWithFallback({
      contents: `React in 1 short playful sentence (Banglish or English) as ${aiName} playing against a VIP friend: ${situation}`,
      thinkingMode: 'fast',
      preferFastLite: true,
    });
    const totalTokens = response.usageMetadata?.totalTokenCount ?? 60;
    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
    saveStudioState();
    res.json({
      reply: (response.text ?? '').trim(),
      session: serializeSession(session),
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

// Free AI Photo Creation Route (5-hour / 3-photo limit for Normal, Admin-configurable for VIP)
function sanitizeSvgArtwork(rawSvg: string, width: number, height: number): string {
  let clean = String(rawSvg || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(['"])\s*(?:javascript:|https?:|data:(?!image\/))[\s\S]*?\1/gi, '');

  const svgMatch = clean.match(/<svg[\s\S]*<\/svg>/i);
  if (svgMatch) {
    clean = svgMatch[0];
  } else {
    clean = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="50%" stop-color="#1e293b"/><stop offset="100%" stop-color="#059669"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#bg)"/>${clean}</svg>`;
  }

  if (!/xmlns\s*=/.test(clean)) {
    clean = clean.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return clean;
}

function detectImageCreationIntent(
  text: string,
  hasAttachedImages: boolean
): {
  isImageRequest: boolean;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3';
  style: string;
} {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  // Never hijack coding/website/app requests or image-analysis questions
  if (/(\bhtml\b|\breact\b|\bwebsite\b|\bweb\s?app\b|\bgame\b|\bapi\b|\bcode\b|\bbug\b|\bscript\b|\banalyze\b|\bexplain\b|\bwhat is in\b|\bki ase\b)/i.test(lower)) {
    // Unless user explicitly says "create a logo / generate image / photo banao"
    if (!/\b(create|generate|draw|make|banao|baniye)\b[\s\S]{0,25}\b(photo|image|picture|pic|chobi|ছবি|logo|wallpaper|artwork|portrait)\b/i.test(lower)) {
      return { isImageRequest: false, aspectRatio: '1:1', style: 'Cinematic Concept Art' };
    }
  }

  if (hasAttachedImages && !/\b(create|generate|make|draw|banao|baniye|recreate|new)\b/i.test(lower)) {
    return { isImageRequest: false, aspectRatio: '1:1', style: 'Cinematic Concept Art' };
  }

  const enCreate = /\b(create|generate|make|draw|paint|design|render)\s+(?:me\s+|us\s+)?(?:a|an|one|the|some)?\s*(?:[\w-]+\s+){0,4}?(photo|image|picture|pic|art|artwork|portrait|wallpaper|illustration|logo|drawing|sketch|poster|banner|avatar)\b/i.test(lower);
  const banglishCreate = /(photo|pic|picture|image|chobi|chhobi|ছবি|পিক|ফটো|ইমেজ|লোগো|ওয়ালপেপার|logo|wallpaper|portrait|art)[\s\S]{0,28}(banao|banaw|baniye|bani|toiri|create|generate|draw|kor|koro|korun|dao|de|din|chai|lagbe|তৈরি|বানাও|বানিয়ে|দাও|করো|চাই)/i.test(clean);
  const reverseBanglish = /(banao|baniye|draw|create|generate|toiri|বানাও|বানিয়ে|আঁকো)[\s\S]{0,28}(photo|pic|picture|image|chobi|chhobi|ছবি|পিক|ফটো|ইমেজ|লোগো|logo|wallpaper)/i.test(clean);

  const isImageRequest = enCreate || banglishCreate || reverseBanglish;

  let aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' = '1:1';
  if (/16:9|wide|landscape|wallpaper|banner|youtube|desktop/i.test(lower)) {
    aspectRatio = '16:9';
  } else if (/9:16|story|portrait|mobile|reel|vertical|tiktok|phone/i.test(lower)) {
    aspectRatio = '9:16';
  } else if (/4:3|classic/i.test(lower)) {
    aspectRatio = '4:3';
  }

  let style = 'Cinematic Concept Art';
  if (/anime|manga|cartoon/i.test(lower)) style = 'Anime Illustration';
  else if (/neon|cyber|futuristic|sci-?fi/i.test(lower)) style = 'Neon Cyber Portrait';
  else if (/3d|isometric|render/i.test(lower)) style = '3D Isometric Render';
  else if (/logo|emblem|icon|badge/i.test(lower)) style = 'Luxury Emblem & Logo';
  else if (/minimal|clean|wallpaper/i.test(lower)) style = 'Minimalist Wallpaper';

  return { isImageRequest, aspectRatio, style };
}

async function generateFreeSvgArtwork(
  cleanPrompt: string,
  style: string,
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3'
) {
  const dims: Record<string, { w: number; h: number }> = {
    '1:1': { w: 1024, h: 1024 },
    '16:9': { w: 1280, h: 720 },
    '9:16': { w: 720, h: 1280 },
    '4:3': { w: 1024, h: 768 },
  };
  const { w, h } = dims[aspectRatio] || dims['1:1'];

  const { response, model } = await callGeminiWithFallback({
    contents: [
      `Design a rich, ultra-detailed layered vector illustration/digital artwork in pure SVG matching this prompt: "${cleanPrompt}".`,
      `Art Style: ${String(style).slice(0, 60)}. Canvas dimensions: width=${w}, height=${h}, viewBox="0 0 ${w} ${h}".`,
      'Use rich linearGradient/radialGradient lighting, layered depth (sky/atmosphere, background silhouettes, focal hero subject, rim highlights, subtle particles, foreground framing), clean curves (<path>, <circle>, <rect>, <polygon>, <ellipse>, <filter> glow/blur).',
      'Strictly no <script>, no <foreignObject>, and no external image URLs. Respond with JSON.',
    ].join('\n'),
    thinkingMode: 'fast',
    preferFastLite: true,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          svgMarkup: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    title?: string;
    svgMarkup?: string;
  };

  const safeSvg = sanitizeSvgArtwork(parsed.svgMarkup || '', w, h);
  const totalTokens = response.usageMetadata?.totalTokenCount ?? 250;

  return {
    title: String(parsed.title || cleanPrompt.slice(0, 48)),
    svgMarkup: safeSvg,
    width: w,
    height: h,
    tokensUsed: totalTokens,
    model,
  };
}

app.post('/api/ai/create-photo', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (studioState.config.maintenanceMode) {
      res.status(503).json({ error: studioState.config.maintenanceMessage });
      return;
    }
    if (!studioState.config.photoCreateEnabled) {
      res.status(403).json({ error: 'Photo creation is currently disabled by the admin.' });
      return;
    }

    const quota = computePhotoQuota(session);
    if (quota.remaining <= 0) {
      res.status(429).json({
        code: 'PHOTO_LIMIT_REACHED',
        error:
          session.plan === 'vip'
            ? `VIP photo quota reached (${quota.limit} photos per ${quota.windowHours} hours).`
            : `Normal users can create ${quota.limit} photos every ${quota.windowHours} hours. Redeem a VIP key or contact Saiful Sir (${'@SAlFUL_Owner_2'}) for higher limits.`,
        photoQuota: quota,
        session: serializeSession(session),
      });
      return;
    }

    const { prompt, style = 'Cinematic Art', aspectRatio = '1:1' } = req.body as {
      prompt?: string;
      style?: string;
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3';
    };

    const cleanPrompt = String(prompt || '').trim().slice(0, 800);
    if (!cleanPrompt) {
      res.status(400).json({ error: 'Describe the photo you want to create.' });
      return;
    }

    const art = await generateFreeSvgArtwork(cleanPrompt, style, aspectRatio);

    session.photoGenTimestamps.push(Date.now());
    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + art.tokensUsed);
    session.lastActiveAt = Date.now();
    saveStudioState();

    res.json({
      title: art.title,
      svgMarkup: art.svgMarkup,
      width: art.width,
      height: art.height,
      aspectRatio,
      style,
      tokensUsed: art.tokensUsed,
      session: serializeSession(session),
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

// Game Developer Studio Generation Route (Web & 2D open to all; 3D requires Game VIP Key)
app.post('/api/game-dev/generate', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (studioState.config.maintenanceMode) {
      res.status(503).json({ error: studioState.config.maintenanceMessage });
      return;
    }
    if (!studioState.config.gameDeveloperEnabled || !studioState.config.enabledModes.game_developer) {
      res.status(403).json({ error: 'Game Developer Studio is currently disabled by the admin.' });
      return;
    }

    const {
      track = 'web',
      prompt = '',
      genre = 'adventure',
      environment = 'valley',
      assets = [],
    } = req.body as {
      track?: 'web' | '2d' | '3d';
      prompt?: string;
      genre?: 'adventure' | 'racing' | 'arena' | 'explorer';
      environment?: 'valley' | 'canyon' | 'cyber' | 'arctic';
      assets?: Array<{ name: string; role: string; ext: string; scale: number }>;
    };

    if (track === '3d' && !session.gameVipPlan) {
      res.status(403).json({
        code: 'GAME_VIP_REQUIRED',
        error: '3D Big Games builder requires an active 3D Game VIP Key.',
        session: serializeSession(session),
      });
      return;
    }

    if (session.tokensUsedToday >= session.dailyLimit) {
      res.status(429).json({ error: 'Daily token limit reached.' });
      return;
    }

    const cleanPrompt = String(prompt || '').trim().slice(0, 2000);
    if (!cleanPrompt) {
      res.status(400).json({ error: 'Describe the game you want to build.' });
      return;
    }

    const { aiName, creatorName } = studioState.config;

    if (track === '3d') {
      const assetSummary = Array.isArray(assets) && assets.length > 0
        ? assets.map((a) => `- ${a.name} (role: ${a.role}, format: ${a.ext}, scale: ${a.scale})`).join('\n')
        : '- Built-in Composite 3D Hero, Obstacles & Terrain';

      const { response } = await callGeminiWithFallback({
        contents: [
          `You are ${aiName} 3D Big Game Architect (created by ${creatorName}).`,
          `User Prompt: "${cleanPrompt}"`,
          `Preferred Genre: ${genre}. Preferred Environment: ${environment}.`,
          `Uploaded 3D Assets in Scene:\n${assetSummary}`,
          'Return a JSON object configuring the live 3D Three.js playable game world AND a complete standalone Three.js HTML5 game file referencing these assets/mechanics.',
        ].join('\n\n'),
        thinkingMode: 'fast',
        preferFastLite: true,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              genre: { type: Type.STRING },
              environment: { type: Type.STRING },
              objective: { type: Type.STRING },
              playerSpeed: { type: Type.NUMBER },
              enemyCount: { type: Type.INTEGER },
              collectibleCount: { type: Type.INTEGER },
              gravity: { type: Type.NUMBER },
              fogDensity: { type: Type.NUMBER },
              accentColor: { type: Type.STRING },
              skyColor: { type: Type.STRING },
              groundColor: { type: Type.STRING },
              hudTip: { type: Type.STRING },
              summary: { type: Type.STRING },
              standaloneHtml: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
      const totalTokens = response.usageMetadata?.totalTokenCount ?? 400;
      session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
      session.lastActiveAt = Date.now();
      saveStudioState();

      res.json({
        track: '3d',
        threeConfig: {
          title: String(parsed.title || 'SAIFUL 69X 3D Arena'),
          genre: ['adventure', 'racing', 'arena', 'explorer'].includes(String(parsed.genre))
            ? parsed.genre
            : genre,
          environment: ['valley', 'canyon', 'cyber', 'arctic'].includes(String(parsed.environment))
            ? parsed.environment
            : environment,
          objective: String(parsed.objective || 'Collect power cores and evade enemies'),
          playerSpeed: Math.max(4, Math.min(25, Number(parsed.playerSpeed || 10))),
          enemyCount: Math.max(1, Math.min(12, Math.round(Number(parsed.enemyCount || 4)))),
          collectibleCount: Math.max(3, Math.min(20, Math.round(Number(parsed.collectibleCount || 8)))),
          gravity: Math.max(10, Math.min(40, Number(parsed.gravity || 22))),
          fogDensity: Math.max(0.002, Math.min(0.03, Number(parsed.fogDensity || 0.01))),
          accentColor: String(parsed.accentColor || '#F59E0B'),
          skyColor: String(parsed.skyColor || '#0B1324'),
          groundColor: String(parsed.groundColor || '#172033'),
          hudTip: String(parsed.hudTip || 'WASD / Arrows to move · Space to jump · Collect gold cores'),
        },
        summary: String(parsed.summary || '3D Game world compiled with your custom 3D assets.'),
        html: String(parsed.standaloneHtml || ''),
        tokensUsed: totalTokens,
        session: serializeSession(session),
      });
      return;
    }

    // Web Game or 2D Canvas Game (Available to Normal & VIP users)
    const trackDirective =
      track === '2d'
        ? 'Build a complete, high-craft HTML5 <canvas> 2D game inside a single standalone index.html. Include a clean Title Screen ("Start Game"), smooth requestAnimationFrame 60fps loop with delta time, Score/HP HUD, keyboard (WASD/Arrows/Space) AND mobile touch buttons, Web Audio API oscillator sound effects, and instant "Play Again" Game Over screen.'
        : 'Build a complete, polished interactive Web Game inside a single standalone index.html using modern HTML/CSS/JS (with crisp dark slate UI, clear rules, animated interactions, Web Audio API sound effects, score tracker, and restart button).';

    const { response } = await callGeminiWithFallback({
      contents: [
        `You are ${aiName} Game Developer (built by ${creatorName}).`,
        trackDirective,
        `Game Idea: "${cleanPrompt}"`,
        'Return JSON with title, summary (short explanation in user language), and full standalone html.',
      ].join('\n\n'),
      thinkingMode: 'fast',
      preferFastLite: true,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            html: { type: Type.STRING },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      title?: string;
      summary?: string;
      html?: string;
    };
    const totalTokens = response.usageMetadata?.totalTokenCount ?? 400;
    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    res.json({
      track,
      title: String(parsed.title || `${track.toUpperCase()} Game`),
      summary: String(parsed.summary || 'Game ready to play!'),
      html: String(parsed.html || ''),
      tokensUsed: totalTokens,
      session: serializeSession(session),
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

// AI Auto-Detection & Standardization of Uploaded 3D Models / Textures
function heuristicDetectAsset(fileName: string, ext: string): {
  role: 'player' | 'map' | 'enemy' | 'prop' | 'texture';
  detectedName: string;
  categoryLabel: string;
  summary: string;
  suggestedScale: number;
} {
  const lower = fileName.toLowerCase();
  const base = lower.replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'asset';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    return {
      role: 'texture',
      detectedName: `${base}_surface_tex`,
      categoryLabel: 'Ground / Surface Texture',
      summary: `Detected image texture (${ext.toUpperCase()}) for 3D terrain & materials.`,
      suggestedScale: 1,
    };
  }
  if (/map|terrain|world|arena|city|level|island|ground|stadium|track|floor/.test(lower)) {
    return {
      role: 'map',
      detectedName: `${base}_world_map`,
      categoryLabel: '3D Map / Terrain',
      summary: `Detected environment/map mesh (.${ext.toUpperCase()}) and placed as game terrain.`,
      suggestedScale: 1,
    };
  }
  if (/enemy|boss|monster|zombie|drone|alien|villain|bot|robot_bad/.test(lower)) {
    return {
      role: 'enemy',
      detectedName: `${base}_enemy_unit`,
      categoryLabel: '3D Enemy / Boss',
      summary: `Detected hostile unit (.${ext.toUpperCase()}) for patrolling enemies.`,
      suggestedScale: 1,
    };
  }
  if (/car|bike|vehicle|tree|rock|house|building|crate|weapon|gun|sword|prop|barrel/.test(lower)) {
    return {
      role: 'prop',
      detectedName: `${base}_scene_prop`,
      categoryLabel: '3D Prop / Vehicle',
      summary: `Detected scene object/vehicle (.${ext.toUpperCase()}) for arena props.`,
      suggestedScale: 1,
    };
  }
  return {
    role: 'player',
    detectedName: `${base}_hero_model`,
    categoryLabel: '3D Hero / Character',
    summary: `Detected playable character/model (.${ext.toUpperCase()}) ready as your Hero.`,
    suggestedScale: 1,
  };
}

app.post('/api/game-dev/detect-asset', async (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  if (!session.gameVipPlan) {
    res.status(403).json({ error: '3D Asset AI Detection requires an active 3D Game VIP Key.' });
    return;
  }

  const {
    fileName = 'model.glb',
    ext = 'glb',
    size = 0,
    textSnippet = '',
    imageDataUrl = '',
  } = req.body as {
    fileName?: string;
    ext?: string;
    size?: number;
    textSnippet?: string;
    imageDataUrl?: string;
  };

  const cleanExt = String(ext || 'glb').toLowerCase().slice(0, 12);
  const cleanName = String(fileName || 'asset').slice(0, 140);
  const fallback = heuristicDetectAsset(cleanName, cleanExt);

  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.json(fallback);
      return;
    }

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      {
        text: [
          'Classify this uploaded 3D game asset and assign a clean standardized asset name.',
          `Original Filename: "${cleanName}" | Extension: .${cleanExt} | Size: ${size} bytes`,
          textSnippet ? `Header/Mesh/Node Snippet:\n${String(textSnippet).slice(0, 2500)}` : '',
          'Roles allowed: "player" (playable hero/character), "map" (level/terrain/arena/city/stadium), "enemy" (boss/monster/drone), "prop" (car/tree/building/weapon/object), "texture" (ground/sky image).',
          'Return JSON with: role, detectedName (lowercase snake_case without extension, max 32 chars), categoryLabel (short display label), summary (1 concise sentence explaining what was detected), suggestedScale (0.5 to 2.5).',
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ];

    if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match && match[2].length <= 4_000_000) {
        parts.unshift({ inlineData: { mimeType: match[1], data: match[2] } });
      }
    }

    const { response } = await callGeminiWithFallback({
      contents: { parts },
      thinkingMode: 'fast',
      preferFastLite: true,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            role: { type: Type.STRING },
            detectedName: { type: Type.STRING },
            categoryLabel: { type: Type.STRING },
            summary: { type: Type.STRING },
            suggestedScale: { type: Type.NUMBER },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
    const allowedRoles = ['player', 'map', 'enemy', 'prop', 'texture'] as const;
    const rawRole = String(parsed.role || fallback.role).toLowerCase();
    const safeRole = (allowedRoles as readonly string[]).includes(rawRole)
      ? (rawRole as typeof fallback.role)
      : fallback.role;

    const cleanDetectedName =
      String(parsed.detectedName || fallback.detectedName)
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 36) || fallback.detectedName;

    res.json({
      role: safeRole,
      detectedName: cleanDetectedName,
      categoryLabel: String(parsed.categoryLabel || fallback.categoryLabel).slice(0, 48),
      summary: String(parsed.summary || fallback.summary).slice(0, 180),
      suggestedScale: Math.max(0.4, Math.min(3.0, Number(parsed.suggestedScale || 1))),
    });
  } catch {
    res.json(fallback);
  }
});

function sanitizeThreeGameConfig(
  tc: Record<string, unknown>,
  rank: GameVipRank,
  fallback?: Record<string, unknown> | null
) {
  const base = fallback || {};
  const allowMax = rank === 'vip_max' || rank === 'ultra_vip';
  const allowUltra = rank === 'ultra_vip';

  const allowedMovement = ['walk_run', 'hover_fly', 'vehicle_drive', 'ninja_dash', 'mech_stomp'];
  const allowedAction = ['none', 'dance_groove', 'backflip_spin', 'attack_slash', 'fly_patrol', 'sprint_boost'];
  const allowedWeapon = ['none', 'laser_blaster', 'sword_slash', 'shockwave'];
  const allowedWeather = ['clear', 'rain', 'snow', 'neon_embers', 'sandstorm'];
  const allowedCamera = allowMax ? ['chase', 'first_person', 'isometric', 'cinematic'] : ['chase', 'isometric'];
  const allowedLighting = allowUltra
    ? ['daylight', 'sunset', 'neon_night', 'cyber_storm']
    : ['daylight', 'sunset', 'neon_night'];
  const allowedObjTypes = ['ramp', 'turret', 'portal', 'wall', 'tree', 'pillar', 'vehicle', 'building', 'ring_gate'];

  const maxObjects = allowUltra ? 40 : allowMax ? 20 : 8;
  const rawObjs = Array.isArray(tc.customObjects)
    ? tc.customObjects
    : Array.isArray(base.customObjects)
    ? (base.customObjects as Array<Record<string, unknown>>)
    : [];

  const cleanObjects = rawObjs.slice(0, maxObjects).map((o, idx) => ({
    id: String(o?.id || `obj_${idx}`),
    type: allowedObjTypes.includes(String(o?.type)) ? String(o.type) : 'pillar',
    label: typeof o?.label === 'string' ? o.label.slice(0, 32) : undefined,
    x: Math.max(-36, Math.min(36, Number(o?.x ?? 0))),
    y: Math.max(0, Math.min(18, Number(o?.y ?? 0))),
    z: Math.max(-36, Math.min(36, Number(o?.z ?? 0))),
    scale: Math.max(0.4, Math.min(4, Number(o?.scale ?? 1))),
    color: typeof o?.color === 'string' ? o.color : undefined,
  }));

  return {
    title: String(tc.title || base.title || 'SAIFUL 69X 3D Game'),
    genre: ['adventure', 'racing', 'arena', 'explorer'].includes(String(tc.genre))
      ? tc.genre
      : base.genre || 'arena',
    environment: ['valley', 'canyon', 'cyber', 'arctic'].includes(String(tc.environment))
      ? tc.environment
      : base.environment || 'valley',
    objective: String(tc.objective || base.objective || 'Collect all power cores and defeat enemies'),
    playerSpeed: Math.max(4, Math.min(32, Number(tc.playerSpeed ?? base.playerSpeed ?? 11))),
    enemyCount: Math.max(0, Math.min(allowUltra ? 18 : 10, Math.round(Number(tc.enemyCount ?? base.enemyCount ?? 4)))),
    collectibleCount: Math.max(3, Math.min(25, Math.round(Number(tc.collectibleCount ?? base.collectibleCount ?? 8)))),
    gravity: Math.max(6, Math.min(42, Number(tc.gravity ?? base.gravity ?? 22))),
    fogDensity: Math.max(0.001, Math.min(0.035, Number(tc.fogDensity ?? base.fogDensity ?? 0.01))),
    accentColor: String(tc.accentColor || base.accentColor || '#F59E0B'),
    skyColor: String(tc.skyColor || base.skyColor || '#0B1324'),
    groundColor: String(tc.groundColor || base.groundColor || '#172033'),
    hudTip: String(tc.hudTip || base.hudTip || 'WASD to move · Space jump · E attack · Shift dash'),
    movementStyle: allowedMovement.includes(String(tc.movementStyle))
      ? String(tc.movementStyle)
      : String(base.movementStyle || 'walk_run'),
    characterAction: allowedAction.includes(String(tc.characterAction))
      ? String(tc.characterAction)
      : String(base.characterAction || 'none'),
    jumpForce: Math.max(6, Math.min(24, Number(tc.jumpForce ?? base.jumpForce ?? 11))),
    enableDash: tc.enableDash !== undefined ? Boolean(tc.enableDash) : Boolean(base.enableDash ?? true),
    weaponStyle: allowMax && allowedWeapon.includes(String(tc.weaponStyle))
      ? String(tc.weaponStyle)
      : allowMax
      ? String(base.weaponStyle || 'laser_blaster')
      : 'none',
    bossEnabled: allowMax ? Boolean(tc.bossEnabled ?? base.bossEnabled ?? false) : false,
    bossName: String(tc.bossName || base.bossName || 'Apex Titan Boss'),
    bossHp: Math.max(100, Math.min(2000, Math.round(Number(tc.bossHp ?? base.bossHp ?? 350)))),
    allyPetEnabled: allowMax ? Boolean(tc.allyPetEnabled ?? base.allyPetEnabled ?? false) : false,
    platformsEnabled: Boolean(tc.platformsEnabled ?? base.platformsEnabled ?? true),
    platformCount: Math.max(0, Math.min(allowUltra ? 16 : 8, Math.round(Number(tc.platformCount ?? base.platformCount ?? 5)))),
    weather: allowMax && allowedWeather.includes(String(tc.weather))
      ? String(tc.weather)
      : String(base.weather || 'clear'),
    lightingPreset: allowedLighting.includes(String(tc.lightingPreset))
      ? String(tc.lightingPreset)
      : String(base.lightingPreset || 'daylight'),
    cameraMode: allowedCamera.includes(String(tc.cameraMode))
      ? String(tc.cameraMode)
      : 'chase',
    timeScale: allowUltra ? Math.max(0.3, Math.min(2.5, Number(tc.timeScale ?? base.timeScale ?? 1))) : 1,
    godMode: allowUltra ? Boolean(tc.godMode ?? base.godMode ?? false) : false,
    customObjects: cleanObjects,
  };
}

function buildModularThreeExportHtml(cfg: Record<string, unknown>): string {
  const safeJson = JSON.stringify(cfg, null, 2).replace(/<\/script>/gi, '<\\/script>');
  const title = String(cfg.title || 'SAIFUL 69X 3D Game').replace(/[<>]/g, '');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>body{margin:0;overflow:hidden;background:#07090E;color:#fff;font-family:system-ui,sans-serif}#hud{position:fixed;top:12px;left:12px;padding:8px 14px;background:rgba(11,16,27,.88);border:1px solid #334155;border-radius:10px;font-size:13px}</style>
</head>
<body>
  <div id="hud"><strong>${title}</strong> · Score: <span id="score">0</span> · HP: <span id="hp">100</span></div>
  <script type="module">
    import * as THREE from 'https://esm.sh/three@0.183.2';
    const CONFIG = ${safeJson};
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.skyColor || '#0B1324');
    scene.fog = new THREE.FogExp2(scene.background.getHex(), CONFIG.fogDensity || 0.01);
    const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 250);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(innerWidth, innerHeight);
    document.body.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.9));
    const sun = new THREE.DirectionalLight(0xfffbeb, 1.3); sun.position.set(16, 26, 12); scene.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ color: CONFIG.groundColor || '#172033', roughness: 0.85 }));
    ground.rotation.x = -Math.PI / 2; scene.add(ground);
    scene.add(new THREE.GridHelper(90, 36, 0x334155, 0x1e293b));
    const hero = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial({ color: CONFIG.accentColor || '#F59E0B' }));
    hero.position.y = 1; scene.add(hero);
    const keys = {}; addEventListener('keydown', e => keys[e.code] = true); addEventListener('keyup', e => keys[e.code] = false);
    addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
    const clock = new THREE.Clock();
    function animate() {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta()) * (CONFIG.timeScale || 1);
      const spd = CONFIG.playerSpeed || 11;
      if (keys.KeyW || keys.ArrowUp) hero.position.z -= spd * dt;
      if (keys.KeyS || keys.ArrowDown) hero.position.z += spd * dt;
      if (keys.KeyA || keys.ArrowLeft) hero.position.x -= spd * dt;
      if (keys.KeyD || keys.ArrowRight) hero.position.x += spd * dt;
      camera.position.set(hero.position.x, hero.position.y + 7, hero.position.z + 12);
      camera.lookAt(hero.position);
      renderer.render(scene, camera);
    }
    animate();
  </script>
</body>
</html>`;
}

// Conversational Streaming Game Developer Chat (Web, 2D & 3D Big Games)
app.post('/api/game-dev/chat/stream', async (req, res) => {
  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (studioState.config.maintenanceMode) {
      res.status(503).json({ error: studioState.config.maintenanceMessage });
      return;
    }
    if (!studioState.config.gameDeveloperEnabled || !studioState.config.enabledModes.game_developer) {
      res.status(403).json({ error: 'Game Developer Studio is currently disabled by the admin.' });
      return;
    }

    const {
      track = 'web',
      messages = [],
      currentHtml = '',
      currentThreeConfig = null,
      assets = [],
    } = req.body as {
      track?: 'web' | '2d' | '3d';
      messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
        images?: Array<{ name?: string; mimeType?: string; dataBase64?: string }>;
      }>;
      currentHtml?: string;
      currentThreeConfig?: Record<string, unknown> | null;
      assets?: Array<{
        id: string;
        name: string;
        originalName?: string;
        role: string;
        ext: string;
        scale: number;
        yOffset: number;
      }>;
    };

    const activeGameRank = normalizeGameRank(session.gameVipRank, Boolean(session.gameVipPlan));
    if (track === '3d' && activeGameRank === 'none') {
      res.status(403).json({
        code: 'GAME_VIP_REQUIRED',
        error: '3D Big Games builder requires a 3D Game VIP Key (VIP, VIP Max, or Ultra VIP).',
        session: serializeSession(session),
      });
      return;
    }

    if (session.tokensUsedToday >= session.dailyLimit) {
      res.status(429).json({ error: 'Daily token limit reached.' });
      return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const { aiName, creatorName } = studioState.config;
    const rankLabel =
      activeGameRank === 'ultra_vip'
        ? 'ULTRA VIP (Max Reasoning Engine)'
        : activeGameRank === 'vip_max'
        ? 'VIP MAX (Pro 3D Engine)'
        : 'VIP (Standard 3D Engine)';

    sendEvent('status', {
      phase: 'thinking',
      label:
        track === '3d'
          ? `Compiling ${rankLabel}...`
          : 'Designing & Coding Game...',
    });

    let systemInstruction = '';
    const extraContextParts: string[] = [];

    if (track === '3d') {
      const assetListText =
        Array.isArray(assets) && assets.length > 0
          ? assets
              .map(
                (a) =>
                  `- id="${a.id}" | AI-Saved Name: "${a.name}" (file: ${a.originalName || a.name}.${a.ext}) | Role: ${a.role} | Scale: ${a.scale} | yOffset: ${a.yOffset}`
              )
              .join('\n')
          : '- No custom 3D files uploaded yet (using built-in composite 3D Hero, Drones, Terrain & Crystals).';

      const rankCapabilityGuide =
        activeGameRank === 'ultra_vip'
          ? 'USER RANK: ULTRA VIP — UNLOCK ALL SECRET ENGINE CAPABILITIES: full 40 customObjects, Boss Enemy + Boss HP bar, Ally Drone Pet, Weather (rain/snow/neon_embers/sandstorm), all 4 Camera Modes (chase/first_person/isometric/cinematic), Weapon Combat (laser_blaster/sword_slash/shockwave), Jumping Platforms, Character Movements & Actions (walk_run/hover_fly/vehicle_drive/ninja_dash/mech_stomp + dance_groove/backflip_spin/attack_slash/fly_patrol/sprint_boost), Secret Lighting (cyber_storm/neon_night), timeScale overdrive, and godMode.'
          : activeGameRank === 'vip_max'
          ? 'USER RANK: VIP MAX — Unlocked up to 20 customObjects, Boss Enemy, Ally Drone Pet, Weather, all 4 Camera Modes, Weapon Combat, Jumping Platforms, and Character Movements & Actions.'
          : 'USER RANK: VIP (Tier 1) — Unlocked up to 8 customObjects, Jumping Platforms, Chase/Isometric cameras, Character Movements & Actions. Keep bossEnabled:false, godMode:false, timeScale:1, weaponStyle:"none" (mention VIP Max / Ultra VIP only if user specifically asks for Boss/Weather/Weapons/Overdrive).';

      systemInstruction = [
        `You are ${aiName} 3D Big Game Engine Architect (created by ${creatorName}).`,
        rankCapabilityGuide,
        'CRITICAL ARCHITECTURE RULE: Do NOT output raw broken CDN <!DOCTYPE html> snippets as your 3D game! Instead, SAIFUL 69X has a REAL bundled WebGL Three.js Action & World Engine built directly into the live viewport that executes your JSON game architecture and animations instantaneously—including full custom 3D character movements, actions/emotes, weapons, bosses, weather, camera modes, and custom 3D world objects!',
        'IMPORTANT WORKFLOW:',
        '1. Reply warmly in the user’s language (Bangla, Banglish, or English), describing the exact 3D mechanics, character movement/animation, world objects, and any bug fixes you applied.',
        '2. Show a clean, concise ```ts ... ``` modular Three.js TypeScript gameplay controller snippet demonstrating the hero movement, combat, or world mechanics you just configured (never claim raw HTML `<script>` tags run the 3D engine).',
        '3. At the VERY END of your reply, ALWAYS append EXACTLY ONE machine-readable trailer block delimited by <<<THREE_GAME_STATE>>> and <<<END_THREE_GAME_STATE>>> containing complete valid JSON with EVERY user-requested change:',
        '   {"threeConfig":{"title":string,"genre":"arena"|"adventure"|"racing"|"explorer","environment":"valley"|"canyon"|"cyber"|"arctic","objective":string,"playerSpeed":number,"enemyCount":number,"collectibleCount":number,"gravity":number,"fogDensity":number,"accentColor":string,"skyColor":string,"groundColor":string,"hudTip":string,"movementStyle":"walk_run"|"hover_fly"|"vehicle_drive"|"ninja_dash"|"mech_stomp","characterAction":"none"|"dance_groove"|"backflip_spin"|"attack_slash"|"fly_patrol"|"sprint_boost","jumpForce":number,"enableDash":boolean,"weaponStyle":"none"|"laser_blaster"|"sword_slash"|"shockwave","bossEnabled":boolean,"bossName":string,"bossHp":number,"allyPetEnabled":boolean,"platformsEnabled":boolean,"platformCount":number,"weather":"clear"|"rain"|"snow"|"neon_embers"|"sandstorm","lightingPreset":"daylight"|"sunset"|"neon_night"|"cyber_storm","cameraMode":"chase"|"first_person"|"isometric"|"cinematic","timeScale":number,"godMode":boolean,"customObjects":[{"id":string,"type":"ramp"|"turret"|"portal"|"wall"|"tree"|"pillar"|"vehicle"|"building"|"ring_gate","label":string,"x":number,"y":number,"z":number,"scale":number,"color":string}]},"assetAdjustments":[{"id":string,"role":"player"|"map"|"enemy"|"prop"|"texture","scale":number,"yOffset":number,"name":string}]}',
        'Whenever the user asks to add trees/ramps/buildings/turrets/portals/vehicles/walls/rings, ALWAYS add items into customObjects with varied x/z coordinates (-30..30). Whenever the user asks the 3D character to dance, backflip, fly, dash, drive, stomp, shoot, or slash, set movementStyle / characterAction / weaponStyle accordingly!',
      ].join('\n');

      extraContextParts.push(
        `[ACTIVE AI-SAVED GAME FILES IN 3D PROJECT]\n${assetListText}`,
        currentThreeConfig
          ? `[CURRENT 3D ENGINE CONFIG]\n${JSON.stringify(currentThreeConfig)}`
          : ''
      );
    } else {
      const engineSpec =
        track === '2d'
          ? 'HTML5 <canvas> 2D game (smooth 60fps requestAnimationFrame with delta time, Start screen, Score/HP HUD, keyboard WASD/Arrows/Space + mobile touch buttons, Web Audio synth SFX, Game Over + Play Again)'
          : 'interactive Web Game (sleek dark UI, animations, Web Audio SFX, score/combo HUD, mobile-friendly buttons, instant Restart)';

      systemInstruction = [
        `You are ${aiName} Game Developer AI (created by ${creatorName}).`,
        `Build, customize, and FIX BUGS in an ${engineSpec} based on the user's conversation (replying in Bangla, Banglish, or English matching the user).`,
        '1. Start with a short, clear message explaining what you built or what bug you fixed.',
        '2. Then output the COMPLETE, self-contained, runnable single-file game inside ONE ```html ... ``` fenced code block so the live preview iframe runs it immediately and the user sees your live code!',
      ].join('\n');

      if (currentHtml) {
        extraContextParts.push(
          `[CURRENT GAME HTML CODE TO MODIFY / FIX BUGS ON]\n\`\`\`html\n${currentHtml.slice(0, 18000)}\n\`\`\``
        );
      }
    }

    systemInstruction += '\nREFERENCE PICTURE RULE: Whenever the user attaches a UI screenshot, concept art, or reference image, inspect its color palette, HUD design, environment atmosphere, props, camera angle, and gameplay layout carefully and faithfully recreate that visual & gameplay style.';

    const contents = messages.slice(-14).map((m, idx, arr) => {
      const isLastUser = idx === arr.length - 1 && m.role === 'user';
      const contextPrefix = isLastUser && extraContextParts.filter(Boolean).length > 0
        ? `${extraContextParts.filter(Boolean).join('\n\n')}\n\n[USER MESSAGE]\n`
        : '';
      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [{ text: `${contextPrefix}${String(m.content || '').slice(0, 12000)}` }];
      if (Array.isArray(m.images)) {
        for (const img of m.images.slice(0, 4)) {
          if (typeof img?.dataBase64 === 'string' && img.dataBase64.length > 0) {
            parts.push({
              inlineData: {
                mimeType: String(img.mimeType || 'image/png'),
                data: img.dataBase64,
              },
            });
          }
        }
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const gameThinkingMode: 'fast' | 'deep' =
      track === '3d' && activeGameRank === 'ultra_vip' ? 'deep' : 'fast';
    const gamePreferLite = track === '3d' ? activeGameRank === 'vip' : true;

    const { stream, model: usedModel } = await streamGeminiWithFallback({
      contents,
      thinkingMode: gameThinkingMode,
      preferFastLite: gamePreferLite,
      config: { systemInstruction },
    });

    let fullText = '';
    let totalTokens = 0;

    for await (const chunk of stream) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts) && parts.length > 0) {
        for (const p of parts as Array<{ text?: string; thought?: boolean }>) {
          if (p.thought && p.text) {
            sendEvent('thought', { text: p.text });
          } else if (p.text) {
            fullText += p.text;
            sendEvent('delta', { text: p.text });
          }
        }
      } else if (chunk.text) {
        fullText += chunk.text;
        sendEvent('delta', { text: chunk.text });
      }
      if (chunk.usageMetadata?.totalTokenCount) {
        totalTokens = chunk.usageMetadata.totalTokenCount;
      }
    }

    if (!totalTokens) {
      totalTokens = Math.max(80, Math.round(fullText.length / 3.5));
    }

    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + totalTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    // Extract HTML code block for web/2d (or modular export for 3d)
    const htmlMatch = fullText.match(/```html\s*([\s\S]*?)```/i);
    let extractedHtml = htmlMatch ? htmlMatch[1].trim() : '';

    // Parse 3D trailer if present
    let cleanVisibleText = fullText;
    let parsedThreeConfig: Record<string, unknown> | null = null;
    let assetAdjustments: Array<Record<string, unknown>> = [];

    const stateMatch = fullText.match(/<<<THREE_GAME_STATE>>>([\s\S]*?)<<<END_THREE_GAME_STATE>>>/);
    if (stateMatch) {
      cleanVisibleText = fullText.replace(stateMatch[0], '').trim();
      try {
        const stateJson = JSON.parse(stateMatch[1].trim()) as {
          threeConfig?: Record<string, unknown>;
          assetAdjustments?: Array<Record<string, unknown>>;
        };
        if (stateJson.threeConfig) {
          parsedThreeConfig = sanitizeThreeGameConfig(
            stateJson.threeConfig,
            activeGameRank,
            currentThreeConfig
          );
          if (track === '3d') {
            extractedHtml = buildModularThreeExportHtml(parsedThreeConfig);
          }
        }
        if (Array.isArray(stateJson.assetAdjustments)) {
          assetAdjustments = stateJson.assetAdjustments;
        }
      } catch {
        // ignore malformed trailer
      }
    }

    sendEvent('done', {
      text: cleanVisibleText,
      html: extractedHtml,
      threeConfig: parsedThreeConfig,
      assetAdjustments,
      totalTokens,
      model: usedModel,
      session: serializeSession(session),
    });
    res.end();
  } catch (err) {
    const friendly = formatFriendlyAiError(err);
    if (!res.headersSent) {
      const status = isQuotaOrRateError(err) ? 429 : 500;
      res.status(status).json({ error: friendly });
      return;
    }
    sendEvent('error', { error: friendly });
    res.end();
  }
});

// ---------------------------------------------------------------------------
// Hidden Admin Master Control Routes (No Google Login Required)
// ---------------------------------------------------------------------------
app.get('/api/admin/status', (req, res) => {
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    hasEnvPasscode,
    needsClaim: false,
    authenticated: isValidAdminSession(req),
  });
});

app.post('/api/admin/claim', (req, res) => {
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  if (hasEnvPasscode || claimedAdminHash) {
    res.status(409).json({ error: 'Admin passcode is already configured.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 4 || passcode.length > 64) {
    res.status(400).json({ error: 'Passcode must be between 4 and 64 characters.' });
    return;
  }
  claimedAdminHash = hashPasscode(passcode);
  studioState.adminHash = claimedAdminHash;
  saveStudioState();
  const token = createAdminSession();
  res.json({ token });
});

app.post('/api/admin/login', (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Passcode is required.' });
    return;
  }

  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const expected = crypto.createHash('sha256').update(envPass).digest('hex');
    const provided = crypto.createHash('sha256').update(passcode).digest('hex');
    if (!safeEqualHex(expected, provided)) {
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }
    res.json({ token: createAdminSession() });
    return;
  }

  if (!claimedAdminHash) {
    res.status(400).json({ error: 'Admin passcode not yet claimed.' });
    return;
  }

  const attempt = hashPasscode(passcode, claimedAdminHash.salt);
  if (!safeEqualHex(attempt.hash, claimedAdminHash.hash)) {
    res.status(401).json({ error: 'Invalid admin passcode.' });
    return;
  }

  res.json({ token: createAdminSession() });
});

app.post('/api/admin/change-passcode', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  if (hasEnvPasscode) {
    res.status(400).json({
      error: 'Passcode is managed via ADMIN_PASSCODE in Settings > Secrets.',
    });
    return;
  }
  const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
  if (newPasscode.length < 4 || newPasscode.length > 64) {
    res.status(400).json({ error: 'New passcode must be 4 to 64 characters.' });
    return;
  }
  claimedAdminHash = hashPasscode(newPasscode);
  studioState.adminHash = claimedAdminHash;
  saveStudioState();
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  const token = getBearerToken(req);
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/admin/dashboard', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }

  for (const s of Object.values(studioState.sessions)) {
    refreshSessionExpirations(s);
  }

  const keys = Object.values(studioState.vipKeys).sort((a, b) => b.createdAt - a.createdAt);
  const sessions = Object.values(studioState.sessions)
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, 60)
    .map(serializeSession);

  res.json({
    config: studioState.config,
    vipKeys: keys,
    sessions,
    stats: {
      totalSessions: Object.keys(studioState.sessions).length,
      vipSessions: Object.values(studioState.sessions).filter((s) => s.plan === 'vip').length,
      gameVipSessions: Object.values(studioState.sessions).filter((s) => s.gameVipPlan).length,
      activeKeys: keys.filter((k) => k.status === 'active').length,
      totalTokensToday: Object.values(studioState.sessions).reduce(
        (sum, s) => (s.usageDate === getTodayDateString() ? sum + s.tokensUsedToday : sum),
        0
      ),
    },
  });
});

app.put('/api/admin/config', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }

  const body = req.body as Partial<StudioGlobalConfig>;
  const cfg = studioState.config;

  if (typeof body.aiName === 'string' && body.aiName.trim()) {
    cfg.aiName = body.aiName.trim().slice(0, 40);
  }
  if (typeof body.creatorName === 'string' && body.creatorName.trim()) {
    cfg.creatorName = body.creatorName.trim().slice(0, 60);
  }
  if (typeof body.customSystemInstruction === 'string') {
    cfg.customSystemInstruction = body.customSystemInstruction.trim().slice(0, 2000);
  }
  if (typeof body.announcementBanner === 'string') {
    cfg.announcementBanner = body.announcementBanner.trim().slice(0, 240);
  }
  if (typeof body.maintenanceMode === 'boolean') {
    cfg.maintenanceMode = body.maintenanceMode;
  }
  if (typeof body.maintenanceMessage === 'string' && body.maintenanceMessage.trim()) {
    cfg.maintenanceMessage = body.maintenanceMessage.trim().slice(0, 240);
  }
  if (typeof body.voiceInputEnabled === 'boolean') {
    cfg.voiceInputEnabled = body.voiceInputEnabled;
  }
  if (typeof body.photoCreateEnabled === 'boolean') {
    cfg.photoCreateEnabled = body.photoCreateEnabled;
  }
  if (typeof body.gameDeveloperEnabled === 'boolean') {
    cfg.gameDeveloperEnabled = body.gameDeveloperEnabled;
  }
  if (typeof body.normalPhotoLimit === 'number' && Number.isFinite(body.normalPhotoLimit)) {
    cfg.normalPhotoLimit = Math.max(0, Math.min(500, Math.round(body.normalPhotoLimit)));
  }
  if (typeof body.normalPhotoWindowHours === 'number' && Number.isFinite(body.normalPhotoWindowHours)) {
    cfg.normalPhotoWindowHours = Math.max(1, Math.min(168, Math.round(body.normalPhotoWindowHours)));
  }
  if (typeof body.vipPhotoLimit === 'number' && Number.isFinite(body.vipPhotoLimit)) {
    cfg.vipPhotoLimit = Math.max(0, Math.min(5000, Math.round(body.vipPhotoLimit)));
  }
  if (typeof body.vipPhotoWindowHours === 'number' && Number.isFinite(body.vipPhotoWindowHours)) {
    cfg.vipPhotoWindowHours = Math.max(1, Math.min(168, Math.round(body.vipPhotoWindowHours)));
  }
  if (body.defaultThinkingMode === 'fast' || body.defaultThinkingMode === 'deep') {
    cfg.defaultThinkingMode = body.defaultThinkingMode;
  }

  if (typeof body.normalDailyLimit === 'number' && Number.isFinite(body.normalDailyLimit)) {
    cfg.normalDailyLimit = Math.max(1_000, Math.min(100_000_000, Math.round(body.normalDailyLimit)));
    for (const s of Object.values(studioState.sessions)) {
      if (s.plan === 'normal') s.dailyLimit = cfg.normalDailyLimit;
    }
  }
  if (typeof body.vipDailyLimit === 'number' && Number.isFinite(body.vipDailyLimit)) {
    cfg.vipDailyLimit = Math.max(10_000, Math.min(100_000_000, Math.round(body.vipDailyLimit)));
    for (const s of Object.values(studioState.sessions)) {
      if (s.plan === 'vip') s.dailyLimit = cfg.vipDailyLimit;
    }
  }

  if (body.enabledModes && typeof body.enabledModes === 'object') {
    (['app_builder', 'website_maker', 'coding_tutor', 'general_chat', 'game_developer', 'ai_agent'] as StudioMode[]).forEach((m) => {
      if (typeof body.enabledModes?.[m] === 'boolean') {
        cfg.enabledModes[m] = body.enabledModes[m]!;
      }
    });
  }
  if (typeof body.aiAgentEnabled === 'boolean') {
    cfg.aiAgentEnabled = body.aiAgentEnabled;
  }

  if (body.vipFeatures && typeof body.vipFeatures === 'object') {
    (
      [
        'ttsVoiceReply',
        'aiCalling',
        'aiGames',
        'royalGoldTheme',
        'codeBoosters',
        'promptVault',
        'fullscreenPreview',
        'bundleExport',
      ] as Array<keyof VipFeatureFlags>
    ).forEach((flag) => {
      if (typeof body.vipFeatures?.[flag] === 'boolean') {
        cfg.vipFeatures[flag] = body.vipFeatures[flag]!;
      }
    });
  }

  saveStudioState();
  res.json({ ok: true, config: cfg });
});

app.post('/api/admin/vip-keys', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }

  const {
    customCode,
    note,
    dailyLimit,
    keyType = 'chat_vip',
    gameRank = 'vip',
    durationHours = null,
  } = req.body as {
    customCode?: string;
    note?: string;
    dailyLimit?: number;
    keyType?: KeyType;
    gameRank?: GameVipRank;
    durationHours?: number | null;
  };

  const safeKeyType: KeyType = keyType === 'game_vip' ? 'game_vip' : 'chat_vip';
  const safeGameRank: GameVipRank =
    safeKeyType === 'game_vip'
      ? gameRank === 'ultra_vip' || gameRank === 'vip_max'
        ? gameRank
        : 'vip'
      : 'none';

  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const genSeg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');

  const prefix =
    safeKeyType === 'game_vip'
      ? safeGameRank === 'ultra_vip'
        ? 'S69X-ULT'
        : safeGameRank === 'vip_max'
        ? 'S69X-MAX'
        : 'S69X-VIP'
      : 'S69X';
  const cleanCode = (
    typeof customCode === 'string' && customCode.trim()
      ? customCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
      : `${prefix}-${genSeg(4)}-${genSeg(4)}`
  ).slice(0, 64);

  if (cleanCode.length < 6) {
    res.status(400).json({ error: 'Key code must be at least 6 alphanumeric characters.' });
    return;
  }
  if (studioState.vipKeys[cleanCode]) {
    res.status(409).json({ error: 'A VIP key with this code already exists.' });
    return;
  }

  const resolvedLimit =
    typeof dailyLimit === 'number' && Number.isFinite(dailyLimit)
      ? Math.max(10_000, Math.min(100_000_000, Math.round(dailyLimit)))
      : studioState.config.vipDailyLimit;

  const safeDurationHours =
    typeof durationHours === 'number' && Number.isFinite(durationHours) && durationHours > 0
      ? Math.min(87_600, Math.round(durationHours))
      : null;

  const newKey: VipKeyItem = {
    code: cleanCode,
    keyType: safeKeyType,
    ...(safeKeyType === 'game_vip' ? { gameRank: safeGameRank } : {}),
    dailyLimit: resolvedLimit,
    durationHours: safeDurationHours,
    status: 'active',
    createdBy: 'Admin',
    ...(typeof note === 'string' && note.trim() ? { note: note.trim().slice(0, 120) } : {}),
    createdAt: Date.now(),
  };

  studioState.vipKeys[cleanCode] = newKey;
  saveStudioState();
  res.json({ key: newKey });
});

app.patch('/api/admin/vip-keys/:code', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }
  const code = String(req.params.code || '').toUpperCase();
  const item = studioState.vipKeys[code];
  if (!item) {
    res.status(404).json({ error: 'VIP key not found.' });
    return;
  }
  const nextStatus = req.body?.status;
  if (nextStatus === 'active' || nextStatus === 'revoked') {
    item.status = nextStatus;
    saveStudioState();
  }
  res.json({ key: item });
});

app.delete('/api/admin/vip-keys/:code', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }
  const code = String(req.params.code || '').toUpperCase();
  if (!studioState.vipKeys[code]) {
    res.status(404).json({ error: 'VIP key not found.' });
    return;
  }
  delete studioState.vipKeys[code];
  saveStudioState();
  res.json({ ok: true });
});

app.patch('/api/admin/sessions/:sid', (req, res) => {
  if (!isValidAdminSession(req)) {
    res.status(401).json({ error: 'Unauthorized admin session.' });
    return;
  }
  const sid = String(req.params.sid || '');
  const session = studioState.sessions[sid];
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const {
    plan,
    vipDurationHours,
    gameVipPlan,
    gameVipRank,
    gameVipDurationHours,
    resetTokens,
    resetPhotos,
    dailyLimit,
  } = req.body as {
    plan?: PlanTier;
    vipDurationHours?: number | null;
    gameVipPlan?: boolean;
    gameVipRank?: GameVipRank;
    gameVipDurationHours?: number | null;
    resetTokens?: boolean;
    resetPhotos?: boolean;
    dailyLimit?: number;
  };

  if (plan === 'vip') {
    session.plan = 'vip';
    session.dailyLimit = studioState.config.vipDailyLimit;
    if (typeof vipDurationHours === 'number' && vipDurationHours > 0) {
      session.vipExpiresAt = Date.now() + vipDurationHours * 3600_000;
    } else if (vipDurationHours === null) {
      session.vipExpiresAt = null;
    }
  } else if (plan === 'normal') {
    session.plan = 'normal';
    session.dailyLimit = studioState.config.normalDailyLimit;
    session.vipExpiresAt = null;
    delete session.vipKeyUsed;
  }

  if (gameVipRank !== undefined) {
    const nextRank = normalizeGameRank(gameVipRank, false);
    session.gameVipRank = nextRank;
    session.gameVipPlan = nextRank !== 'none';
    if (nextRank !== 'none') {
      if (typeof gameVipDurationHours === 'number' && gameVipDurationHours > 0) {
        session.gameVipExpiresAt = Date.now() + gameVipDurationHours * 3600_000;
      } else if (gameVipDurationHours === null) {
        session.gameVipExpiresAt = null;
      }
    } else {
      session.gameVipExpiresAt = null;
      delete session.gameVipKeyUsed;
    }
  } else if (typeof gameVipPlan === 'boolean') {
    session.gameVipPlan = gameVipPlan;
    session.gameVipRank = gameVipPlan ? 'vip' : 'none';
    if (gameVipPlan) {
      if (typeof gameVipDurationHours === 'number' && gameVipDurationHours > 0) {
        session.gameVipExpiresAt = Date.now() + gameVipDurationHours * 3600_000;
      } else if (gameVipDurationHours === null) {
        session.gameVipExpiresAt = null;
      }
    } else {
      session.gameVipExpiresAt = null;
      delete session.gameVipKeyUsed;
    }
  }

  if (typeof dailyLimit === 'number' && Number.isFinite(dailyLimit)) {
    session.dailyLimit = Math.max(1_000, Math.min(100_000_000, Math.round(dailyLimit)));
  }
  if (resetTokens) {
    session.tokensUsedToday = 0;
    session.usageDate = getTodayDateString();
  }
  if (resetPhotos) {
    session.photoGenTimestamps = [];
  }

  saveStudioState();
  res.json({ session: serializeSession(session) });
});

// ---------------------------------------------------------------------------
// GitHub OAuth & Auto-Push Routes
// ---------------------------------------------------------------------------
app.get('/api/github/status', (req, res) => {
  const configured = Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
  const sid = req.cookies?.saiful69x_gh as string | undefined;
  const session = sid ? githubSessions.get(sid) : undefined;
  res.json({
    oauthConfigured: configured,
    connected: Boolean(session),
    username: session?.username || null,
    avatarUrl: session?.avatarUrl || null,
    callbackUrl: `${getAppBaseUrl(req)}/auth/callback`,
  });
});

app.get('/api/github/auth-url', (req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId || !process.env.GITHUB_CLIENT_SECRET) {
    res.status(400).json({
      error: 'GitHub OAuth is not configured. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
    });
    return;
  }

  const state = crypto.randomBytes(16).toString('hex');
  oauthStates.set(state, Date.now() + 10 * 60 * 1000);
  const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'public_repo read:user',
    state,
  });

  res.json({
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    redirectUri,
  });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const exp = oauthStates.get(state);
    if (!code || !state || !exp || Date.now() > exp) {
      res.status(400).send('<p>Invalid or expired OAuth state. Please close and try again.</p>');
      return;
    }
    oauthStates.delete(state);

    const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: `${getAppBaseUrl(req)}/auth/callback`,
      }),
    });

    const tokenJson = (await tokenResp.json()) as { access_token?: string; error_description?: string };
    if (!tokenJson.access_token) {
      res.status(400).send(`<p>GitHub OAuth failed: ${tokenJson.error_description || 'No access token'}</p>`);
      return;
    }

    const userResp = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        'User-Agent': 'saiful69x-app',
        Accept: 'application/vnd.github+json',
      },
    });
    const userJson = (await userResp.json()) as { login?: string; avatar_url?: string };

    const sid = crypto.randomBytes(24).toString('hex');
    githubSessions.set(sid, {
      accessToken: tokenJson.access_token,
      username: userJson.login || 'github-user',
      avatarUrl: userJson.avatar_url || '',
    });

    res.setHeader(
      'Set-Cookie',
      buildCookieHeader('saiful69x_gh', sid, 43200, isHttpsRequest(req))
    );

    res.send(`<!doctype html>
<html>
  <body style="background:#0B0F17;color:#E2E8F0;font-family:sans-serif;padding:24px;">
    <p>GitHub connected successfully. Closing window...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
  } catch (err) {
    res.status(500).send(`<p>OAuth error: ${err instanceof Error ? err.message : 'Unknown error'}</p>`);
  }
});

app.post('/api/github/disconnect', (req, res) => {
  if (!verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Invalid origin.' });
    return;
  }
  const sid = req.cookies?.saiful69x_gh as string | undefined;
  if (sid) githubSessions.delete(sid);
  res.setHeader(
    'Set-Cookie',
    buildCookieHeader('saiful69x_gh', '', 0, isHttpsRequest(req))
  );
  res.json({ ok: true });
});

app.post('/api/github/push', async (req, res) => {
  try {
    const sid = req.cookies?.saiful69x_gh as string | undefined;
    const session = sid ? githubSessions.get(sid) : undefined;
    if (!session) {
      res.status(401).json({ error: 'Connect your GitHub account first.' });
      return;
    }

    const {
      repoName,
      description = 'Generated with SAIFUL 69X',
      isPrivate = false,
      files = [],
      commitMessage = 'Auto-update files from SAIFUL 69X',
    } = req.body as {
      repoName?: string;
      description?: string;
      isPrivate?: boolean;
      files?: Array<{ path: string; content: string }>;
      commitMessage?: string;
    };

    const cleanRepo = String(repoName || '')
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '-');
    if (!cleanRepo || cleanRepo.length > 80) {
      res.status(400).json({ error: 'Valid repository name is required.' });
      return;
    }
    if (!Array.isArray(files) || files.length === 0 || files.length > 25) {
      res.status(400).json({ error: 'Provide 1 to 25 files to push.' });
      return;
    }

    const ghHeaders = {
      Authorization: `Bearer ${session.accessToken}`,
      'User-Agent': 'saiful69x-app',
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    };

    const repoCheck = await fetch(`https://api.github.com/repos/${session.username}/${cleanRepo}`, {
      headers: ghHeaders,
    });

    if (repoCheck.status === 404) {
      const createResp = await fetch('https://api.github.com/user/repos', {
        method: 'POST',
        headers: ghHeaders,
        body: JSON.stringify({
          name: cleanRepo,
          description: String(description).slice(0, 200),
          private: Boolean(isPrivate),
          auto_init: true,
        }),
      });
      if (!createResp.ok) {
        const errBody = await createResp.text();
        res.status(createResp.status).json({ error: `Failed to create repository: ${errBody}` });
        return;
      }
      await new Promise((r) => setTimeout(r, 800));
    } else if (!repoCheck.ok) {
      res.status(repoCheck.status).json({ error: 'Failed to verify target repository.' });
      return;
    }

    const pushed: Array<{ path: string; status: string }> = [];
    for (const file of files) {
      const cleanPath = String(file.path || '')
        .replace(/^\/+/, '')
        .replace(/\\/g, '/');
      if (!cleanPath || cleanPath.includes('..')) {
        continue;
      }

      const fileApiUrl = `https://api.github.com/repos/${session.username}/${cleanRepo}/contents/${cleanPath
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`;

      let existingSha: string | undefined;
      const getFileResp = await fetch(fileApiUrl, { headers: ghHeaders });
      if (getFileResp.ok) {
        const existingJson = (await getFileResp.json()) as { sha?: string };
        existingSha = existingJson.sha;
      }

      const putResp = await fetch(fileApiUrl, {
        method: 'PUT',
        headers: ghHeaders,
        body: JSON.stringify({
          message: String(commitMessage).slice(0, 120),
          content: Buffer.from(String(file.content || ''), 'utf8').toString('base64'),
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      });

      if (!putResp.ok) {
        const errBody = await putResp.text();
        res.status(putResp.status).json({ error: `Failed pushing ${cleanPath}: ${errBody}` });
        return;
      }
      pushed.push({ path: cleanPath, status: existingSha ? 'updated' : 'created' });
    }

    res.json({
      repoUrl: `https://github.com/${session.username}/${cleanRepo}`,
      filesPushed: pushed,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub push failed.' });
  }
});

// ---------------------------------------------------------------------------
// HTTP Server + VIP Live AI Voice Call WebSocket Bridge + Vite Middleware
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Autonomous AI Agent (Tool Calling, Scheduled Tasks, Background Composer)
// ---------------------------------------------------------------------------
function ensureAgentStore(sessionId: string): {
  tasks: ServerAgentTask[];
  logs: ServerAgentActivityLog[];
} {
  if (!studioState.agentTasks) studioState.agentTasks = {};
  if (!studioState.agentLogs) studioState.agentLogs = {};
  if (!Array.isArray(studioState.agentTasks[sessionId])) {
    studioState.agentTasks[sessionId] = [];
  }
  if (!Array.isArray(studioState.agentLogs[sessionId])) {
    studioState.agentLogs[sessionId] = [];
  }
  return {
    tasks: studioState.agentTasks[sessionId],
    logs: studioState.agentLogs[sessionId],
  };
}

function appendAgentLog(
  sessionId: string,
  action: string,
  detail: string,
  status: ServerAgentActivityLog['status']
) {
  const { logs } = ensureAgentStore(sessionId);
  logs.unshift({
    id: `log_${crypto.randomBytes(6).toString('hex')}`,
    action: action.slice(0, 80),
    detail: detail.slice(0, 320),
    status,
    createdAt: Date.now(),
  });
  if (logs.length > 80) logs.length = 80;
}

function isAllowedPublicWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === '0.0.0.0' ||
      host === '::1'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function generateScheduledTaskOutput(task: ServerAgentTask): Promise<string> {
  const { aiName, creatorName } = studioState.config;
  const prompt = [
    `You are ${aiName} Autonomous AI Agent created by ${creatorName} Sir.`,
    `A scheduled user task is now due for execution.`,
    `Task Title: ${task.title}`,
    `Action Type: ${task.actionType}`,
    task.recipientEmail ? `Recipient: ${task.recipientEmail}` : '',
    task.subject ? `Subject: ${task.subject}` : '',
    `User Instruction: ${task.instruction}`,
    `Write the complete, polished, ready-to-send/ready-to-save content (e.g., full formal letter, email body, document, or clear actionable summary) in the EXACT same language the user used (Bangla, Banglish, or English). Do NOT include markdown meta-commentary outside the deliverable.`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    store: false,
  });

  const text = (interaction.output_text || '').trim();
  if (!text) {
    throw new Error('Agent could not generate content for this task.');
  }
  return text.slice(0, 18000);
}

const runningAgentTaskIds = new Set<string>();

async function runSingleAgentTask(sessionId: string, task: ServerAgentTask): Promise<ServerAgentTask> {
  if (runningAgentTaskIds.has(task.id)) return task;
  runningAgentTaskIds.add(task.id);
  task.status = 'running';
  task.updatedAt = Date.now();
  saveStudioState();

  try {
    const generated = await generateScheduledTaskOutput(task);
    task.generatedOutput = generated;
    task.executedAt = Date.now();
    task.updatedAt = Date.now();
    task.errorMessage = undefined;

    if (task.actionType === 'local_note') {
      task.status = 'completed';
      task.executionReceipt = 'Generated and saved inside AI Agent.';
      appendAgentLog(sessionId, 'Scheduled task completed', `${task.title} is ready.`, 'success');
    } else {
      task.status = 'awaiting_confirmation';
      task.executionReceipt = `Content prepared. Ready for your confirmation to execute (${task.actionType.replace('_', ' ')}).`;
      appendAgentLog(
        sessionId,
        'Prepared for approval',
        `${task.title} is ready — click Confirm to send/save to linked app.`,
        'pending'
      );
    }
    saveStudioState();
    return task;
  } catch (err) {
    task.status = 'failed';
    task.errorMessage = formatFriendlyAiError(err);
    task.updatedAt = Date.now();
    appendAgentLog(sessionId, 'Scheduled task failed', `${task.title}: ${task.errorMessage}`, 'error');
    saveStudioState();
    return task;
  } finally {
    runningAgentTaskIds.delete(task.id);
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;
function startAgentSchedulerLoop() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    const now = Date.now();
    const allTasks = studioState.agentTasks || {};
    for (const [sid, list] of Object.entries(allTasks)) {
      if (!Array.isArray(list)) continue;
      for (const task of list) {
        if (
          task.status === 'scheduled' &&
          task.runAt <= now &&
          !runningAgentTaskIds.has(task.id)
        ) {
          void runSingleAgentTask(sid, task);
        }
      }
    }
  }, 15_000);
}

app.get('/api/agent/state', (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const { tasks, logs } = ensureAgentStore(session.sessionId);
  res.json({
    tasks: [...tasks].sort((a, b) => b.createdAt - a.createdAt),
    logs: [...logs].sort((a, b) => b.createdAt - a.createdAt),
  });
});

app.post('/api/agent/tasks', (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const { tasks } = ensureAgentStore(session.sessionId);
  const body = (req.body || {}) as Partial<ServerAgentTask> & { runAtIso?: string };
  const title = String(body.title || '').trim().slice(0, 120);
  const instruction = String(body.instruction || '').trim().slice(0, 4000);
  if (!title || !instruction) {
    res.status(400).json({ error: 'Task title and instruction are required.' });
    return;
  }

  const allowedActionTypes: ServerAgentActionType[] = [
    'gmail_send',
    'gmail_draft',
    'calendar_event',
    'google_task',
    'drive_file',
    'webhook',
    'local_note',
  ];
  const actionType: ServerAgentActionType = allowedActionTypes.includes(
    body.actionType as ServerAgentActionType
  )
    ? (body.actionType as ServerAgentActionType)
    : 'local_note';

  let runAt = typeof body.runAt === 'number' && Number.isFinite(body.runAt) ? body.runAt : NaN;
  if (Number.isNaN(runAt) && typeof body.runAtIso === 'string') {
    const parsed = new Date(body.runAtIso).getTime();
    if (Number.isFinite(parsed)) runAt = parsed;
  }
  if (Number.isNaN(runAt)) {
    runAt = Date.now() + 24 * 3600_000;
  }

  const now = Date.now();
  const task: ServerAgentTask = {
    id: `tsk_${crypto.randomBytes(6).toString('hex')}`,
    title,
    instruction,
    actionType,
    runAt,
    status: 'scheduled',
    recipientEmail: body.recipientEmail ? String(body.recipientEmail).trim().slice(0, 160) : undefined,
    subject: body.subject ? String(body.subject).trim().slice(0, 180) : undefined,
    eventStartIso: body.eventStartIso ? String(body.eventStartIso).slice(0, 40) : undefined,
    eventEndIso: body.eventEndIso ? String(body.eventEndIso).slice(0, 40) : undefined,
    webhookId: body.webhookId ? String(body.webhookId).slice(0, 64) : undefined,
    createdAt: now,
    updatedAt: now,
  };

  tasks.unshift(task);
  if (tasks.length > 60) tasks.length = 60;
  appendAgentLog(
    session.sessionId,
    'Task scheduled',
    `${task.title} (${actionType.replace('_', ' ')}) for ${new Date(task.runAt).toLocaleString()}`,
    'info'
  );
  saveStudioState();
  res.json({ task });
});

app.post('/api/agent/tasks/:id/run-now', async (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const { tasks } = ensureAgentStore(session.sessionId);
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const updated = await runSingleAgentTask(session.sessionId, task);
  res.json({ task: updated });
});

app.patch('/api/agent/tasks/:id', (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const { tasks } = ensureAgentStore(session.sessionId);
  const task = tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const body = (req.body || {}) as Partial<ServerAgentTask>;
  const allowedStatuses: ServerAgentTaskStatus[] = [
    'scheduled',
    'awaiting_confirmation',
    'completed',
    'failed',
    'cancelled',
  ];
  if (body.status && allowedStatuses.includes(body.status)) {
    task.status = body.status;
  }
  if (typeof body.executionReceipt === 'string') {
    task.executionReceipt = body.executionReceipt.slice(0, 320);
  }
  if (typeof body.errorMessage === 'string') {
    task.errorMessage = body.errorMessage.slice(0, 320);
  }
  if (typeof body.generatedOutput === 'string') {
    task.generatedOutput = body.generatedOutput.slice(0, 18000);
  }
  task.updatedAt = Date.now();
  if (task.status === 'completed') {
    task.executedAt = Date.now();
    appendAgentLog(session.sessionId, 'Action completed', `${task.title}: ${task.executionReceipt || 'Done'}`, 'success');
  } else if (task.status === 'cancelled') {
    appendAgentLog(session.sessionId, 'Task cancelled', task.title, 'info');
  }
  saveStudioState();
  res.json({ task });
});

app.delete('/api/agent/tasks/:id', (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const store = ensureAgentStore(session.sessionId);
  const idx = store.tasks.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const [removed] = store.tasks.splice(idx, 1);
  appendAgentLog(session.sessionId, 'Task deleted', removed.title, 'info');
  saveStudioState();
  res.json({ ok: true });
});

app.delete('/api/agent/logs', (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const store = ensureAgentStore(session.sessionId);
  store.logs.length = 0;
  saveStudioState();
  res.json({ ok: true });
});

app.post('/api/agent/webhook-trigger', async (req, res) => {
  const session = getOrCreateStudioSession(req, res);
  const { url, name, payload } = (req.body || {}) as {
    url?: string;
    name?: string;
    payload?: Record<string, unknown>;
  };
  if (!url || !isAllowedPublicWebhookUrl(url)) {
    res.status(400).json({ error: 'Webhook URL must be a valid public HTTPS endpoint.' });
    return;
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || { source: 'SAIFUL 69X AI Agent', timestamp: new Date().toISOString() }),
      signal: AbortSignal.timeout(8000),
    });
    const ok = resp.ok;
    appendAgentLog(
      session.sessionId,
      ok ? 'Webhook triggered' : 'Webhook error',
      `${name || url} responded HTTP ${resp.status}`,
      ok ? 'success' : 'error'
    );
    saveStudioState();
    res.status(ok ? 200 : 502).json({ ok, status: resp.status });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Webhook request failed.';
    appendAgentLog(session.sessionId, 'Webhook error', `${name || url}: ${msg}`, 'error');
    saveStudioState();
    res.status(502).json({ error: msg });
  }
});

app.post('/api/agent/run', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      res.status(500).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    const session = getOrCreateStudioSession(req, res);
    if (!studioState.config.enabledModes.ai_agent || studioState.config.aiAgentEnabled === false) {
      res.status(403).json({ error: 'AI Agent mode is currently disabled by the admin.' });
      return;
    }

    const {
      messages = [],
      workspaceConnected = false,
      permissions = {},
      webhooks = [],
      userTimezone = 'UTC',
      localNowIso = new Date().toISOString(),
    } = (req.body || {}) as {
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      workspaceConnected?: boolean;
      permissions?: Record<string, boolean>;
      webhooks?: Array<{ id: string; name: string; url: string; enabled: boolean }>;
      userTimezone?: string;
      localNowIso?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages are required.' });
      return;
    }

    const store = ensureAgentStore(session.sessionId);
    const { aiName, creatorName } = studioState.config;
    const enabledWebhooks = Array.isArray(webhooks)
      ? webhooks.filter((w) => w && w.enabled && w.url)
      : [];

    const systemInstruction = [
      `You are ${aiName} Autonomous AI Agent, created by ${creatorName} Sir.`,
      `If asked who created you, always proudly say ${creatorName} Sir created you.`,
      `Current user local time: ${localNowIso} (timezone: ${userTimezone}).`,
      `Connected Google Workspace status: ${workspaceConnected ? 'CONNECTED (Gmail, Calendar, Tasks, Drive ready)' : 'NOT CONNECTED (tell user they can click "Connected Apps" -> "Sign in with Google" to enable real control)'}.`,
      `Active Permissions: ${JSON.stringify(permissions)}`,
      enabledWebhooks.length > 0
        ? `Linked Custom Webhook Apps: ${enabledWebhooks.map((w) => `"${w.name}" (id=${w.id})`).join(', ')}`
        : 'No custom webhook apps linked yet.',
      'INSTRUCTIONS:',
      '- Reply naturally in the user’s language (Bangla, Banglish, or English).',
      '- Use tools proactively whenever the user wants you to DO something (write/send/draft an email or letter, schedule a future task like tomorrow morning, add a Calendar event, create a Google Task, save a letter to Drive, read Gmail inbox, or list scheduled tasks).',
      '- When the user says "agami kal" / "tomorrow", compute the exact future ISO timestamp based on the provided Current user local time.',
      '- For sensitive actions (sending email, creating calendar events, Drive files, tasks, webhooks), your tool call prepares an approval card for explicit user confirmation before executing.',
      '- Be transparent: NEVER claim an email was already sent or a file saved until the user confirms the approval card.',
    ].join('\n');

    const agentTools = [
      {
        type: 'function' as const,
        name: 'schedule_task',
        description:
          'Schedule a future autonomous task (e.g., tomorrow write a letter and prepare to send via Gmail, save to Drive, add Calendar reminder, or save local note).',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short task title.' },
            instruction: { type: 'string', description: 'Detailed instruction for what the agent should write/do when due.' },
            actionType: {
              type: 'string',
              description: 'One of: gmail_send, gmail_draft, calendar_event, google_task, drive_file, local_note',
            },
            runAtIso: { type: 'string', description: 'Future ISO 8601 datetime when the task should run.' },
            recipientEmail: { type: 'string', description: 'Optional recipient email if gmail_send or gmail_draft.' },
            subject: { type: 'string', description: 'Optional email subject line.' },
          },
          required: ['title', 'instruction', 'actionType', 'runAtIso'],
        },
      },
      {
        type: 'function' as const,
        name: 'prepare_gmail_action',
        description: 'Prepare an immediate Gmail email draft or send approval card with full letter/message body.',
        parameters: {
          type: 'object',
          properties: {
            mode: { type: 'string', description: 'Either "send" or "draft".' },
            to: { type: 'string', description: 'Recipient email address (empty string if unknown for draft).' },
            subject: { type: 'string', description: 'Clear email subject.' },
            body: { type: 'string', description: 'Complete polished email/letter body text.' },
          },
          required: ['mode', 'subject', 'body'],
        },
      },
      {
        type: 'function' as const,
        name: 'prepare_calendar_event',
        description: 'Prepare a Google Calendar event approval card.',
        parameters: {
          type: 'object',
          properties: {
            eventTitle: { type: 'string' },
            eventDescription: { type: 'string' },
            startIso: { type: 'string' },
            endIso: { type: 'string' },
          },
          required: ['eventTitle', 'startIso'],
        },
      },
      {
        type: 'function' as const,
        name: 'prepare_google_task',
        description: 'Prepare a Google Tasks to-do item approval card.',
        parameters: {
          type: 'object',
          properties: {
            taskTitle: { type: 'string' },
            taskNotes: { type: 'string' },
            dueIso: { type: 'string' },
          },
          required: ['taskTitle'],
        },
      },
      {
        type: 'function' as const,
        name: 'prepare_drive_document',
        description: 'Prepare a Google Drive document (e.g., letter, note, report) to save with user approval.',
        parameters: {
          type: 'object',
          properties: {
            fileName: { type: 'string' },
            fileContent: { type: 'string' },
          },
          required: ['fileName', 'fileContent'],
        },
      },
      {
        type: 'function' as const,
        name: 'read_gmail_inbox',
        description: 'Request reading recent Gmail inbox messages from the linked Google account.',
        parameters: {
          type: 'object',
          properties: {
            maxResults: { type: 'number', description: 'Number of emails to fetch (1-10).' },
          },
        },
      },
      {
        type: 'function' as const,
        name: 'list_scheduled_tasks',
        description: 'List all currently scheduled and pending AI Agent tasks for this user.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        type: 'function' as const,
        name: 'prepare_webhook_trigger',
        description: 'Prepare an approval card to trigger one of the user’s linked custom webhook apps.',
        parameters: {
          type: 'object',
          properties: {
            webhookName: { type: 'string' },
            message: { type: 'string' },
          },
          required: ['webhookName', 'message'],
        },
      },
    ];

    const historyText = messages
      .slice(-12)
      .map((m) => `${m.role === 'user' ? 'User' : 'Agent'}: ${String(m.content || '').slice(0, 4000)}`)
      .join('\n\n');

    const traces: Array<{ name: string; label: string; status: 'done' | 'pending' | 'error'; detail?: string }> = [];
    const pendingActions: Array<Record<string, unknown>> = [];
    let createdTask: ServerAgentTask | null = null;

    const turn1 = await ai.interactions.create({
      model: 'gemini-helium',
      input: historyText,
      system_instruction: systemInstruction,
      tools: agentTools,
      store: false,
    });

    const functionCalls = (turn1.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call'
    );

    let finalReply = (turn1.output_text || '').trim();

    if (functionCalls.length > 0) {
      const resultSteps = functionCalls.map((call) => {
        const args = (call.arguments || {}) as Record<string, unknown>;
        let output: Record<string, unknown> = { ok: true };

        if (call.name === 'schedule_task') {
          const allowedActions: ServerAgentActionType[] = [
            'gmail_send',
            'gmail_draft',
            'calendar_event',
            'google_task',
            'drive_file',
            'local_note',
          ];
          const actionType = allowedActions.includes(args.actionType as ServerAgentActionType)
            ? (args.actionType as ServerAgentActionType)
            : 'local_note';
          const parsedTime = Date.parse(String(args.runAtIso || ''));
          const runAt = Number.isFinite(parsedTime) ? parsedTime : Date.now() + 24 * 3600_000;
          const now = Date.now();
          const newTask: ServerAgentTask = {
            id: `tsk_${crypto.randomBytes(6).toString('hex')}`,
            title: String(args.title || 'Scheduled Agent Task').slice(0, 120),
            instruction: String(args.instruction || '').slice(0, 4000),
            actionType,
            runAt,
            status: 'scheduled',
            recipientEmail: args.recipientEmail ? String(args.recipientEmail).slice(0, 160) : undefined,
            subject: args.subject ? String(args.subject).slice(0, 180) : undefined,
            createdAt: now,
            updatedAt: now,
          };
          store.tasks.unshift(newTask);
          if (store.tasks.length > 60) store.tasks.length = 60;
          createdTask = newTask;
          appendAgentLog(
            session.sessionId,
            'Agent scheduled task',
            `${newTask.title} for ${new Date(runAt).toLocaleString()}`,
            'info'
          );
          saveStudioState();
          traces.push({
            name: call.name,
            label: 'Task scheduled',
            status: 'done',
            detail: `${newTask.title} · ${new Date(runAt).toLocaleString()}`,
          });
          output = {
            scheduled: true,
            taskId: newTask.id,
            title: newTask.title,
            actionType: newTask.actionType,
            runAt: new Date(runAt).toISOString(),
          };
        } else if (call.name === 'prepare_gmail_action') {
          const isSend = String(args.mode || 'draft').toLowerCase() === 'send';
          pendingActions.push({
            id: `act_${crypto.randomBytes(5).toString('hex')}`,
            type: isSend ? 'gmail_send' : 'gmail_draft',
            title: isSend ? 'Send Email via Gmail' : 'Save Gmail Draft',
            summary: `${String(args.subject || 'Letter')} ${args.to ? `→ ${String(args.to)}` : ''}`.trim(),
            status: 'pending',
            payload: {
              to: String(args.to || ''),
              subject: String(args.subject || 'Letter'),
              body: String(args.body || ''),
            },
          });
          traces.push({
            name: call.name,
            label: isSend ? 'Gmail send prepared' : 'Gmail draft prepared',
            status: 'pending',
            detail: 'Awaiting your confirmation',
          });
          output = { status: 'awaiting_user_confirmation', mode: isSend ? 'send' : 'draft' };
        } else if (call.name === 'prepare_calendar_event') {
          pendingActions.push({
            id: `act_${crypto.randomBytes(5).toString('hex')}`,
            type: 'calendar_event',
            title: 'Create Calendar Event',
            summary: String(args.eventTitle || 'Agent Event'),
            status: 'pending',
            payload: {
              eventTitle: String(args.eventTitle || 'Agent Event'),
              eventDescription: String(args.eventDescription || ''),
              startIso: String(args.startIso || new Date(Date.now() + 24 * 3600_000).toISOString()),
              endIso: args.endIso ? String(args.endIso) : undefined,
            },
          });
          traces.push({
            name: call.name,
            label: 'Calendar event prepared',
            status: 'pending',
            detail: String(args.eventTitle || 'Event'),
          });
          output = { status: 'awaiting_user_confirmation' };
        } else if (call.name === 'prepare_google_task') {
          pendingActions.push({
            id: `act_${crypto.randomBytes(5).toString('hex')}`,
            type: 'google_task',
            title: 'Add Google Task',
            summary: String(args.taskTitle || 'Agent Task'),
            status: 'pending',
            payload: {
              taskTitle: String(args.taskTitle || 'Agent Task'),
              taskNotes: String(args.taskNotes || ''),
              dueIso: args.dueIso ? String(args.dueIso) : undefined,
            },
          });
          traces.push({
            name: call.name,
            label: 'Google Task prepared',
            status: 'pending',
            detail: String(args.taskTitle || 'Task'),
          });
          output = { status: 'awaiting_user_confirmation' };
        } else if (call.name === 'prepare_drive_document') {
          pendingActions.push({
            id: `act_${crypto.randomBytes(5).toString('hex')}`,
            type: 'drive_file',
            title: 'Save Document to Google Drive',
            summary: String(args.fileName || 'letter.txt'),
            status: 'pending',
            payload: {
              fileName: String(args.fileName || 'SAIFUL-Agent-Letter.txt'),
              fileContent: String(args.fileContent || ''),
            },
          });
          traces.push({
            name: call.name,
            label: 'Drive document prepared',
            status: 'pending',
            detail: String(args.fileName || 'letter.txt'),
          });
          output = { status: 'awaiting_user_confirmation' };
        } else if (call.name === 'read_gmail_inbox') {
          pendingActions.push({
            id: `act_${crypto.randomBytes(5).toString('hex')}`,
            type: 'list_gmail_inbox',
            title: 'Read Recent Gmail Messages',
            summary: `Fetch up to ${Math.min(10, Math.max(1, Number(args.maxResults || 5)))} latest emails`,
            status: 'pending',
            payload: {
              maxResults: Math.min(10, Math.max(1, Number(args.maxResults || 5))),
            },
          });
          traces.push({
            name: call.name,
            label: 'Gmail inbox read requested',
            status: 'pending',
          });
          output = { status: 'awaiting_client_fetch' };
        } else if (call.name === 'list_scheduled_tasks') {
          traces.push({
            name: call.name,
            label: 'Checked schedule',
            status: 'done',
            detail: `${store.tasks.length} task(s) found`,
          });
          output = {
            tasks: store.tasks.slice(0, 15).map((t) => ({
              title: t.title,
              actionType: t.actionType,
              status: t.status,
              runAt: new Date(t.runAt).toISOString(),
            })),
          };
        } else if (call.name === 'prepare_webhook_trigger') {
          const targetName = String(args.webhookName || '');
          const matched = enabledWebhooks.find(
            (w) => w.name.toLowerCase() === targetName.toLowerCase()
          ) || enabledWebhooks[0];
          if (matched) {
            pendingActions.push({
              id: `act_${crypto.randomBytes(5).toString('hex')}`,
              type: 'webhook',
              title: `Trigger ${matched.name}`,
              summary: String(args.message || 'Custom app event').slice(0, 140),
              status: 'pending',
              payload: {
                webhookName: matched.name,
                webhookUrl: matched.url,
                webhookBody: String(args.message || ''),
              },
            });
            traces.push({
              name: call.name,
              label: `Webhook prepared (${matched.name})`,
              status: 'pending',
            });
            output = { status: 'awaiting_user_confirmation', webhookName: matched.name };
          } else {
            traces.push({
              name: call.name,
              label: 'Webhook missing',
              status: 'error',
              detail: 'Link a custom webhook app first',
            });
            output = { error: 'No enabled webhook connector matched.' };
          }
        }

        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(output),
        };
      });

      const turn2 = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          { type: 'user_input', content: [{ type: 'text', text: historyText }] },
          ...(turn1.steps ?? []),
          ...resultSteps,
        ],
        system_instruction: systemInstruction,
        tools: agentTools,
        store: false,
      });

      finalReply = (turn2.output_text || '').trim() || finalReply;
    }

    if (!finalReply) {
      finalReply = 'Done — check the action cards below to confirm or review your scheduled task.';
    }

    const usedTokens = Math.max(80, Math.round((historyText.length + finalReply.length) / 3));
    session.tokensUsedToday = Math.min(session.dailyLimit, session.tokensUsedToday + usedTokens);
    session.lastActiveAt = Date.now();
    saveStudioState();

    res.json({
      reply: finalReply,
      traces,
      pendingActions,
      createdTask,
      tasks: [...store.tasks].sort((a, b) => b.createdAt - a.createdAt),
      logs: [...store.logs].sort((a, b) => b.createdAt - a.createdAt),
      session: serializeSession(session),
    });
  } catch (err) {
    const status = isQuotaOrRateError(err) ? 429 : 500;
    res.status(status).json({ error: formatFriendlyAiError(err) });
  }
});

async function startServer() {
  startAgentSchedulerLoop();
  const server = http.createServer(app);

  const liveWss = new WebSocketServer({ server, path: '/api/live-call' });
  liveWss.on('connection', async (clientWs, req) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies.saiful69x_sid;
    const session = sid ? studioState.sessions[sid] : undefined;

    if (!session || session.plan !== 'vip' || !studioState.config.vipFeatures.aiCalling) {
      clientWs.send(JSON.stringify({ error: 'VIP AI Calling access required.' }));
      clientWs.close();
      return;
    }

    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
      clientWs.send(JSON.stringify({ error: 'Gemini API key is not configured.' }));
      clientWs.close();
      return;
    }

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    try {
      const { aiName, creatorName } = studioState.config;
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          systemInstruction: `You are ${aiName}, created by ${creatorName} Sir, speaking live on a VIP phone voice call. Speak naturally, warmly, and concisely in Bangla, Banglish, or English matching the caller.`,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== clientWs.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err) => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ error: String(err) }));
            }
          },
        },
      });
      clientWs.send(JSON.stringify({ ready: true }));
    } catch (err) {
      clientWs.send(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Live call failed to connect.' })
      );
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // ignore
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SAIFUL 69X server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
