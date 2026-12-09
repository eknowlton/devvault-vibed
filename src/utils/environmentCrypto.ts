import { type AppEnvironment } from '../types/environment';

export const ENCRYPTED_BUNDLE_FORMAT = 'devvault-encrypted-env' as const;
export const ENCRYPTED_BUNDLE_VERSION = 1 as const;
export const SHARE_TOKEN_PREFIX = 'dvshare:v1:';
export const DEFAULT_PBKDF2_ITERATIONS = 310_000;
export const MIN_PASSPHRASE_LENGTH = 6;

export interface EncryptedEnvBundle {
  format: typeof ENCRYPTED_BUNDLE_FORMAT;
  version: typeof ENCRYPTED_BUNDLE_VERSION;
  id: string;
  createdAt: number;
  expiresAt: number | null;
  senderLabel?: string;
  burnAfterRead?: boolean;
  envCount: number;
  varCount: number;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  cipher: {
    name: 'AES-GCM';
    keyLength: 256;
    iv: string;
    tagLength: 128;
  };
  fingerprint: string;
  ciphertext: string;
}

export interface SharedEnvironmentPayload {
  payloadVersion: 1;
  exportedAt: number;
  senderLabel?: string;
  note?: string;
  environments: {
    name: string;
    color: string;
    description?: string;
    variables: Record<string, string>;
  }[];
}

export interface EncryptEnvironmentOptions {
  senderLabel?: string;
  note?: string;
  expiresInMs?: number | null;
  burnAfterRead?: boolean;
  iterations?: number;
  selectedKeysByEnvId?: Record<string, string[]>;
}

export interface DecryptedEnvResult {
  success: boolean;
  bundleId?: string;
  createdAt?: number;
  expiresAt?: number | null;
  senderLabel?: string;
  note?: string;
  fingerprint?: string;
  environments: {
    name: string;
    color: string;
    description: string;
    variables: Record<string, string>;
  }[];
  error?: string;
}

function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle || typeof c.getRandomValues !== 'function') {
    throw new Error(
      'WebCrypto (crypto.subtle) is unavailable in this runtime. End-to-end encryption requires a secure WebCrypto context.'
    );
  }
  return c;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bytes = base64ToBytes(padded + '='.repeat(padLen));
  return new TextDecoder().decode(bytes);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function createShareId(): string {
  const c = getWebCrypto();
  if (typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildAadBytes(params: {
  id: string;
  createdAt: number;
  expiresAt: number | null;
  salt: string;
  iv: string;
}): Uint8Array {
  const canonical = JSON.stringify({
    format: ENCRYPTED_BUNDLE_FORMAT,
    version: ENCRYPTED_BUNDLE_VERSION,
    id: params.id,
    createdAt: params.createdAt,
    expiresAt: params.expiresAt,
    salt: params.salt,
    iv: params.iv,
  });
  return new TextEncoder().encode(canonical);
}

async function computeFingerprint(
  salt: Uint8Array,
  iv: Uint8Array,
  ciphertext: Uint8Array
): Promise<string> {
  const c = getWebCrypto();
  const combined = new Uint8Array(salt.length + iv.length + ciphertext.length);
  combined.set(salt, 0);
  combined.set(iv, salt.length);
  combined.set(ciphertext, salt.length + iv.length);
  const digest = new Uint8Array(await c.subtle.digest('SHA-256', toArrayBuffer(combined)));
  const hex = Array.from(digest.slice(0, 4), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const c = getWebCrypto();
  const passBytes = new TextEncoder().encode(passphrase);
  const baseKey = await c.subtle.importKey(
    'raw',
    toArrayBuffer(passBytes),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return c.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

/**
 * Generates a high-entropy, human-readable team passphrase using unbiased random sampling.
 */
export function generateTeamPassphrase(groups = 4, groupLength = 4): string {
  const c = getWebCrypto();
  // Unambiguous alphanumeric alphabet (excludes 0/O, 1/I/l)
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const maxValid = Math.floor(256 / alphabet.length) * alphabet.length;
  const parts: string[] = [];

  for (let g = 0; g < groups; g++) {
    let token = '';
    while (token.length < groupLength) {
      const buf = new Uint8Array(groupLength * 2);
      c.getRandomValues(buf);
      for (let i = 0; i < buf.length && token.length < groupLength; i++) {
        if (buf[i] < maxValid) {
          token += alphabet[buf[i] % alphabet.length];
        }
      }
    }
    parts.push(token);
  }

  return `dv-${parts.join('-')}`;
}

export function evaluatePassphraseStrength(passphrase: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
} {
  const trimmed = passphrase || '';
  if (trimmed.length < MIN_PASSPHRASE_LENGTH) {
    return { score: 0, label: `Too short (min ${MIN_PASSPHRASE_LENGTH} chars)` };
  }
  let classes = 0;
  if (/[a-z]/.test(trimmed)) classes++;
  if (/[A-Z]/.test(trimmed)) classes++;
  if (/[0-9]/.test(trimmed)) classes++;
  if (/[^A-Za-z0-9]/.test(trimmed)) classes++;

  if (trimmed.length >= 16 && classes >= 3) {
    return { score: 4, label: 'Strong' };
  }
  if (trimmed.length >= 12 && classes >= 2) {
    return { score: 3, label: 'Good' };
  }
  if (trimmed.length >= 8 && classes >= 2) {
    return { score: 2, label: 'Fair' };
  }
  return { score: 1, label: 'Weak' };
}

/**
 * Encrypts one or more AppEnvironments into an authenticated AES-256-GCM bundle.
 */
export async function encryptEnvironmentsBundle(
  environments: Pick<AppEnvironment, 'id' | 'name' | 'color' | 'description' | 'variables'>[],
  passphrase: string,
  options: EncryptEnvironmentOptions = {}
): Promise<EncryptedEnvBundle> {
  if (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters long.`);
  }
  if (!Array.isArray(environments) || environments.length === 0) {
    throw new Error('At least one environment is required to create an encrypted share.');
  }

  const c = getWebCrypto();
  const iterations = Math.max(10_000, options.iterations ?? DEFAULT_PBKDF2_ITERATIONS);
  const createdAt = Date.now();
  const expiresAt =
    typeof options.expiresInMs === 'number' && options.expiresInMs > 0
      ? createdAt + options.expiresInMs
      : null;

  let totalVarCount = 0;
  const sanitizedEnvs = environments.map((env) => {
    const allowedKeys = options.selectedKeysByEnvId?.[env.id];
    const allowedSet = allowedKeys ? new Set(allowedKeys) : null;
    const filteredVars: Record<string, string> = {};
    for (const [k, v] of Object.entries(env.variables || {})) {
      const key = k.trim();
      if (!key) continue;
      if (allowedSet && !allowedSet.has(k) && !allowedSet.has(key)) continue;
      filteredVars[key] = v === undefined || v === null ? '' : String(v);
      totalVarCount++;
    }
    return {
      name: env.name.trim() || 'Shared Environment',
      color: env.color || '#58a6ff',
      description: env.description?.trim() || '',
      variables: filteredVars,
    };
  });

  if (totalVarCount === 0) {
    throw new Error('Selected environments contain zero variables to share.');
  }

  const payload: SharedEnvironmentPayload = {
    payloadVersion: 1,
    exportedAt: createdAt,
    senderLabel: options.senderLabel?.trim() || undefined,
    note: options.note?.trim() || undefined,
    environments: sanitizedEnvs,
  };

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  c.getRandomValues(salt);
  c.getRandomValues(iv);

  const saltB64 = bytesToBase64(salt);
  const ivB64 = bytesToBase64(iv);
  const id = createShareId();

  const aad = buildAadBytes({
    id,
    createdAt,
    expiresAt,
    salt: saltB64,
    iv: ivB64,
  });

  const aesKey = await deriveAesKey(passphrase, salt, iterations, 'encrypt');
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuf = await c.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    aesKey,
    toArrayBuffer(plaintext)
  );

  const ciphertextBytes = new Uint8Array(encryptedBuf);
  const fingerprint = await computeFingerprint(salt, iv, ciphertextBytes);

  return {
    format: ENCRYPTED_BUNDLE_FORMAT,
    version: ENCRYPTED_BUNDLE_VERSION,
    id,
    createdAt,
    expiresAt,
    senderLabel: options.senderLabel?.trim() || undefined,
    burnAfterRead: options.burnAfterRead ? true : undefined,
    envCount: sanitizedEnvs.length,
    varCount: totalVarCount,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: saltB64,
    },
    cipher: {
      name: 'AES-GCM',
      keyLength: 256,
      iv: ivB64,
      tagLength: 128,
    },
    fingerprint,
    ciphertext: bytesToBase64(ciphertextBytes),
  };
}

/**
 * Encodes an EncryptedEnvBundle into a compact copyable token (`dvshare:v1:...`).
 */
export function encodeShareToken(bundle: EncryptedEnvBundle): string {
  return `${SHARE_TOKEN_PREFIX}${utf8ToBase64Url(JSON.stringify(bundle))}`;
}

/**
 * Checks whether a raw input string looks like an encrypted DevVault share token or JSON bundle.
 */
export function isEncryptedEnvInput(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith(SHARE_TOKEN_PREFIX)) return true;
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      return parsed?.format === ENCRYPTED_BUNDLE_FORMAT;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Parses and validates an EncryptedEnvBundle from a `dvshare:v1:...` token, JSON string, or object.
 */
export function parseEncryptedBundle(
  input: EncryptedEnvBundle | string
): EncryptedEnvBundle {
  let obj: any = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      throw new Error('Encrypted share bundle input is empty.');
    }
    if (trimmed.startsWith(SHARE_TOKEN_PREFIX)) {
      const encoded = trimmed.slice(SHARE_TOKEN_PREFIX.length).trim();
      obj = JSON.parse(base64UrlToUtf8(encoded));
    } else {
      obj = JSON.parse(trimmed);
    }
  }

  if (
    !obj ||
    typeof obj !== 'object' ||
    obj.format !== ENCRYPTED_BUNDLE_FORMAT ||
    obj.version !== ENCRYPTED_BUNDLE_VERSION ||
    typeof obj.id !== 'string' ||
    !obj.kdf?.salt ||
    !obj.cipher?.iv ||
    typeof obj.ciphertext !== 'string'
  ) {
    throw new Error('Invalid or unsupported DevVault encrypted environment bundle.');
  }

  return obj as EncryptedEnvBundle;
}

/**
 * Decrypts an EncryptedEnvBundle (or token/JSON string) using the team passphrase.
 */
export async function decryptEnvironmentBundle(
  bundleOrText: EncryptedEnvBundle | string,
  passphrase: string,
  options: { ignoreExpiry?: boolean } = {}
): Promise<DecryptedEnvResult> {
  try {
    const bundle = parseEncryptedBundle(bundleOrText);

    if (!passphrase) {
      return {
        success: false,
        environments: [],
        error: 'Enter the team passphrase to decrypt this environment share.',
      };
    }

    if (
      !options.ignoreExpiry &&
      typeof bundle.expiresAt === 'number' &&
      Date.now() > bundle.expiresAt
    ) {
      return {
        success: false,
        bundleId: bundle.id,
        createdAt: bundle.createdAt,
        expiresAt: bundle.expiresAt,
        environments: [],
        error: `This share bundle expired on ${new Date(bundle.expiresAt).toLocaleString()}.`,
      };
    }

    const salt = base64ToBytes(bundle.kdf.salt);
    const iv = base64ToBytes(bundle.cipher.iv);
    const ciphertext = base64ToBytes(bundle.ciphertext);
    const iterations = Number(bundle.kdf.iterations) || DEFAULT_PBKDF2_ITERATIONS;

    const computedFp = await computeFingerprint(salt, iv, ciphertext);
    if (bundle.fingerprint && bundle.fingerprint !== computedFp) {
      return {
        success: false,
        environments: [],
        error: 'Bundle integrity check failed: fingerprint mismatch (file may be tampered or corrupted).',
      };
    }

    const aad = buildAadBytes({
      id: bundle.id,
      createdAt: bundle.createdAt,
      expiresAt: bundle.expiresAt ?? null,
      salt: bundle.kdf.salt,
      iv: bundle.cipher.iv,
    });

    const aesKey = await deriveAesKey(passphrase, salt, iterations, 'decrypt');
    const decryptedBuf = await getWebCrypto().subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(aad),
        tagLength: bundle.cipher.tagLength || 128,
      },
      aesKey,
      toArrayBuffer(ciphertext)
    );

    const payloadText = new TextDecoder().decode(new Uint8Array(decryptedBuf));
    const payload = JSON.parse(payloadText) as SharedEnvironmentPayload;

    if (!payload || !Array.isArray(payload.environments) || payload.environments.length === 0) {
      return {
        success: false,
        environments: [],
        error: 'Decrypted bundle contained no valid environment profiles.',
      };
    }

    return {
      success: true,
      bundleId: bundle.id,
      createdAt: bundle.createdAt,
      expiresAt: bundle.expiresAt ?? null,
      senderLabel: payload.senderLabel || bundle.senderLabel,
      note: payload.note,
      fingerprint: computedFp,
      environments: payload.environments.map((env) => ({
        name: String(env.name || 'Shared Environment'),
        color: typeof env.color === 'string' ? env.color : '#58a6ff',
        description: typeof env.description === 'string' ? env.description : '',
        variables:
          env.variables && typeof env.variables === 'object'
            ? Object.fromEntries(
                Object.entries(env.variables).map(([k, v]) => [String(k), String(v ?? '')])
              )
            : {},
      })),
    };
  } catch (err: any) {
    const rawMsg = String(err?.message || '');
    const isAuthFailure =
      err?.name === 'OperationError' ||
      rawMsg.toLowerCase().includes('operationerror') ||
      rawMsg.toLowerCase().includes('unable to authenticate');

    return {
      success: false,
      environments: [],
      error: isAuthFailure
        ? 'Decryption failed: incorrect passphrase or tampered/corrupted share bundle.'
        : rawMsg || 'Unable to decrypt environment bundle.',
    };
  }
}
