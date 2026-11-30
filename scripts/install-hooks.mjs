#!/usr/bin/env node
/** Point git at the checked-in hooks. Safe to run in CI or outside a git checkout. */
import { chmodSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { ROOT } from './env.mjs';

if (process.env.CI) process.exit(0);

try {
  execFileSync('git', ['rev-parse', '--git-dir'], { cwd: ROOT, stdio: 'ignore' });
} catch {
  process.exit(0);
}

try {
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: ROOT, stdio: 'inherit' });
  for (const hook of ['pre-commit', 'pre-push']) {
    const file = path.join(ROOT, '.githooks', hook);
    if (existsSync(file)) chmodSync(file, 0o755);
  }
  console.log('git hooks installed (.githooks)');
} catch {
  console.warn('Could not install git hooks. Run: pnpm hooks:install');
}
