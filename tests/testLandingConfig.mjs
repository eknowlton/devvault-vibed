import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing Next.js Landing Page & Cloudflare Pages Configuration...');

// 1. Check landing package.json
const pkgPath = path.join(rootDir, 'landing', 'package.json');
assert.ok(fs.existsSync(pkgPath), 'landing/package.json must exist');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
assert.ok(pkg.scripts?.build, 'landing/package.json must have build script');
assert.ok(pkg.scripts?.deploy, 'landing/package.json must have deploy script');
assert.ok(pkg.dependencies?.next, 'landing/package.json must depend on next');
assert.ok(pkg.dependencies?.['lucide-react'], 'landing/package.json must depend on lucide-react');
console.log('✔ landing/package.json is valid with required scripts and dependencies');

// 2. Check next.config.ts
const nextConfigPath = path.join(rootDir, 'landing', 'next.config.ts');
assert.ok(fs.existsSync(nextConfigPath), 'landing/next.config.ts must exist');
const nextConfigContent = fs.readFileSync(nextConfigPath, 'utf8');
assert.ok(
  nextConfigContent.includes('output: "export"'),
  'next.config.ts must configure static HTML export (output: "export") for Cloudflare Pages'
);
assert.ok(
  nextConfigContent.includes('unoptimized: true'),
  'next.config.ts must set images.unoptimized: true for static export'
);
assert.ok(
  nextConfigContent.includes('@tailwindcss/turbopack'),
  'next.config.ts must configure @tailwindcss/turbopack loader in turbopack.rules for styling'
);
assert.ok(
  nextConfigContent.includes('turbopack') && nextConfigContent.includes('root:'),
  'next.config.ts must configure turbopack.root to silence multiple lockfiles workspace warning'
);
console.log('✔ landing/next.config.ts is configured for static export and turbopack styling');

// 3. Check wrangler.toml
const wranglerPath = path.join(rootDir, 'landing', 'wrangler.toml');
assert.ok(fs.existsSync(wranglerPath), 'landing/wrangler.toml must exist');
const wranglerContent = fs.readFileSync(wranglerPath, 'utf8');
assert.ok(
  wranglerContent.includes('pages_build_output_dir = "out"'),
  'wrangler.toml must set pages_build_output_dir = "out"'
);
assert.ok(
  wranglerContent.includes('dv.01a.in'),
  'wrangler.toml must declare custom domain dv.01a.in'
);
console.log('✔ landing/wrangler.toml is valid with Cloudflare Pages config for dv.01a.in');

// 4. Check Cloudflare headers and assets
const headersPath = path.join(rootDir, 'landing', 'public', '_headers');
assert.ok(fs.existsSync(headersPath), 'landing/public/_headers must exist');
const headersContent = fs.readFileSync(headersPath, 'utf8');
assert.ok(headersContent.includes('X-Content-Type-Options: nosniff'), '_headers must include security headers');
assert.ok(headersContent.includes('Cache-Control'), '_headers must include cache rules');

const iconPath = path.join(rootDir, 'landing', 'public', 'icon.png');
const faviconPath = path.join(rootDir, 'landing', 'public', 'favicon.png');
assert.ok(fs.existsSync(iconPath), 'landing/public/icon.png must exist');
assert.ok(fs.existsSync(faviconPath), 'landing/public/favicon.png must exist');
console.log('✔ landing/public/_headers and icons are in place');

// 5. Check GitHub Actions workflow for Cloudflare Pages
const workflowPath = path.join(rootDir, '.github', 'workflows', 'deploy-pages.yml');
assert.ok(fs.existsSync(workflowPath), '.github/workflows/deploy-pages.yml must exist');
const workflowContent = fs.readFileSync(workflowPath, 'utf8');
assert.ok(workflowContent.includes('landing/**'), 'deploy-pages.yml must trigger on changes in landing/**');
assert.ok(workflowContent.includes('cloudflare/wrangler-action'), 'deploy-pages.yml must use wrangler action');
assert.ok(workflowContent.includes('pages deploy out'), 'deploy-pages.yml must deploy out directory');
console.log('✔ .github/workflows/deploy-pages.yml is valid and configured');

// 6. Check Landing Page contains GitHub Releases links
const landingPagePath = path.join(rootDir, 'landing', 'src', 'app', 'page.tsx');
assert.ok(fs.existsSync(landingPagePath), 'landing/src/app/page.tsx must exist');
const landingPageContent = fs.readFileSync(landingPagePath, 'utf8');
assert.ok(
  landingPageContent.includes('https://github.com/eknowlton/devvault-vibed/releases'),
  'landing/src/app/page.tsx must contain links to GitHub Releases'
);
assert.ok(
  landingPageContent.includes('>Releases<') || landingPageContent.includes('<span>Releases</span>'),
  'landing/src/app/page.tsx must display Releases navigation links'
);
const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
assert.ok(
  landingPageContent.includes(`DEFAULT_VERSION = "${rootPkg.version}"`),
  `landing/src/app/page.tsx DEFAULT_VERSION must match root package.json version (${rootPkg.version})`
);
assert.ok(
  landingPageContent.includes('https://api.github.com/repos/eknowlton/devvault-vibed/releases/latest'),
  'landing/src/app/page.tsx must dynamically resolve live release download URLs from GitHub Releases API'
);
assert.ok(
  landingPageContent.includes('DevVault-Setup-${version}.exe') && landingPageContent.includes('DevVault-Portable-${version}.exe'),
  'landing/src/app/page.tsx must build fallback installer URLs matching versioned release artifacts'
);
assert.ok(
  landingPageContent.includes('DevVault-${version}-linux-x64.AppImage'),
  'landing/src/app/page.tsx must build fallback Linux AppImage URL matching versioned release artifact'
);
assert.ok(
  landingPageContent.includes('id="faq"') &&
    landingPageContent.toLowerCase().includes('more info') &&
    landingPageContent.toLowerCase().includes('run anyway'),
  'landing/src/app/page.tsx must include an FAQ explaining the unsigned Windows warning ("More info" and "Run anyway")'
);
console.log('✔ landing/src/app/page.tsx includes GitHub Releases, dynamic/versioned Windows & Linux installer links, and FAQ');

// 7. Check Google Tag Manager & dataLayer analytics setup
const analyticsPath = path.join(rootDir, 'landing', 'src', 'lib', 'analytics.ts');
assert.ok(fs.existsSync(analyticsPath), 'landing/src/lib/analytics.ts must exist');
const analyticsContent = fs.readFileSync(analyticsPath, 'utf8');
assert.ok(
  analyticsContent.includes('GTM-KH28H7KD'),
  'landing/src/lib/analytics.ts must configure GTM container ID GTM-KH28H7KD'
);
assert.ok(
  analyticsContent.includes('pushDataLayerEvent') &&
    analyticsContent.includes('trackDownloadClick') &&
    analyticsContent.includes('trackCtaClick'),
  'landing/src/lib/analytics.ts must export pushDataLayerEvent, trackDownloadClick, and trackCtaClick helpers'
);

const layoutPath = path.join(rootDir, 'landing', 'src', 'app', 'layout.tsx');
const layoutContent = fs.readFileSync(layoutPath, 'utf8');
assert.ok(
  layoutContent.includes('googletagmanager.com/gtm.js') &&
    layoutContent.includes('googletagmanager.com/ns.html') &&
    layoutContent.includes('GTM_ID'),
  'landing/src/app/layout.tsx must load GTM script and noscript fallback using GTM_ID'
);
assert.ok(
  landingPageContent.includes('trackDownloadClick') &&
    landingPageContent.includes('trackCtaClick') &&
    landingPageContent.includes('trackCodeCopy') &&
    landingPageContent.includes('trackPlaygroundTab') &&
    landingPageContent.includes('trackEnvironmentSwitch'),
  'landing/src/app/page.tsx must wire download, CTA, copy, playground tab, and environment switch analytics events'
);

// Verify every <a> and <button> opening tag in landing/src/app/page.tsx has an onClick handler
const tagRegex = /<(a|button)(?=\s|>)/g;
let match;
while ((match = tagRegex.exec(landingPageContent)) !== null) {
  let i = match.index + match[0].length;
  let braceDepth = 0;
  let quote = null;
  while (i < landingPageContent.length) {
    const ch = landingPageContent[i];
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '{') {
      braceDepth += 1;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '>' && braceDepth === 0) {
      break;
    }
    i += 1;
  }
  const tagSource = landingPageContent.slice(match.index, i + 1);
  assert.ok(
    tagSource.includes('onClick={'),
    `Interactive <${match[1]}> element in landing/src/app/page.tsx is missing onClick analytics handler:\n${tagSource}`
  );
}
console.log('✔ landing GTM container (GTM-KH28H7KD) and complete button/link analytics tracking verified');

console.log('All Landing & Cloudflare Pages configuration checks passed successfully!');
