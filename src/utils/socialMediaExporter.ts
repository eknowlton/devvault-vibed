/**
 * Social Media & Image/Video Exporter
 * Converts DevVault terminal cards and IDE code snippet cards into downloadable
 * PNG, JPEG, WEBP images and WEBM videos (including animated terminal emulation).
 */

import {
  buildPromptString,
  extractCommentLines,
  getTerminalPromptSpacing,
  type TerminalCardOptions,
  wrapTerminalCommand,
} from './terminalCardFormatter';

export type MediaExportFormat = 'png' | 'jpeg' | 'webp' | 'webm';

export interface MediaExportSpec {
  format: MediaExportFormat;
  label: string;
  extension: string;
  mimeType: string;
  quality?: number;
}

export const MEDIA_EXPORT_SPECS: Record<MediaExportFormat, MediaExportSpec> = {
  png: {
    format: 'png',
    label: 'PNG',
    extension: 'png',
    mimeType: 'image/png',
  },
  jpeg: {
    format: 'jpeg',
    label: 'JPEG',
    extension: 'jpg',
    mimeType: 'image/jpeg',
    quality: 0.94,
  },
  webp: {
    format: 'webp',
    label: 'WEBP',
    extension: 'webp',
    mimeType: 'image/webp',
    quality: 0.94,
  },
  webm: {
    format: 'webm',
    label: 'WEBM',
    extension: 'webm',
    mimeType: 'video/webm',
  },
};

export const MEDIA_EXPORT_FORMATS: readonly MediaExportSpec[] = [
  MEDIA_EXPORT_SPECS.png,
  MEDIA_EXPORT_SPECS.jpeg,
  MEDIA_EXPORT_SPECS.webp,
  MEDIA_EXPORT_SPECS.webm,
];

const TERMINAL_THEME_PALETTES = {
  cyberpunk: { bg: '#0d1117', border: '#58a6ff', prompt: '#56d4dd' },
  tokyo: { bg: '#1a1b26', border: '#7aa2f7', prompt: '#7dcfff' },
  dracula: { bg: '#282a36', border: '#bd93f9', prompt: '#50fa7b' },
  matrix: { bg: '#0d1117', border: '#3fb950', prompt: '#3fb950' },
  minimal: { bg: '#161b22', border: '#30363d', prompt: '#8b949e' },
} as const;

/**
 * Returns metadata (extension, MIME type, label) for a supported export format.
 */
export function getMediaExportSpec(format: MediaExportFormat): MediaExportSpec {
  return MEDIA_EXPORT_SPECS[format];
}

/**
 * Sanitizes a base filename and attaches the canonical extension for `format`.
 */
export function buildMediaExportFilename(baseName: string, format: MediaExportFormat): string {
  const cleaned =
    (baseName || 'devvault-card')
      .trim()
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'devvault-card';
  return `${cleaned}.${MEDIA_EXPORT_SPECS[format].extension}`;
}

/**
 * Parses intrinsic width and height attributes from an SVG markup string.
 */
export function parseSvgDimensions(svg: string): { width: number; height: number } {
  const widthMatch = svg.match(/\bwidth="(\d+(?:\.\d+)?)"/i);
  const heightMatch = svg.match(/\bheight="(\d+(?:\.\d+)?)"/i);
  const width = widthMatch ? Math.max(1, Math.round(Number(widthMatch[1]))) : 720;
  const height = heightMatch ? Math.max(1, Math.round(Number(heightMatch[1]))) : 360;
  return { width, height };
}

/**
 * Encodes an SVG string as a UTF-8 Base64 data URI without tainting HTML5 canvas export.
 */
export function encodeSvgDataUrl(svg: string): string {
  if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(svg);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `data:image/svg+xml;base64,${btoa(binary)}`;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Triggers a browser/Electron download for a Blob under the given filename.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Browser document environment is required to download files.');
  }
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
 * Returns the first supported WEBM video MIME type for MediaRecorder.
 */
export function getSupportedWebmMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) || null;
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode card graphic into image buffer.'));
    img.src = encodeSvgDataUrl(svg);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, spec: MediaExportSpec): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Unable to encode ${spec.label} image.`));
          return;
        }
        resolve(blob);
      },
      spec.mimeType,
      spec.quality
    );
  });
}

/**
 * Rasterizes an SVG social card onto a high-DPI canvas and returns a PNG, JPEG, or WEBP Blob.
 */
export async function svgToRasterBlob(
  svg: string,
  format: 'png' | 'jpeg' | 'webp',
  options?: { scale?: number; backgroundColor?: string }
): Promise<Blob> {
  const { width, height } = parseSvgDimensions(svg);
  const scale = options?.scale ?? 2;
  const backgroundColor = options?.backgroundColor ?? '#090d12';

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas rendering context is unavailable.');
  }

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const img = await loadSvgImage(svg);
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  return canvasToBlob(canvas, MEDIA_EXPORT_SPECS[format]);
}

/**
 * Exports an SVG card directly as PNG, JPEG, or WEBP download.
 */
export async function exportSvgAsRasterDownload(
  svg: string,
  baseName: string,
  format: 'png' | 'jpeg' | 'webp',
  backgroundColor = '#090d12'
): Promise<string> {
  const blob = await svgToRasterBlob(svg, format, { scale: 2, backgroundColor });
  const filename = buildMediaExportFilename(baseName, format);
  triggerBlobDownload(blob, filename);
  return filename;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function recordCanvasFrames(
  canvas: HTMLCanvasElement,
  durationMs: number,
  drawFrame: (elapsedMs: number) => void,
  fps = 30
): Promise<Blob> {
  const mimeType = getSupportedWebmMimeType();
  if (!mimeType || typeof canvas.captureStream !== 'function') {
    return Promise.reject(new Error('WEBM video recording is not supported in this browser runtime.'));
  }

  return new Promise((resolve, reject) => {
    const stream = canvas.captureStream(fps);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 4_000_000,
    });

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      reject(new Error('Failed while encoding WEBM video stream.'));
    };

    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      resolve(new Blob(chunks, { type: mimeType }));
    };

    drawFrame(0);
    recorder.start(100);

    const startedAt = performance.now();
    const interval = setInterval(() => {
      const elapsed = performance.now() - startedAt;
      drawFrame(Math.min(elapsed, durationMs));
      if (elapsed >= durationMs) {
        clearInterval(interval);
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }
    }, Math.round(1000 / fps));
  });
}

function getOutputLineColor(line: string): string {
  const lower = line.toLowerCase();
  if (line.includes('✔') || lower.includes('success')) return '#3fb950';
  if (line.includes('⚠') || lower.includes('warn')) return '#d29922';
  if (line.includes('✘') || lower.includes('error')) return '#f85149';
  return '#9da7b3';
}

/**
 * Renders an animated WEBM video of the terminal emulation typing, execution spinner, and output.
 */
export async function renderTerminalEmulationWebm(
  options: TerminalCardOptions & { speed?: '1x' | '2x' | 'instant' }
): Promise<Blob> {
  const width = 960;
  const maxLineChars = Math.floor((width - 80) / 9);
  const prompt = (options.prompt || buildPromptString(options)).trimEnd();
  const promptSpacing = getTerminalPromptSpacing(prompt, maxLineChars);
  const command = options.command.trim();
  const cmdLines = wrapTerminalCommand(
    command.split('\n'),
    maxLineChars - promptSpacing.length,
    maxLineChars
  );
  const outLines = (options.output || '✔ Command completed successfully.').trim().split('\n');
  const commentLines = extractCommentLines(options.comment);
  const durationLabel = options.duration || '120ms';
  const exitCode = options.exitCode ?? 0;
  const palette = TERMINAL_THEME_PALETTES[options.theme || 'cyberpunk'];
  const windowTitle =
    options.title ||
    (options.username && options.hostname
      ? `${options.username}@${options.hostname}: ${options.cwd || '~'} (zsh)`
      : 'DevVault Terminal Emulation');

  const speed = options.speed || '1x';
  const lineHeight = 24;
  const totalLines = commentLines.length + cmdLines.length + outLines.length + 4;
  const height = Math.max(360, 128 + totalLines * lineHeight);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas rendering context is unavailable.');
  }

  const introMs = speed === 'instant' ? 100 : 250;
  const typingMs =
    speed === 'instant'
      ? 0
      : Math.min(2000, Math.max(600, command.length * (speed === '2x' ? 14 : 26)));
  const execMs = speed === 'instant' ? 0 : speed === '2x' ? 220 : 420;
  const holdMs = 1200;
  const totalDurationMs = introMs + typingMs + execMs + holdMs;

  const drawFrame = (elapsedMs: number) => {
    // Background & card container
    ctx.fillStyle = '#090d12';
    ctx.fillRect(0, 0, width, height);

    drawRoundedRectPath(ctx, 20, 20, width - 40, height - 40, 14);
    ctx.fillStyle = palette.bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.border;
    ctx.stroke();

    // Title bar background
    ctx.save();
    drawRoundedRectPath(ctx, 20, 20, width - 40, 44, 14);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(20, 20, width - 40, 44);
    ctx.restore();

    // Traffic lights
    const dots = ['#ff5f56', '#ffbd2e', '#27c93f'];
    dots.forEach((dotColor, i) => {
      ctx.beginPath();
      ctx.arc(46 + i * 20, 42, 6, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
    });

    // Window title
    ctx.font = '600 13px monospace';
    ctx.fillStyle = '#6e7681';
    ctx.textAlign = 'center';
    ctx.fillText(windowTitle, width / 2, 47);

    // Status pills (exit + duration)
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = exitCode === 0 ? '#3fb950' : '#f85149';
    ctx.fillText(exitCode === 0 ? '● exit 0' : `✘ exit ${exitCode}`, width - 115, 47);
    ctx.fillStyle = '#58a6ff';
    ctx.fillText(`⚡ ${durationLabel}`, width - 38, 47);

    ctx.textAlign = 'left';
    let y = 94;

    // Shell comment lines
    if (commentLines.length > 0) {
      ctx.font = 'italic 14px monospace';
      ctx.fillStyle = '#8b949e';
      commentLines.forEach((cLine) => {
        ctx.fillText(cLine, 40, y);
        y += lineHeight;
      });
    }

    // Typing progress
    let visibleChars = command.length;
    if (typingMs > 0 && elapsedMs < introMs + typingMs) {
      const progress = Math.max(0, (elapsedMs - introMs) / typingMs);
      visibleChars = Math.floor(command.length * progress);
    }
    const typedSoFar = command.slice(0, visibleChars);
    const typedLines = wrapTerminalCommand(
      typedSoFar.split('\n'),
      maxLineChars - promptSpacing.length,
      maxLineChars
    );
    const cursorOn = Math.floor(elapsedMs / 400) % 2 === 0;
    const isTyping = elapsedMs < introMs + typingMs;
    const isRunning = elapsedMs >= introMs + typingMs && elapsedMs < introMs + typingMs + execMs;
    const isFinished = elapsedMs >= introMs + typingMs + execMs;

    // Command lines
    typedLines.forEach((line, idx) => {
      if (idx === 0) {
        ctx.font = 'bold 15px monospace';
        ctx.fillStyle = palette.prompt;
        ctx.fillText(promptSpacing, 40, y);
        const promptWidth = ctx.measureText(promptSpacing).width;
        ctx.fillStyle = '#f0f6fc';
        ctx.fillText(line, 40 + promptWidth, y);
        if (isTyping && idx === typedLines.length - 1 && cursorOn) {
          const lineWidth = ctx.measureText(line).width;
          ctx.fillStyle = '#58a6ff';
          ctx.fillRect(40 + promptWidth + lineWidth + 2, y - 13, 9, 17);
        }
      } else {
        ctx.font = '600 15px monospace';
        ctx.fillStyle = '#c9d1d9';
        ctx.fillText(line, 40, y);
        if (isTyping && idx === typedLines.length - 1 && cursorOn) {
          const lineWidth = ctx.measureText(line).width;
          ctx.fillStyle = '#58a6ff';
          ctx.fillRect(40 + lineWidth + 2, y - 13, 9, 17);
        }
      }
      y += lineHeight;
    });

    y += 10;

    if (isRunning) {
      const spinnerFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
      const frame = spinnerFrames[Math.floor(elapsedMs / 60) % spinnerFrames.length];
      ctx.font = '600 14px monospace';
      ctx.fillStyle = '#58a6ff';
      ctx.fillText(`${frame} Running command...`, 40, y);
    } else if (isFinished) {
      ctx.font = '14px monospace';
      outLines.forEach((line) => {
        ctx.fillStyle = getOutputLineColor(line);
        ctx.fillText(line, 40, y);
        y += lineHeight;
      });

      y += 10;
      ctx.font = 'bold 15px monospace';
      ctx.fillStyle = palette.prompt;
      ctx.fillText(promptSpacing, 40, y);
      if (cursorOn) {
        const promptWidth = ctx.measureText(promptSpacing).width;
        ctx.fillStyle = '#58a6ff';
        ctx.fillRect(40 + promptWidth + 2, y - 13, 9, 17);
      }
    }

    // Watermark footer
    ctx.textAlign = 'right';
    ctx.font = '11px monospace';
    ctx.fillStyle = '#484f58';
    ctx.fillText('DevVault Terminal Emulator', width - 36, height - 32);
    ctx.textAlign = 'left';
  };

  return recordCanvasFrames(canvas, totalDurationMs, drawFrame, 30);
}

/**
 * Generates an animated WEBM terminal emulation video and triggers browser download.
 */
export async function exportTerminalWebmDownload(
  options: TerminalCardOptions & { speed?: '1x' | '2x' | 'instant' },
  baseName: string
): Promise<string> {
  const blob = await renderTerminalEmulationWebm(options);
  const filename = buildMediaExportFilename(baseName, 'webm');
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Renders any SVG social card into a smooth fade-in WEBM video clip and triggers download.
 */
export async function exportSvgAsWebmDownload(
  svg: string,
  baseName: string,
  durationMs = 2000,
  backgroundColor = '#090d12'
): Promise<string> {
  const { width, height } = parseSvgDimensions(svg);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas rendering context is unavailable.');
  }

  const img = await loadSvgImage(svg);
  const blob = await recordCanvasFrames(
    canvas,
    durationMs,
    (elapsed) => {
      ctx.globalAlpha = 1;
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const alpha = Math.min(1, 0.25 + elapsed / 450);
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    },
    30
  );

  const filename = buildMediaExportFilename(baseName, 'webm');
  triggerBlobDownload(blob, filename);
  return filename;
}
