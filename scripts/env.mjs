import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Minimal .env parser: KEY=VALUE, optional export, quotes, # comments. */
export function parseEnv(text) {
  const values = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

/** Merge the root .env with the real process environment. Process env wins. */
export function loadEnv(file = path.join(ROOT, '.env')) {
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  const merged = { ...fromFile, ...process.env };
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined && process.env[key] === undefined) process.env[key] = value;
  }
  return { env: merged, fileExists: existsSync(file), file };
}

export function portFromUrl(value) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  } catch {
    return undefined;
  }
}

export function resolvePorts(env) {
  const webPort = Number(env.WEB_PORT || portFromUrl(env.WEB_ORIGIN) || 3000);
  const apiPort = Number(env.API_PORT || env.PORT || 4000);
  return { webPort, apiPort };
}

export const colors = {
  enabled: process.stdout.isTTY && !process.env.NO_COLOR,
};

export function paint(code, text) {
  if (!colors.enabled) return text;
  return `\u001b[${code}m${text}\u001b[0m`;
}

export const style = {
  bold: (text) => paint('1', text),
  dim: (text) => paint('2', text),
  green: (text) => paint('32', text),
  yellow: (text) => paint('33', text),
  red: (text) => paint('31', text),
  cyan: (text) => paint('36', text),
};
