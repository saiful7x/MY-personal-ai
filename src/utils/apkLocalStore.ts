import {
  DEFAULT_NORMAL_PHOTO_LIMIT,
  DEFAULT_NORMAL_PHOTO_WINDOW_HOURS,
  DEFAULT_VIP_PHOTO_LIMIT,
  DEFAULT_VIP_PHOTO_WINDOW_HOURS,
  NORMAL_DAILY_LIMIT,
  VIP_DAILY_LIMIT,
  type GameVipRank,
  type KeyType,
  type StudioGlobalConfig,
  type StudioSessionState,
  type VipKeyItem,
} from '../types/studio';

const LOCAL_STORE_KEY = 'saiful69x_apk_local_state_v1';
const LOCAL_PASS_HASH_KEY = 'saiful69x_apk_admin_hash_v1';
const PASS_SALT = 'saiful69x_apk_salt_v1:';
// Precomputed SHA-256 digest for default admin passcode
const DEFAULT_ADMIN_DIGEST =
  '5460bb1083e6d3a6f39b5bba421afc21f792f3e21ef04cb3f598cdeb028bb7b0';

interface ApkPersistedState {
  config: StudioGlobalConfig;
  session: StudioSessionState;
  vipKeys: VipKeyItem[];
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function defaultGlobalConfig(): StudioGlobalConfig {
  return {
    aiName: 'SAIFUL 69X',
    creatorName: 'Saiful',
    customSystemInstruction: '',
    announcementBanner: '',
    maintenanceMode: false,
    maintenanceMessage: 'SAIFUL 69X is undergoing scheduled maintenance.',
    normalDailyLimit: NORMAL_DAILY_LIMIT,
    vipDailyLimit: VIP_DAILY_LIMIT,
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
}

function defaultLocalSession(config: StudioGlobalConfig): StudioSessionState {
  return {
    sessionId: 'apk_device_local',
    plan: 'normal',
    dailyLimit: config.normalDailyLimit,
    tokensUsedToday: 0,
    usageDate: getTodayDateString(),
    vipExpiresAt: null,
    gameVipPlan: false,
    gameVipRank: 'none',
    gameVipExpiresAt: null,
    photoGenTimestamps: [],
    photoQuota: {
      used: 0,
      limit: config.normalPhotoLimit,
      remaining: config.normalPhotoLimit,
      windowHours: config.normalPhotoWindowHours,
      nextResetAt: null,
    },
    lastActiveAt: Date.now(),
  };
}

function readState(): ApkPersistedState {
  const fallbackConfig = defaultGlobalConfig();
  const fallbackState: ApkPersistedState = {
    config: fallbackConfig,
    session: defaultLocalSession(fallbackConfig),
    vipKeys: [],
  };

  if (typeof window === 'undefined') return fallbackState;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORE_KEY);
    if (!raw) return fallbackState;
    const parsed = JSON.parse(raw) as Partial<ApkPersistedState>;
    const config: StudioGlobalConfig = {
      ...fallbackConfig,
      ...(parsed.config || {}),
      enabledModes: {
        ...fallbackConfig.enabledModes,
        ...(parsed.config?.enabledModes || {}),
      },
      vipFeatures: {
        ...fallbackConfig.vipFeatures,
        ...(parsed.config?.vipFeatures || {}),
      },
    };
    const baseSession = defaultLocalSession(config);
    const session: StudioSessionState = {
      ...baseSession,
      ...(parsed.session || {}),
    };
    const today = getTodayDateString();
    if (session.usageDate !== today) {
      session.usageDate = today;
      session.tokensUsedToday = 0;
    }
    const now = Date.now();
    if (session.plan === 'vip' && session.vipExpiresAt && now > session.vipExpiresAt) {
      session.plan = 'normal';
      session.dailyLimit = config.normalDailyLimit;
      session.vipExpiresAt = null;
      delete session.vipKeyUsed;
    }
    if (session.gameVipPlan && session.gameVipExpiresAt && now > session.gameVipExpiresAt) {
      session.gameVipPlan = false;
      session.gameVipRank = 'none';
      session.gameVipExpiresAt = null;
      delete session.gameVipKeyUsed;
    }
    const vipKeys = Array.isArray(parsed.vipKeys) ? parsed.vipKeys : [];
    return { config, session, vipKeys };
  } catch {
    return fallbackState;
  }
}

function writeState(state: ApkPersistedState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

// Pure JS SHA-256 fallback in case subtle crypto is unavailable in legacy WebViews
function sha256AsciiFallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let msg = ascii + '\x80';
  while ((msg.length % 64) - 56) msg += '\x00';
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function hashAdminPasscode(passcode: string): Promise<string> {
  const input = `${PASS_SALT}${passcode}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const data = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fall through to JS SHA-256
    }
  }
  return sha256AsciiFallback(unescape(encodeURIComponent(input)));
}

export function getLocalApkStudioState(): {
  config: StudioGlobalConfig;
  session: StudioSessionState;
} {
  const st = readState();
  return { config: st.config, session: st.session };
}

export async function localAdminLogin(passcode: string): Promise<{ token: string }> {
  const trimmed = passcode.trim();
  const digest = await hashAdminPasscode(trimmed);
  let expected = DEFAULT_ADMIN_DIGEST;
  if (typeof window !== 'undefined') {
    const custom = window.localStorage.getItem(LOCAL_PASS_HASH_KEY);
    if (custom && /^[a-f0-9]{64}$/.test(custom)) {
      expected = custom;
    }
  }
  if (digest !== expected) {
    throw new Error('Invalid passcode.');
  }
  return { token: `apk_local_${Date.now().toString(36)}` };
}

export async function localAdminChangePasscode(newPasscode: string): Promise<void> {
  const clean = newPasscode.trim();
  if (clean.length < 4) {
    throw new Error('Passcode must be at least 4 characters.');
  }
  const digest = await hashAdminPasscode(clean);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LOCAL_PASS_HASH_KEY, digest);
  }
}

export function localAdminGetDashboard() {
  const st = readState();
  return {
    config: st.config,
    vipKeys: st.vipKeys,
    sessions: [st.session],
    stats: {
      totalSessions: 1,
      vipSessions: st.session.plan === 'vip' ? 1 : 0,
      gameVipSessions: st.session.gameVipPlan ? 1 : 0,
      activeKeys: st.vipKeys.filter((k) => k.status === 'active').length,
      totalTokensToday: st.session.tokensUsedToday,
    },
  };
}

export function localAdminSaveConfig(nextConfig: StudioGlobalConfig): StudioGlobalConfig {
  const st = readState();
  st.config = nextConfig;
  if (st.session.plan === 'normal') {
    st.session.dailyLimit = nextConfig.normalDailyLimit;
  }
  writeState(st);
  return st.config;
}

export function localAdminCreateVipKey(params: {
  keyType: KeyType;
  gameRank?: GameVipRank;
  durationHours: number | null;
  customCode?: string;
  note?: string;
  dailyLimit?: number;
}): VipKeyItem {
  const st = readState();
  const rawCustom = (params.customCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  const randomCode = `SX-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
  const code = rawCustom.length >= 6 ? rawCustom.slice(0, 64) : randomCode;

  if (st.vipKeys.some((k) => k.code === code)) {
    throw new Error('That key code already exists.');
  }

  const keyItem: VipKeyItem = {
    code,
    keyType: params.keyType,
    gameRank:
      params.keyType === 'game_vip' ? params.gameRank || 'vip' : undefined,
    dailyLimit: params.dailyLimit || st.config.vipDailyLimit,
    durationHours: params.durationHours,
    status: 'active',
    note: params.note,
    createdAt: Date.now(),
  };

  st.vipKeys.unshift(keyItem);
  writeState(st);
  return keyItem;
}

export function localAdminToggleKeyStatus(
  code: string,
  status: 'active' | 'revoked'
): void {
  const st = readState();
  st.vipKeys = st.vipKeys.map((k) => (k.code === code ? { ...k, status } : k));
  writeState(st);
}

export function localAdminDeleteKey(code: string): void {
  const st = readState();
  st.vipKeys = st.vipKeys.filter((k) => k.code !== code);
  writeState(st);
}

export function localAdminUpdateSession(
  _sid: string,
  payload: {
    plan?: 'normal' | 'vip';
    vipDurationHours?: number | null;
    gameVipPlan?: boolean;
    gameVipRank?: GameVipRank;
    gameVipDurationHours?: number | null;
    resetTokens?: boolean;
    resetPhotos?: boolean;
  }
): StudioSessionState {
  const st = readState();
  const now = Date.now();
  if (payload.plan === 'vip') {
    st.session.plan = 'vip';
    st.session.dailyLimit = st.config.vipDailyLimit;
    st.session.vipExpiresAt = payload.vipDurationHours
      ? now + payload.vipDurationHours * 3600_000
      : null;
  } else if (payload.plan === 'normal') {
    st.session.plan = 'normal';
    st.session.dailyLimit = st.config.normalDailyLimit;
    st.session.vipExpiresAt = null;
    delete st.session.vipKeyUsed;
  }

  if (typeof payload.gameVipPlan === 'boolean') {
    st.session.gameVipPlan = payload.gameVipPlan;
    if (payload.gameVipPlan) {
      st.session.gameVipRank = payload.gameVipRank && payload.gameVipRank !== 'none'
        ? payload.gameVipRank
        : 'vip';
      st.session.gameVipExpiresAt = payload.gameVipDurationHours
        ? now + payload.gameVipDurationHours * 3600_000
        : null;
    } else {
      st.session.gameVipRank = 'none';
      st.session.gameVipExpiresAt = null;
      delete st.session.gameVipKeyUsed;
    }
  }

  if (payload.resetTokens) {
    st.session.tokensUsedToday = 0;
  }
  if (payload.resetPhotos) {
    st.session.photoGenTimestamps = [];
  }

  st.session.lastActiveAt = now;
  writeState(st);
  return st.session;
}

export function localRedeemChatVipKey(keyCode: string): {
  ok: true;
  session: StudioSessionState;
  config: StudioGlobalConfig;
} {
  const st = readState();
  const clean = keyCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const found = st.vipKeys.find((k) => k.code === clean && k.keyType === 'chat_vip');
  if (!found) {
    throw new Error('Invalid Chat VIP key.');
  }
  if (found.status !== 'active') {
    throw new Error(`This VIP key is ${found.status}.`);
  }

  const now = Date.now();
  found.status = 'redeemed';
  found.redeemedAt = now;
  found.redeemedBySession = st.session.sessionId;

  st.session.plan = 'vip';
  st.session.dailyLimit = found.dailyLimit || st.config.vipDailyLimit;
  st.session.vipKeyUsed = found.code;
  st.session.vipExpiresAt = found.durationHours ? now + found.durationHours * 3600_000 : null;
  st.session.lastActiveAt = now;

  writeState(st);
  return { ok: true, session: st.session, config: st.config };
}

export function localRedeemGameVipKey(keyCode: string): {
  ok: true;
  session: StudioSessionState;
} {
  const st = readState();
  const clean = keyCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const found = st.vipKeys.find((k) => k.code === clean && k.keyType === 'game_vip');
  if (!found) {
    throw new Error('Invalid 3D Game VIP key.');
  }
  if (found.status !== 'active') {
    throw new Error(`This 3D Game VIP key is ${found.status}.`);
  }

  const now = Date.now();
  found.status = 'redeemed';
  found.redeemedAt = now;
  found.redeemedBySession = st.session.sessionId;

  st.session.gameVipPlan = true;
  st.session.gameVipRank = found.gameRank && found.gameRank !== 'none' ? found.gameRank : 'vip';
  st.session.gameVipKeyUsed = found.code;
  st.session.gameVipExpiresAt = found.durationHours ? now + found.durationHours * 3600_000 : null;
  st.session.lastActiveAt = now;

  writeState(st);
  return { ok: true, session: st.session };
}

export function localRecordTokenUsage(tokens: number): StudioSessionState {
  const st = readState();
  st.session.tokensUsedToday = Math.min(
    st.session.dailyLimit,
    st.session.tokensUsedToday + Math.max(0, Math.round(tokens))
  );
  st.session.lastActiveAt = Date.now();
  writeState(st);
  return st.session;
}
