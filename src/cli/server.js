import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scanRepository } from './scanner.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export async function startServer({
  webRoot,
  initialData = null,
  targetDir = null,
  port = 4173,
  host = '127.0.0.1',
} = {}) {
  let currentData = initialData ?? null;
  let currentTargetDir = targetDir ? path.resolve(targetDir) : null;
  let scannedAt = currentData?.meta?.scannedAt ?? (currentData ? new Date().toISOString() : null);

  const resolvedWebRoot = webRoot ? path.resolve(webRoot) : null;

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(reqUrl.pathname);

      if (req.method === 'GET' && pathname === '/api/arch') {
        if (!currentData) {
          return sendJson(res, 404, { error: 'No architecture data available' });
        }
        return sendJson(res, 200, currentData);
      }

      if (req.method === 'GET' && pathname === '/api/status') {
        return sendJson(res, 200, {
          ok: true,
          targetDir: currentTargetDir,
          project: currentData?.meta?.project ?? null,
          scannedAt: currentData?.meta?.scannedAt ?? scannedAt,
        });
      }

      if (req.method === 'POST' && pathname === '/api/scan') {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON body' });
        }

        const requestedDir = body?.path ? path.resolve(String(body.path)) : currentTargetDir;
        if (!requestedDir) {
          return sendJson(res, 400, { error: 'No target directory specified' });
        }

        let stat;
        try {
          stat = await fs.stat(requestedDir);
        } catch {
          return sendJson(res, 400, { error: `Directory does not exist: ${requestedDir}` });
        }

        if (!stat.isDirectory()) {
          return sendJson(res, 400, { error: `Path is not a directory: ${requestedDir}` });
        }

        try {
          const archData = await scanRepository(requestedDir);
          currentData = archData;
          currentTargetDir = requestedDir;
          scannedAt = archData?.meta?.scannedAt ?? new Date().toISOString();
          return sendJson(res, 200, currentData);
        } catch (err) {
          return sendJson(res, 500, { error: err?.message || 'Failed to scan repository' });
        }
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { error: 'Method Not Allowed' });
      }

      if (!resolvedWebRoot) {
        return sendJson(res, 404, { error: 'Not Found' });
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^[/\\]+/, '');
      const filePath = path.resolve(resolvedWebRoot, relPath);
      const relativeToRoot = path.relative(resolvedWebRoot, filePath);

      if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      try {
        const fileStat = await fs.stat(filePath);
        if (!fileStat.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const content = await fs.readFile(filePath);

        res.writeHead(200, { 'Content-Type': contentType });
        res.end(req.method === 'HEAD' ? undefined : content);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
      }
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal Server Error' });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  return {
    server,
    url: `http://${host}:${actualPort}`,
    port: actualPort,
  };
}
