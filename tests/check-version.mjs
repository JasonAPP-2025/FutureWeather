// 版本四件套一致性检查：node tests/check-version.mjs
// 发版时必须同时改：assets/js/config.js 的 APP_VERSION、sw.js 的 VERSION 与 ASSETS、
// index.html 的 ?v= 链接与页脚版本号、assets/js/*.js 里所有相对 import 的 ?v=。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const errors = [];
const ok = [];

const config = read("assets/js/config.js");
const appVersion = (config.match(/export const APP_VERSION = "([^"]+)"/) || [])[1];
if (!appVersion) errors.push("config.js 缺少 APP_VERSION");
else ok.push(`config.js APP_VERSION = ${appVersion}`);

const sw = read("sw.js");
const swVersion = (sw.match(/const VERSION = "([^"]+)"/) || [])[1];
if (!swVersion) errors.push("sw.js 缺少 VERSION");
else if (swVersion !== appVersion) errors.push(`版本不一致：config.js=${appVersion}，sw.js=${swVersion}`);
else ok.push(`sw.js VERSION = ${swVersion}（与 config.js 一致）`);

// 索引页与所有模块 import 的 ?v= 必须等于 APP_VERSION
const jsFiles = fs.readdirSync(path.join(root, "assets/js")).filter(f => f.endsWith(".js"));
const files = ["index.html", ...jsFiles.map(f => `assets/js/${f}`)];
const versions = new Map();
for (const rel of files) {
  const src = read(rel);
  for (const m of src.matchAll(/\?v=([0-9A-Za-z.\-]+)/g)) {
    if (!versions.has(rel)) versions.set(rel, new Set());
    versions.get(rel).add(m[1]);
  }
}
for (const [rel, set] of versions) {
  for (const v of set) {
    if (v !== appVersion) errors.push(`${rel} 中的 ?v=${v} 与 APP_VERSION=${appVersion} 不一致`);
  }
}
ok.push(`带 ?v= 的文件：${[...versions.keys()].join("、") || "（无）"}`);

// index.html 必须用版本号引用入口 css/js，并在页面显示版本
const html = read("index.html");
if (!html.includes(`./assets/css/app.css?v=${appVersion}`)) errors.push("index.html 的 app.css 未带最新 ?v=");
if (!html.includes(`./assets/js/app.js?v=${appVersion}`)) errors.push("index.html 的 app.js 未带最新 ?v=");
if (!new RegExp(`id="appVer"[^>]*>v${appVersion.replace(/\./g, "\\.")}<`).test(html)) {
  errors.push(`index.html 页脚 #appVer 未显示 v${appVersion}`);
} else ok.push(`index.html 页脚显示 v${appVersion}`);

// sw.js 的 ASSETS 必须登记所有带版本号的资源，且缓存名带版本
const expectedAsset = [
  `./assets/css/app.css?v=${appVersion}`,
  ...jsFiles.map(f => `./assets/js/${f}?v=${appVersion}`)
];
for (const asset of expectedAsset) {
  const literal = asset.replace(appVersion, "${V}");
  if (!sw.includes(`"${literal}"`) && !sw.includes(`"${asset}"`)) {
    errors.push(`sw.js 的 ASSETS 缺少 ${asset}`);
  }
}
ok.push(`sw.js ASSETS 覆盖 ${expectedAsset.length} 个版本化资源`);

if (!sw.includes("future-weather-shell-v${VERSION}")) errors.push("sw.js 缓存名未带 VERSION");
if (!sw.includes('{ updateViaCache: "none" }')) {
  const app = read("assets/js/app.js");
  if (!app.includes('updateViaCache: "none"')) errors.push("app.js 注册 SW 未传 updateViaCache: \"none\"");
}
ok.push('sw.js 缓存名带版本；注册使用 updateViaCache: "none"');

// 不允许残留旧版固定缓存名（v1 之后的老写法）
const stale = sw.match(/wb-(shell|api)-v\d/g);
if (stale) errors.push(`sw.js 残留旧缓存名：${[...new Set(stale)].join(", ")}`);

if (errors.length) {
  console.error("✗ 版本检查未通过：");
  errors.forEach(e => console.error("  - " + e));
  process.exit(1);
}
console.log("✓ 版本检查通过：");
ok.forEach(line => console.log("  - " + line));
