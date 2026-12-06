import { BackendUnreachableError } from './apiUrl';

export interface SsePhotoPayload {
  title?: string;
  prompt?: string;
  style?: string;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3';
  svgMarkup?: string;
  width?: number;
  height?: number;
}

export interface SseCallbacks {
  onStatus?: (payload: { phase?: string; label?: string }) => void;
  onThought?: (payload: { text?: string }) => void;
  onDelta?: (payload: { text?: string }) => void;
  onPhoto?: (payload: SsePhotoPayload) => void;
  onDone?: (payload: Record<string, unknown>) => void;
  onError?: (errorMessage: string) => void;
}

export async function postSseStream(
  url: string,
  body: unknown,
  callbacks: SseCallbacks
): Promise<void> {
  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new BackendUnreachableError(
      err instanceof Error ? err.message : 'Failed to reach backend server.'
    );
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  // Detect 404 or HTML auth-wall redirects (e.g. unshared Cloud Run / proxy HTML page)
  if (resp.status === 404 || (!contentType.includes('text/event-stream') && contentType.includes('text/html'))) {
    throw new BackendUnreachableError(
      `Backend server returned HTTP ${resp.status}.`
    );
  }

  if (!resp.ok || !contentType.includes('text/event-stream')) {
    let errMsg = 'AI request failed. Please try again.';
    try {
      const json = (await resp.json()) as { error?: string };
      if (json?.error) errMsg = json.error;
    } catch {
      if (resp.status >= 500) {
        throw new BackendUnreachableError(`Backend server unavailable (HTTP ${resp.status}).`);
      }
    }
    callbacks.onError?.(errMsg);
    return;
  }

  const reader = resp.body?.getReader();
  if (!reader) {
    callbacks.onError?.('Streaming reader unavailable in this browser.');
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    try {
      const parsed = JSON.parse(rawData) as Record<string, unknown>;
      if (eventName === 'status') {
        callbacks.onStatus?.(parsed as { phase?: string; label?: string });
      } else if (eventName === 'thought') {
        callbacks.onThought?.(parsed as { text?: string });
      } else if (eventName === 'delta') {
        callbacks.onDelta?.(parsed as { text?: string });
      } else if (eventName === 'photo') {
        callbacks.onPhoto?.(parsed as SsePhotoPayload);
      } else if (eventName === 'done') {
        callbacks.onDone?.(parsed);
      } else if (eventName === 'error') {
        callbacks.onError?.(String(parsed.error || 'AI stream error.'));
      }
    } catch {
      // ignore partial or malformed sse json
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let splitIdx = buffer.indexOf('\n\n');
    while (splitIdx !== -1) {
      const block = buffer.slice(0, splitIdx);
      buffer = buffer.slice(splitIdx + 2);
      if (block.trim()) dispatchBlock(block);
      splitIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    dispatchBlock(buffer);
  }
}
