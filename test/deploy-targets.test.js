import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldDeploy, relevantFiles } from '../scripts/deploy-targets.js';

const cases = [
  ['saas', ['public/saas.css'], true],
  ['saas', ['public/saas.js', 'public/saas.html'], true],
  ['saas', ['cloudflare/saas-worker.js'], true],
  ['saas', ['server/crypto.js'], true],
  ['saas', ['cloudflare/saas-migrations/0002_x.sql'], true],
  ['saas', ['plugin/ideapress/ideapress.php'], true],
  ['saas', ['docs/architecture.md'], false],
  ['saas', ['README.md'], false],
  ['saas', ['.github/workflows/ci.yml'], false],
  ['personal', ['cloudflare/worker.js'], true],
  ['personal', ['cloudflare/migrations/0009_x.sql'], true],
  ['personal', ['public/style.css'], true],
  ['personal', ['docs/architecture.md'], false],
];

for (const [target, changed, expected] of cases) {
  test(`${target}: ${changed.join(', ')} -> deploy=${expected}`, () => {
    assert.equal(shouldDeploy(target, changed).deploy, expected);
  });
}

test('workflow_dispatch on main always deploys', () => {
  assert.equal(shouldDeploy('saas', [], { dispatch: true }).deploy, true);
  assert.equal(shouldDeploy('personal', [], { dispatch: true }).deploy, true);
});

test('a UI: commit that edits SaaS assets still deploys the SaaS Worker', () => {
  // Regression for the skipped SaaS deployment of f353d53.
  assert.equal(shouldDeploy('saas', ['public/saas.css', 'public/selects.js', 'public/style.css']).deploy, true);
});

test('a SaaS: commit with only docs deploys nothing', () => {
  assert.equal(shouldDeploy('saas', ['docs/releases/v1.0.0.md']).deploy, false);
  assert.equal(shouldDeploy('personal', ['docs/releases/v1.0.0.md']).deploy, false);
});

test('the two Workers stay independent', () => {
  assert.equal(shouldDeploy('personal', ['cloudflare/saas-worker.js']).deploy, true);
  assert.equal(shouldDeploy('saas', ['cloudflare/worker.js']).deploy, true);
  assert.deepEqual(relevantFiles('saas', ['cloudflare/wrangler.saas.example.jsonc', 'cloudflare/wrangler.example.jsonc']), ['cloudflare/wrangler.saas.example.jsonc']);
});

test('changed paths are de-duplicated and sorted', () => {
  assert.deepEqual(relevantFiles('saas', ['public/saas.js', 'public/saas.js', ' public/saas.css ']), ['public/saas.css', 'public/saas.js']);
});
