#!/usr/bin/env node
/** Typecheck before pushing. Workspace-wide because shared types cross package lines. */
import { spawnSync } from 'node:child_process';

console.log('pre-push: typechecking all packages');
const result = spawnSync('pnpm', ['-s', 'typecheck'], { stdio: 'inherit' });
if (result.status !== 0) {
  console.error('\nTypecheck failed. Fix it, or bypass once with `git push --no-verify`.');
}
process.exit(result.status ?? 1);
