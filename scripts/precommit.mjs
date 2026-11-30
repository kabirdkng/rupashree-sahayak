#!/usr/bin/env node
/** Format and lint staged files. Installed by scripts/install-hooks.mjs. */
import { execFileSync } from 'node:child_process';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
process.chdir(root);

const staged = execFileSync(
  'git',
  ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean);

if (staged.length === 0) process.exit(0);

const LINTABLE = /\.(c|m)?[jt]sx?$/;

function run(command, args, label) {
  try {
    execFileSync(command, args, { stdio: 'inherit' });
  } catch {
    console.error(`\n${label} failed. Fix the file and stage it again.`);
    process.exit(1);
  }
}

console.log(`pre-commit: formatting ${staged.length} staged file(s)`);
run('pnpm', ['exec', 'prettier', '--write', '--ignore-unknown', '--', ...staged], 'prettier');

const lintFiles = staged.filter((file) => LINTABLE.test(file));
if (lintFiles.length) {
  console.log(`pre-commit: linting ${lintFiles.length} staged source file(s)`);
  run('pnpm', ['exec', 'eslint', '--fix', '--', ...lintFiles], 'eslint');
}

execFileSync('git', ['add', '--', ...staged], { stdio: 'inherit' });
