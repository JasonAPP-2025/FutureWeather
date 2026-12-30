// 本地静态服务器：node serve.mjs  →  http://localhost:5173
// PWA 的 Service Worker 需要 localhost 或 HTTPS 才能生效，直接双击 index.html 无法离线。
// 所有响应 Cache-Control: no-store，避免浏览器 HTTP 缓存把旧 JS/CSS 留在本地。
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 5173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.join(root, rel);
  if (!file.startsWith(root)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("404 Not Found");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const headers = { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": "no-store" };
    if (rel === "sw.js") headers["Service-Worker-Allowed"] = "/";
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(port, () => {
  console.log(`未来天气已启动：http://localhost:${port}`);
});
