// Zero-dependency static server for local preview: npm run serve
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.md': 'text/plain', '.json': 'application/json', '.png': 'image/png' };
createServer(async (req, res) => {
  const path = normalize(join(process.cwd(), req.url === '/' ? 'index.html' : req.url.split('?')[0]));
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(process.env.PORT ?? 4173, () => console.log('PoolScout console on http://localhost:' + (process.env.PORT ?? 4173)));
