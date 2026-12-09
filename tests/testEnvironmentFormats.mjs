import assert from 'node:assert';
import {
  buildEnvironmentFilename,
  convertEnvironmentFormat,
  detectEnvironmentFormat,
  formatEnvironment,
  formatEnvironmentsBundleJson,
  isLikelySensitiveKey,
  parseEnvironmentContent,
} from '../src/utils/environmentFormats.ts';

console.log('Testing Environment Format Conversion, Export, and Import...');

const sampleEnv = {
  id: 'env-test-1',
  name: 'Staging EU',
  color: '#d29922',
  description: 'EU staging cluster',
  variables: {
    PORT: '8080',
    API_URL: 'https://staging.example.com/v1?mode=fast#top',
    GREETING: 'hello "world" $TEAM',
    DB_DSN: 'postgres://user:pass=123@db.internal:5432/app?sslmode=require',
    MULTILINE_CERT: 'line1\nline2',
    EMPTY_VAR: '',
  },
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
};

// Test 1: Round-trip export & import across all 7 formats
const formats = ['dotenv', 'shell', 'json', 'yaml', 'toml', 'powershell', 'devvault-json'];
for (const fmt of formats) {
  const exported = formatEnvironment(sampleEnv, fmt);
  assert.ok(exported.length > 0, `Exported output for ${fmt} should be non-empty`);

  const parsed = parseEnvironmentContent(exported, fmt);
  assert.strictEqual(parsed.success, true, `Parsing ${fmt} should succeed: ${parsed.error}`);
  assert.deepStrictEqual(
    parsed.variables,
    sampleEnv.variables,
    `Round-trip variables mismatch for format ${fmt}`
  );
}
console.log('✔ Test 1 Passed: Lossless round-trip export & import across all 7 formats (.env, Shell, JSON, YAML, TOML, PowerShell, DevVault).');

// Test 2: Auto-detection by filename and content
assert.strictEqual(detectEnvironmentFormat('PORT=3000', '.env.staging'), 'dotenv');
assert.strictEqual(detectEnvironmentFormat('export PORT=3000', 'setup.sh'), 'shell');
assert.strictEqual(detectEnvironmentFormat('{"PORT":"3000"}', 'vars.json'), 'json');
assert.strictEqual(detectEnvironmentFormat('PORT: "3000"', 'config.yml'), 'yaml');
assert.strictEqual(detectEnvironmentFormat('PORT = "3000"', 'wrangler.toml'), 'toml');
assert.strictEqual(detectEnvironmentFormat('$env:PORT = "3000"', 'env.ps1'), 'powershell');
assert.strictEqual(detectEnvironmentFormat('{"name":"Dev","variables":{"PORT":"3000"}}'), 'devvault-json');
assert.strictEqual(detectEnvironmentFormat('export A=1\nexport B=2'), 'shell');
assert.strictEqual(detectEnvironmentFormat('$env:A = "1"'), 'powershell');
assert.strictEqual(detectEnvironmentFormat('[vars]\nPORT = "8080"'), 'toml');
assert.strictEqual(detectEnvironmentFormat('PORT: 8080\nHOST: localhost'), 'yaml');
console.log('✔ Test 2 Passed: Format auto-detection handles filenames and content heuristics.');

// Test 3: Docker Compose YAML, Kubernetes data YAML, and Wrangler TOML sections
const dockerComposeYaml = `
services:
  api:
    image: node:22
    environment:
      - NODE_ENV=production
      - API_URL=https://api.example.com#v2
      - DB_PASS="s3cr3t pass"
`;
const parsedCompose = parseEnvironmentContent(dockerComposeYaml, 'yaml');
assert.strictEqual(parsedCompose.success, true);
assert.strictEqual(parsedCompose.variables.NODE_ENV, 'production');
assert.strictEqual(parsedCompose.variables.API_URL, 'https://api.example.com#v2');
assert.strictEqual(parsedCompose.variables.DB_PASS, 's3cr3t pass');

const wranglerToml = `
name = "my-worker"
main = "src/index.ts"

[vars]
ENVIRONMENT = "staging"
API_BASE = "https://staging.example.com"
`;
const parsedWrangler = parseEnvironmentContent(wranglerToml, 'toml');
assert.strictEqual(parsedWrangler.success, true);
assert.deepStrictEqual(parsedWrangler.variables, {
  ENVIRONMENT: 'staging',
  API_BASE: 'https://staging.example.com',
});
console.log('✔ Test 3 Passed: Parses Docker Compose YAML lists and Wrangler TOML [vars] sections.');

// Test 4: Direct format-to-format conversion
const dotenvInput = `# comment\nPORT=3000 # inline comment\nexport HOST='localhost'\nURL=https://a.com#frag\n`;
const toYaml = convertEnvironmentFormat(dotenvInput, 'yaml', 'auto', { includeHeader: false });
assert.strictEqual(toYaml.success, true);
assert.strictEqual(toYaml.sourceFormat, 'dotenv');
assert.strictEqual(toYaml.variableCount, 3);
const reparsedYaml = parseEnvironmentContent(toYaml.output, 'yaml');
assert.deepStrictEqual(reparsedYaml.variables, {
  PORT: '3000',
  HOST: 'localhost',
  URL: 'https://a.com#frag',
});
console.log('✔ Test 4 Passed: Cross-format conversion preserves values and strips comments accurately.');

// Test 5: Redaction modes, key filtering, sensitive detection, and filename generation
assert.strictEqual(isLikelySensitiveKey('AWS_SECRET_ACCESS_KEY'), true);
assert.strictEqual(isLikelySensitiveKey('DB_PASSWORD'), true);
assert.strictEqual(isLikelySensitiveKey('PORT'), false);

const redactedExample = formatEnvironment(sampleEnv, 'dotenv', {
  redactionMode: 'empty',
  includeHeader: false,
  selectedKeys: ['PORT', 'API_URL'],
});
assert.strictEqual(redactedExample, 'PORT=\nAPI_URL=');

const placeholderExport = formatEnvironment(sampleEnv, 'dotenv', {
  redactionMode: 'placeholder',
  includeHeader: false,
  selectedKeys: ['PORT'],
});
assert.strictEqual(placeholderExport, 'PORT={{PORT}}');

assert.strictEqual(buildEnvironmentFilename('Staging EU', 'dotenv'), 'staging-eu.env');
assert.strictEqual(buildEnvironmentFilename('Staging EU', 'dotenv', { redacted: true }), 'staging-eu.example.env');
assert.strictEqual(buildEnvironmentFilename('Staging EU', 'yaml'), 'staging-eu.env.yaml');
assert.strictEqual(buildEnvironmentFilename('Staging EU', 'devvault-json'), 'staging-eu.devvault-env.json');
console.log('✔ Test 5 Passed: Redaction templates, sensitive key heuristics, and filenames behave as expected.');

// Test 6: Multi-environment DevVault bundle round-trip
const bundleJson = formatEnvironmentsBundleJson([
  sampleEnv,
  {
    ...sampleEnv,
    id: 'env-test-2',
    name: 'Prod EU',
    variables: { PORT: '443', HOST: 'eu.example.com' },
  },
]);
const parsedBundle = parseEnvironmentContent(bundleJson, 'auto');
assert.strictEqual(parsedBundle.success, true);
assert.strictEqual(parsedBundle.detectedFormat, 'devvault-json');
assert.strictEqual(parsedBundle.environments.length, 2);
assert.strictEqual(parsedBundle.environments[0].name, 'Staging EU');
assert.strictEqual(parsedBundle.environments[1].name, 'Prod EU');
console.log('✔ Test 6 Passed: Multi-environment DevVault bundle exports and imports cleanly.');

console.log('All Environment Format tests passed successfully!\n');
