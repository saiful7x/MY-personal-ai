import type { StudioMode } from '../types/studio';

const BAKED_API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

const CUSTOM_SERVER_URL_KEY = 'saiful69x_server_url_v1';
const SESSION_HEADER_KEY = 'saiful69x_sid_v1';

let bridgeInstalled = false;

export class BackendUnreachableError extends Error {
  constructor(message = 'Backend server is unreachable.') {
    super(message);
    this.name = 'BackendUnreachableError';
  }
}

export function isBackendUnreachableError(err: unknown): boolean {
  if (err instanceof BackendUnreachableError || err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /failed to fetch|networkerror|load failed|network request failed|err_connection|backend server is unreachable/i.test(
    msg
  );
}

export function isStandaloneNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, port } = window.location;
  return (
    protocol === 'capacitor:' ||
    protocol === 'file:' ||
    (hostname === 'localhost' && port === '')
  );
}

export function getCustomApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(CUSTOM_SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function setCustomApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const clean = url.trim().replace(/\/+$/, '');
  try {
    if (!clean) {
      window.localStorage.removeItem(CUSTOM_SERVER_URL_KEY);
    } else if (/^https?:\/\//i.test(clean)) {
      window.localStorage.setItem(CUSTOM_SERVER_URL_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}

export function getActiveApiBaseUrl(): string {
  return getCustomApiBaseUrl() || BAKED_API_BASE;
}

export function isApkRemoteApiActive(): boolean {
  const base = getActiveApiBaseUrl();
  if (!base || typeof window === 'undefined') return false;
  if (window.location.origin === base) return false;
  return isStandaloneNativeApp() || Boolean(getCustomApiBaseUrl());
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!isApkRemoteApiActive()) return pathOrUrl;
  const base = getActiveApiBaseUrl();
  if (pathOrUrl.startsWith('/api/')) {
    return `${base}${pathOrUrl}`;
  }
  return pathOrUrl;
}

export function getLiveCallWsUrl(): string {
  if (isApkRemoteApiActive()) {
    const base = getActiveApiBaseUrl();
    const wsBase = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    return `${wsBase}/api/live-call`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/live-call`;
}

export function installNativeApiBridge(): void {
  if (
    bridgeInstalled ||
    typeof window === 'undefined' ||
    (!isStandaloneNativeApp() && !isApkRemoteApiActive())
  ) {
    return;
  }
  bridgeInstalled = true;

  const nativeFetch = window.fetch.bind(window);
  const bridgedFetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    if (typeof input === 'string' && input.startsWith('/api/') && isApkRemoteApiActive()) {
      const nextHeaders = new Headers(init?.headers || {});
      if (!nextHeaders.has('X-Requested-With')) {
        nextHeaders.set('X-Requested-With', 'XMLHttpRequest');
      }
      try {
        const cachedSid = window.localStorage.getItem(SESSION_HEADER_KEY);
        if (cachedSid && !nextHeaders.has('X-Studio-Session')) {
          nextHeaders.set('X-Studio-Session', cachedSid);
        }
      } catch {
        // ignore storage errors
      }

      const resp = await nativeFetch(resolveApiUrl(input), {
        ...init,
        credentials: init?.credentials ?? 'include',
        headers: nextHeaders,
      });

      const returnedSid = resp.headers.get('X-Studio-Session');
      if (returnedSid) {
        try {
          window.localStorage.setItem(SESSION_HEADER_KEY, returnedSid);
        } catch {
          // ignore storage errors
        }
      }

      return resp;
    }
    return nativeFetch(input, init);
  };

  try {
    Object.defineProperty(window, 'fetch', {
      value: bridgedFetch,
      writable: true,
      configurable: true,
    });
  } catch {
    // Ignore if environment locks window.fetch as non-configurable
  }
}

export interface FallbackChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export async function callFallbackPublicChat(params: {
  mode: StudioMode;
  messages: FallbackChatMessage[];
  aiName: string;
  creatorName: string;
  customSystemInstruction?: string;
  thinkingMode?: 'fast' | 'deep';
  gameTrack?: 'web' | '2d' | '3d';
}): Promise<{ text: string; totalTokens: number }> {
  const creator = params.creatorName || 'Saiful';
  const aiTitle = params.aiName || 'SAIFUL 69X';

  const modeRules: Record<StudioMode, string> = {
    app_builder:
      'You are in App Builder mode. When asked to build apps, output complete runnable HTML/CSS/JS inside a single ```html code block (or modular files).',
    website_maker:
      'You are in Website Maker mode. Output modern, responsive, production-grade website code inside ```html code blocks.',
    coding_tutor:
      'You are in Coding Tutor mode. Explain programming concepts clearly with clean runnable examples.',
    general_chat:
      'You are in General Chat mode. Answer warmly, naturally, and accurately in the exact language the user uses (Bangla, Banglish, or English).',
    game_developer:
      params.gameTrack === '3d'
        ? 'You are in 3D Game Developer mode. Reply clearly and provide complete 3D game implementation code or scene configuration JSON.'
        : 'You are in Game Developer mode. Build complete playable single-file HTML5/Canvas/Three.js games inside a ```html fenced block.',
    ai_agent:
      'You are in AI Agent mode. Help plan tasks, draft formal emails/letters, organize schedules, and instruct the user clearly on connecting Google Workspace or running inside the live server backend for autonomous execution.',
  };

  const systemLines = [
    `You are ${aiTitle}, a powerful AI coding studio and assistant created by ${creator} Sir.`,
    `If asked who created or made you, always proudly say ${creator} Sir created you.`,
    modeRules[params.mode] || modeRules.general_chat,
    params.thinkingMode === 'deep'
      ? 'Think step-by-step and provide thorough, high-craft engineering details.'
      : 'Keep responses crisp, helpful, and direct.',
    params.customSystemInstruction?.trim() || '',
  ].filter(Boolean);

  const payloadMessages = [
    { role: 'system', content: systemLines.join('\n') },
    ...params.messages.slice(-14).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 8000),
    })),
  ];

  // Bypass our own /api wrapper by calling external HTTPS directly
  const resp = await window.fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai',
      messages: payloadMessages,
    }),
  });

  if (!resp.ok) {
    throw new Error(`Fallback AI returned HTTP ${resp.status}. Please check internet connection.`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { total_tokens?: number };
  };

  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    throw new Error('Fallback AI returned an empty response.');
  }

  return {
    text,
    totalTokens: Number(data?.usage?.total_tokens || Math.max(40, Math.round(text.length / 3))),
  };
}
