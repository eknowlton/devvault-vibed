#!/usr/bin/env node

/**
 * DevVault GitHub Branch Protection Utility
 *
 * Configures (or inspects) GitHub branch protection rules on master/main so
 * PRs cannot be merged until all required CI and PR versioning workflows pass.
 *
 * Zero-dependency ESM script using Node's built-in fetch and git CLI.
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');

export const DEFAULT_REQUIRED_CHECKS = [
  'Typecheck & Unit Tests',
  'Ensure PR Version Is Updated',
];

/**
 * Parse GitHub owner/repo from a remote URL (SSH or HTTPS).
 * @param {string} remoteUrl
 * @returns {{ owner: string, repo: string } | null}
 */
export function parseGitHubRepoFromRemote(remoteUrl) {
  const trimmed = String(remoteUrl || '').trim();
  const match = trimmed.match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

/**
 * Build the GitHub REST API branch protection payload.
 * @param {{
 *   requiredChecks?: string[],
 *   strict?: boolean,
 *   enforceAdmins?: boolean,
 *   approvingReviewCount?: number,
 *   requireConversationResolution?: boolean,
 * }} [options]
 */
export function buildBranchProtectionPayload(options = {}) {
  const {
    requiredChecks = DEFAULT_REQUIRED_CHECKS,
    strict = true,
    enforceAdmins = true,
    approvingReviewCount = 0,
    requireConversationResolution = false,
  } = options;

  return {
    required_status_checks: {
      strict: Boolean(strict),
      // app_id: -1 allows both native GitHub Actions check runs and commit statuses
      // (needed if pr-version-bump pushes via GITHUB_TOKEN without a PAT).
      checks: requiredChecks.map((context) => ({
        context,
        app_id: -1,
      })),
    },
    enforce_admins: Boolean(enforceAdmins),
    required_pull_request_reviews:
      approvingReviewCount > 0
        ? {
            dismiss_stale_reviews: true,
            require_code_owner_reviews: false,
            required_approving_review_count: approvingReviewCount,
          }
        : null,
    restrictions: null,
    required_linear_history: false,
    allow_force_pushes: false,
    allow_deletions: false,
    block_creations: false,
    required_conversation_resolution: Boolean(requireConversationResolution),
    lock_branch: false,
    allow_fork_symlinks: false,
  };
}

function resolveRepoSlug(explicitRepo) {
  if (explicitRepo) {
    const [owner, repo] = String(explicitRepo).split('/');
    if (owner && repo) return { owner, repo };
  }
  try {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    }).trim();
    const parsed = parseGitHubRepoFromRemote(remote);
    if (parsed) return parsed;
  } catch {
    // Fall back to canonical repo slug
  }
  return { owner: 'eknowlton', repo: 'devvault-vibed' };
}

async function githubRequest(method, apiPath, token, body) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'devvault-branch-protection-cli',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { message: text };
  }
  return { status: res.status, ok: res.ok, data: json };
}

function parseCliArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printUsage() {
  console.log(`Usage: node scripts/branch-protection.mjs <command> [options]

Commands:
  apply [--branch master,main] [--repo owner/name] [--approvals 0] [--no-enforce-admins] [--dry-run]
        Apply branch protection rules requiring PR workflows to pass before merging.
  check [--branch master,main] [--repo owner/name]
        Inspect current GitHub branch protection rules on target branches.
  print [--approvals 0] [--no-enforce-admins]
        Print the branch protection JSON payload and gh CLI command.
`);
}

async function main() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const command = positional[0] || 'print';

  if (flags.help || !['apply', 'check', 'print'].includes(command)) {
    printUsage();
    process.exit(flags.help ? 0 : 1);
  }

  const { owner, repo } = resolveRepoSlug(flags.repo);
  const branches = String(flags.branch || 'master,main')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);

  const payload = buildBranchProtectionPayload({
    enforceAdmins: !flags['no-enforce-admins'],
    approvingReviewCount: flags.approvals ? Number(flags.approvals) : 0,
    requireConversationResolution: Boolean(flags['require-conversations']),
  });

  if (command === 'print' || flags['dry-run']) {
    console.log(`Repository: ${owner}/${repo}`);
    console.log(`Branches  : ${branches.join(', ')}`);
    console.log('\nBranch protection payload:');
    console.log(JSON.stringify(payload, null, 2));
    console.log('\nEquivalent GitHub CLI command:');
    for (const branch of branches) {
      console.log(
        `  gh api -X PUT /repos/${owner}/${repo}/branches/${branch}/protection --input - <<'EOF'\n${JSON.stringify(payload, null, 2)}\nEOF`
      );
    }
    if (command === 'print' || flags['dry-run']) return;
  }

  const token =
    process.env.BRANCH_ADMIN_TOKEN ||
    process.env.RELEASE_TOKEN ||
    process.env.GH_TOKEN ||
    process.env.GITHUB_TOKEN ||
    '';

  if (!token) {
    console.error(
      'Missing GitHub token. Set BRANCH_ADMIN_TOKEN, RELEASE_TOKEN, GH_TOKEN, or GITHUB_TOKEN with repository admin permissions.'
    );
    process.exit(1);
  }

  for (const branch of branches) {
    const branchRes = await githubRequest('GET', `/repos/${owner}/${repo}/branches/${branch}`, token);
    if (branchRes.status === 404) {
      console.log(`ℹ Branch "${branch}" does not exist on ${owner}/${repo}; skipping.`);
      continue;
    }
    if (!branchRes.ok) {
      console.error(`✖ Failed to inspect branch "${branch}" (HTTP ${branchRes.status}): ${branchRes.data?.message}`);
      process.exit(1);
    }

    if (command === 'check') {
      const prot = await githubRequest('GET', `/repos/${owner}/${repo}/branches/${branch}/protection`, token);
      if (prot.status === 404) {
        console.log(`⚠ Branch "${branch}" is NOT protected.`);
      } else if (!prot.ok) {
        console.error(`✖ Failed to read protection for "${branch}" (HTTP ${prot.status}): ${prot.data?.message}`);
        process.exit(1);
      } else {
        const contexts =
          prot.data?.required_status_checks?.checks?.map((c) => c.context) ||
          prot.data?.required_status_checks?.contexts ||
          [];
        console.log(`✔ Branch "${branch}" protection active:`);
        console.log(`  - strict up-to-date : ${Boolean(prot.data?.required_status_checks?.strict)}`);
        console.log(`  - required checks   : ${contexts.join(', ') || '(none)'}`);
        console.log(`  - enforce_admins    : ${Boolean(prot.data?.enforce_admins?.enabled)}`);
      }
      continue;
    }

    if (command === 'apply') {
      const putRes = await githubRequest(
        'PUT',
        `/repos/${owner}/${repo}/branches/${branch}/protection`,
        token,
        payload
      );
      if (!putRes.ok) {
        console.error(
          `✖ Failed to apply branch protection on "${branch}" (HTTP ${putRes.status}): ${putRes.data?.message}`
        );
        if (putRes.status === 403) {
          console.error(
            '  Hint: The token needs repository Administration: Read and write permission (use a PAT in BRANCH_ADMIN_TOKEN or configure Settings > Branches in GitHub).'
          );
        }
        process.exit(1);
      }
      console.log(`✔ Applied branch protection on ${owner}/${repo}:${branch} requiring: ${DEFAULT_REQUIRED_CHECKS.join(', ')}`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
