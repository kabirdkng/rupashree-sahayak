#!/usr/bin/env node
/**
 * Local environment doctor. Read-only: never migrates, seeds, or writes rows.
 * Run after copying .env.example, and whenever the stack behaves unexpectedly.
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv, portFromUrl, resolvePorts, style } from './env.mjs';

const results = [];
const record = (level, label, detail) => results.push({ level, label, detail });
const ok = (label, detail) => record('ok', label, detail);
const info = (label, detail) => record('info', label, detail);
const warn = (label, detail) => record('warn', label, detail);
const fail = (label, detail) => record('fail', label, detail);

const SAMPLE_SECRETS = new Set([
  'change-me',
  'change-me-to-a-long-random-string',
  'put-a-long-random-string-here',
]);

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

function isPortFree(port) {
  return Promise.all([checkTcp('127.0.0.1', port, 1000), checkTcp('::1', port, 1000)]).then(
    ([v4, v6]) => !v4 && !v6,
  );
}

async function responds(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok || response.status < 500;
  } catch {
    return false;
  }
}

function parseDatabaseUrl(value) {
  try {
    const url = new URL(value);
    return {
      host: url.hostname,
      port: Number(url.port || 5432),
      database: url.pathname.replace(/^\//, ''),
      user: decodeURIComponent(url.username),
    };
  } catch {
    return undefined;
  }
}

async function loadPg() {
  try {
    const apiRequire = createRequire(path.join(ROOT, 'apps/api/package.json'));
    const resolved = apiRequire.resolve('pg');
    const imported = await import(pathToFileURL(resolved).href);
    return imported.Client ?? imported.default?.Client;
  } catch {
    return undefined;
  }
}

async function pgQuery(Client, connectionString, sql) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    return await client.query(sql);
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  console.log(`\n${style.bold('রূপশ্রী সহায়ক · local doctor')}\n`);

  const { env, fileExists, file } = loadEnv();
  const { webPort, apiPort } = resolvePorts(env);

  if (fileExists) ok('.env', path.relative(ROOT, file));
  else fail('.env missing', 'cp .env.example .env, then fill in passwords');

  const nodeMajor = Number(process.version.replace(/^v/, '').split('.')[0]);
  if (nodeMajor >= 20) info('Node', `${process.version} (CI runs 22)`);
  else fail('Node too old', `${process.version}; use Node 20 or newer (.nvmrc is 22)`);

  try {
    const pnpmVersion = execFileSync('pnpm', ['-v'], { encoding: 'utf8' }).trim();
    ok('pnpm', pnpmVersion);
  } catch {
    fail('pnpm missing', 'install pnpm 9+ (see packageManager in package.json)');
  }

  const required = [
    'POSTGRES_PASSWORD',
    'APP_DB_PASSWORD',
    'DATABASE_URL',
    'DATABASE_ADMIN_URL',
    'JWT_SECRET',
    'WEB_ORIGIN',
    'NEXT_PUBLIC_API_URL',
  ];
  const missing = required.filter((key) => !env[key]);
  if (missing.length) fail('Required env vars', `missing: ${missing.join(', ')}`);
  else ok('Required env vars', 'present');

  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) {
    warn('JWT_SECRET length', `${env.JWT_SECRET.length} chars; production requires 32+`);
  } else if (env.JWT_SECRET && SAMPLE_SECRETS.has(env.JWT_SECRET)) {
    fail('JWT_SECRET is a sample', 'generate one with: openssl rand -hex 32');
  } else if (env.JWT_SECRET) {
    ok('JWT_SECRET length', `${env.JWT_SECRET.length} chars`);
  }

  const appUrl = parseDatabaseUrl(env.DATABASE_URL);
  const adminUrl = parseDatabaseUrl(env.DATABASE_ADMIN_URL);

  if (env.DATABASE_URL && env.DATABASE_ADMIN_URL) {
    if (env.DATABASE_URL === env.DATABASE_ADMIN_URL) {
      fail(
        'RLS misconfiguration',
        'DATABASE_URL and DATABASE_ADMIN_URL are identical; the app would bypass RLS',
      );
    } else if (appUrl && adminUrl && appUrl.user === adminUrl.user) {
      fail(
        'RLS misconfiguration',
        `both URLs connect as "${appUrl.user}"; the app role must differ from the owner`,
      );
    } else {
      ok('Database roles', `${appUrl?.user ?? '?'} (app) vs ${adminUrl?.user ?? '?'} (admin)`);
    }
  }

  if (appUrl && apiUrlMismatch(env, apiPort)) {
    warn(
      'API port mismatch',
      `NEXT_PUBLIC_API_URL=${env.NEXT_PUBLIC_API_URL} but API port is ${apiPort}`,
    );
  }
  if (env.WEB_ORIGIN && portFromUrl(env.WEB_ORIGIN) && portFromUrl(env.WEB_ORIGIN) !== webPort) {
    warn('Web port mismatch', `WEB_ORIGIN=${env.WEB_ORIGIN} but WEB_PORT resolves to ${webPort}`);
  }

  if (appUrl) {
    const reachable = await checkTcp(appUrl.host, appUrl.port);
    if (reachable) {
      ok('Postgres TCP', `${appUrl.host}:${appUrl.port}`);
    } else {
      warn(
        'Postgres not reachable',
        `${appUrl.host}:${appUrl.port}; start it with pnpm db:up (or pnpm dev)`,
      );
    }

    if (reachable) {
      const Client = await loadPg();
      if (!Client) {
        warn('Database query checks skipped', 'pg is not installed; run pnpm install');
      } else {
        await databaseChecks(Client, env);
      }
    }
  }

  const redisUrl = env.REDIS_URL;
  if (!redisUrl) {
    info('Redis', 'not configured; AI jobs run inline');
  } else {
    try {
      const url = new URL(redisUrl);
      const reachable = await checkTcp(url.hostname, Number(url.port || 6379));
      if (reachable) ok('Redis TCP', `${url.hostname}:${url.port || 6379}`);
      else warn('Redis not reachable', 'optional; jobs fall back to inline');
    } catch {
      warn('REDIS_URL invalid', 'expected redis://host:port');
    }
  }

  const webFree = await isPortFree(webPort);
  if (webFree) {
    ok('Web port free', String(webPort));
  } else if (await responds(`http://localhost:${webPort}/login`)) {
    info('Web port in use', `${webPort} already serves /login; reuse or stop it`);
  } else {
    fail('Web port in use', `${webPort} is taken by another process; set WEB_PORT`);
  }

  const apiFree = await isPortFree(apiPort);
  if (apiFree) {
    ok('API port free', String(apiPort));
  } else if (await responds(`http://localhost:${apiPort}/health`)) {
    info('API port in use', `${apiPort} already serves /health; reuse or stop it`);
  } else {
    fail('API port in use', `${apiPort} is taken by another process; set API_PORT`);
  }

  if (!webFree && (await responds(`http://localhost:${webPort}/login`))) {
    info('Web app', `http://localhost:${webPort}`);
  }
  if (!apiFree && (await responds(`http://localhost:${apiPort}/health`))) {
    info('API', `http://localhost:${apiPort}/health`);
  }

  print(results);

  const failures = results.filter((item) => item.level === 'fail').length;
  const warnings = results.filter((item) => item.level === 'warn').length;
  const passes = results.filter((item) => item.level === 'ok').length;

  const summary = `${passes} ok, ${warnings} warning${warnings === 1 ? '' : 's'}, ${failures} failure${failures === 1 ? '' : 's'}`;
  console.log(
    `\n${failures ? style.red(summary) : warnings ? style.yellow(summary) : style.green(summary)}\n`,
  );
  process.exitCode = failures ? 1 : 0;
}

function apiUrlMismatch(env, apiPort) {
  if (!env.NEXT_PUBLIC_API_URL) return false;
  return portFromUrl(env.NEXT_PUBLIC_API_URL) !== apiPort;
}

async function databaseChecks(Client, env) {
  try {
    const app = await pgQuery(
      Client,
      env.DATABASE_URL,
      'select current_user as user, current_database() as db',
    );
    const admin = await pgQuery(Client, env.DATABASE_ADMIN_URL, 'select current_user as user');
    const appUser = app.rows[0]?.user;
    const adminUser = admin.rows[0]?.user;
    const db = app.rows[0]?.db;

    ok('Database connection', `${appUser}@${db}`);

    if (appUser === adminUser) {
      fail(
        'RLS would not apply',
        `app and admin both connect as "${appUser}"; the owner bypasses RLS`,
      );
    } else {
      ok('RLS role boundary', `${appUser} != ${adminUser}`);
    }

    const tables = await pgQuery(
      Client,
      env.DATABASE_URL,
      `select to_regclass('public.applications') as applications,
              to_regclass('public.application_events') as events`,
    );
    if (!tables.rows[0]?.applications) {
      warn('Migrations not applied', 'run pnpm db:migrate');
      return;
    }
    if (!tables.rows[0]?.events) {
      warn('Events table missing', 'run pnpm db:migrate');
    } else {
      ok('Schema', 'applications and events present');
    }

    const rls = await pgQuery(
      Client,
      env.DATABASE_URL,
      `select c.relrowsecurity as enabled
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'applications'`,
    );
    if (rls.rows[0] && !rls.rows[0].enabled) {
      fail('Row-level security off', 'applications has RLS disabled');
    } else if (rls.rows[0]) {
      ok('Row-level security', 'enabled on applications');
    }

    if (tables.rows[0].events) {
      const grants = await pgQuery(
        Client,
        env.DATABASE_URL,
        `select has_table_privilege(current_user, 'public.application_events', 'UPDATE') as can_update,
                has_table_privilege(current_user, 'public.application_events', 'DELETE') as can_delete`,
      );
      if (grants.rows[0]?.can_update || grants.rows[0]?.can_delete) {
        fail('Append-only history', 'the app role can UPDATE or DELETE application_events');
      } else {
        ok('Append-only history', 'application_events is insert-only for the app role');
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail('Database login failed', message);
  }
}

function print(items) {
  const mark = {
    ok: style.green('✓'),
    info: style.cyan('i'),
    warn: style.yellow('!'),
    fail: style.red('✗'),
  };
  const width = Math.max(...items.map((item) => item.label.length));
  for (const item of items) {
    const label = item.label.padEnd(width);
    console.log(`  ${mark[item.level]} ${label}  ${style.dim(item.detail ?? '')}`);
  }
}

main().catch((error) => {
  console.error(style.red(`doctor crashed: ${error instanceof Error ? error.stack : error}`));
  process.exitCode = 1;
});
