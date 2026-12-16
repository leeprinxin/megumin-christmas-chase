import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const root = process.cwd();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json; charset=utf-8', '.moc3': 'application/octet-stream', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const path = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (path !== root && !path.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    if (!(await stat(path)).isFile()) throw new Error('Missing file');
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(await readFile(path));
  } catch {
    res.writeHead(404).end('Not found');
  }
});
const port = Number(process.env.PORT || 5173);
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`連接埠 ${port} 已被占用，遊戲伺服器可能已經在執行。請直接開啟 http://localhost:${port}，或先關閉另一個伺服器視窗。`);
  } else {
    console.error('伺服器啟動失敗：', error.message);
  }
  process.exit(1);
});
server.listen(port, '0.0.0.0', () => {
  console.log(`惠惠的聖誕禮物保衛戰 http://localhost:${port}`);
});
