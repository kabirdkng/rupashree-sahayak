#!/usr/bin/env node
// GitHub push webhook for the Rupashree API. Node 20+, no dependencies.
//
// Listens on 127.0.0.1:4002 (reached through Caddy at /rupashree-hook), verifies the
// HMAC-SHA256 signature, and starts /opt/rupashree/deploy.sh for refs/heads/main.
// Request bodies and secrets are never logged; only the event, ref, and commit sha.
import { spawn } from 'node:child_process';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { closeSync, openSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const HOST = process.env.WEBHOOK_HOST || '127.0.0.1';
const PORT = Number(process.env.WEBHOOK_PORT || 4002);
const SECRET = process.env.WEBHOOK_SECRET || '';
const APP_DIR = process.env.APP_DIR || '/opt/rupashree';
const DEPLOY_SCRIPT = process.env.DEPLOY_SCRIPT || path.join(APP_DIR, 'deploy.sh');
const DEPLOY_LOG = process.env.DEPLOY_LOG || path.join(APP_DIR, 'deploy.log');
const MAX_BODY_BYTES = 1024 * 1024;
const MAIN_REF = 'refs/heads/main';

function signatureMatches(rawBody, header) {
  if (!SECRET) return false;
  if (typeof header !== 'string') return false;
  const prefix = 'sha256=';
  if (!header.startsWith(prefix)) return false;
  const provided = Buffer.from(header.slice(prefix.length), 'hex');
  const expected = createHmac('sha256', SECRET).update(rawBody).digest();
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function startDeploy() {
  let logFd;
  try {
    logFd = openSync(DEPLOY_LOG, 'a', 0o640);
  } catch (error) {
    console.error(`webhook: cannot open deploy log: ${error.message}`);
    return;
  }
  // The deploy script reads its own env file through compose; do not hand it the secret.
  const env = { ...process.env };
  delete env.WEBHOOK_SECRET;
  try {
    const child = spawn(DEPLOY_SCRIPT, [], {
      cwd: APP_DIR,
      detached: true,
      stdio: ['ignore', logFd, logFd],
      env,
    });
    child.on('error', (error) => console.error(`webhook: deploy spawn failed: ${error.message}`));
    child.unref();
  } catch (error) {
    console.error(`webhook: deploy spawn failed: ${error.message}`);
  } finally {
    closeSync(logFd);
  }
}

function handleDelivery(request, response, rawBody) {
  const event = String(request.headers['x-github-event'] || 'unknown');
  const signature = request.headers['x-hub-signature-256'];

  if (!signatureMatches(rawBody, Array.isArray(signature) ? signature[0] : signature)) {
    console.warn(`webhook: rejected delivery event=${event} reason=bad-signature`);
    send(response, 401, { error: 'invalid signature' });
    return;
  }

  let payload;
  try {
    payload = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : {};
  } catch {
    console.warn(`webhook: rejected delivery event=${event} reason=bad-json`);
    send(response, 400, { error: 'invalid json' });
    return;
  }

  const ref = typeof payload.ref === 'string' ? payload.ref : '';
  const commit = typeof payload.after === 'string' ? payload.after : '';

  if (event !== 'push' || ref !== MAIN_REF) {
    console.log(`webhook: ignored event=${event} ref=${ref || 'none'}`);
    send(response, 202, { queued: false, reason: 'ignored' });
    return;
  }

  console.log(`webhook: queueing deploy ref=${ref} commit=${commit || 'unknown'}`);
  send(response, 202, { queued: true });
  startDeploy();
}

const server = createServer((request, response) => {
  const pathname = new URL(request.url || '/', `http://${HOST}:${PORT}`).pathname;

  if (request.method === 'GET' && pathname === '/health') {
    response.writeHead(204).end();
    return;
  }

  if (request.method !== 'POST') {
    send(response, 405, { error: 'method not allowed' });
    return;
  }

  const chunks = [];
  let size = 0;
  let tooLarge = false;

  request.on('data', (chunk) => {
    if (tooLarge) return;
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      tooLarge = true;
      console.warn('webhook: rejected delivery reason=body-too-large');
      send(response, 413, { error: 'payload too large' });
      request.destroy();
      return;
    }
    chunks.push(chunk);
  });

  request.on('end', () => {
    if (tooLarge) return;
    try {
      handleDelivery(request, response, Buffer.concat(chunks));
    } catch (error) {
      console.error(`webhook: delivery handler failed: ${error.message}`);
      if (!response.headersSent) send(response, 500, { error: 'internal error' });
    }
  });

  request.on('error', (error) => {
    if (!tooLarge) console.warn(`webhook: request error: ${error.message}`);
  });
});

server.on('clientError', (_error, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

server.listen(PORT, HOST, () => {
  console.log(`webhook: listening on http://${HOST}:${PORT}`);
  if (!SECRET) console.warn('webhook: WEBHOOK_SECRET is not set; every delivery is rejected');
  console.log(`webhook: deploy script ${DEPLOY_SCRIPT}, log ${DEPLOY_LOG}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`webhook: ${signal} received, closing`);
    server.close(() => process.exit(0));
  });
}
