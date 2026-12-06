const RAW_API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

let bridgeInstalled = false;

export function isApkRemoteApiActive(): boolean {
  if (!RAW_API_BASE || typeof window === 'undefined') return false;
  const { protocol, hostname, port, origin } = window.location;
  if (origin === RAW_API_BASE) return false;
  return (
    protocol === 'capacitor:' ||
    protocol === 'file:' ||
    (hostname === 'localhost' && port === '')
  );
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!isApkRemoteApiActive()) return pathOrUrl;
  if (pathOrUrl.startsWith('/api/')) {
    return `${RAW_API_BASE}${pathOrUrl}`;
  }
  return pathOrUrl;
}

export function getLiveCallWsUrl(): string {
  if (isApkRemoteApiActive()) {
    const wsBase = RAW_API_BASE.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    return `${wsBase}/api/live-call`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/live-call`;
}

export function installNativeApiBridge(): void {
  if (bridgeInstalled || typeof window === 'undefined' || !isApkRemoteApiActive()) {
    return;
  }
  bridgeInstalled = true;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      const nextHeaders = new Headers(init?.headers || {});
      if (!nextHeaders.has('X-Requested-With')) {
        nextHeaders.set('X-Requested-With', 'XMLHttpRequest');
      }
      return nativeFetch(resolveApiUrl(input), {
        ...init,
        credentials: init?.credentials ?? 'include',
        headers: nextHeaders,
      });
    }
    return nativeFetch(input, init);
  };
}
