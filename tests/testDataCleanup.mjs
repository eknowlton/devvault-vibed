import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SEED_SNIPPETS,
  SEED_SNIPPET_IDS,
  isPreseededSnippet,
  removePreseededSnippets,
} from '../src/data/seedSnippets.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing Preseeded & Full Data Cleanup...\n');

// Test 1: SEED_SNIPPET_IDS tracks all preseeded items
assert.ok(SEED_SNIPPETS.length > 0, 'SEED_SNIPPETS should not be empty');
assert.strictEqual(SEED_SNIPPET_IDS.size, SEED_SNIPPETS.length, 'SEED_SNIPPET_IDS should match SEED_SNIPPETS count');
for (const seed of SEED_SNIPPETS) {
  assert.strictEqual(isPreseededSnippet(seed), true, `Expected ${seed.id} to be recognized as preseeded`);
}
console.log(`✔ Test 1 Passed: All ${SEED_SNIPPETS.length} preseeded snippets are tracked in SEED_SNIPPET_IDS.`);

// Test 2: removePreseededSnippets preserves custom and imported items
const customSnippet = {
  id: 'custom-user-1',
  title: 'My Custom Deploy Script',
  content: './deploy.sh --prod',
};
const importedSnippet = {
  id: 'import-12345-abc',
  title: 'Imported Helper',
  content: 'echo hello',
};

const mixedList = [customSnippet, ...SEED_SNIPPETS, importedSnippet];
const mixedResult = removePreseededSnippets(mixedList);
assert.strictEqual(mixedResult.removedCount, SEED_SNIPPETS.length, 'Should remove every preseeded snippet');
assert.deepStrictEqual(
  mixedResult.remaining,
  [customSnippet, importedSnippet],
  'Should preserve user-created and imported snippets in order'
);
assert.strictEqual(isPreseededSnippet(customSnippet), false);
assert.strictEqual(isPreseededSnippet(importedSnippet), false);
console.log('✔ Test 2 Passed: removePreseededSnippets removes only built-in seeds and keeps custom entries.');

// Test 3: Edge cases (only seeds, or no seeds)
const seedsOnlyResult = removePreseededSnippets([...SEED_SNIPPETS]);
assert.strictEqual(seedsOnlyResult.removedCount, SEED_SNIPPETS.length);
assert.deepStrictEqual(seedsOnlyResult.remaining, [], 'Should leave an empty array when only seeds exist');

const customOnlyResult = removePreseededSnippets([customSnippet]);
assert.strictEqual(customOnlyResult.removedCount, 0);
assert.deepStrictEqual(customOnlyResult.remaining, [customSnippet]);
console.log('✔ Test 3 Passed: removePreseededSnippets handles seed-only and custom-only libraries.');

// Test 4: Storage and BackupModal integration wiring
const storageSource = fs.readFileSync(
  path.join(rootDir, 'src', 'storage', 'snippetStorage.ts'),
  'utf8'
);
assert.ok(storageSource.includes('export async function deletePreseededSnippets'));
assert.ok(storageSource.includes('export async function deleteAllSnippets'));
assert.ok(
  storageSource.includes("await AsyncStorage.setItem(INITIALIZED_KEY, 'true')"),
  'Cleanup helpers must keep INITIALIZED_KEY set so empty libraries do not re-seed'
);

const backupModalSource = fs.readFileSync(
  path.join(rootDir, 'src', 'components', 'BackupModal.tsx'),
  'utf8'
);
assert.ok(backupModalSource.includes('Delete Preseeded Data'));
assert.ok(backupModalSource.includes('Delete All Data'));
assert.ok(backupModalSource.includes('deletePreseededSnippets'));
assert.ok(backupModalSource.includes('deleteAllSnippets'));
console.log('✔ Test 4 Passed: snippetStorage and BackupModal expose preseeded and full deletion with re-seed protection.');

console.log('\nAll data cleanup tests passed successfully!');
