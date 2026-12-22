import { Linking, Platform } from 'react-native';

/**
 * Opens an external http(s) or mailto URL across Electron, Web browsers, and native mobile.
 * Returns true if the handoff succeeded, false otherwise.
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  if (!url) return false;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.electronAPI?.openExternal) {
      try {
        return Boolean(await window.electronAPI.openExternal(url));
      } catch {
        return false;
      }
    }

    if (url.startsWith('mailto:') && typeof document !== 'undefined' && document.body) {
      // Clicking a temporary anchor avoids popup blockers and stray blank tabs
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return true;
    }

    if (url.startsWith('mailto:')) {
      window.location.href = url;
      return true;
    }

    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    return Boolean(opened);
  }

  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
