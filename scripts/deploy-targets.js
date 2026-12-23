#!/usr/bin/env node
// Decide which Cloudflare Worker a verified commit must deploy.
//
// The decision is made from the files the commit changed, never from its
// message: a `UI:` commit that edits public/saas.css still has to deploy the
// SaaS Worker, and a `SaaS:` commit that only touches docs must deploy nothing.
//
// Usage: node scripts/deploy-targets.js <saas|personal> <changed-file>...
// Prints `deploy=true|false` and `reason=...` as GitHub step outputs when
// GITHUB_OUTPUT is set, and exits 0 for both decisions.

import { appendFileSync } from 'node:fs';

const SHARED = [
  // Runtime modules both Workers import through cloudflare/ and server/.
  /^cloudflare\/(worker|store|oauth|wordpress|workspace-sql|saas-accounts|saas-worker)\.js$/,
  /^server\//,
  /^public\//,
  /^plugin\//,
  /^package(-lock)?\.json$/,
  /^scripts\/(bridge-asset|catalog-contract|cloudflare-deploy)\.js$/,
];

const TARGETS = {
  // ideapress-saas: the SaaS Worker, its Durable Object workspace and its D1 accounts.
  saas: [
    /^cloudflare\/saas-worker\.js$/,
    /^cloudflare\/saas-migrations\//,
    /^cloudflare\/wrangler\.saas\.example\.jsonc$/,
    ...SHARED,
  ],
  // ideapress-mcp: the personal Worker, its D1 database and its migrations.
  personal: [
    /^cloudflare\/migrations\//,
    /^cloudflare\/wrangler\.example\.jsonc$/,
    ...SHARED,
  ],
};

export const targets = Object.keys(TARGETS);

export function filesFor(target) {
  const rules = TARGETS[target];
  if (!rules) throw new Error(`Unknown deploy target: ${target}`);
  return rules;
}

// Returns the files that make `target` production-relevant, sorted and unique.
export function relevantFiles(target, changed) {
  const rules = filesFor(target);
  return [...new Set(changed.map((file) => String(file).trim()).filter(Boolean))]
    .filter((file) => rules.some((rule) => rule.test(file)))
    .sort();
}

export function shouldDeploy(target, changed, { dispatch = false } = {}) {
  filesFor(target);
  if (dispatch) return { deploy: true, files: [], reason: 'workflow_dispatch on main always deploys.' };
  const files = relevantFiles(target, changed);
  if (files.length) {
    return { deploy: true, files, reason: `${files.length} production-relevant file(s) changed for ${target}.` };
  }
  return { deploy: false, files: [], reason: `no production-relevant files changed for ${target}.` };
}

function main(argv) {
  const [target, ...changed] = argv;
  if (!target || !TARGETS[target]) {
    console.error(`Usage: node scripts/deploy-targets.js <${targets.join('|')}> <changed-file>...`);
    process.exit(2);
  }
  const result = shouldDeploy(target, changed, { dispatch: process.env.DEPLOY_DISPATCH === 'true' });
  const lines = [`deploy=${result.deploy}`, `reason=${result.reason}`, `files=${result.files.join(' ')}`];
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
  }
  for (const line of lines) console.log(line);
  if (result.deploy) console.log('Deployment required: ' + result.reason);
  else console.log(`Deployment intentionally skipped: ${result.reason}`);
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/deploy-targets.js')) main(process.argv.slice(2));
