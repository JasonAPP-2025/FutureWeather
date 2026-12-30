// 本地持久化：偏好设置、城市、天气缓存
import { DEFAULT_ORDER, DEGRADED_IDS, DEFAULT_CITY, SOURCES } from "./config.js?v=0.1.0";

const PREF_KEY = "wb.prefs.v1";
const CITY_KEY = "wb.city.v1";
const CACHE_PREFIX = "wb.cache.v1.";

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const val = JSON.parse(raw);
    return val == null ? fallback : val;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存储不可用（隐私模式 / 配额）时静默降级，不影响本次使用
  }
}

export function defaultPrefs() {
  const enabled = {};
  Object.keys(SOURCES).forEach(id => { enabled[id] = true; });
  return { order: [...DEFAULT_ORDER], enabled, keys: { qweather: "" }, proxy: { url: "" } };
}

export function loadPrefs() {
  const base = defaultPrefs();
  const saved = readJSON(PREF_KEY, null);
  if (!saved || typeof saved !== "object") return base;

  const order = Array.isArray(saved.order) ? saved.order.filter(id => DEFAULT_ORDER.includes(id)) : [];
  // 补齐缺失的来源，避免旧版本配置丢项
  DEFAULT_ORDER.forEach(id => { if (!order.includes(id)) order.push(id); });

  const enabled = { ...base.enabled, ...(saved.enabled || {}) };
  Object.keys(SOURCES).forEach(id => { if (typeof enabled[id] !== "boolean") enabled[id] = true; });

  return {
    order,
    enabled,
    keys: { qweather: typeof saved.keys?.qweather === "string" ? saved.keys.qweather : "" },
    proxy: { url: typeof saved.proxy?.url === "string" ? saved.proxy.url : (typeof saved.proxy?.met === "string" ? saved.proxy.met : "") }
  };
}

export function savePrefs(prefs) {
  writeJSON(PREF_KEY, prefs);
}

export function loadCity() {
  const saved = readJSON(CITY_KEY, null);
  if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lon) && saved.name) {
    return {
      name: String(saved.name),
      admin: String(saved.admin || ""),
      lat: saved.lat,
      lon: saved.lon,
      tz: String(saved.tz || "Asia/Shanghai")
    };
  }
  return { ...DEFAULT_CITY };
}

export function saveCity(city) {
  writeJSON(CITY_KEY, city);
}

function cacheKey(city) {
  return `${CACHE_PREFIX}${city.lat.toFixed(3)},${city.lon.toFixed(3)}`;
}

export function readCache(city) {
  const data = readJSON(cacheKey(city), null);
  if (!data || !data.bundle || !Array.isArray(data.bundle.days) || !data.bundle.days.length) return null;
  return data;
}

export function writeCache(city, bundle) {
  writeJSON(cacheKey(city), { ts: Date.now(), bundle });
}

export function cityKey(city) {
  return `${city.lat.toFixed(3)},${city.lon.toFixed(3)}`;
}

export { DEGRADED_IDS };
