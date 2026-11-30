export interface ServerConfig {
  enabled: boolean;
  port: number;
  apiKey: string;
  allowWrite: boolean;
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

export interface ElectronAPI {
  isElectron: boolean;
  getPlatform: () => Promise<'win32' | 'linux' | 'darwin'>;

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
  getServerConfig: () => Promise<ServerConfig>;
  saveServerConfig: (config: ServerConfig) => Promise<boolean>;
  onServerStateChange: (callback: (data: { running: boolean; port?: number; url?: string }) => void) => () => void;
  saveSnippetsToFile: (snippets: any[]) => Promise<{ success: boolean; error?: string }>;
  loadSnippetsFromFile: () => Promise<any[] | null>;
  openExternal: (url: string) => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
