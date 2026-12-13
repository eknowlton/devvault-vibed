export interface ServerConfig {
  enabled: boolean;
  port: number;
  apiKey: string;
  allowWrite: boolean;
}

export type ServerHostKind = 'local' | 'lan' | 'hostname' | 'public';

export interface ServerAccessHost {
  id: string;
  host: string;
  url: string;
  kind: ServerHostKind;
  label: string;
  interfaceName?: string;
  family?: 'IPv4' | 'IPv6';
  note?: string;
}

export interface ServerHostsResponse {
  port: number;
  bindHost: string;
  hosts: ServerAccessHost[];
  publicIp: string | null;
  publicIpError: string | null;
  publicIpNote: string;
}

export interface ServerStatusResponse {
  status: 'ok' | 'error';
  version: string;
  mode?: 'embedded' | 'standalone';
  totalSnippets: number;
  publicSnippets: number;
  privateSnippets: number;
  totalCommands?: number;
  totalRecipes?: number;
  publicCommands?: number;
  publicRecipes?: number;
  allowWrite: boolean;
  requiresAuth: boolean;
}

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'unsupported';

export interface AppUpdateState {
  status: AppUpdateStatus;
  currentVersion: string;
  supported: boolean;
  availableVersion: string | null;
  progress: number;
  message: string | null;
}

export interface ElectronAPI {
  isElectron: boolean;
  getPlatform: () => Promise<'win32' | 'linux' | 'darwin'>;
  getUpdateState: () => Promise<AppUpdateState>;
  checkForUpdates: () => Promise<AppUpdateState>;
  installUpdate: () => Promise<{ success: boolean; error?: string }>;
  openReleases: () => Promise<boolean>;
  onUpdateStateChange: (callback: (state: AppUpdateState) => void) => () => void;

  // Window State & Bounds Controls
  minimizeWindow: () => Promise<void>;
  maximizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  getWindowBounds?: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
  setWindowBounds?: (bounds: { x?: number; y?: number; width?: number; height?: number }) => Promise<{ x: number; y: number; width: number; height: number } | null>;
  onWindowMaximizedChange?: (callback: (isMaximized: boolean) => void) => () => void;

  startServer: (config: ServerConfig) => Promise<{ success: boolean; port?: number; url?: string; error?: string }>;
  stopServer: () => Promise<{ success: boolean; error?: string }>;
  getServerStatus: () => Promise<(ServerStatusResponse & { running: boolean; port: number; url: string }) | { running: false; port: null }>;
  getServerHosts?: (options?: { port?: number; includePublic?: boolean; forceRefresh?: boolean }) => Promise<ServerHostsResponse>;
  getServerConfig: () => Promise<ServerConfig>;
  saveServerConfig: (config: ServerConfig) => Promise<boolean>;
  onServerStateChange: (callback: (data: { running: boolean; port?: number; url?: string }) => void) => () => void;
  saveSnippetsToFile: (snippets: any[]) => Promise<{ success: boolean; error?: string }>;
  loadSnippetsFromFile: () => Promise<any[] | null>;
  onSnippetsChanged?: (callback: (snippets: any[]) => void) => () => void;
  openExternal: (url: string) => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
