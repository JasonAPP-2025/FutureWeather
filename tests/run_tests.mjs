// 部署 / 交付前的本地回归入口：node tests/run_tests.mjs
// 1) 版本四件套一致性（tests/check-version.mjs）
// 2) 所有 JS 语法检查（node --check）
// 3) 静态站点相对路径与 manifest 自检（GitHub Pages 子路径部署要求）
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootResolved = root;
let passed = 0;
const fail = [];

function assert(cond, msg) {
  if (cond) { passed++; return; }
  fail.push(msg);
}

function run(args) {
  return spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
}

// 1) 版本检查
const ver = run(["tests/check-version.mjs"]);
process.stdout.write(ver.stdout || "");
if (ver.stderr) process.stderr.write(ver.stderr || "");
assert(ver.status === 0, "tests/check-version.mjs 未通过");

// 2) 语法检查
const jsFiles = [
  "sw.js", "serve.mjs",
  ...fs.readdirSync(path.join(root, "assets/js")).filter(f => f.endsWith(".js")).map(f => `assets/js/${f}`),
  ...fs.readdirSync(path.join(root, "tests")).filter(f => f.endsWith(".mjs")).map(f => `tests/${f}`)
];
for (const rel of jsFiles) {
  const r = run(["--check", rel]);
  assert(r.status === 0, `node --check ${rel} 失败：${(r.stderr || "").split("\n")[0]}`);
}

// 3) 相对路径 / manifest / 关键文件
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const badAttrs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])
  .filter(u => u.startsWith("/") && !u.startsWith("//"));
assert(badAttrs.length === 0, `index.html 存在绝对路径引用：${badAttrs.join(", ")}`);

let manifest = null;
try { manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8")); } catch { /* ignore */ }
assert(!!manifest, "manifest.webmanifest 不是合法 JSON");
assert(manifest?.start_url === "./" && manifest?.scope === "./", "manifest 的 start_url / scope 必须是 './'（子路径部署）");
assert(Array.isArray(manifest?.icons) && manifest.icons.length >= 3, "manifest 图标不足 3 个");
for (const icon of manifest?.icons || []) {
  assert(fs.existsSync(path.join(root, icon.src)), `manifest 图标不存在：${icon.src}`);
}
assert(/serviceWorker\.register\("\.\/sw\.js"/.test(fs.readFileSync(path.join(root, "assets/js/app.js"), "utf8")), "SW 注册路径应为相对路径 ./sw.js");

for (const f of ["index.html", "sw.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"]) {
  assert(fs.existsSync(path.join(root, f)), `缺少部署必需文件：${f}`);
}

// 4) 项目目录不应混入部署副本的 .git
assert(!fs.existsSync(path.join(root, ".git")), "源码目录不应包含 .git（部署副本单独放在 github-pages 下）");

if (fail.length) {
  console.error(`\nFAIL: ${fail.length} 项未通过`);
  fail.forEach(f => console.error("  - " + f));
  process.exit(1);
}
console.log(`\nALL PASS: ${passed} assertions`);
console.log(`project: ${rootResolved}`);
