#!/usr/bin/env node
/**
 * Local dev runner: ensures Postgres/Redis are up, builds shared once, then starts
 * the shared watcher, API, and web app with ports from .env.
 *
 * Flags: --no-docker --migrate --no-web --no-api
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { ROOT, loadEnv, resolvePorts, style } from './env.mjs';

const flags = new Set(process.argv.slice(2));
const useDocker = !flags.has('--no-docker');
const runMigrate = flags.has('--migrate');
const runWeb = !flags.has('--no-web');
const runApi = !flags.has('--no-api');

const { env, fileExists } = loadEnv();
const { webPort, apiPort } = resolvePorts(env);

if (!fileExists) {
  console.error(style.red('No .env found. Copy .env.example to .env and fill in the passwords.'));
  process.exit(1);
}

function parseDbUrl(value) {
  try {
    const url = new URL(value);
    return { host: url.hostname, port: Number(url.port || 5432) };
  } catch {
    return undefined;
  }
}

function checkTcp(host, port, timeout = 1500) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (reachable) => {
      socket.destroy();
      resolve(reachable);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

async function responds(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok || response.status < 500;
  } catch {
    return false;
  }
}

function run(command, args, label) {
  console.log(style.dim(`\n$ ${label ?? `${command} ${args.join(' ')}`}`));
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: childEnv });
  if (result.status !== 0) {
    console.error(style.red(`\n${label ?? command} failed (exit ${result.status ?? 'signal'}).`));
    process.exit(result.status ?? 1);
  }
}

const dbUrl = parseDbUrl(env.DATABASE_URL);
if (!dbUrl) {
  console.error(style.red('DATABASE_URL is missing or invalid in .env.'));
  process.exit(1);
}

const childEnv = {
  ...process.env,
  PORT: String(apiPort),
  API_PORT: String(apiPort),
  WEB_PORT: String(webPort),
  WEB_ORIGIN: `http://localhost:${webPort}`,
  NEXT_PUBLIC_API_URL: `http://localhost:${apiPort}`,
};

console.log(`\n${style.bold('রূপশ্রী সহায়ক · dev')}`);
console.log(style.dim(`  web  http://localhost:${webPort}`));
console.log(style.dim(`  api  http://localhost:${apiPort}`));
console.log(style.dim(`  db   ${dbUrl.host}:${dbUrl.port}\n`));

let dbReachable = await checkTcp(dbUrl.host, dbUrl.port);
if (!dbReachable && useDocker) {
  console.log(style.yellow('Postgres is not reachable; starting Docker services...'));
  run(
    'docker',
    ['compose', 'up', '-d', '--wait', 'postgres', 'redis'],
    'docker compose up -d --wait',
  );
  dbReachable = await checkTcp(dbUrl.host, dbUrl.port);
}
if (!dbReachable) {
  console.error(
    style.red(
      `\nPostgres is still unreachable at ${dbUrl.host}:${dbUrl.port}.\n` +
        'Start it with `pnpm db:up`, check POSTGRES_PORT, or run `pnpm run doctor`.',
    ),
  );
  process.exit(1);
}

if (env.REDIS_URL) {
  try {
    const redis = new URL(env.REDIS_URL);
    const redisReachable = await checkTcp(redis.hostname, Number(redis.port || 6379));
    if (!redisReachable) {
      console.log(style.yellow('Redis is not reachable; AI jobs will run inline.'));
    }
  } catch {
    console.log(style.yellow('REDIS_URL is invalid; AI jobs will run inline.'));
  }
}

if (runMigrate) {
  run('pnpm', ['db:migrate'], 'pnpm db:migrate');
}

const webAlreadyUp = !(await portFree(webPort));
const apiAlreadyUp = !(await portFree(apiPort));

if (runWeb && webAlreadyUp && !(await responds(`http://localhost:${webPort}/login`))) {
  console.error(style.red(`\nPort ${webPort} is in use by another process. Set WEB_PORT in .env.`));
  process.exit(1);
}
if (runApi && apiAlreadyUp && !(await responds(`http://localhost:${apiPort}/health`))) {
  console.error(style.red(`\nPort ${apiPort} is in use by another process. Set API_PORT in .env.`));
  process.exit(1);
}

run('pnpm', ['--filter', '@rupashree/shared', 'build'], 'build shared');

const children = [];
let shuttingDown = false;

function start(name, command, args, cwd = ROOT) {
  const child = spawn(command, args, {
    cwd,
    env: childEnv,
    stdio: 'inherit',
    // Own process group so any grandchildren (watch workers) die with it.
    detached: process.platform !== 'win32',
  });
  child.on('error', (error) => {
    console.error(style.red(`\n[${name}] failed to start: ${error.message}`));
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    if (code === 0 || signal === 'SIGTERM' || signal === 'SIGINT') return;
    console.error(style.red(`\n[${name}] exited with ${signal ?? code}. Stopping the stack.`));
    shutdown(code ?? 1);
  });
  children.push({ name, child });
  return child;
}

function startTool(name, packageDir, binary, args, fallback) {
  const dir = path.join(ROOT, packageDir);
  const local = path.join(dir, 'node_modules', '.bin', binary);
  if (existsSync(local)) {
    start(name, local, args, dir);
    return;
  }
  start(name, fallback.command, fallback.args, dir);
}

function signal(child, name) {
  if (process.platform !== 'win32' && child.pid) {
    try {
      process.kill(-child.pid, name);
      return;
    } catch {
      // Fall through to the direct child if the group is already gone.
    }
  }
  try {
    child.kill(name);
  } catch {
    // Already exited.
  }
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(style.dim('\nStopping dev processes...'));
  for (const { child } of children) signal(child, 'SIGTERM');
  setTimeout(() => {
    for (const { child } of children) signal(child, 'SIGKILL');
    process.exit(code);
  }, 3000);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

startTool(
  'shared',
  'packages/shared',
  'tsc',
  ['-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'],
  {
    command: 'pnpm',
    args: [
      '--filter',
      '@rupashree/shared',
      'exec',
      'tsc',
      '-p',
      'tsconfig.json',
      '--watch',
      '--preserveWatchOutput',
    ],
  },
);

if (runApi && !apiAlreadyUp) {
  startTool('api', 'apps/api', 'tsx', ['watch', 'src/main.ts'], {
    command: 'pnpm',
    args: ['--filter', '@rupashree/api', 'exec', 'tsx', 'watch', 'src/main.ts'],
  });
} else if (runApi && apiAlreadyUp) {
  console.log(style.dim(`API already running on http://localhost:${apiPort}; leaving it alone.`));
} else {
  console.log(style.yellow('Skipping API (--no-api).'));
}

if (runWeb && !webAlreadyUp) {
  startTool('web', 'apps/web', 'next', ['dev', '--port', String(webPort)], {
    command: 'pnpm',
    args: ['--filter', '@rupashree/web', 'exec', 'next', 'dev', '--port', String(webPort)],
  });
} else if (runWeb && webAlreadyUp) {
  console.log(style.dim(`Web already running on http://localhost:${webPort}; leaving it alone.`));
} else if (!runWeb) {
  console.log(style.yellow('Skipping web (--no-web).'));
}

async function portFree(port) {
  const [v4, v6] = await Promise.all([
    checkTcp('127.0.0.1', port, 1000),
    checkTcp('::1', port, 1000),
  ]);
  return !v4 && !v6;
}
