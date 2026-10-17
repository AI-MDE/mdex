// The web server for SERVER_SOURCE=runtime: the built pages (frontend/dist) at BASE_PATH, and
// `config.json`, which tells the pages' data-access module (frontend/src/data.ts) to call the MDE
// runtime. There is no backend and no database: the runtime (served by the Workbench) holds the data
// and enforces the design, and writes its log to app/logs/runtime.log.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {config,appDir,runtimeSource} from './config.mjs';

const dist = path.join(appDir, 'frontend/dist');
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon'};

function send(res, status, type, body) { res.writeHead(status, {'Content-Type': type, 'X-Content-Type-Options': 'nosniff'}); res.end(body); }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') { res.writeHead(302, {Location: config.base}); return res.end(); }
  if (!url.pathname.startsWith(config.base)) return send(res, 404, 'text/plain', 'Not found');
  const rel = decodeURIComponent(url.pathname.slice(config.base.length));
  if (rel === 'config.json') return send(res, 200, TYPES['.json'], JSON.stringify(runtimeSource()));
  const file = path.resolve(dist, rel);
  if (rel && file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    return send(res, 200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
  }
  send(res, 200, TYPES['.html'], fs.readFileSync(path.join(dist, 'index.html')));   // the pages route themselves
});
server.listen(config.port, config.host, () => console.log(`HR-Prototype pages ready at ${config.url}, data from the MDE runtime (${runtimeSource().runtime})`));
