import { Platform } from 'react-native';
import {
  ENCRYPTED_BUNDLE_FORMAT,
  type EncryptedEnvBundle,
  parseEncryptedBundle,
} from './environmentCrypto';
import { normalizeServerUrl } from './vaultImporter';

export interface ShareServerPublishResult {
  success: boolean;
  id?: string;
  shareUrl?: string;
  expiresAt?: number | null;
  burnAfterRead?: boolean;
  error?: string;
}

export interface ShareServerFetchResult {
  success: boolean;
  bundle?: EncryptedEnvBundle;
  error?: string;
}

export interface RemoteShareSummary {
  id: string;
  createdAt: number;
  expiresAt: number | null;
  senderLabel?: string;
  burnAfterRead?: boolean;
  envCount: number;
  varCount: number;
  fingerprint: string;
}

/**
 * Triggers a file download in browser / Electron contexts.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('File download is supported in web and desktop environments. Use Copy instead.');
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens a native file picker in web/Electron and returns the selected file's name and text content.
 */
export function pickEnvironmentTextFile(
  accept = '.env,.txt,.json,.yaml,.yml,.toml,.sh,.bash,.zsh,.ps1,.dvshare'
): Promise<{ filename: string; content: string } | null> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      reject(new Error('File picker is available on web and desktop. Paste file contents directly on mobile.'));
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    input.onchange = async () => {
      settled = true;
      try {
        const file = input.files?.[0];
        if (!file) {
          cleanup();
          resolve(null);
          return;
        }
        const content = await file.text();
        cleanup();
        resolve({ filename: file.name, content });
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    const handleWindowFocus = () => {
      setTimeout(() => {
        if (!settled) {
          cleanup();
          resolve(null);
        }
        window.removeEventListener('focus', handleWindowFocus);
      }, 350);
    };

    window.addEventListener('focus', handleWindowFocus, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

/**
 * Publishes an already end-to-end encrypted environment bundle to a DevVault API server.
 * The server only stores ciphertext and non-secret metadata (zero-knowledge relay).
 */
export async function publishEncryptedShareToServer(
  baseUrl: string,
  bundle: EncryptedEnvBundle,
  options: { token?: string } = {}
): Promise<ShareServerPublishResult> {
  if (bundle.format !== ENCRYPTED_BUNDLE_FORMAT) {
    return { success: false, error: 'Refusing to upload non-encrypted bundle to server.' };
  }

  const cleanUrl = normalizeServerUrl(baseUrl);
  const targetUrl = `${cleanUrl}/api/environments/share`;

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (options.token?.trim()) {
      headers.Authorization = `Bearer ${options.token.trim()}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9000);

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ bundle }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error || `Server responded with HTTP ${res.status}`,
      };
    }

    return {
      success: true,
      id: data.id || bundle.id,
      shareUrl: `${cleanUrl}/api/environments/share/${data.id || bundle.id}`,
      expiresAt: data.expiresAt ?? bundle.expiresAt,
      burnAfterRead: Boolean(data.burnAfterRead ?? bundle.burnAfterRead),
    };
  } catch (err: any) {
    const msg =
      err?.name === 'AbortError'
        ? 'Request timed out connecting to DevVault API server.'
        : err?.message || 'Unable to connect to DevVault API server.';
    return { success: false, error: msg };
  }
}

/**
 * Fetches an encrypted environment share bundle from either a full share URL
 * (`http://host:4141/api/environments/share/<id>`) or a base URL + share ID.
 */
export async function fetchEncryptedShareFromServer(
  urlOrBase: string,
  options: { shareId?: string; token?: string } = {}
): Promise<ShareServerFetchResult> {
  const raw = urlOrBase.trim();
  if (!raw) {
    return { success: false, error: 'Enter a share URL or server URL.' };
  }

  let targetUrl: string;
  if (/\/api\/environments\/share\/[^/]+$/i.test(raw)) {
    targetUrl = raw;
  } else {
    const cleanBase = normalizeServerUrl(raw);
    const id = options.shareId?.trim();
    if (!id) {
      return { success: false, error: 'Provide the Share ID or full Share URL.' };
    }
    targetUrl = `${cleanBase}/api/environments/share/${encodeURIComponent(id)}`;
  }

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token?.trim()) {
      headers.Authorization = `Bearer ${options.token.trim()}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9000);

    const res = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error || `Server returned HTTP ${res.status}`,
      };
    }

    const rawBundle = data?.bundle || data;
    const bundle = parseEncryptedBundle(rawBundle);
    return { success: true, bundle };
  } catch (err: any) {
    const msg =
      err?.name === 'AbortError'
        ? 'Request timed out fetching encrypted share.'
        : err?.message || 'Failed to fetch encrypted share from server.';
    return { success: false, error: msg };
  }
}

/**
 * Lists active encrypted environment share summaries on a DevVault API server.
 */
export async function listEncryptedSharesOnServer(
  baseUrl: string,
  options: { token?: string } = {}
): Promise<{ success: boolean; shares: RemoteShareSummary[]; error?: string }> {
  const cleanUrl = normalizeServerUrl(baseUrl);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token?.trim()) {
      headers.Authorization = `Bearer ${options.token.trim()}`;
    }
    const res = await fetch(`${cleanUrl}/api/environments/share`, { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        shares: [],
        error: data?.error || `HTTP ${res.status}`,
      };
    }
    return {
      success: true,
      shares: Array.isArray(data?.shares) ? data.shares : [],
    };
  } catch (err: any) {
    return {
      success: false,
      shares: [],
      error: err?.message || 'Unable to list shares from server.',
    };
  }
}

/**
 * Revokes/deletes an encrypted share bundle from a DevVault API server.
 */
export async function revokeEncryptedShareOnServer(
  baseUrl: string,
  shareId: string,
  options: { token?: string } = {}
): Promise<{ success: boolean; error?: string }> {
  const cleanUrl = normalizeServerUrl(baseUrl);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.token?.trim()) {
      headers.Authorization = `Bearer ${options.token.trim()}`;
    }
    const res = await fetch(
      `${cleanUrl}/api/environments/share/${encodeURIComponent(shareId)}`,
      {
        method: 'DELETE',
        headers,
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || `HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unable to revoke share.' };
  }
}
