import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { auth } from '../firebase';

// Exact least-privilege Google Workspace scopes enabled for this app
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/drive.file',
] as const;

const workspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}
workspaceProvider.setCustomParameters({
  prompt: 'consent',
  include_granted_scopes: 'true',
});

// STRICT IN-MEMORY TOKEN CACHE (never stored in localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let isConnectingWorkspace = false;

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export function subscribeWorkspaceAuth(
  onUpdate: (user: User | null, token: string | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedWorkspaceAccessToken) {
        onUpdate(user, cachedWorkspaceAccessToken);
      } else if (!isConnectingWorkspace) {
        onUpdate(user, null);
      }
    } else {
      cachedWorkspaceAccessToken = null;
      onUpdate(null, null);
    }
  });
}

export async function connectGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  isConnectingWorkspace = true;
  try {
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token. Please allow permissions and try again.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedWorkspaceAccessToken };
  } finally {
    isConnectingWorkspace = false;
  }
}

export async function disconnectGoogleWorkspace(): Promise<void> {
  cachedWorkspaceAccessToken = null;
  await auth.signOut();
}
