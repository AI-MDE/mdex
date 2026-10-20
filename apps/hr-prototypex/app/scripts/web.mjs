// The pages' web server: the built pages (frontend/dist) at BASE_PATH, and `config.json`, which tells
// the pages' data-access module (frontend/src/data.ts) where the MDE runtime is. The runtime (`mde
// runtime`) holds the records and enforces the design, and writes its log to app/logs/runtime.log.
//
// One exception, until the approvals move onto the runtime: the assignment approval service
// (backend/assignment-requests.mjs, /assignment-requests) is served here, on PostgreSQL only, with
// its own SQL and transactions, and trusts the demo role and person the page names (x-role,
// x-person). It confirms a commitment by writing the assignment itself, which is why the runtime's
// ProjectAssignment.create refuses every role (rule assignment-approval-required).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {assignmentRequests} from '../backend/assignment-requests.mjs';
import {config,appDir,runtimeSource} from './config.mjs';

const dist = path.join(appDir, 'frontend/dist');
const requests = config.postgres ? assignmentRequests(new pg.Pool(config.db)) : null;
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon'};

function send(res, status, type, body) { res.writeHead(status, {'Content-Type': type, 'X-Content-Type-Options': 'nosniff'}); res.end(body); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') { res.writeHead(302, {Location: config.base}); return res.end(); }
  if (!url.pathname.startsWith(config.base)) return send(res, 404, 'text/plain', 'Not found');
  const rel = decodeURIComponent(url.pathname.slice(config.base.length));
  if(rel==='assignment-requests'||rel.startsWith('assignment-requests/')){
    try{
      if(!requests)throw Object.assign(new Error('Assignment approvals require the local PostgreSQL store.'),{status:503});
      const role=String(req.headers['x-role']||''),actor=String(req.headers['x-person']||'');
      let result;
      if(req.method==='GET'&&rel==='assignment-requests/options')result=await requests.options(role);
      else if(req.method==='GET'&&rel==='assignment-requests')result=await requests.list(role,actor);
      else if(req.method==='POST'){
        let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>16384)throw Object.assign(new Error('Request too large.'),{status:413});}
        let input;try{input=JSON.parse(raw);}catch{throw Object.assign(new Error('Invalid JSON.'),{status:400});}
        if(!input||typeof input!=='object'||Array.isArray(input))throw Object.assign(new Error('Expected an object.'),{status:400});
        if(rel==='assignment-requests')result=await requests.submit(input,role);
        else if(/^assignment-requests\/[0-9a-f-]+\/decision$/i.test(rel))result=await requests.decide(rel.split('/')[1],input,role,actor);
        else throw Object.assign(new Error('Not found.'),{status:404});
      }else throw Object.assign(new Error('Method not allowed.'),{status:405});
      return send(res,200,TYPES['.json'],JSON.stringify(result));
    }catch(e){return send(res,e.status||500,TYPES['.json'],JSON.stringify({message:e.status?e.message:'The request could not be completed.'}));}
  }
  if (rel === 'config.json') return send(res, 200, TYPES['.json'], JSON.stringify(runtimeSource()));
  const file = path.resolve(dist, rel);
  if (rel && file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    return send(res, 200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
  }
  send(res, 200, TYPES['.html'], fs.readFileSync(path.join(dist, 'index.html')));   // the pages route themselves
});
server.listen(config.port, config.host, () => console.log(`HR-Prototype pages ready at ${config.url}, data from the MDE runtime (${runtimeSource().runtime})`));
