import fs from 'node:fs';
import path from 'node:path';

export const APP_PROTOCOL = 'app';
export const APP_HOST = 'devvault';
export const APP_ENTRY_URL = `${APP_PROTOCOL}://${APP_HOST}/`;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

/**
 * Returns the Content-Type header value for a static bundle file path.
 */
export function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function getPathModule(distDir) {
  // Support testing Windows drive/UNC paths cleanly when running on POSIX hosts.
  return /^[A-Za-z]:[/\\]|^\\\\/.test(distDir) ? path.win32 : path;
}

function isReadableFile(targetPath, fsImpl) {
  try {
    return fsImpl.existsSync(targetPath) && fsImpl.statSync(targetPath).isFile();
  } catch {
    return false;
  }
}

/**
 * Safely maps an `app://devvault/...` request URL to a file inside `distDir`.
 * Ensures root-relative `/_expo/...` and `/assets/...` URLs resolve inside `distDir`
 * rather than filesystem drive roots (`file:///C:/...` or `file:///`).
 */
export function resolveDistFile(requestUrl, distDir, fsImpl = fs) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== `${APP_PROTOCOL}:`) {
    return null;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(parsed.pathname || '/');
  } catch {
    return null;
  }

  if (decodedPath.includes('\0')) {
    return null;
  }

  const pathImpl = getPathModule(distDir);
  const relativePath = decodedPath.replace(/^[/\\]+/, '') || 'index.html';
  const distRoot = pathImpl.resolve(distDir);
  const candidate = pathImpl.resolve(distRoot, relativePath);

  if (candidate !== distRoot && !candidate.startsWith(distRoot + pathImpl.sep)) {
    return null;
  }

  if (isReadableFile(candidate, fsImpl)) {
    return candidate;
  }

  // Fallback to index.html only for extensionless navigation routes
  if (!pathImpl.extname(relativePath)) {
    const indexFile = pathImpl.join(distRoot, 'index.html');
    if (isReadableFile(indexFile, fsImpl)) {
      return indexFile;
    }
  }

  return null;
}

/**
 * Creates an Electron `protocol.handle` callback serving exported static assets from `distDir`.
 */
export function createAppProtocolHandler(distDir, fsImpl = fs) {
  return async (request) => {
    const filePath = resolveDistFile(request.url, distDir, fsImpl);
    if (!filePath) {
      return new Response('Not Found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    try {
      const body = request.method === 'HEAD' ? null : await fsImpl.promises.readFile(filePath);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': getMimeType(filePath),
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      console.error(`[Electron] Error serving bundle asset ${filePath}:`, err);
      return new Response('Internal Server Error', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  };
}
