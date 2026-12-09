import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  decryptEnvironmentBundle,
  encodeShareToken,
  encryptEnvironmentsBundle,
  evaluatePassphraseStrength,
  generateTeamPassphrase,
  isEncryptedEnvInput,
} from '../src/utils/environmentCrypto.ts';
import { startApiServer, stopApiServer } from '../server/apiServer.mjs';

async function runTests() {
  console.log('Testing End-to-End Encrypted Team Environment Sharing...');

  const envA = {
    id: 'env-prod-secret',
    name: 'Production Secrets',
    color: '#f85149',
    description: 'Production API credentials',
    variables: {
      API_KEY: 'sk-live-super-secret-999',
      DB_PASSWORD: 'correct-horse-battery-staple',
      PORT: '443',
    },
  };

  // Test 1: Passphrase generation & strength evaluation
  const generatedPass = generateTeamPassphrase();
  assert.ok(generatedPass.startsWith('dv-'), 'Generated passphrase should use dv- prefix');
  assert.ok(generatedPass.length >= 20, 'Generated passphrase should have strong length');
  assert.strictEqual(evaluatePassphraseStrength('123').score, 0);
  assert.strictEqual(evaluatePassphraseStrength(generatedPass).score >= 3, true);
  console.log('✔ Test 1 Passed: Team passphrase generator and strength evaluator work properly.');

  // Test 2: Encrypt & decrypt round-trip (AES-256-GCM + PBKDF2-SHA256) with zero plaintext leakage
  const bundle = await encryptEnvironmentsBundle([envA], generatedPass, {
    senderLabel: 'Alice',
    note: 'Rotated keys for Q4',
    expiresInMs: 60 * 60 * 1000,
    iterations: 20_000, // Fast iteration count for test suite
  });

  const serializedBundle = JSON.stringify(bundle);
  const shareToken = encodeShareToken(bundle);
  assert.strictEqual(isEncryptedEnvInput(serializedBundle), true);
  assert.strictEqual(isEncryptedEnvInput(shareToken), true);
  assert.strictEqual(isEncryptedEnvInput('PORT=3000'), false);

  // Verify zero plaintext leakage
  assert.strictEqual(serializedBundle.includes('sk-live-super-secret-999'), false, 'Ciphertext must not leak API_KEY');
  assert.strictEqual(serializedBundle.includes('correct-horse-battery-staple'), false, 'Ciphertext must not leak DB_PASSWORD');
  assert.strictEqual(serializedBundle.includes('Production Secrets'), false, 'Environment name must be encrypted');
  assert.strictEqual(shareToken.includes('sk-live-super-secret-999'), false, 'Token must not leak secrets');

  const decryptedFromToken = await decryptEnvironmentBundle(shareToken, generatedPass);
  assert.strictEqual(decryptedFromToken.success, true, `Decrypt from token failed: ${decryptedFromToken.error}`);
  assert.strictEqual(decryptedFromToken.senderLabel, 'Alice');
  assert.strictEqual(decryptedFromToken.note, 'Rotated keys for Q4');
  assert.strictEqual(decryptedFromToken.environments.length, 1);
  assert.strictEqual(decryptedFromToken.environments[0].name, 'Production Secrets');
  assert.deepStrictEqual(decryptedFromToken.environments[0].variables, envA.variables);
  console.log('✔ Test 2 Passed: AES-256-GCM encrypt/decrypt round-trip succeeds with zero plaintext leakage.');

  // Test 3: Wrong passphrase, tampered AAD, tampered ciphertext, and expired TTL all fail
  const wrongPassRes = await decryptEnvironmentBundle(bundle, 'wrong-passphrase-123');
  assert.strictEqual(wrongPassRes.success, false, 'Wrong passphrase must fail decryption');

  const tamperedExpiry = { ...bundle, expiresAt: Date.now() + 99999999 };
  const tamperedExpiryRes = await decryptEnvironmentBundle(tamperedExpiry, generatedPass);
  assert.strictEqual(tamperedExpiryRes.success, false, 'Tampered expiresAt AAD must fail authentication');

  const tamperedFp = { ...bundle, fingerprint: 'DEAD-BEEF' };
  const tamperedFpRes = await decryptEnvironmentBundle(tamperedFp, generatedPass);
  assert.strictEqual(tamperedFpRes.success, false, 'Fingerprint mismatch must fail');

  const expiredBundle = { ...bundle, expiresAt: Date.now() - 1000 };
  const expiredRes = await decryptEnvironmentBundle(expiredBundle, generatedPass);
  assert.strictEqual(expiredRes.success, false, 'Expired bundle must be rejected');
  assert.ok(expiredRes.error?.toLowerCase().includes('expired'));
  console.log('✔ Test 3 Passed: Rejects wrong passphrase, tampered metadata/AAD, fingerprint mismatch, and expired bundles.');

  // Test 4: Selective variable filtering during encryption
  const nonSensitiveBundle = await encryptEnvironmentsBundle([envA], generatedPass, {
    selectedKeysByEnvId: { [envA.id]: ['PORT'] },
    iterations: 20_000,
  });
  const decFiltered = await decryptEnvironmentBundle(nonSensitiveBundle, generatedPass);
  assert.strictEqual(decFiltered.success, true);
  assert.deepStrictEqual(decFiltered.environments[0].variables, { PORT: '443' });
  console.log('✔ Test 4 Passed: Selective variable exclusion works during bundle encryption.');

  // Test 5: Zero-Knowledge API Server Share Relay (publish, list, fetch, burn-after-read, revoke)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devvault-share-test-'));
  const dataFile = path.join(tmpDir, 'data.json');
  const envSharesFile = path.join(tmpDir, 'env-shares.json');
  const testPort = 51525;

  await startApiServer({
    port: testPort,
    silent: true,
    apiKey: 'team-secret-token',
    allowWrite: false,
    dataFile,
    envSharesFile,
  });

  try {
    // Unauthorized publish should be rejected (403)
    const unauthRes = await fetch(`http://localhost:${testPort}/api/environments/share`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bundle }),
    });
    assert.strictEqual(unauthRes.status, 403, 'Unauthorized publish must return 403 when apiKey is set');

    // Plaintext payload should be rejected (400)
    const plaintextRes = await fetch(`http://localhost:${testPort}/api/environments/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer team-secret-token',
      },
      body: JSON.stringify({ variables: { SECRET: 'plaintext' } }),
    });
    assert.strictEqual(plaintextRes.status, 400, 'Plaintext bundles must be rejected by server');

    // Publish valid encrypted bundle
    const pubRes = await fetch(`http://localhost:${testPort}/api/environments/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer team-secret-token',
      },
      body: JSON.stringify({ bundle }),
    });
    assert.strictEqual(pubRes.status, 201);
    const pubJson = await pubRes.json();
    assert.strictEqual(pubJson.id, bundle.id);

    // List active shares
    const listRes = await fetch(`http://localhost:${testPort}/api/environments/share`, {
      headers: { Authorization: 'Bearer team-secret-token' },
    });
    assert.strictEqual(listRes.status, 200);
    const listJson = await listRes.json();
    assert.strictEqual(listJson.count, 1);
    assert.strictEqual(listJson.shares[0].id, bundle.id);

    // Fetch and decrypt from server
    const getRes = await fetch(`http://localhost:${testPort}/api/environments/share/${bundle.id}`);
    assert.strictEqual(getRes.status, 200);
    const getJson = await getRes.json();
    const decryptedRemote = await decryptEnvironmentBundle(getJson.bundle, generatedPass);
    assert.strictEqual(decryptedRemote.success, true);
    assert.deepStrictEqual(decryptedRemote.environments[0].variables, envA.variables);

    // Revoke share
    const delRes = await fetch(`http://localhost:${testPort}/api/environments/share/${bundle.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer team-secret-token' },
    });
    assert.strictEqual(delRes.status, 200);

    const afterDelRes = await fetch(`http://localhost:${testPort}/api/environments/share/${bundle.id}`);
    assert.strictEqual(afterDelRes.status, 404);

    // Burn-after-read test
    const burnBundle = await encryptEnvironmentsBundle([envA], generatedPass, {
      burnAfterRead: true,
      iterations: 20_000,
    });
    const burnPub = await fetch(`http://localhost:${testPort}/api/environments/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer team-secret-token',
      },
      body: JSON.stringify({ bundle: burnBundle }),
    });
    assert.strictEqual(burnPub.status, 201);

    const firstRead = await fetch(`http://localhost:${testPort}/api/environments/share/${burnBundle.id}`);
    assert.strictEqual(firstRead.status, 200);
    const firstJson = await firstRead.json();
    assert.strictEqual(firstJson.burnAfterRead, true);

    const secondRead = await fetch(`http://localhost:${testPort}/api/environments/share/${burnBundle.id}`);
    assert.strictEqual(secondRead.status, 404, 'Burn-after-read bundle must be deleted after first fetch');

    console.log('✔ Test 5 Passed: Zero-knowledge API server relay handles auth, validation, fetch, burn-after-read, and revocation.');
  } finally {
    await stopApiServer();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('\nAll Team Environment Sharing tests passed successfully!');
}

runTests().catch((err) => {
  console.error('Environment sharing tests failed:', err);
  process.exit(1);
});
