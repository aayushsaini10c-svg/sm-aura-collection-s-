import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const STORE_EMAIL = 'satinder0277@gmail.com';

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
];

export const WORKSPACE_SCOPES = GMAIL_SCOPES;

// Reuse the [DEFAULT] Firebase app so it stays isolated from any named secondary app
const app = getApps().some((a) => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
  login_hint: STORE_EMAIL,
});

// In-memory access token cache (never stored in localStorage / sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initGmailAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleGmailSignIn(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Gmail access permission. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGmailAccessToken(): string | null {
  return cachedAccessToken;
}

export async function gmailLogout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export function clearCachedGmailToken(): void {
  cachedAccessToken = null;
}

/* ---------------- Gmail API Helpers (Client-side Bearer token) ---------------- */

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  bodyText: string;
  unread: boolean;
}

export class GmailAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'GmailAuthError';
    this.status = status;
  }
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPayloadPart[];
  headers?: GmailHeader[];
}

function getHeader(headers: GmailHeader[] | undefined, key: string): string {
  if (!headers) return '';
  const found = headers.find((h) => h.name?.toLowerCase() === key.toLowerCase());
  return found?.value ?? '';
}

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stripHtmlToPlainText(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

function extractPlainBody(payload: GmailPayloadPart | undefined): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  if (payload.parts && payload.parts.length > 0) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data).trim();
      }
    }
    for (const part of payload.parts) {
      const nested = extractPlainBody(part);
      if (nested) return nested;
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtmlToPlainText(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  return '';
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function fetchGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 15,
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (listRes.status === 401 || listRes.status === 403) {
    throw new GmailAuthError('Your Gmail session expired. Please sign in again.', listRes.status);
  }
  if (!listRes.ok) {
    throw new Error('Could not load messages from Gmail right now.');
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };
  const refs = listData.messages ?? [];
  if (refs.length === 0) {
    return [];
  }

  const details = await Promise.all(
    refs.map(async (ref) => {
      const res = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (res.status === 401 || res.status === 403) {
        throw new GmailAuthError('Your Gmail session expired. Please sign in again.', res.status);
      }
      if (!res.ok) return null;

      const msg = (await res.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: GmailPayloadPart;
      };

      const headers = msg.payload?.headers;
      const bodyText = extractPlainBody(msg.payload) || msg.snippet || '';
      return {
        id: msg.id,
        threadId: msg.threadId,
        from: getHeader(headers, 'From') || 'Unknown sender',
        to: getHeader(headers, 'To'),
        subject: getHeader(headers, 'Subject') || '(No subject)',
        date: getHeader(headers, 'Date'),
        snippet: msg.snippet ?? '',
        bodyText,
        unread: Boolean(msg.labelIds?.includes('UNREAD')),
      } satisfies GmailMessageSummary;
    }),
  );

  return details.filter((m): m is GmailMessageSummary => m !== null);
}

export async function sendGmailMessage(
  accessToken: string,
  payload: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
  },
): Promise<{ id: string }> {
  const cleanTo = sanitizeHeaderValue(payload.to);
  const cleanSubject = sanitizeHeaderValue(payload.subject);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    throw new Error('Please enter a valid recipient email address.');
  }
  if (!cleanSubject) {
    throw new Error('Please add an email subject.');
  }
  if (!payload.body.trim()) {
    throw new Error('Please write a message before sending.');
  }

  // Encode non-ASCII subjects safely per RFC 2047
  const encodedSubject = /[^\x20-\x7E]/.test(cleanSubject)
    ? `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(cleanSubject)))}?=`
    : cleanSubject;

  const mimeLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    payload.body,
  ];

  const raw = encodeBase64Url(mimeLines.join('\r\n'));

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      payload.threadId ? { raw, threadId: payload.threadId } : { raw },
    ),
  });

  if (res.status === 401 || res.status === 403) {
    throw new GmailAuthError('Your Gmail session expired. Please sign in again.', res.status);
  }
  if (!res.ok) {
    throw new Error('Failed to send email via Gmail. Please check the recipient address and try again.');
  }

  return (await res.json()) as { id: string };
}
