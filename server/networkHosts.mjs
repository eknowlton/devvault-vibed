import os from 'node:os';
import net from 'node:net';

export const PUBLIC_IP_ACCESS_NOTE =
  'Public IP access may not work out of the box due to firewalls, ISP blocking, or router NAT, and may require port forwarding or further network configuration.';

const DEFAULT_PUBLIC_IP_PROVIDERS = [
  {
    name: 'ipify',
    url: 'https://api.ipify.org?format=json',
    parse: (text) => {
      const parsed = JSON.parse(text);
      return typeof parsed?.ip === 'string' ? parsed.ip.trim() : '';
    },
  },
  {
    name: 'ipify64',
    url: 'https://api64.ipify.org?format=json',
    parse: (text) => {
      const parsed = JSON.parse(text);
      return typeof parsed?.ip === 'string' ? parsed.ip.trim() : '';
    },
  },
  {
    name: 'icanhazip',
    url: 'https://icanhazip.com',
    parse: (text) => text.trim(),
  },
  {
    name: 'ifconfig.me',
    url: 'https://ifconfig.me/ip',
    parse: (text) => text.trim(),
  },
];

const PUBLIC_IP_CACHE_TTL_MS = 60_000;
let cachedPublicIpResult = null;
let cachedPublicIpTimestamp = 0;

/**
 * Formats an HTTP URL for a host (wrapping bare IPv6 literals in brackets) and port.
 */
export function formatHostUrl(host, port = 4141) {
  const cleanHost = String(host || 'localhost').trim();
  const numericPort = Number(port) || 4141;
  const isBareIpv6 = cleanHost.includes(':') && !cleanHost.startsWith('[');
  const formattedHost = isBareIpv6 ? `[${cleanHost}]` : cleanHost;
  return `http://${formattedHost}:${numericPort}`;
}

export function isWildcardBindHost(bindHost) {
  return !bindHost || bindHost === '0.0.0.0' || bindHost === '::';
}

function normalizeFamily(family) {
  if (family === 'IPv4' || family === 4) return 'IPv4';
  if (family === 'IPv6' || family === 6) return 'IPv6';
  return null;
}

/**
 * Discovers local and LAN hosts where the API server can be reached.
 * Runs synchronously using OS network interfaces and hostname.
 */
export function getLocalAccessHosts(options = {}) {
  const port = Number(options.port) || 4141;
  const bindHost = options.bindHost ?? '0.0.0.0';
  const interfaces = options.networkInterfaces ?? os.networkInterfaces();
  const machineHostname = (options.hostname ?? os.hostname() ?? '').trim();

  const hosts = [];
  const seenHosts = new Set();

  const addHost = (entry) => {
    const key = entry.host.toLowerCase();
    if (seenHosts.has(key)) return;
    seenHosts.add(key);
    hosts.push({
      ...entry,
      url: formatHostUrl(entry.host, port),
    });
  };

  if (!isWildcardBindHost(bindHost)) {
    const isLoopback =
      bindHost === 'localhost' || bindHost === '127.0.0.1' || bindHost === '::1';
    if (isLoopback) {
      addHost({
        id: 'local-localhost',
        host: 'localhost',
        kind: 'local',
        label: 'Localhost (This Machine)',
        family: 'IPv4',
      });
      if (bindHost !== 'localhost') {
        addHost({
          id: `local-${bindHost}`,
          host: bindHost,
          kind: 'local',
          label: 'Loopback Address',
          family: net.isIP(bindHost) === 6 ? 'IPv6' : 'IPv4',
        });
      }
    } else {
      addHost({
        id: `bind-${bindHost}`,
        host: bindHost,
        kind: 'lan',
        label: 'Configured Bind Host',
        family: net.isIP(bindHost) === 6 ? 'IPv6' : 'IPv4',
      });
    }
    return hosts;
  }

  // Always include localhost first when listening on all interfaces
  addHost({
    id: 'local-localhost',
    host: 'localhost',
    kind: 'local',
    label: 'Localhost (This Machine)',
    family: 'IPv4',
  });

  const ipv4Candidates = [];
  const ipv6Candidates = [];

  for (const [ifaceName, ifaceEntries] of Object.entries(interfaces || {})) {
    if (!Array.isArray(ifaceEntries)) continue;
    for (const entry of ifaceEntries) {
      if (!entry || entry.internal || !entry.address) continue;
      const family = normalizeFamily(entry.family);
      if (!family) continue;

      if (family === 'IPv6') {
        // Link-local IPv6 addresses require interface zone IDs and are not portable URLs
        if (entry.address.toLowerCase().startsWith('fe80:')) continue;
        ipv6Candidates.push({ ifaceName, address: entry.address, family });
      } else {
        ipv4Candidates.push({ ifaceName, address: entry.address, family });
      }
    }
  }

  for (const item of ipv4Candidates) {
    addHost({
      id: `lan-${item.ifaceName}-${item.address}`,
      host: item.address,
      kind: 'lan',
      label: `Local Network (${item.ifaceName})`,
      interfaceName: item.ifaceName,
      family: item.family,
    });
  }

  for (const item of ipv6Candidates) {
    addHost({
      id: `lan-${item.ifaceName}-${item.address}`,
      host: item.address,
      kind: 'lan',
      label: `Local Network IPv6 (${item.ifaceName})`,
      interfaceName: item.ifaceName,
      family: item.family,
    });
  }

  if (
    machineHostname &&
    machineHostname.toLowerCase() !== 'localhost' &&
    machineHostname !== '127.0.0.1' &&
    machineHostname !== '::1'
  ) {
    addHost({
      id: `hostname-${machineHostname}`,
      host: machineHostname,
      kind: 'hostname',
      label: 'Machine Hostname',
    });
  }

  return hosts;
}

/**
 * Attempts to resolve the machine's public IP address via lightweight IP-echo services.
 */
export async function fetchPublicIp(options = {}) {
  const timeoutMs = Number(options.timeoutMs) || 2500;
  const forceRefresh = Boolean(options.forceRefresh);
  const usingDefaultFetch = !options.fetchImpl;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const providers = options.providers ?? DEFAULT_PUBLIC_IP_PROVIDERS;

  if (
    usingDefaultFetch &&
    !forceRefresh &&
    cachedPublicIpResult &&
    Date.now() - cachedPublicIpTimestamp < PUBLIC_IP_CACHE_TTL_MS
  ) {
    return cachedPublicIpResult;
  }

  if (typeof fetchImpl !== 'function') {
    return { ip: null, source: null, error: 'Fetch API unavailable' };
  }

  let lastError = 'Unable to determine public IP';

  for (const provider of providers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(provider.url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json, text/plain' },
      });
      if (!res || !res.ok) {
        lastError = `Lookup failed (${res ? res.status : 'no response'})`;
        continue;
      }
      const text = await res.text();
      const candidate = String(provider.parse(text) || '').trim();
      if (net.isIP(candidate) > 0) {
        const result = { ip: candidate, source: provider.name, error: null };
        if (usingDefaultFetch) {
          cachedPublicIpResult = result;
          cachedPublicIpTimestamp = Date.now();
        }
        return result;
      }
      lastError = 'Invalid IP address received from lookup service';
    } catch (err) {
      lastError = err?.name === 'AbortError' ? 'Public IP lookup timed out' : err?.message || 'Network lookup failed';
    } finally {
      clearTimeout(timer);
    }
  }

  return { ip: null, source: null, error: lastError };
}

export function clearPublicIpCache() {
  cachedPublicIpResult = null;
  cachedPublicIpTimestamp = 0;
}

/**
 * Returns all accessible hosts (local, LAN, hostname, and optionally public IP)
 * along with firewall/NAT guidance for public IP access.
 */
export async function getAccessibleHosts(options = {}) {
  const port = Number(options.port) || 4141;
  const bindHost = options.bindHost ?? '0.0.0.0';
  const includePublic = options.includePublic !== false;

  const hosts = getLocalAccessHosts({
    port,
    bindHost,
    networkInterfaces: options.networkInterfaces,
    hostname: options.hostname,
  });

  let publicIp = null;
  let publicIpError = null;

  if (includePublic && isWildcardBindHost(bindHost)) {
    const pub = await fetchPublicIp({
      timeoutMs: options.timeoutMs,
      forceRefresh: options.forceRefresh,
      fetchImpl: options.fetchImpl,
      providers: options.providers,
    });
    publicIp = pub.ip;
    publicIpError = pub.error;

    if (publicIp) {
      const alreadyListed = hosts.some((h) => h.host.toLowerCase() === publicIp.toLowerCase());
      if (!alreadyListed) {
        hosts.push({
          id: `public-${publicIp}`,
          host: publicIp,
          url: formatHostUrl(publicIp, port),
          kind: 'public',
          label: 'Public IP (External / WAN)',
          family: net.isIP(publicIp) === 6 ? 'IPv6' : 'IPv4',
          note: PUBLIC_IP_ACCESS_NOTE,
        });
      }
    }
  } else if (includePublic && !isWildcardBindHost(bindHost)) {
    publicIpError = `Server is bound only to ${bindHost}`;
  }

  return {
    port,
    bindHost: bindHost || '0.0.0.0',
    hosts,
    publicIp,
    publicIpError,
    publicIpNote: PUBLIC_IP_ACCESS_NOTE,
  };
}
