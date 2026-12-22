// Direct client-side Google Workspace REST helpers using in-memory Bearer token

export interface GmailSummaryItem {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

function toBase64UrlUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sanitizeHeaderValue(value: string): string {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeMimeSubject(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function buildRawRfc2822Email(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const safeTo = sanitizeHeaderValue(params.to);
  const safeSubject = encodeMimeSubject(params.subject || 'Message from SAIFUL 69X AI Agent');
  const lines = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    (() => {
      const bytes = new TextEncoder().encode(params.body || '');
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary).replace(/(.{76})/g, '$1\r\n');
    })(),
  ];
  return toBase64UrlUtf8(lines.join('\r\n'));
}

async function assertWorkspaceOk(resp: Response, fallbackLabel: string): Promise<void> {
  if (resp.ok) return;
  if (resp.status === 401) {
    const err = new Error('Google session expired. Please reconnect Google Workspace.');
    (err as Error & { status?: number }).status = 401;
    throw err;
  }
  let detail = `${fallbackLabel} failed (HTTP ${resp.status}).`;
  try {
    const data = (await resp.json()) as { error?: { message?: string } };
    if (data?.error?.message) detail = data.error.message;
  } catch {
    // ignore parse errors
  }
  throw new Error(detail);
}

// ---------------- Gmail ----------------
export async function listGmailMessages(
  accessToken: string,
  maxResults = 6
): Promise<GmailSummaryItem[]> {
  const safeMax = Math.max(1, Math.min(15, maxResults));
  const listResp = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${safeMax}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  await assertWorkspaceOk(listResp, 'Gmail inbox read');
  const listData = (await listResp.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };
  const refs = listData.messages || [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map(async (ref) => {
      const r = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          ref.id
        )}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!r.ok) return null;
      const msg = (await r.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const hdr = (name: string) =>
        msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        threadId: msg.threadId,
        from: hdr('From') || 'Unknown sender',
        subject: hdr('Subject') || '(No subject)',
        date: hdr('Date') || '',
        snippet: msg.snippet || '',
      } as GmailSummaryItem;
    })
  );

  return details.filter((item): item is GmailSummaryItem => Boolean(item));
}

export async function createGmailDraft(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const raw = buildRawRfc2822Email(params);
  const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: { raw } }),
  });
  await assertWorkspaceOk(resp, 'Gmail draft creation');
  const data = (await resp.json()) as { id: string };
  return { id: data.id };
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  if (!params.to || !params.to.includes('@')) {
    throw new Error('A valid recipient email address is required.');
  }
  const raw = buildRawRfc2822Email(params);
  const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });
  await assertWorkspaceOk(resp, 'Gmail send');
  const data = (await resp.json()) as { id: string };
  return { id: data.id };
}

// ---------------- Calendar ----------------
export async function listCalendarEvents(
  accessToken: string,
  maxResults = 8
): Promise<CalendarEventItem[]> {
  const timeMin = encodeURIComponent(new Date().toISOString());
  const resp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${timeMin}&maxResults=${Math.max(
      1,
      Math.min(20, maxResults)
    )}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  await assertWorkspaceOk(resp, 'Google Calendar read');
  const data = (await resp.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };
  return (data.items || []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled event)',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink,
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    description?: string;
    startIso: string;
    endIso?: string;
  }
): Promise<CalendarEventItem> {
  const startDate = new Date(params.startIso);
  const safeStart = Number.isNaN(startDate.getTime())
    ? new Date(Date.now() + 24 * 3600_000)
    : startDate;
  const endDate = params.endIso ? new Date(params.endIso) : new Date(safeStart.getTime() + 3600_000);
  const safeEnd =
    Number.isNaN(endDate.getTime()) || endDate <= safeStart
      ? new Date(safeStart.getTime() + 3600_000)
      : endDate;

  const resp = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: params.summary,
      description: params.description || 'Scheduled by SAIFUL 69X AI Agent',
      start: { dateTime: safeStart.toISOString() },
      end: { dateTime: safeEnd.toISOString() },
    }),
  });
  await assertWorkspaceOk(resp, 'Google Calendar event creation');
  const created = (await resp.json()) as {
    id: string;
    summary?: string;
    htmlLink?: string;
    start?: { dateTime?: string };
    end?: { dateTime?: string };
  };
  return {
    id: created.id,
    summary: created.summary || params.summary,
    start: created.start?.dateTime || safeStart.toISOString(),
    end: created.end?.dateTime || safeEnd.toISOString(),
    htmlLink: created.htmlLink,
  };
}

// ---------------- Tasks ----------------
export async function listGoogleTasks(
  accessToken: string,
  maxResults = 10
): Promise<GoogleTaskItem[]> {
  const resp = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=${Math.max(
      1,
      Math.min(25, maxResults)
    )}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  await assertWorkspaceOk(resp, 'Google Tasks read');
  const data = (await resp.json()) as {
    items?: Array<{
      id: string;
      title?: string;
      notes?: string;
      due?: string;
      status?: 'needsAction' | 'completed';
    }>;
  };
  return (data.items || []).map((t) => ({
    id: t.id,
    title: t.title || '(Untitled task)',
    notes: t.notes,
    due: t.due,
    status: t.status === 'completed' ? 'completed' : 'needsAction',
  }));
}

export async function createGoogleTask(
  accessToken: string,
  params: { title: string; notes?: string; dueIso?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, string> = {
    title: params.title,
  };
  if (params.notes) body.notes = params.notes;
  if (params.dueIso) {
    const parsed = new Date(params.dueIso);
    if (!Number.isNaN(parsed.getTime())) {
      body.due = parsed.toISOString();
    }
  }
  const resp = await fetch('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  await assertWorkspaceOk(resp, 'Google Task creation');
  const created = (await resp.json()) as {
    id: string;
    title?: string;
    notes?: string;
    due?: string;
  };
  return {
    id: created.id,
    title: created.title || params.title,
    notes: created.notes,
    due: created.due,
    status: 'needsAction',
  };
}

// ---------------- Drive ----------------
export async function listDriveFiles(
  accessToken: string,
  maxResults = 10
): Promise<DriveFileItem[]> {
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files?pageSize=${Math.max(
      1,
      Math.min(20, maxResults)
    )}&orderBy=modifiedTime%20desc&fields=files(id,name,mimeType,modifiedTime,webViewLink)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  await assertWorkspaceOk(resp, 'Google Drive read');
  const data = (await resp.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

export async function createDriveTextFile(
  accessToken: string,
  params: { fileName: string; content: string }
): Promise<DriveFileItem> {
  const safeName = params.fileName.trim().slice(0, 120) || `SAIFUL-Agent-Letter-${Date.now()}.txt`;
  const boundary = `saiful_agent_${Date.now()}`;
  const metadata = {
    name: safeName.endsWith('.txt') || safeName.endsWith('.md') ? safeName : `${safeName}.txt`,
    mimeType: 'text/plain',
  };

  const bodyParts = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    params.content,
    `--${boundary}--`,
  ];

  const resp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyParts.join('\r\n'),
    }
  );
  await assertWorkspaceOk(resp, 'Google Drive file save');
  return (await resp.json()) as DriveFileItem;
}
