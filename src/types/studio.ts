export type StudioMode =
  | 'app_builder'
  | 'website_maker'
  | 'coding_tutor'
  | 'general_chat'
  | 'game_developer'
  | 'ai_agent';

export type PlanTier = 'normal' | 'vip';
export type KeyType = 'chat_vip' | 'game_vip';
export type GameVipRank = 'none' | 'vip' | 'vip_max' | 'ultra_vip';
export type GameTrack = 'web' | '2d' | '3d';
export type GameAssetRole = 'player' | 'map' | 'enemy' | 'prop' | 'texture';

export type GameMovementStyle =
  | 'walk_run'
  | 'hover_fly'
  | 'vehicle_drive'
  | 'ninja_dash'
  | 'mech_stomp';

export type GameCharacterAction =
  | 'none'
  | 'dance_groove'
  | 'backflip_spin'
  | 'attack_slash'
  | 'fly_patrol'
  | 'sprint_boost';

export type GameWeaponStyle = 'none' | 'laser_blaster' | 'sword_slash' | 'shockwave';
export type GameWeather = 'clear' | 'rain' | 'snow' | 'neon_embers' | 'sandstorm';
export type GameCameraMode = 'chase' | 'first_person' | 'isometric' | 'cinematic';
export type GameLightingPreset = 'daylight' | 'sunset' | 'neon_night' | 'cyber_storm';
export type GameCustomObjectType =
  | 'ramp'
  | 'turret'
  | 'portal'
  | 'wall'
  | 'tree'
  | 'pillar'
  | 'vehicle'
  | 'building'
  | 'ring_gate';

export interface GameCustomObject {
  id: string;
  type: GameCustomObjectType;
  label?: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  color?: string;
}

export const NORMAL_DAILY_LIMIT = 200_000;
export const VIP_DAILY_LIMIT = 10_000_000;
export const DEFAULT_NORMAL_PHOTO_LIMIT = 3;
export const DEFAULT_NORMAL_PHOTO_WINDOW_HOURS = 5;
export const DEFAULT_VIP_PHOTO_LIMIT = 50;
export const DEFAULT_VIP_PHOTO_WINDOW_HOURS = 5;
export const DEVELOPER_TELEGRAM_HANDLE = '@SAlFUL_Owner_2';
export const DEVELOPER_TELEGRAM_URL = 'https://t.me/SAlFUL_Owner_2';

export interface GeneratedFile {
  path: string;
  language: string;
  content: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'video' | 'file';
  size: number;
  dataBase64?: string;
  textContent?: string;
  previewUrl?: string;
}

export interface GeneratedPhoto {
  id: string;
  title: string;
  prompt: string;
  style: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3';
  pngDataUrl: string;
  createdAt: number;
}

export interface StudioMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinkingText?: string;
  isStreaming?: boolean;
  tokens: number;
  createdAt: number;
  generatedFiles?: GeneratedFile[];
  attachments?: ChatAttachment[];
  generatedPhoto?: GeneratedPhoto;
  showContactDeveloper?: boolean;
}

export interface StudioChat {
  id: string;
  title: string;
  mode: StudioMode;
  tokensUsed: number;
  usageDate: string;
  updatedAt: number;
}

export interface UserQuotaProfile {
  uid: string;
  displayName: string;
  plan: PlanTier;
  dailyLimit: number;
  tokensUsedToday: number;
  usageDate: string;
  vipKeyUsed?: string;
}

export interface VipFeatureFlags {
  ttsVoiceReply: boolean;
  aiCalling: boolean;
  aiGames: boolean;
  royalGoldTheme: boolean;
  codeBoosters: boolean;
  promptVault: boolean;
  fullscreenPreview: boolean;
  bundleExport: boolean;
}

export interface StudioGlobalConfig {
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

export interface PhotoQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  windowHours: number;
  nextResetAt: number | null;
}

export interface StudioSessionState {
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
  photoGenTimestamps?: number[];
  photoQuota?: PhotoQuotaStatus;
  lastActiveAt?: number;
}

export interface VipKeyItem {
  code: string;
  keyType: KeyType;
  gameRank?: GameVipRank;
  dailyLimit: number;
  durationHours: number | null;
  status: 'active' | 'redeemed' | 'revoked';
  createdBy?: string;
  redeemedBySession?: string;
  note?: string;
  createdAt: number;
  redeemedAt?: number;
}

export interface SavedPromptTemplate {
  id: string;
  title: string;
  mode: StudioMode;
  prompt: string;
  createdAt: number;
}

export interface UploadedGameAsset {
  id: string;
  originalName: string;
  name: string;
  ext: string;
  role: GameAssetRole;
  aiCategoryLabel?: string;
  aiSummary?: string;
  detecting?: boolean;
  size: number;
  scale: number;
  yOffset: number;
  objectUrl: string;
  previewThumbUrl?: string;
  buffer?: ArrayBuffer;
}

export interface GameDevImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl?: string;
}

export interface GameDevChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: GameDevImageAttachment[];
  thinkingText?: string;
  isStreaming?: boolean;
  tokens?: number;
  createdAt: number;
}

export interface ThreeGameConfig {
  title: string;
  genre: 'adventure' | 'racing' | 'arena' | 'explorer';
  environment: 'valley' | 'canyon' | 'cyber' | 'arctic';
  objective: string;
  playerSpeed: number;
  enemyCount: number;
  collectibleCount: number;
  gravity: number;
  fogDensity: number;
  accentColor: string;
  skyColor: string;
  groundColor: string;
  hudTip: string;
  movementStyle?: GameMovementStyle;
  characterAction?: GameCharacterAction;
  jumpForce?: number;
  enableDash?: boolean;
  weaponStyle?: GameWeaponStyle;
  bossEnabled?: boolean;
  bossName?: string;
  bossHp?: number;
  allyPetEnabled?: boolean;
  platformsEnabled?: boolean;
  platformCount?: number;
  weather?: GameWeather;
  lightingPreset?: GameLightingPreset;
  cameraMode?: GameCameraMode;
  timeScale?: number;
  godMode?: boolean;
  customObjects?: GameCustomObject[];
}

export type AgentActionType =
  | 'gmail_send'
  | 'gmail_draft'
  | 'calendar_event'
  | 'google_task'
  | 'drive_file'
  | 'webhook'
  | 'local_note';

export type AgentTaskStatus =
  | 'scheduled'
  | 'running'
  | 'awaiting_confirmation'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgentTask {
  id: string;
  title: string;
  instruction: string;
  actionType: AgentActionType;
  runAt: number;
  status: AgentTaskStatus;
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

export interface AgentActivityLog {
  id: string;
  action: string;
  detail: string;
  status: 'info' | 'success' | 'pending' | 'error';
  createdAt: number;
}

export interface AgentPermissions {
  gmailRead: boolean;
  gmailCompose: boolean;
  gmailSend: boolean;
  calendarEvents: boolean;
  googleTasks: boolean;
  googleDrive: boolean;
  browserNotifications: boolean;
  microphone: boolean;
  webhooks: boolean;
  requireConfirmation: boolean;
}

export interface AgentWebhookConnector {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  createdAt: number;
}

export interface AgentPendingAction {
  id: string;
  type:
    | 'gmail_send'
    | 'gmail_draft'
    | 'calendar_event'
    | 'google_task'
    | 'drive_file'
    | 'list_gmail_inbox'
    | 'webhook';
  title: string;
  summary: string;
  status: 'pending' | 'executed' | 'cancelled' | 'failed';
  resultMessage?: string;
  payload: {
    to?: string;
    subject?: string;
    body?: string;
    eventTitle?: string;
    eventDescription?: string;
    startIso?: string;
    endIso?: string;
    taskTitle?: string;
    taskNotes?: string;
    dueIso?: string;
    fileName?: string;
    fileContent?: string;
    maxResults?: number;
    webhookName?: string;
    webhookUrl?: string;
    webhookBody?: string;
  };
}

export interface AgentToolTrace {
  name: string;
  label: string;
  status: 'done' | 'pending' | 'error';
  detail?: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  traces?: AgentToolTrace[];
  pendingActions?: AgentPendingAction[];
  createdTask?: AgentTask;
  createdAt: number;
}

