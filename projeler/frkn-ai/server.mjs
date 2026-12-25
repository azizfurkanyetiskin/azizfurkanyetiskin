import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAI, handleStatus } from './lib/ai.mjs';

// Development/local production server without npm dependencies.
// This is separate from Vercel API functions; both use the same AI core.
const root = fileURLToPath(new URL('.', import.meta.url));
const publicFiles = new Map([['/','index.html'],['/index.html','index.html'],['/studio','index.html'],['/studio/','index.html'],['/styles.css','styles.css'],['/app.js','app.js'],['/assets/favicon.svg','assets/favicon.svg']]);
const mimes = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const port = Number(process.env.PORT || 3000);
createServer(async (req,res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/api/ai') return void await handleAI(req,res);
    if (path === '/api/status') return void handleStatus(req,res);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const file = publicFiles.get(path);
    if (!file) { res.writeHead(404); return res.end('Not found'); }
    const fullPath = resolve(root,file);
    if (!fullPath.startsWith(resolve(root)+sep)) {res.writeHead(403);return res.end();}
    const data = await readFile(fullPath);
    res.writeHead(200,{'Content-Type':mimes[extname(fullPath)],'Content-Length':data.length,'Cache-Control':file.endsWith('.html')?'no-cache':'public, max-age=1800','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"});
    res.end(req.method === 'HEAD'?undefined:data);
  } catch {res.writeHead(500);res.end('Internal server error');}
}).listen(port, process.env.HOST || '127.0.0.1', () => console.log(`FRKN AI running on http://localhost:${port}`));
