/* 未来天气 Service Worker
 * 版本规则（见 README「版本与升级」）：发版时把这里的 VERSION、assets/js/config.js 的 APP_VERSION、
 * index.html 的 ?v= 链接、以及 assets/js/*.js 里所有相对 import 的 ?v= 一并递增。
 * 缓存名带版本号，新版本 activate 时会清掉旧缓存，避免「HTML 新、JS/CSS 旧」。
 */
const VERSION = "0.1.0";
const SHELL_CACHE = `future-weather-shell-v${VERSION}`;
const API_CACHE = `future-weather-api-v${VERSION}`;

// 带版本号的资源：必须与 index.html / 模块 import 中的 ?v= 一致
const ASSETS = [
  "./",
  "./index.html",
  "./assets/css/app.css?v=${V}",
  "./assets/js/app.js?v=${V}",
  "./assets/js/config.js?v=${V}",
  "./assets/js/store.js?v=${V}",
  "./assets/js/weather.js?v=${V}",
  "./assets/js/sources.js?v=${V}",
  "./assets/js/chart.js?v=${V}",
  "./manifest.webmanifest",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png"
].map(url => url.replace("${V}", VERSION));

const API_HOSTS = [
  "api.open-meteo.com",
  "geocoding-api.open-meteo.com",
  "weather.visualcrossing.com",
  "devapi.qweather.com",
  "api.met.no",
  "www.7timer.info",
  "wttr.in"
];

// 等待型 SW：不在 install 里 skipWaiting，避免打断正在使用的页面；由页面提示「发现新版本 → 刷新」后发消息再接管
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // 逐个用 no-store 请求，绕过 HTTP 缓存，保证预缓存的是本次发布的新文件
    await Promise.all(ASSETS.map(async url => {
      try {
        const res = await fetch(new Request(url, { cache: "no-store" }));
        if (res && res.ok) await cache.put(url, res);
      } catch (err) {
        console.warn("[sw] 预缓存失败：", url, err);
      }
    }));
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== SHELL_CACHE && k !== API_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

async function networkFirstShell(request) {
  try {
    const res = await fetch(request, { cache: "no-store" });
    const cache = await caches.open(SHELL_CACHE);
    cache.put("./index.html", res.clone());
    return res;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match(request, { ignoreSearch: true }))
      || (await cache.match("./index.html"))
      || Response.error();
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    // 后台静默更新同 URL 资源（发版后的兜底，正常发版靠 VERSION 换缓存名）
    fetch(new Request(request, { cache: "no-store" })).then(async res => {
      if (res && res.ok) (await caches.open(SHELL_CACHE)).put(request, res.clone());
    }).catch(() => {});
    return cached;
  }
  try {
    const res = await fetch(new Request(request, { cache: "no-store" }));
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    return Response.error();
  }
}

async function networkFirstApi(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const res = await fetch(request, { cache: "no-store" });
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const cached = await cache.match(request, { ignoreSearch: true });
    return cached || Response.error();
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.mode === "navigate") {
      event.respondWith(networkFirstShell(request));
    } else {
      event.respondWith(cacheFirstAsset(request));
    }
    return;
  }

  if (API_HOSTS.includes(url.hostname)) {
    event.respondWith(networkFirstApi(request));
  }
  // 其他跨域请求（如 MSN 参考页 iframe）直接交给浏览器，不缓存
});
