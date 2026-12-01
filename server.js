// CampusMart server: serves the site and keeps ALL shared data in one file (data.json).
// No dependencies. Run:  node server.js   (then open http://localhost:3000)
const http = require('http'), fs = require('fs'), path = require('path');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_FILE = path.join(process.env.DATA_DIR || ROOT, 'data.json');
const MAX_BODY = 25 * 1024 * 1024;
const PUBLIC = new Set(['index.html', 'admin.html', 'dashboard.html', 'map.html', 'css', 'js']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

// ---- data file ----
let data;
try { data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
catch { data = { users: [], businesses: [], products: [], admins: [], _v: 0 }; persist(); }
if (typeof data._v !== 'number') data._v = 0;

function persist() { // write to a temp file then rename, so a crash can never leave a half-written data.json
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, DATA_FILE);
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function api(req, res, url) {
  if (url.pathname === '/api/version' && req.method === 'GET') return send(res, 200, { v: data._v });
  if (url.pathname === '/api/data' && req.method === 'GET') return send(res, 200, data);
  if (url.pathname === '/api/data' && req.method === 'PUT') {
    const chunks = []; let size = 0, dead = false;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { dead = true; send(res, 413, { error: 'too large' }); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => {
      if (dead) return;
      let incoming;
      try { incoming = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'bad json' }); }
      if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return send(res, 400, { error: 'bad data' });
      for (const k of ['users', 'businesses', 'products', 'admins']) if (!Array.isArray(incoming[k])) return send(res, 400, { error: 'missing ' + k });
      // Version check + write happen in one synchronous step, so two devices can never overwrite each other:
      // the second one gets a 409 and the app re-reads and retries.
      if (incoming._v !== data._v) return send(res, 409, { error: 'conflict', v: data._v });
      incoming._v = data._v + 1;
      const previous = data; data = incoming;
      try { persist(); } catch (e) { data = previous; console.error('Could not write data.json:', e.message); return send(res, 500, { error: 'write failed' }); }
      send(res, 200, { v: data._v });
    });
    return;
  }
  send(res, 404, { error: 'not found' });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  else if (!path.extname(p) && fs.existsSync(path.join(ROOT, p + '.html'))) p += '.html'; // /admin -> admin.html
  const file = path.normalize(path.join(ROOT, p));
  const rel = path.relative(ROOT, file);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !PUBLIC.has(rel.split(path.sep)[0])) return send(res, 404, 'Not found', 'text/plain');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
    serveStatic(req, res, url);
  } catch (e) { console.error(e); send(res, 500, { error: 'server error' }); }
}).listen(PORT, () => console.log(`CampusMart running on http://localhost:${PORT}  (data file: ${DATA_FILE})`));
