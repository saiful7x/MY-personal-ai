import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  FolderOpen,
  GitBranch,
  Globe,
  Link2,
  Loader2,
  Mail,
  Menu,
  Mic,
  MicOff,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Terminal,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import agentHeroImg from '../assets/images/agent_command_hero_1797968870567.jpg';
import type {
  AgentActionType,
  AgentActivityLog,
  AgentChatMessage,
  AgentPendingAction,
  AgentPermissions,
  AgentTask,
  AgentTaskStatus,
  AgentToolTrace,
  AgentWebhookConnector,
  StudioGlobalConfig,
  StudioSessionState,
} from '../types/studio';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  getWorkspaceAccessToken,
  subscribeWorkspaceAuth,
} from '../utils/workspaceAuth';
import {
  createCalendarEvent,
  createDriveTextFile,
  createGmailDraft,
  createGoogleTask,
  listCalendarEvents,
  listDriveFiles,
  listGmailMessages,
  listGoogleTasks,
  sendGmailMessage,
  type CalendarEventItem,
  type DriveFileItem,
  type GmailSummaryItem,
  type GoogleTaskItem,
} from '../utils/workspaceApi';

type AgentTab = 'command' | 'schedule' | 'apps' | 'permissions' | 'activity';

interface AiAgentStudioProps {
  config: StudioGlobalConfig;
  session: StudioSessionState | null;
  onSessionUpdated: (session: StudioSessionState) => void;
  onOpenGitHub: () => void;
  onBackToChat: () => void;
}

const PERMISSIONS_KEY = 'saiful69x_agent_permissions_v1';
const WEBHOOKS_KEY = 'saiful69x_agent_webhooks_v1';

const DEFAULT_PERMISSIONS: AgentPermissions = {
  gmailRead: true,
  gmailCompose: true,
  gmailSend: true,
  calendarEvents: true,
  googleTasks: true,
  googleDrive: true,
  browserNotifications: false,
  microphone: false,
  webhooks: true,
  requireConfirmation: true,
};

function readStoredPermissions(): AgentPermissions {
  try {
    const raw = window.localStorage.getItem(PERMISSIONS_KEY);
    if (!raw) return DEFAULT_PERMISSIONS;
    const parsed = JSON.parse(raw) as Partial<AgentPermissions>;
    return {
      ...DEFAULT_PERMISSIONS,
      ...parsed,
      requireConfirmation:
        typeof parsed.requireConfirmation === 'boolean' ? parsed.requireConfirmation : true,
    };
  } catch {
    return DEFAULT_PERMISSIONS;
  }
}

function readStoredWebhooks(): AgentWebhookConnector[] {
  try {
    const raw = window.localStorage.getItem(WEBHOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getTomorrowLocalInputValue(): string {
  const d = new Date(Date.now() + 24 * 3600_000);
  d.setHours(9, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatDateTime(ts: number | string | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function actionTypeLabel(type: AgentActionType | AgentPendingAction['type']): string {
  switch (type) {
    case 'gmail_send':
      return 'Gmail Send';
    case 'gmail_draft':
      return 'Gmail Draft';
    case 'list_gmail_inbox':
      return 'Gmail Read';
    case 'calendar_event':
      return 'Calendar';
    case 'google_task':
      return 'Google Task';
    case 'drive_file':
      return 'Google Drive';
    case 'webhook':
      return 'Webhook';
    case 'local_note':
      return 'Saved Draft';
    default:
      return type;
  }
}

function statusLabel(status: AgentTaskStatus): string {
  switch (status) {
    case 'scheduled':
      return 'Scheduled';
    case 'running':
      return 'Running';
    case 'awaiting_confirmation':
      return 'Awaiting Approval';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

function statusTone(status: AgentTaskStatus): string {
  switch (status) {
    case 'awaiting_confirmation':
      return 'text-amber-300';
    case 'completed':
      return 'text-emerald-400';
    case 'failed':
      return 'text-rose-400';
    case 'running':
      return 'text-sky-300';
    case 'cancelled':
      return 'text-slate-500';
    default:
      return 'text-slate-300';
  }
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

const STARTER_ACTIONS = [
  {
    title: 'Schedule Tomorrow’s Letter',
    detail: 'Compose & queue an email letter for tomorrow at 09:00',
    prompt:
      'Agami kal sokal 9 tar jonno amar ekta formal leave application letter likhe schedule kore rakho. Ready hole ami confirm kore pathiye dibo.',
  },
  {
    title: 'Draft a Client Follow-Up',
    detail: 'Prepare a polished Gmail draft ready for your review',
    prompt:
      'Draft a polite professional follow-up email thanking a client for our project discussion and confirming the next milestone review.',
  },
  {
    title: 'Plan Tomorrow on Calendar',
    detail: 'Create a Calendar block and matching Google Task',
    prompt:
      'Tomorrow at 11:00 AM add a Google Calendar event called "Project Review" for 1 hour, and add a Google Task to prepare the final checklist.',
  },
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AiAgentStudio({
  config,
  session,
  onSessionUpdated,
  onOpenGitHub,
  onBackToChat,
}: AiAgentStudioProps) {
  const [activeTab, setActiveTab] = useState<AgentTab>('command');
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Google Workspace Auth (strictly in-memory access token)
  const [wsUser, setWsUser] = useState<User | null>(null);
  const [wsToken, setWsToken] = useState<string | null>(() => getWorkspaceAccessToken());
  const [wsBusy, setWsBusy] = useState(false);

  // Feedback banner (replaces window.alert)
  const [banner, setBanner] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(
    null
  );

  // Permissions & Webhooks
  const [permissions, setPermissions] = useState<AgentPermissions>(() => readStoredPermissions());
  const [webhooks, setWebhooks] = useState<AgentWebhookConnector[]>(() => readStoredWebhooks());
  const [newHookName, setNewHookName] = useState('');
  const [newHookUrl, setNewHookUrl] = useState('');
  const [testingHookId, setTestingHookId] = useState<string | null>(null);

  // GitHub link status
  const [githubStatus, setGithubStatus] = useState<{
    connected: boolean;
    login?: string;
    configured?: boolean;
  }>({ connected: false });

  // Server Agent State
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [logs, setLogs] = useState<AgentActivityLog[]>([]);
  const [loadingState, setLoadingState] = useState(true);
  const prevAwaitingRef = useRef<Set<string>>(new Set());

  // Command chat state
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [inboxSnapshot, setInboxSnapshot] = useState<Record<string, GmailSummaryItem[]>>({});
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Schedule view state
  const [scheduleFilter, setScheduleFilter] = useState<
    'all' | 'scheduled' | 'awaiting_confirmation' | 'completed'
  >('all');
  const [showNewTaskForm, setShowNewTaskForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskActionType, setTaskActionType] = useState<AgentActionType>('gmail_send');
  const [taskRunAt, setTaskRunAt] = useState(() => getTomorrowLocalInputValue());
  const [taskRecipient, setTaskRecipient] = useState('');
  const [taskSubject, setTaskSubject] = useState('');
  const [taskInstruction, setTaskInstruction] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [taskOutputDrafts, setTaskOutputDrafts] = useState<Record<string, string>>({});
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);
  const [pendingDeleteTaskId, setPendingDeleteTaskId] = useState<string | null>(null);

  // Connected Apps live snapshots
  const [gmailList, setGmailList] = useState<GmailSummaryItem[] | null>(null);
  const [calendarList, setCalendarList] = useState<CalendarEventItem[] | null>(null);
  const [googleTasksList, setGoogleTasksList] = useState<GoogleTaskItem[] | null>(null);
  const [driveList, setDriveList] = useState<DriveFileItem[] | null>(null);
  const [readingApp, setReadingApp] = useState<string | null>(null);

  // Notification & mic statuses
  const [notifState, setNotifState] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const showNotice = useCallback((tone: 'info' | 'success' | 'error', text: string) => {
    setBanner({ tone, text });
  }, []);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 5000);
    return () => clearTimeout(t);
  }, [banner]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PERMISSIONS_KEY, JSON.stringify(permissions));
    } catch {
      // ignore storage errors
    }
  }, [permissions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WEBHOOKS_KEY, JSON.stringify(webhooks));
    } catch {
      // ignore storage errors
    }
  }, [webhooks]);

  useEffect(() => {
    const unsub = subscribeWorkspaceAuth((user, token) => {
      setWsUser(user);
      setWsToken(token);
    });
    return unsub;
  }, []);

  const handleWorkspaceError = useCallback(
    (err: unknown, fallback: string) => {
      const status = (err as { status?: number } | null)?.status;
      if (status === 401) {
        clearWorkspaceAccessToken();
        setWsToken(null);
        showNotice('error', 'Google session expired. Click "Sign in with Google" to reconnect.');
        return;
      }
      showNotice('error', err instanceof Error ? err.message : fallback);
    },
    [showNotice]
  );

  const loadAgentState = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingState(true);
      try {
        const resp = await fetch('/api/agent/state', { credentials: 'include' });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          tasks?: AgentTask[];
          logs?: AgentActivityLog[];
        };
        const nextTasks = Array.isArray(data.tasks) ? data.tasks : [];
        const nextLogs = Array.isArray(data.logs) ? data.logs : [];

        // Trigger browser notification if a scheduled task just became awaiting_confirmation
        if (
          permissions.browserNotifications &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          for (const t of nextTasks) {
            if (
              t.status === 'awaiting_confirmation' &&
              !prevAwaitingRef.current.has(t.id) &&
              silent
            ) {
              try {
                new Notification(`${config.aiName} Agent Ready`, {
                  body: `"${t.title}" is drafted and ready for your confirmation.`,
                });
              } catch {
                // ignore notification errors in restricted iframes
              }
            }
          }
        }
        prevAwaitingRef.current = new Set(
          nextTasks.filter((t) => t.status === 'awaiting_confirmation').map((t) => t.id)
        );

        setTasks(nextTasks);
        setLogs(nextLogs);
      } catch {
        // ignore transient polling failures
      } finally {
        if (!silent) setLoadingState(false);
      }
    },
    [config.aiName, permissions.browserNotifications]
  );

  const loadGitHubStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/github/status', { credentials: 'include' });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        connected?: boolean;
        login?: string;
        configured?: boolean;
      };
      setGithubStatus({
        connected: Boolean(data.connected),
        login: data.login,
        configured: data.configured,
      });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadAgentState(false);
    loadGitHubStatus();
    const interval = setInterval(() => {
      loadAgentState(true);
    }, 20_000);
    return () => clearInterval(interval);
  }, [loadAgentState, loadGitHubStatus]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const isWorkspaceConnected = Boolean(wsUser && wsToken);

  const scheduledCount = useMemo(
    () => tasks.filter((t) => t.status === 'scheduled' || t.status === 'running').length,
    [tasks]
  );
  const awaitingCount = useMemo(
    () => tasks.filter((t) => t.status === 'awaiting_confirmation').length,
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    if (scheduleFilter === 'all') return tasks;
    if (scheduleFilter === 'scheduled') {
      return tasks.filter((t) => t.status === 'scheduled' || t.status === 'running');
    }
    return tasks.filter((t) => t.status === scheduleFilter);
  }, [tasks, scheduleFilter]);

  const handleConnectGoogle = async () => {
    setWsBusy(true);
    try {
      const res = await connectGoogleWorkspace();
      setWsUser(res.user);
      setWsToken(res.accessToken);
      showNotice(
        'success',
        `Connected Google Workspace as ${res.user.email || res.user.displayName || 'your account'}.`
      );
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Google Workspace sign-in was cancelled or blocked.'
      );
    } finally {
      setWsBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setWsBusy(true);
    try {
      await disconnectGoogleWorkspace();
      setWsUser(null);
      setWsToken(null);
      setGmailList(null);
      setCalendarList(null);
      setGoogleTasksList(null);
      setDriveList(null);
      showNotice('info', 'Disconnected Google Workspace from this session.');
    } catch {
      showNotice('error', 'Could not disconnect cleanly.');
    } finally {
      setWsBusy(false);
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showNotice('error', 'Browser notifications are not supported on this device.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifState(result);
      if (result === 'granted') {
        setPermissions((prev) => ({ ...prev, browserNotifications: true }));
        showNotice('success', 'Notifications enabled. You will be alerted when scheduled tasks are ready.');
      } else {
        setPermissions((prev) => ({ ...prev, browserNotifications: false }));
        showNotice('info', `Notification permission is ${result}.`);
      }
    } catch {
      showNotice('error', 'Could not request notification permission.');
    }
  };

  const handleRequestMicrophone = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showNotice('error', 'Microphone access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((tr) => tr.stop());
      setPermissions((prev) => ({ ...prev, microphone: true }));
      showNotice('success', 'Microphone permission granted for voice commands.');
    } catch {
      setPermissions((prev) => ({ ...prev, microphone: false }));
      showNotice('error', 'Microphone permission denied.');
    }
  };

  const handleToggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      showNotice('error', 'Voice dictation is not supported in this browser.');
      return;
    }
    if (!permissions.microphone) {
      setPermissions((prev) => ({ ...prev, microphone: true }));
    }
    const rec = new SpeechCtor();
    rec.lang = 'bn-BD';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListening(false);
      showNotice('error', 'Could not hear audio. Check microphone permission and try again.');
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSendCommand = async (overrideText?: string) => {
    const prompt = (overrideText ?? inputText).trim();
    if (!prompt || sending) return;

    const userMsg: AgentChatMessage = {
      id: `usr_${Date.now()}`,
      role: 'user',
      content: prompt,
      createdAt: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInputText('');
    setSending(true);

    try {
      const resp = await fetch('/api/agent/run', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.slice(-12).map((m) => ({ role: m.role, content: m.content })),
          workspaceConnected: isWorkspaceConnected,
          permissions,
          webhooks,
          userTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          localNowIso: new Date().toISOString(),
        }),
      });
      const data = (await resp.json()) as {
        reply?: string;
        traces?: AgentToolTrace[];
        pendingActions?: AgentPendingAction[];
        createdTask?: AgentTask | null;
        tasks?: AgentTask[];
        logs?: AgentActivityLog[];
        session?: StudioSessionState;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Agent could not complete that request.');
      }

      const agentMsg: AgentChatMessage = {
        id: `agt_${Date.now()}`,
        role: 'assistant',
        content: data.reply || 'Ready for your confirmation.',
        traces: data.traces,
        pendingActions: data.pendingActions,
        createdTask: data.createdTask || undefined,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, agentMsg]);
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
      if (Array.isArray(data.logs)) setLogs(data.logs);
      if (data.session) onSessionUpdated(data.session);
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Agent request failed.';
      setMessages((prev) => [
        ...prev,
        {
          id: `agt_err_${Date.now()}`,
          role: 'assistant',
          content: errText,
          createdAt: Date.now(),
        },
      ]);
      showNotice('error', errText);
    } finally {
      setSending(false);
    }
  };

  const updatePendingAction = (
    messageId: string,
    actionId: string,
    updater: (act: AgentPendingAction) => AgentPendingAction
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== messageId
          ? m
          : {
              ...m,
              pendingActions: m.pendingActions?.map((a) => (a.id === actionId ? updater(a) : a)),
            }
      )
    );
  };

  const handleConfirmPendingAction = async (messageId: string, action: AgentPendingAction) => {
    setActionBusyId(action.id);
    try {
      if (action.type === 'webhook') {
        if (!permissions.webhooks) {
          throw new Error('Webhook permission is turned off in Permissions.');
        }
        const resp = await fetch('/api/agent/webhook-trigger', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: action.payload.webhookUrl,
            name: action.payload.webhookName,
            payload: {
              source: `${config.aiName} AI Agent`,
              message: action.payload.webhookBody || action.summary,
              timestamp: new Date().toISOString(),
            },
          }),
        });
        const data = (await resp.json()) as { ok?: boolean; status?: number; error?: string };
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || `Webhook responded HTTP ${data.status || 502}.`);
        }
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Triggered ${action.payload.webhookName} (HTTP ${data.status}).`,
        }));
        loadAgentState(true);
        showNotice('success', `Webhook "${action.payload.webhookName}" triggered.`);
        return;
      }

      if (!wsToken) {
        showNotice('error', 'Connect Google Workspace first to execute this action.');
        setActiveTab('apps');
        return;
      }

      if (action.type === 'gmail_send') {
        if (!permissions.gmailSend) throw new Error('Gmail Send permission is disabled.');
        const res = await sendGmailMessage(wsToken, {
          to: action.payload.to || '',
          subject: action.payload.subject || 'Message',
          body: action.payload.body || '',
        });
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Email sent via Gmail (ID: ${res.id}).`,
        }));
        showNotice('success', `Email sent to ${action.payload.to}.`);
      } else if (action.type === 'gmail_draft') {
        if (!permissions.gmailCompose) throw new Error('Gmail Draft permission is disabled.');
        const res = await createGmailDraft(wsToken, {
          to: action.payload.to || '',
          subject: action.payload.subject || 'Draft Letter',
          body: action.payload.body || '',
        });
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Saved as Gmail Draft (ID: ${res.id}).`,
        }));
        showNotice('success', 'Draft saved to your Gmail account.');
      } else if (action.type === 'calendar_event') {
        if (!permissions.calendarEvents) throw new Error('Calendar permission is disabled.');
        const created = await createCalendarEvent(wsToken, {
          summary: action.payload.eventTitle || 'Agent Event',
          description: action.payload.eventDescription,
          startIso: action.payload.startIso || new Date(Date.now() + 3600_000).toISOString(),
          endIso: action.payload.endIso,
        });
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Calendar event created: ${created.summary}`,
        }));
        showNotice('success', `Added "${created.summary}" to Google Calendar.`);
      } else if (action.type === 'google_task') {
        if (!permissions.googleTasks) throw new Error('Google Tasks permission is disabled.');
        const created = await createGoogleTask(wsToken, {
          title: action.payload.taskTitle || 'Agent Task',
          notes: action.payload.taskNotes,
          dueIso: action.payload.dueIso,
        });
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Added Google Task: ${created.title}`,
        }));
        showNotice('success', `Added "${created.title}" to Google Tasks.`);
      } else if (action.type === 'drive_file') {
        if (!permissions.googleDrive) throw new Error('Google Drive permission is disabled.');
        const created = await createDriveTextFile(wsToken, {
          fileName: action.payload.fileName || 'SAIFUL-Agent-Letter.txt',
          content: action.payload.fileContent || '',
        });
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Saved "${created.name}" to Google Drive.`,
        }));
        showNotice('success', `Saved "${created.name}" to Google Drive.`);
      } else if (action.type === 'list_gmail_inbox') {
        if (!permissions.gmailRead) throw new Error('Gmail Read permission is disabled.');
        const items = await listGmailMessages(wsToken, action.payload.maxResults || 5);
        setInboxSnapshot((prev) => ({ ...prev, [action.id]: items }));
        updatePendingAction(messageId, action.id, (a) => ({
          ...a,
          status: 'executed',
          resultMessage: `Fetched ${items.length} recent email(s).`,
        }));
      }
    } catch (err) {
      updatePendingAction(messageId, action.id, (a) => ({
        ...a,
        status: 'failed',
        resultMessage: err instanceof Error ? err.message : 'Action failed.',
      }));
      handleWorkspaceError(err, 'Could not execute action.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskInstruction.trim()) {
      showNotice('error', 'Please enter a task title and instruction.');
      return;
    }
    setCreatingTask(true);
    try {
      const parsedRunAt = new Date(taskRunAt).getTime();
      const resp = await fetch('/api/agent/tasks', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: taskTitle.trim(),
          actionType: taskActionType,
          runAt: Number.isFinite(parsedRunAt) ? parsedRunAt : Date.now() + 24 * 3600_000,
          recipientEmail: taskRecipient.trim() || undefined,
          subject: taskSubject.trim() || undefined,
          instruction: taskInstruction.trim(),
        }),
      });
      const data = (await resp.json()) as { task?: AgentTask; error?: string };
      if (!resp.ok || !data.task) throw new Error(data.error || 'Could not schedule task.');
      setTasks((prev) => [data.task!, ...prev]);
      setTaskTitle('');
      setTaskRecipient('');
      setTaskSubject('');
      setTaskInstruction('');
      setTaskRunAt(getTomorrowLocalInputValue());
      setShowNewTaskForm(false);
      showNotice('success', `Scheduled "${data.task.title}".`);
      loadAgentState(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to schedule task.');
    } finally {
      setCreatingTask(false);
    }
  };

  const handleRunTaskNow = async (task: AgentTask) => {
    setTaskBusyId(task.id);
    try {
      const resp = await fetch(`/api/agent/tasks/${encodeURIComponent(task.id)}/run-now`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = (await resp.json()) as { task?: AgentTask; error?: string };
      if (!resp.ok || !data.task) throw new Error(data.error || 'Could not run task.');
      setTasks((prev) => prev.map((t) => (t.id === task.id ? data.task! : t)));
      setExpandedTaskId(task.id);
      if (data.task.generatedOutput) {
        setTaskOutputDrafts((prev) => ({ ...prev, [task.id]: data.task!.generatedOutput || '' }));
      }
      showNotice(
        'success',
        data.task.status === 'awaiting_confirmation'
          ? `"${data.task.title}" drafted! Review below and confirm to send/save.`
          : `"${data.task.title}" completed.`
      );
      loadAgentState(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Task execution failed.');
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleConfirmScheduledTask = async (task: AgentTask) => {
    const content = (taskOutputDrafts[task.id] ?? task.generatedOutput ?? '').trim();
    if (!content) {
      showNotice('error', 'No generated content yet. Click "Run Now" first.');
      return;
    }

    setTaskBusyId(task.id);
    try {
      let receipt = 'Saved locally';
      if (task.actionType === 'local_note') {
        receipt = 'Approved & saved in Agent History';
      } else if (task.actionType === 'webhook') {
        const hook = webhooks.find((w) => w.id === task.webhookId && w.enabled) || webhooks[0];
        if (!hook) throw new Error('No enabled webhook connector configured.');
        const r = await fetch('/api/agent/webhook-trigger', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: hook.url,
            name: hook.name,
            payload: { title: task.title, content, timestamp: new Date().toISOString() },
          }),
        });
        if (!r.ok) throw new Error('Webhook failed.');
        receipt = `Triggered webhook: ${hook.name}`;
      } else {
        if (!wsToken) {
          showNotice('error', 'Connect Google Workspace first to send or save this item.');
          setActiveTab('apps');
          return;
        }
        if (task.actionType === 'gmail_send') {
          if (!task.recipientEmail) {
            throw new Error('Recipient email is missing. Use Gmail Draft or schedule with a recipient.');
          }
          const res = await sendGmailMessage(wsToken, {
            to: task.recipientEmail,
            subject: task.subject || task.title,
            body: content,
          });
          receipt = `Sent via Gmail to ${task.recipientEmail} (ID: ${res.id})`;
        } else if (task.actionType === 'gmail_draft') {
          const res = await createGmailDraft(wsToken, {
            to: task.recipientEmail || '',
            subject: task.subject || task.title,
            body: content,
          });
          receipt = `Saved as Gmail Draft (ID: ${res.id})`;
        } else if (task.actionType === 'calendar_event') {
          const res = await createCalendarEvent(wsToken, {
            summary: task.subject || task.title,
            description: content,
            startIso: task.eventStartIso || new Date(task.runAt).toISOString(),
            endIso: task.eventEndIso,
          });
          receipt = `Created Calendar event: ${res.summary}`;
        } else if (task.actionType === 'google_task') {
          const res = await createGoogleTask(wsToken, {
            title: task.title,
            notes: content,
            dueIso: new Date(task.runAt).toISOString(),
          });
          receipt = `Added Google Task: ${res.title}`;
        } else if (task.actionType === 'drive_file') {
          const res = await createDriveTextFile(wsToken, {
            fileName: `${task.title.replace(/[^\w\- ]+/g, '').slice(0, 60) || 'agent-letter'}.txt`,
            content,
          });
          receipt = `Saved "${res.name}" to Google Drive`;
        }
      }

      const patchResp = await fetch(`/api/agent/tasks/${encodeURIComponent(task.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          generatedOutput: content,
          executionReceipt: receipt,
        }),
      });
      const patchData = (await patchResp.json()) as { task?: AgentTask };
      if (patchData.task) {
        setTasks((prev) => prev.map((t) => (t.id === task.id ? patchData.task! : t)));
      }
      showNotice('success', receipt);
      loadAgentState(true);
    } catch (err) {
      handleWorkspaceError(err, 'Failed to confirm task action.');
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      const resp = await fetch(`/api/agent/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!resp.ok) return;
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setPendingDeleteTaskId(null);
      showNotice('info', 'Task removed.');
      loadAgentState(true);
    } catch {
      showNotice('error', 'Could not delete task.');
    }
  };

  const handleClearLogs = async () => {
    try {
      await fetch('/api/agent/logs', { method: 'DELETE', credentials: 'include' });
      setLogs([]);
      showNotice('info', 'Activity log cleared.');
    } catch {
      showNotice('error', 'Failed to clear activity log.');
    }
  };

  const handleReadApp = async (app: 'gmail' | 'calendar' | 'tasks' | 'drive') => {
    if (!wsToken) {
      showNotice('error', 'Sign in with Google first to read live data.');
      return;
    }
    setReadingApp(app);
    try {
      if (app === 'gmail') {
        const items = await listGmailMessages(wsToken, 5);
        setGmailList(items);
      } else if (app === 'calendar') {
        const items = await listCalendarEvents(wsToken, 6);
        setCalendarList(items);
      } else if (app === 'tasks') {
        const items = await listGoogleTasks(wsToken, 8);
        setGoogleTasksList(items);
      } else if (app === 'drive') {
        const items = await listDriveFiles(wsToken, 8);
        setDriveList(items);
      }
    } catch (err) {
      handleWorkspaceError(err, `Could not read ${app}.`);
    } finally {
      setReadingApp(null);
    }
  };

  const handleAddWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newHookName.trim();
    const url = newHookUrl.trim();
    if (!name || !url.startsWith('https://')) {
      showNotice('error', 'Provide a connector name and a valid public HTTPS webhook URL.');
      return;
    }
    const item: AgentWebhookConnector = {
      id: `wh_${Date.now().toString(36)}`,
      name,
      url,
      enabled: true,
      createdAt: Date.now(),
    };
    setWebhooks((prev) => [item, ...prev]);
    setNewHookName('');
    setNewHookUrl('');
    showNotice('success', `Linked webhook connector "${name}".`);
  };

  const handleTestWebhook = async (hook: AgentWebhookConnector) => {
    setTestingHookId(hook.id);
    try {
      const resp = await fetch('/api/agent/webhook-trigger', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: hook.url,
          name: hook.name,
          payload: {
            source: `${config.aiName} AI Agent`,
            event: 'test_ping',
            timestamp: new Date().toISOString(),
          },
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; status?: number; error?: string };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${data.status || 502}`);
      }
      showNotice('success', `"${hook.name}" responded HTTP ${data.status}.`);
      loadAgentState(true);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Webhook test failed.');
    } finally {
      setTestingHookId(null);
    }
  };

  const navItems: Array<{ id: AgentTab; label: string; Icon: typeof Terminal; count?: number }> = [
    { id: 'command', label: 'Command', Icon: Terminal },
    {
      id: 'schedule',
      label: 'Schedule',
      Icon: Clock,
      count: awaitingCount > 0 ? awaitingCount : scheduledCount > 0 ? scheduledCount : undefined,
    },
    { id: 'apps', label: 'Connected Apps', Icon: Link2 },
    { id: 'permissions', label: 'Permissions', Icon: Shield },
    { id: 'activity', label: 'Activity', Icon: Activity },
  ];

  const activeTabLabel = navItems.find((i) => i.id === activeTab)?.label || 'Command';

  const openNewTaskModalView = () => {
    setActiveTab('schedule');
    setShowNewTaskForm(true);
    setDrawerOpen(false);
  };

  return (
    <div className="flex-1 min-h-0 flex bg-[#07090E] text-slate-100">
      {/* Mobile drawer scrim */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/75 lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Rail (248px desktop, slide-over mobile) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[248px] shrink-0 flex flex-col border-r border-slate-800/80 bg-[#0A0E16] transition-transform duration-200 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800/80">
          <button
            type="button"
            onClick={onBackToChat}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Studio
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-4 border-b border-slate-800/80">
          <p className="text-sm font-semibold tracking-tight text-slate-100">AI Agent</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Autonomous tasks &amp; app control
          </p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map(({ id, label, Icon, count }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setDrawerOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                </span>
                {typeof count === 'number' && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      awaitingCount > 0 && id === 'schedule'
                        ? 'text-amber-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer: Task Summary + Account */}
        <div className="p-4 border-t border-slate-800/80 space-y-3 bg-[#080B12]">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>Scheduled {scheduledCount}</span>
            <span>·</span>
            <span className={awaitingCount > 0 ? 'text-amber-300' : 'text-slate-400'}>
              Approval {awaitingCount}
            </span>
          </div>

          {isWorkspaceConnected ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-300 truncate" title={wsUser?.email || ''}>
                {wsUser?.email || wsUser?.displayName || 'Google Connected'}
              </p>
              <button
                type="button"
                onClick={handleDisconnectGoogle}
                disabled={wsBusy}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-slate-300 cursor-pointer whitespace-nowrap"
              >
                Disconnect Google
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnectGoogle}
              disabled={wsBusy}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white hover:bg-slate-100 text-xs font-medium text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              <GoogleMark />
              {wsBusy ? 'Connecting...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 shrink-0 px-4 sm:px-6 border-b border-slate-800/80 bg-[#0A0E16]/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open agent menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 truncate">
              <span className="text-slate-400">AI Agent</span>
              <span className="text-slate-600">/</span>
              <h1 className="font-semibold text-slate-100 truncate">{activeTabLabel}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={openNewTaskModalView}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Task
          </button>
        </header>

        {/* Inline Notice Banner */}
        {banner && (
          <div
            className={`px-4 sm:px-6 py-2 text-xs border-b flex items-center justify-between gap-3 ${
              banner.tone === 'success'
                ? 'bg-emerald-950/50 border-emerald-800/70 text-emerald-200'
                : banner.tone === 'error'
                ? 'bg-rose-950/50 border-rose-800/70 text-rose-200'
                : 'bg-slate-900 border-slate-800 text-slate-200'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss message"
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'command' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto term-scroll px-4 sm:px-6 py-5">
              <div className="max-w-4xl mx-auto space-y-6">
                {messages.length === 0 ? (
                  <div className="space-y-6">
                    {/* Obsidian Hero Banner */}
                    <div className="relative rounded-2xl overflow-hidden border border-slate-800/90 min-h-[210px] sm:min-h-[240px] flex items-end">
                      <img
                        src={agentHeroImg}
                        alt="AI Agent Command Desk"
                        className="absolute inset-0 w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#07090E] via-[#07090E]/75 to-[#07090E]/20" />
                      <div className="relative z-10 p-5 sm:p-7 max-w-2xl space-y-2">
                        <p className="text-xs font-mono text-emerald-400">
                          {isWorkspaceConnected
                            ? `Connected · ${wsUser?.email || 'Google Workspace'}`
                            : 'Google Workspace optional · Connect anytime in Connected Apps'}
                        </p>
                        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                          Your personal autonomous operator
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                          Assign tasks for today or tomorrow, draft and send letters via Gmail,
                          schedule Calendar events, save files to Drive, and trigger linked apps —
                          with explicit confirmation before every external action.
                        </p>
                      </div>
                    </div>

                    {/* Starter Actions */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {STARTER_ACTIONS.map((starter) => (
                        <button
                          key={starter.title}
                          type="button"
                          onClick={() => handleSendCommand(starter.prompt)}
                          className="text-left p-4 rounded-xl border border-slate-800/90 bg-[#0C1018] hover:border-emerald-500/45 hover:bg-[#101622] transition-colors space-y-1.5 cursor-pointer"
                        >
                          <p className="text-xs font-semibold text-slate-100">{starter.title}</p>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            {starter.detail}
                          </p>
                        </button>
                      ))}
                    </div>

                    {/* Quick pending approval jump if scheduler prepared something */}
                    {awaitingCount > 0 && (
                      <div className="p-4 rounded-xl border border-amber-500/35 bg-[#11100C] flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-amber-200">
                            {awaitingCount} scheduled deliverable{awaitingCount > 1 ? 's' : ''} awaiting your confirmation
                          </p>
                          <p className="text-xs text-slate-400">
                            Review the drafted letter or event before sending.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('schedule')}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 whitespace-nowrap cursor-pointer"
                        >
                          Review Schedule
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        } space-y-2.5`}
                      >
                        <div
                          className={`max-w-[92%] sm:max-w-[82%] rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'bg-emerald-600/20 border border-emerald-500/35 text-slate-100'
                              : 'bg-[#0C1018] border border-slate-800/90 text-slate-200'
                          }`}
                        >
                          {msg.content}
                        </div>

                        {/* Tool Traces */}
                        {msg.traces && msg.traces.length > 0 && (
                          <div className="w-full max-w-[92%] sm:max-w-[82%] rounded-xl border border-slate-800/80 bg-[#0A0E16] divide-y divide-slate-800/70">
                            {msg.traces.map((tr, idx) => (
                              <div
                                key={`${tr.name}_${idx}`}
                                className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="font-medium text-slate-200">{tr.label}</span>
                                <span
                                  className={`font-mono text-[11px] truncate ${
                                    tr.status === 'done'
                                      ? 'text-emerald-400'
                                      : tr.status === 'error'
                                      ? 'text-rose-400'
                                      : 'text-amber-300'
                                  }`}
                                >
                                  {tr.detail || tr.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Created Task Card */}
                        {msg.createdTask && (
                          <div className="w-full max-w-[92%] sm:max-w-[82%] p-3.5 rounded-xl border border-emerald-500/30 bg-[#0B1214] flex flex-wrap items-center justify-between gap-3">
                            <div className="space-y-0.5 min-w-0">
                              <p className="text-xs font-semibold text-emerald-300 truncate">
                                Scheduled: {msg.createdTask.title}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-400">
                                {actionTypeLabel(msg.createdTask.actionType)} ·{' '}
                                {formatDateTime(msg.createdTask.runAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setActiveTab('schedule')}
                              className="px-2.5 py-1 rounded-lg border border-emerald-500/40 text-xs font-medium text-emerald-200 hover:bg-emerald-500/15 whitespace-nowrap cursor-pointer"
                            >
                              Open Schedule
                            </button>
                          </div>
                        )}

                        {/* Pending Action Approval Cards */}
                        {msg.pendingActions &&
                          msg.pendingActions.map((act) => {
                            const inboxItems = inboxSnapshot[act.id];
                            const isPending = act.status === 'pending';
                            const busy = actionBusyId === act.id;
                            return (
                              <div
                                key={act.id}
                                className="w-full max-w-[92%] sm:max-w-[82%] rounded-xl border border-amber-500/35 bg-[#0C1018] p-4 space-y-3"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-semibold text-amber-200">
                                      {act.title}
                                    </p>
                                    <p className="text-[11px] text-slate-400">
                                      {actionTypeLabel(act.type)} · Explicit confirmation required
                                    </p>
                                  </div>
                                  <span
                                    className={`text-[11px] font-mono ${
                                      act.status === 'executed'
                                        ? 'text-emerald-400'
                                        : act.status === 'cancelled'
                                        ? 'text-slate-500'
                                        : act.status === 'failed'
                                        ? 'text-rose-400'
                                        : 'text-amber-300'
                                    }`}
                                  >
                                    {act.status}
                                  </span>
                                </div>

                                {(act.type === 'gmail_send' || act.type === 'gmail_draft') && (
                                  <div className="space-y-2">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <input
                                        type="email"
                                        disabled={!isPending}
                                        value={act.payload.to || ''}
                                        onChange={(e) =>
                                          updatePendingAction(msg.id, act.id, (prev) => ({
                                            ...prev,
                                            payload: { ...prev.payload, to: e.target.value },
                                          }))
                                        }
                                        placeholder="Recipient email (e.g. user@example.com)"
                                        className="bg-[#07090E] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                                      />
                                      <input
                                        type="text"
                                        disabled={!isPending}
                                        value={act.payload.subject || ''}
                                        onChange={(e) =>
                                          updatePendingAction(msg.id, act.id, (prev) => ({
                                            ...prev,
                                            payload: { ...prev.payload, subject: e.target.value },
                                          }))
                                        }
                                        placeholder="Email subject"
                                        className="bg-[#07090E] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                                      />
                                    </div>
                                    <textarea
                                      rows={5}
                                      disabled={!isPending}
                                      value={act.payload.body || ''}
                                      onChange={(e) =>
                                        updatePendingAction(msg.id, act.id, (prev) => ({
                                          ...prev,
                                          payload: { ...prev.payload, body: e.target.value },
                                        }))
                                      }
                                      className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 leading-relaxed focus:border-amber-400 focus:outline-none disabled:opacity-60"
                                    />
                                  </div>
                                )}

                                {act.type === 'calendar_event' && (
                                  <div className="space-y-1.5 text-xs text-slate-300">
                                    <p>
                                      <span className="text-slate-500">Event:</span>{' '}
                                      {act.payload.eventTitle}
                                    </p>
                                    <p className="font-mono text-[11px] tabular-nums">
                                      <span className="text-slate-500">Starts:</span>{' '}
                                      {formatDateTime(act.payload.startIso)}
                                    </p>
                                    {act.payload.eventDescription && (
                                      <p className="text-slate-400">{act.payload.eventDescription}</p>
                                    )}
                                  </div>
                                )}

                                {act.type === 'google_task' && (
                                  <div className="space-y-1 text-xs text-slate-300">
                                    <p className="font-medium">{act.payload.taskTitle}</p>
                                    {act.payload.taskNotes && (
                                      <p className="text-slate-400">{act.payload.taskNotes}</p>
                                    )}
                                  </div>
                                )}

                                {act.type === 'drive_file' && (
                                  <div className="space-y-2">
                                    <p className="text-xs font-mono text-slate-300">
                                      {act.payload.fileName}
                                    </p>
                                    <textarea
                                      rows={4}
                                      disabled={!isPending}
                                      value={act.payload.fileContent || ''}
                                      onChange={(e) =>
                                        updatePendingAction(msg.id, act.id, (prev) => ({
                                          ...prev,
                                          payload: {
                                            ...prev.payload,
                                            fileContent: e.target.value,
                                          },
                                        }))
                                      }
                                      className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                                    />
                                  </div>
                                )}

                                {act.type === 'webhook' && (
                                  <div className="text-xs text-slate-300 space-y-1">
                                    <p>
                                      Target: <strong>{act.payload.webhookName}</strong>
                                    </p>
                                    <p className="text-slate-400">{act.payload.webhookBody}</p>
                                  </div>
                                )}

                                {act.resultMessage && (
                                  <p
                                    className={`text-xs ${
                                      act.status === 'failed'
                                        ? 'text-rose-400'
                                        : 'text-emerald-300'
                                    }`}
                                  >
                                    {act.resultMessage}
                                  </p>
                                )}

                                {inboxItems && (
                                  <div className="border-t border-slate-800 pt-2 space-y-1.5">
                                    {inboxItems.length === 0 ? (
                                      <p className="text-xs text-slate-500">Inbox is empty.</p>
                                    ) : (
                                      inboxItems.map((mail) => (
                                        <div
                                          key={mail.id}
                                          className="text-xs border-b border-slate-800/60 pb-1.5 last:border-b-0"
                                        >
                                          <p className="font-medium text-slate-200 truncate">
                                            {mail.subject}
                                          </p>
                                          <p className="text-[11px] text-slate-400 truncate">
                                            {mail.from}
                                          </p>
                                        </div>
                                      ))
                                    )}
                                  </div>
                                )}

                                {isPending && (
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleConfirmPendingAction(msg.id, act)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 whitespace-nowrap cursor-pointer disabled:opacity-60"
                                    >
                                      {busy ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Check className="w-3.5 h-3.5" />
                                      )}
                                      {act.type === 'gmail_send'
                                        ? 'Confirm & Send'
                                        : act.type === 'list_gmail_inbox'
                                        ? 'Allow Read'
                                        : 'Confirm & Execute'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        updatePendingAction(msg.id, act.id, (prev) => ({
                                          ...prev,
                                          status: 'cancelled',
                                          resultMessage: 'Cancelled by user.',
                                        }))
                                      }
                                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    ))}
                    {sending && (
                      <div className="inline-flex items-center gap-2 text-xs text-slate-400 px-3 py-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                        Agent is planning actions...
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Composer */}
            <div className="shrink-0 border-t border-slate-800/80 bg-[#0A0E16] px-4 sm:px-6 py-3">
              <div className="max-w-4xl mx-auto flex items-end gap-2">
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  title={listening ? 'Stop voice input' : 'Speak command'}
                  className={`p-2.5 rounded-xl border transition-colors shrink-0 cursor-pointer ${
                    listening
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                      : 'bg-[#07090E] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <textarea
                  rows={1}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendCommand();
                    }
                  }}
                  placeholder='Instruct the agent (e.g. "Agami kal Amar Jonno akti letter likhe pathanor jonno ready kore rakho")'
                  className="flex-1 min-w-0 max-h-32 resize-none rounded-xl bg-[#07090E] border border-slate-800 focus:border-emerald-500 px-3.5 py-2.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleSendCommand()}
                  disabled={sending || !inputText.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Run</span>
                </button>
              </div>
              {session && (
                <p className="max-w-4xl mx-auto mt-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                  Daily balance: {Math.max(0, session.dailyLimit - session.tokensUsedToday).toLocaleString()} tokens
                </p>
              )}
            </div>
          </div>
        )}

        {/* Schedule View */}
        {activeTab === 'schedule' && (
          <div className="flex-1 overflow-y-auto term-scroll px-4 sm:px-6 py-5">
            <div className="max-w-4xl mx-auto space-y-5">
              {/* Filter bar + toggle form */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'scheduled', label: `Scheduled (${scheduledCount})` },
                      { id: 'awaiting_confirmation', label: `Approval (${awaitingCount})` },
                      { id: 'completed', label: 'Completed' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setScheduleFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                        scheduleFilter === tab.id
                          ? 'bg-slate-800 text-white border border-slate-700'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadAgentState(false)}
                    className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                    title="Refresh schedule"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewTaskForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    {showNewTaskForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    {showNewTaskForm ? 'Close Form' : 'Schedule Task'}
                  </button>
                </div>
              </div>

              {/* Inline Schedule Task Form */}
              {showNewTaskForm && (
                <form
                  onSubmit={handleCreateTask}
                  className="rounded-xl border border-slate-800 bg-[#0C1018] p-4 sm:p-5 space-y-3.5"
                >
                  <p className="text-sm font-semibold text-slate-100">Schedule an autonomous task</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">Task title</label>
                      <input
                        type="text"
                        required
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        placeholder="e.g. Tomorrow Morning Letter"
                        className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">Delivery action</label>
                      <select
                        value={taskActionType}
                        onChange={(e) => setTaskActionType(e.target.value as AgentActionType)}
                        className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="gmail_send">Send via Gmail (confirm first)</option>
                        <option value="gmail_draft">Save as Gmail Draft</option>
                        <option value="drive_file">Save Letter to Google Drive</option>
                        <option value="calendar_event">Create Google Calendar Event</option>
                        <option value="google_task">Create Google Task</option>
                        <option value="webhook">Trigger Linked Webhook</option>
                        <option value="local_note">Keep in Agent History only</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400">Run date &amp; time</label>
                      <input
                        type="datetime-local"
                        required
                        value={taskRunAt}
                        onChange={(e) => setTaskRunAt(e.target.value)}
                        className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    {(taskActionType === 'gmail_send' || taskActionType === 'gmail_draft') && (
                      <div className="space-y-1">
                        <label className="text-xs text-slate-400">Recipient email</label>
                        <input
                          type="email"
                          value={taskRecipient}
                          onChange={(e) => setTaskRecipient(e.target.value)}
                          placeholder="someone@example.com"
                          className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                    )}
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs text-slate-400">Subject / Heading (optional)</label>
                      <input
                        type="text"
                        value={taskSubject}
                        onChange={(e) => setTaskSubject(e.target.value)}
                        placeholder="e.g. Application for Leave"
                        className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs text-slate-400">Instruction for the agent</label>
                      <textarea
                        rows={3}
                        required
                        value={taskInstruction}
                        onChange={(e) => setTaskInstruction(e.target.value)}
                        placeholder="Describe exactly what letter, email, or note the agent should write when the scheduled time arrives..."
                        className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={creatingTask}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {creatingTask && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Save to Schedule
                    </button>
                  </div>
                </form>
              )}

              {/* Task List */}
              {loadingState ? (
                <div className="py-12 text-center text-xs text-slate-400">Loading schedule...</div>
              ) : filteredTasks.length === 0 ? (
                <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-200">No tasks in this view</p>
                  <p className="text-xs text-slate-400">
                    Schedule a letter, email, or reminder for tomorrow — the agent will automatically
                    compose it when due and notify you for confirmation.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] divide-y divide-slate-800/80">
                  {filteredTasks.map((task) => {
                    const expanded =
                      expandedTaskId === task.id || task.status === 'awaiting_confirmation';
                    const busy = taskBusyId === task.id;
                    const draftText = taskOutputDrafts[task.id] ?? task.generatedOutput ?? '';

                    return (
                      <div key={task.id} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedTaskId((prev) => (prev === task.id ? null : task.id))
                              }
                              className="text-sm font-semibold text-slate-100 hover:text-emerald-300 text-left cursor-pointer"
                            >
                              {task.title}
                            </button>
                            <p className="text-[11px] font-mono tabular-nums text-slate-400">
                              <span>{actionTypeLabel(task.actionType)}</span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span>{formatDateTime(task.runAt)}</span>
                              <span className="mx-1.5 text-slate-600">·</span>
                              <span className={statusTone(task.status)}>
                                {statusLabel(task.status)}
                              </span>
                            </p>
                            {task.recipientEmail && (
                              <p className="text-[11px] text-slate-500">To: {task.recipientEmail}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {task.status === 'scheduled' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRunTaskNow(task)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                              >
                                {busy ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Play className="w-3 h-3" />
                                )}
                                Run Now
                              </button>
                            )}
                            {pendingDeleteTaskId === task.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTask(task.id)}
                                  className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteTaskId(null)}
                                  className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                                >
                                  Keep
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteTaskId(task.id)}
                                aria-label={`Delete ${task.title}`}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {expanded && (
                          <div className="pt-2 space-y-2.5 border-t border-slate-800/70">
                            <p className="text-xs text-slate-400">{task.instruction}</p>

                            {draftText && (
                              <textarea
                                rows={6}
                                value={draftText}
                                readOnly={task.status === 'completed'}
                                onChange={(e) =>
                                  setTaskOutputDrafts((prev) => ({
                                    ...prev,
                                    [task.id]: e.target.value,
                                  }))
                                }
                                className="w-full bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 leading-relaxed focus:border-amber-400 focus:outline-none"
                              />
                            )}

                            {task.executionReceipt && (
                              <p className="text-xs text-emerald-400 inline-flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                {task.executionReceipt}
                              </p>
                            )}

                            {task.errorMessage && (
                              <p className="text-xs text-rose-400">{task.errorMessage}</p>
                            )}

                            {task.status === 'awaiting_confirmation' && (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleConfirmScheduledTask(task)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 whitespace-nowrap cursor-pointer disabled:opacity-60"
                                >
                                  {busy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  {task.actionType === 'gmail_send'
                                    ? 'Confirm & Send Email'
                                    : task.actionType === 'drive_file'
                                    ? 'Confirm & Save to Drive'
                                    : 'Confirm & Complete'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRunTaskNow(task)}
                                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                                >
                                  Regenerate
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Connected Apps View */}
        {activeTab === 'apps' && (
          <div className="flex-1 overflow-y-auto term-scroll px-4 sm:px-6 py-5">
            <div className="max-w-4xl mx-auto space-y-6">
              {/* Primary Google Workspace Card */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <h2 className="text-sm font-semibold text-slate-100">Google Workspace</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {isWorkspaceConnected
                      ? `Linked to ${wsUser?.email || 'your Google account'}. Access token stays strictly in memory for this session.`
                      : 'Sign in with Google to let the agent read Gmail, prepare drafts, send confirmed emails, schedule Calendar events, create Tasks, and save letters to Drive.'}
                  </p>
                </div>
                {isWorkspaceConnected ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleConnectGoogle}
                      disabled={wsBusy}
                      className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                    >
                      Reconnect
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectGoogle}
                      disabled={wsBusy}
                      className="px-3 py-2 rounded-lg border border-rose-900/60 bg-rose-950/40 hover:bg-rose-950/70 text-xs font-medium text-rose-300 whitespace-nowrap cursor-pointer"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleConnectGoogle}
                    disabled={wsBusy}
                    className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-white hover:bg-slate-100 text-xs font-semibold text-slate-900 whitespace-nowrap cursor-pointer"
                  >
                    <GoogleMark />
                    {wsBusy ? 'Connecting...' : 'Sign in with Google'}
                  </button>
                )}
              </div>

              {/* Individual Google Service Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Gmail */}
                <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                      <Mail className="w-4 h-4 text-emerald-400" />
                      Gmail
                    </span>
                    <button
                      type="button"
                      disabled={!isWorkspaceConnected || readingApp === 'gmail'}
                      onClick={() => handleReadApp('gmail')}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 disabled:text-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      {readingApp === 'gmail' ? 'Reading...' : 'Read Inbox'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    Read recent messages, create drafts, and send confirmed emails.
                  </p>
                  {gmailList && (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                      {gmailList.length === 0 ? (
                        <p className="text-xs text-slate-500">No messages found.</p>
                      ) : (
                        gmailList.map((m) => (
                          <div key={m.id} className="text-xs truncate">
                            <span className="text-slate-200">{m.subject}</span>
                            <span className="text-slate-500"> · {m.from}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* Calendar */}
                <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                      <Calendar className="w-4 h-4 text-emerald-400" />
                      Google Calendar
                    </span>
                    <button
                      type="button"
                      disabled={!isWorkspaceConnected || readingApp === 'calendar'}
                      onClick={() => handleReadApp('calendar')}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 disabled:text-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      {readingApp === 'calendar' ? 'Reading...' : 'Load Upcoming'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    View upcoming events and schedule reminders with approval.
                  </p>
                  {calendarList && (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                      {calendarList.length === 0 ? (
                        <p className="text-xs text-slate-500">No upcoming events.</p>
                      ) : (
                        calendarList.map((ev) => (
                          <div key={ev.id} className="text-xs truncate font-mono tabular-nums">
                            <span className="text-slate-200 font-sans">{ev.summary}</span>
                            <span className="text-slate-500"> · {formatDateTime(ev.start)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* Tasks */}
                <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                      <CheckSquare className="w-4 h-4 text-emerald-400" />
                      Google Tasks
                    </span>
                    <button
                      type="button"
                      disabled={!isWorkspaceConnected || readingApp === 'tasks'}
                      onClick={() => handleReadApp('tasks')}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 disabled:text-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      {readingApp === 'tasks' ? 'Reading...' : 'Load Tasks'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    Create and inspect personal to-do lists directly in Google Tasks.
                  </p>
                  {googleTasksList && (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                      {googleTasksList.length === 0 ? (
                        <p className="text-xs text-slate-500">No open Google Tasks.</p>
                      ) : (
                        googleTasksList.map((t) => (
                          <div key={t.id} className="text-xs text-slate-200 truncate">
                            {t.title}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* Drive */}
                <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                      <FolderOpen className="w-4 h-4 text-emerald-400" />
                      Google Drive
                    </span>
                    <button
                      type="button"
                      disabled={!isWorkspaceConnected || readingApp === 'drive'}
                      onClick={() => handleReadApp('drive')}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300 disabled:text-slate-600 cursor-pointer whitespace-nowrap"
                    >
                      {readingApp === 'drive' ? 'Reading...' : 'List Files'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    Save generated letters and reports as text documents inside Drive.
                  </p>
                  {driveList && (
                    <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                      {driveList.length === 0 ? (
                        <p className="text-xs text-slate-500">No Drive files created by this app yet.</p>
                      ) : (
                        driveList.map((f) => (
                          <div key={f.id} className="text-xs text-slate-200 truncate">
                            {f.name}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* GitHub Connector */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                    <GitBranch className="w-4 h-4 text-emerald-400" />
                    GitHub
                  </p>
                  <p className="text-xs text-slate-400">
                    {githubStatus.connected
                      ? `Connected as @${githubStatus.login || 'github-user'}`
                      : 'Link GitHub to push code and project bundles directly from the studio.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenGitHub}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  {githubStatus.connected ? 'Manage GitHub' : 'Connect GitHub'}
                </button>
              </div>

              {/* Custom HTTPS Webhook Connectors */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] p-5 space-y-4">
                <div className="space-y-0.5">
                  <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-100">
                    <Webhook className="w-4 h-4 text-emerald-400" />
                    Custom App Webhooks (Zapier / Make / n8n / Discord / Slack)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Link any HTTPS webhook endpoint so the agent can control external apps on your
                    command.
                  </p>
                </div>

                <form onSubmit={handleAddWebhook} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={newHookName}
                    onChange={(e) => setNewHookName(e.target.value)}
                    placeholder="App name (e.g. Zapier)"
                    className="sm:col-span-2 bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  />
                  <input
                    type="url"
                    value={newHookUrl}
                    onChange={(e) => setNewHookUrl(e.target.value)}
                    placeholder="https://hooks.example.com/..."
                    className="sm:col-span-2 bg-[#07090E] border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    Link App
                  </button>
                </form>

                {webhooks.length > 0 && (
                  <div className="divide-y divide-slate-800/80 border-t border-slate-800/80">
                    {webhooks.map((hook) => (
                      <div
                        key={hook.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-200 flex items-center gap-2">
                            <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="truncate">{hook.name}</span>
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 truncate max-w-md">
                            {hook.url}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setWebhooks((prev) =>
                                prev.map((w) =>
                                  w.id === hook.id ? { ...w, enabled: !w.enabled } : w
                                )
                              )
                            }
                            className={`text-xs cursor-pointer ${
                              hook.enabled ? 'text-emerald-400' : 'text-slate-500'
                            }`}
                          >
                            {hook.enabled ? 'Enabled' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            disabled={testingHookId === hook.id}
                            onClick={() => handleTestWebhook(hook)}
                            className="px-2.5 py-1 rounded border border-slate-700 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                          >
                            {testingHookId === hook.id ? 'Testing...' : 'Test'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setWebhooks((prev) => prev.filter((w) => w.id !== hook.id))
                            }
                            aria-label={`Remove ${hook.name}`}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Permissions View */}
        {activeTab === 'permissions' && (
          <div className="flex-1 overflow-y-auto term-scroll px-4 sm:px-6 py-5">
            <div className="max-w-3xl mx-auto space-y-5">
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] divide-y divide-slate-800/80">
                {(
                  [
                    {
                      key: 'requireConfirmation',
                      title: 'Require explicit confirmation before sending or modifying',
                      desc: 'Always show an approval card before sending Gmail, saving Drive files, creating events, or firing webhooks.',
                    },
                    {
                      key: 'gmailRead',
                      title: 'Gmail Read Access',
                      desc: 'Allow the agent to inspect recent inbox messages when asked.',
                    },
                    {
                      key: 'gmailCompose',
                      title: 'Gmail Draft Composition',
                      desc: 'Allow saving generated letters as drafts inside Gmail.',
                    },
                    {
                      key: 'gmailSend',
                      title: 'Gmail Send Permission',
                      desc: 'Allow sending emails through your linked Google account after approval.',
                    },
                    {
                      key: 'calendarEvents',
                      title: 'Google Calendar Control',
                      desc: 'Allow reading upcoming events and creating scheduled blocks.',
                    },
                    {
                      key: 'googleTasks',
                      title: 'Google Tasks Control',
                      desc: 'Allow creating and reading to-do tasks in Google Tasks.',
                    },
                    {
                      key: 'googleDrive',
                      title: 'Google Drive File Save',
                      desc: 'Allow saving letters and documents into your Drive.',
                    },
                    {
                      key: 'webhooks',
                      title: 'Custom HTTPS Webhooks',
                      desc: 'Allow triggering external linked apps (Zapier, Make, n8n, Slack, Discord).',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-4 p-4 cursor-pointer hover:bg-[#101622] transition-colors"
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-medium text-slate-100">{item.title}</p>
                      <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={permissions[item.key]}
                      onChange={(e) =>
                        setPermissions((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-700 bg-slate-900 text-emerald-500 shrink-0"
                    />
                  </label>
                ))}
              </div>

              {/* Device Permissions */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] divide-y divide-slate-800/80">
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-100">
                      <Bell className="w-4 h-4 text-emerald-400" />
                      Browser Notifications
                    </p>
                    <p className="text-xs text-slate-400">
                      Get alerted immediately when a scheduled letter is drafted and ready. Current:{' '}
                      <span className="font-mono text-slate-300">{notifState}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    {notifState === 'granted' ? 'Enabled' : 'Allow Notifications'}
                  </button>
                </div>

                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-100">
                      <Mic className="w-4 h-4 text-emerald-400" />
                      Microphone Access
                    </p>
                    <p className="text-xs text-slate-400">
                      Speak agent instructions directly in Bangla or English.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestMicrophone}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    {permissions.microphone ? 'Granted' : 'Allow Microphone'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Activity View */}
        {activeTab === 'activity' && (
          <div className="flex-1 overflow-y-auto term-scroll px-4 sm:px-6 py-5">
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-mono tabular-nums text-slate-400">
                  {logs.length} recorded event{logs.length === 1 ? '' : 's'}
                </p>
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearLogs}
                    className="px-3 py-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs font-medium text-slate-300 whitespace-nowrap cursor-pointer"
                  >
                    Clear Log
                  </button>
                )}
              </div>

              {logs.length === 0 ? (
                <div className="rounded-xl border border-slate-800/80 bg-[#0C1018] p-8 text-center text-xs text-slate-400">
                  Agent actions, schedules, and webhook receipts will appear here.
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800/90 bg-[#0C1018] divide-y divide-slate-800/80">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-4 py-3 flex flex-wrap items-baseline justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium text-slate-100">{entry.action}</p>
                        <p className="text-slate-400 break-words">{entry.detail}</p>
                      </div>
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          entry.status === 'success'
                            ? 'text-emerald-400'
                            : entry.status === 'error'
                            ? 'text-rose-400'
                            : entry.status === 'pending'
                            ? 'text-amber-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
