# 🌐 Deploying DevVault Landing Page to Cloudflare Pages (`dv.01a.in`)

This Next.js application is configured for high-performance static HTML/CSS/JS export (`output: 'export'`) to deploy globally on **Cloudflare Pages** at [**dv.01a.in**](https://dv.01a.in).

---

## ⚡ Quick Deployment Options

### Option 1: Cloudflare Dashboard Git Integration (Zero Maintenance)

1. Open the [Cloudflare Dashboard](https://dash.cloudflare.com/) and navigate to **Compute (Workers & Pages)** > **Create** > **Pages** > **Connect to Git**.
2. Select your repository: `eknowlton/devvault-vibed`.
3. Configure the build settings:
   - **Framework preset**: `Next.js (Static HTML Export)` or `None`
   - **Root directory**: `landing`
   - **Build command**: `npm run build`
   - **Build output directory**: `out`
   - **Node.js version**: `20` or `26` (set environment variable `NODE_VERSION=20.18.0` in Environment variables if prompted)
4. Click **Save and Deploy**.
5. Once deployed, Cloudflare provides a preview URL like `devvault-landing.pages.dev`.

#### Adding the Custom Domain (`dv.01a.in`):
1. In the Cloudflare Pages project, click **Custom domains** tab > **Set up a domain**.
2. Enter `dv.01a.in`.
3. If `01a.in` is active in your Cloudflare account:
   - Cloudflare will automatically add the CNAME record (`dv` -> `devvault-landing.pages.dev`) and provision an SSL/TLS certificate.
4. If `01a.in` uses an external DNS provider:
   - Create a CNAME record at your DNS host:
     - **Host / Name**: `dv`
     - **Target**: `devvault-landing.pages.dev`
     - **Proxy**: Enabled (or DNS-only if non-Cloudflare)

---

### Option 2: Deploying via Wrangler CLI

Wrangler is included in `landing/devDependencies`.

```bash
# 1. Export active Node runtime
export PATH="/home/ethan/.nvm/versions/node/v26.10.0/bin:$PATH"

# 2. Build the static export (outputs to landing/out)
cd landing
npm run build

# 3. Authenticate with Cloudflare (if not already logged in)
npx wrangler login

# 4. Create the Cloudflare Pages project (first time only)
npx wrangler pages project create devvault-landing --production-branch=main

# 5. Deploy the build output
npx wrangler pages deploy out --project-name=devvault-landing --branch=main

# 6. Bind the custom domain
npx wrangler pages domain add devvault-landing dv.01a.in
```

Or from the project root:
```bash
npm run landing:build
npm run landing:deploy
```

---

### Option 3: Automated Continuous Deployment (GitHub Actions)

A dedicated GitHub Actions workflow is provided at [`.github/workflows/deploy-pages.yml`](../.github/workflows/deploy-pages.yml).

Every commit pushed to `master` affecting `landing/**` triggers an automatic build and deployment.

#### Required Repository Secrets:
Go to your GitHub repository: **Settings** > **Secrets and variables** > **Actions** > **New repository secret**:
- `CLOUDFLARE_API_TOKEN`: Cloudflare API token with **Cloudflare Pages: Edit** permissions.
- `CLOUDFLARE_ACCOUNT_ID`: Your Cloudflare Account ID (found on your Cloudflare dashboard right sidebar).

---

## 🛠️ Project Structure

```text
landing/
├── public/
│   ├── _headers         # Security & caching headers for Cloudflare Pages
│   ├── favicon.png      # Favicon
│   ├── icon.png         # High-res DevVault icon
│   └── vibe-coded-gemini-antigravity.svg # Badge
├── src/
│   └── app/
│       ├── globals.css  # Dark theme, glow borders, terminal grid styles
│       ├── layout.tsx   # Metadata, SEO tags, openGraph, twitter card
│       └── page.tsx     # One-page lander with interactive emulator & playground
├── next.config.ts       # output: 'export' for Cloudflare Pages
├── package.json         # Scripts: dev, build, deploy, deploy:preview
├── tsconfig.json        # TypeScript configuration
└── wrangler.toml        # Cloudflare Pages project configuration
```

---

## 🧪 Testing Locally

To run the Next.js dev server:
```bash
cd landing
npm run dev
# Opens http://localhost:3000
```

To test the production static export:
```bash
cd landing
npm run build
npx serve out
```
