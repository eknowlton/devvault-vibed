import type { ServerAccessHost, ServerHostsResponse } from '../types/server';

export const PUBLIC_IP_FIREWALL_NOTE =
  'Public IP access may not be reachable due to firewalls, ISP blocking, or router NAT, and may require port forwarding or further configuration on your network.';

/**
 * Formats an HTTP URL for a host and port, bracketing bare IPv6 literals.
 */
export function formatAccessHostUrl(host: string, port: number): string {
  const cleanHost = String(host || 'localhost').trim();
  const numericPort = Number(port) || 4141;
  const isBareIpv6 = cleanHost.includes(':') && !cleanHost.startsWith('[');
  const formattedHost = isBareIpv6 ? `[${cleanHost}]` : cleanHost;
  return `http://${formattedHost}:${numericPort}`;
}

/**
 * Re-computes host URLs when the user edits the port field before saving/restarting.
 */
export function applyPortToHosts(
  hosts: ServerAccessHost[],
  port: number
): ServerAccessHost[] {
  return hosts.map((item) => ({
    ...item,
    url: formatAccessHostUrl(item.host, port),
  }));
}

function isLikelyIpAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 45) return false;
  // IPv4 check
  const ipv4Parts = trimmed.split('.');
  if (
    ipv4Parts.length === 4 &&
    ipv4Parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255)
  ) {
    return true;
  }
  // IPv6 check (contains colons and only hex/colons)
  if (trimmed.includes(':') && /^[0-9a-fA-F:]+$/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Fallback public IP lookup for browser/non-Electron contexts when the local API server is stopped.
 */
export async function fetchPublicIpClientFallback(
  timeoutMs = 2500,
  fetchImpl: typeof fetch = fetch
): Promise<{ ip: string | null; error: string | null }> {
  const endpoints = [
    {
      url: 'https://api.ipify.org?format=json',
      parse: (text: string) => {
        const parsed = JSON.parse(text);
        return typeof parsed?.ip === 'string' ? parsed.ip : '';
      },
    },
    {
      url: 'https://api64.ipify.org?format=json',
      parse: (text: string) => {
        const parsed = JSON.parse(text);
        return typeof parsed?.ip === 'string' ? parsed.ip : '';
      },
    },
  ];

  let lastError = 'Unable to determine public IP';
  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(endpoint.url, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        lastError = `Lookup failed (${res.status})`;
        continue;
      }
      const text = await res.text();
      const candidate = String(endpoint.parse(text) || '').trim();
      if (isLikelyIpAddress(candidate)) {
        return { ip: candidate, error: null };
      }
      lastError = 'Invalid IP response';
    } catch (err: any) {
      lastError =
        err?.name === 'AbortError'
          ? 'Public IP lookup timed out'
          : err?.message || 'Network lookup failed';
    } finally {
      clearTimeout(timer);
    }
  }
  return { ip: null, error: lastError };
}

/**
 * Builds fallback host metadata when running outside Electron and without an active API server.
 */
export function buildBrowserFallbackHosts(
  port: number,
  browserHostname?: string,
  publicIp?: string | null,
  publicIpError?: string | null
): ServerHostsResponse {
  const numericPort = Number(port) || 4141;
  const hosts: ServerAccessHost[] = [
    {
      id: 'local-localhost',
      host: 'localhost',
      url: formatAccessHostUrl('localhost', numericPort),
      kind: 'local',
      label: 'Localhost (This Machine)',
      family: 'IPv4',
    },
  ];

  const cleanBrowserHost = (browserHostname || '').trim();
  if (
    cleanBrowserHost &&
    cleanBrowserHost.toLowerCase() !== 'localhost' &&
    cleanBrowserHost !== '127.0.0.1' &&
    cleanBrowserHost !== '::1'
  ) {
    hosts.push({
      id: `browser-${cleanBrowserHost}`,
      host: cleanBrowserHost,
      url: formatAccessHostUrl(cleanBrowserHost, numericPort),
      kind: 'lan',
      label: 'Current Browser Host',
    });
  }

  if (publicIp && !hosts.some((h) => h.host.toLowerCase() === publicIp.toLowerCase())) {
    hosts.push({
      id: `public-${publicIp}`,
      host: publicIp,
      url: formatAccessHostUrl(publicIp, numericPort),
      kind: 'public',
      label: 'Public IP (External / WAN)',
      family: publicIp.includes(':') ? 'IPv6' : 'IPv4',
      note: PUBLIC_IP_FIREWALL_NOTE,
    });
  }

  return {
    port: numericPort,
    bindHost: '0.0.0.0',
    hosts,
    publicIp: publicIp || null,
    publicIpError: publicIpError ?? null,
    publicIpNote: PUBLIC_IP_FIREWALL_NOTE,
  };
}
