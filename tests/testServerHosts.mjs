import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatHostUrl,
  getLocalAccessHosts,
  fetchPublicIp,
  getAccessibleHosts,
  PUBLIC_IP_ACCESS_NOTE,
} from '../server/networkHosts.mjs';
import {
  formatAccessHostUrl,
  applyPortToHosts,
  buildBrowserFallbackHosts,
  fetchPublicIpClientFallback,
  PUBLIC_IP_FIREWALL_NOTE,
} from '../src/utils/serverHosts.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

async function runTests() {
  console.log('Testing API Server Accessible Hosts Discovery & Public IP Fallback...\n');

  // 1. URL formatting for IPv4, hostname, and IPv6
  assert.strictEqual(formatHostUrl('localhost', 4141), 'http://localhost:4141');
  assert.strictEqual(formatHostUrl('192.168.1.42', 8080), 'http://192.168.1.42:8080');
  assert.strictEqual(formatHostUrl('2001:db8::1', 4141), 'http://[2001:db8::1]:4141');
  assert.strictEqual(formatAccessHostUrl('2001:db8::2', 5000), 'http://[2001:db8::2]:5000');
  console.log('✔ Test 1 Passed: Host URL formatting handles IPv4, hostnames, and IPv6');

  // 2. Local + LAN + hostname enumeration on 0.0.0.0
  const mockInterfaces = {
    lo: [
      { address: '127.0.0.1', family: 'IPv4', internal: true },
      { address: '::1', family: 'IPv6', internal: true },
    ],
    eth0: [
      { address: '192.168.1.55', family: 'IPv4', internal: false },
      { address: 'fe80::1234:5678:abcd:ef01', family: 'IPv6', internal: false },
      { address: '2001:db8::55', family: 'IPv6', internal: false },
    ],
    wlan0: [
      { address: '10.0.0.12', family: 4, internal: false },
    ],
  };

  const localHosts = getLocalAccessHosts({
    port: 4141,
    bindHost: '0.0.0.0',
    networkInterfaces: mockInterfaces,
    hostname: 'dev-workstation',
  });

  const urls = localHosts.map((h) => h.url);
  assert.ok(urls.includes('http://localhost:4141'), 'Must include localhost');
  assert.ok(urls.includes('http://192.168.1.55:4141'), 'Must include eth0 IPv4');
  assert.ok(urls.includes('http://10.0.0.12:4141'), 'Must include wlan0 IPv4');
  assert.ok(urls.includes('http://[2001:db8::55]:4141'), 'Must include global IPv6');
  assert.ok(urls.includes('http://dev-workstation:4141'), 'Must include machine hostname');
  assert.ok(!urls.some((u) => u.includes('fe80:')), 'Must exclude link-local IPv6');
  assert.ok(!urls.some((u) => u.includes('127.0.0.1')), 'Must not duplicate loopback');
  console.log('✔ Test 2 Passed: Enumerates localhost, LAN IPv4/IPv6, and hostname cleanly');

  // 3. Restricted bindHost behavior
  const loopbackOnly = getLocalAccessHosts({
    port: 4141,
    bindHost: '127.0.0.1',
    networkInterfaces: mockInterfaces,
    hostname: 'dev-workstation',
  });
  assert.ok(
    !loopbackOnly.some((h) => h.host === '192.168.1.55'),
    'Loopback bindHost must not expose LAN IP'
  );
  const specificLan = getLocalAccessHosts({
    port: 4141,
    bindHost: '192.168.1.55',
    networkInterfaces: mockInterfaces,
    hostname: 'dev-workstation',
  });
  assert.strictEqual(specificLan.length, 1);
  assert.strictEqual(specificLan[0].url, 'http://192.168.1.55:4141');
  console.log('✔ Test 3 Passed: Respects specific bindHost restrictions');

  // 4. Public IP lookup validation and provider fallback
  let callCount = 0;
  const fallbackFetch = async () => {
    callCount += 1;
    if (callCount === 1) {
      return { ok: true, text: async () => '<html>captive portal</html>' };
    }
    return { ok: true, text: async () => JSON.stringify({ ip: '203.0.113.42' }) };
  };
  const pubResult = await fetchPublicIp({ fetchImpl: fallbackFetch });
  assert.strictEqual(pubResult.ip, '203.0.113.42');
  assert.strictEqual(pubResult.error, null);

  const failingFetch = async () => {
    throw new Error('offline');
  };
  const failedPub = await fetchPublicIp({ fetchImpl: failingFetch });
  assert.strictEqual(failedPub.ip, null);
  assert.ok(failedPub.error, 'Should report lookup failure reason');
  console.log('✔ Test 4 Passed: Public IP lookup validates IPs, falls back, and handles offline');

  // 5. getAccessibleHosts integrates public IP and firewall/network warning note
  const fullHosts = await getAccessibleHosts({
    port: 4242,
    bindHost: '0.0.0.0',
    networkInterfaces: mockInterfaces,
    hostname: 'dev-workstation',
    fetchImpl: async () => ({
      ok: true,
      text: async () => JSON.stringify({ ip: '198.51.100.77' }),
    }),
  });

  const publicEntry = fullHosts.hosts.find((h) => h.kind === 'public');
  assert.ok(publicEntry, 'Public IP host entry should be included when resolved');
  assert.strictEqual(publicEntry.url, 'http://198.51.100.77:4242');
  assert.ok(
    fullHosts.publicIpNote.toLowerCase().includes('firewall') &&
      fullHosts.publicIpNote.toLowerCase().includes('network'),
    'publicIpNote must warn about firewalls and network configuration'
  );
  assert.ok(
    PUBLIC_IP_ACCESS_NOTE.toLowerCase().includes('firewall'),
    'PUBLIC_IP_ACCESS_NOTE should mention firewalls'
  );
  console.log('✔ Test 5 Passed: getAccessibleHosts includes public IP host and firewall note');

  // 6. Client-side TypeScript utilities (applyPortToHosts, fallback, client IP fetch)
  const updatedPortHosts = applyPortToHosts(fullHosts.hosts, 9090);
  assert.ok(updatedPortHosts.every((h) => h.url.endsWith(':9090')));

  const browserFallback = buildBrowserFallbackHosts(4141, '192.168.1.20', '203.0.113.9', null);
  assert.ok(browserFallback.hosts.some((h) => h.url === 'http://localhost:4141'));
  assert.ok(browserFallback.hosts.some((h) => h.url === 'http://192.168.1.20:4141'));
  assert.ok(browserFallback.hosts.some((h) => h.url === 'http://203.0.113.9:4141' && h.kind === 'public'));
  assert.ok(PUBLIC_IP_FIREWALL_NOTE.toLowerCase().includes('firewall'));

  const clientIpRes = await fetchPublicIpClientFallback(1000, async () => ({
    ok: true,
    text: async () => JSON.stringify({ ip: '198.51.100.88' }),
  }));
  assert.strictEqual(clientIpRes.ip, '198.51.100.88');
  console.log('✔ Test 6 Passed: Client host helpers update ports and build fallback hosts');

  // 7. Electron IPC, preload, and ServerModal integration checks
  const mainContent = fs.readFileSync(path.join(rootDir, 'electron', 'main.mjs'), 'utf8');
  const preloadContent = fs.readFileSync(path.join(rootDir, 'electron', 'preload.mjs'), 'utf8');
  const modalContent = fs.readFileSync(path.join(rootDir, 'src', 'components', 'ServerModal.tsx'), 'utf8');

  assert.ok(mainContent.includes("'server:getHosts'"), 'electron/main.mjs must handle server:getHosts');
  assert.ok(preloadContent.includes('getServerHosts:'), 'electron/preload.mjs must expose getServerHosts');
  assert.ok(modalContent.includes('ACCESSIBLE HOSTS'), 'ServerModal must render ACCESSIBLE HOSTS section');
  assert.ok(modalContent.includes('Public IP & Network Firewall Note'), 'ServerModal must note public IP firewall/network caveats');
  console.log('✔ Test 7 Passed: Electron IPC, preload, and ServerModal integration verified');

  console.log('\nAll API Server Accessible Hosts tests passed successfully!');
}

runTests().catch((err) => {
  console.error('Server hosts tests failed:', err);
  process.exit(1);
});
