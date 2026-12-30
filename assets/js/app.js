// 应用编排：状态、请求链、故障转移、渲染与交互
import {
  APP_VERSION, SOURCES, DEFAULT_ORDER, DEGRADED_IDS, FETCH_TIMEOUT, BREAKER_THRESHOLD, BREAKER_COOLDOWN,
  QUICK_CITIES, MSN_REFERENCE_URL
} from "./config.js?v=0.1.0";
import { loadPrefs, savePrefs, loadCity, saveCity, readCache, writeCache, defaultPrefs } from "./store.js?v=0.1.0";
import {
  weatherIcon, dropSvg, windLevel, windDirText, dayLabel, dotDate, shortDate,
  dateInTZ, clockInTZ, deriveTag, noteForDay
} from "./weather.js?v=0.1.0";
import { fetchFromSource, resolveChain, isConfigured, SourceError } from "./sources.js?v=0.1.0";
import { renderChart, alertText } from "./chart.js?v=0.1.0";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------------- 状态 ---------------- */
let prefs = loadPrefs();
let city = loadCity();
let bundle = null;             // 当前展示的 WeatherBundle
let bundleOffline = false;     // 当前展示的是否为离线/缓存数据
let bundleCachedAt = 0;
let loadSeq = 0;
let loading = false;
const breakers = new Map();    // sourceId → { fails, until }
const testResults = new Map(); // sourceId → { state: 'testing'|'ok'|'fail', text }
let sourcesDirty = false;
let geoSeq = 0;
let resizeTimer = 0;

/* ---------------- 小工具 ---------------- */
let toastTimer = 0;
function toast(message, opts = {}) {
  const el = $("#toast");
  el.innerHTML = "";
  const span = document.createElement("span");
  span.textContent = message;
  el.appendChild(span);
  if (opts.actionLabel && typeof opts.onAction === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = opts.actionLabel;
    btn.addEventListener("click", () => { hideToast(); opts.onAction(); });
    el.appendChild(btn);
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, opts.duration || 4600);
}
function hideToast() {
  $("#toast").classList.remove("show");
}

function breakerOf(id) {
  return breakers.get(id) || { fails: 0, until: 0 };
}
function breakerOpen(id) {
  return breakerOf(id).until > Date.now();
}
function markSuccess(id) {
  breakers.delete(id);
}
function markFailure(id) {
  const b = breakerOf(id);
  b.fails += 1;
  if (b.fails >= BREAKER_THRESHOLD) b.until = Date.now() + BREAKER_COOLDOWN;
  breakers.set(id, b);
}

function sourceName(id) {
  return SOURCES[id]?.name || id;
}

/* ---------------- 加载与故障转移 ---------------- */
function fetchWithTimeout(id, signalOuter) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  const onOuterAbort = () => ctrl.abort();
  if (signalOuter) signalOuter.addEventListener("abort", onOuterAbort, { once: true });
  return fetchFromSource(id, city, prefs, ctrl.signal).finally(() => {
    clearTimeout(timer);
    if (signalOuter) signalOuter.removeEventListener("abort", onOuterAbort);
  });
}

async function loadWeather(force = false) {
  const seq = ++loadSeq;
  loading = true;
  setRefreshing(true);
  if (!bundle) showSkeleton();

  if (!navigator.onLine) {
    loading = false;
    setRefreshing(false);
    const cached = readCache(city);
    if (cached) {
      bundle = cached.bundle;
      bundleOffline = true;
      bundleCachedAt = cached.ts;
      renderAll();
    } else {
      renderError([{ id: "-", reason: "当前离线，且没有可用的缓存数据" }]);
    }
    return;
  }

  const chain = resolveChain(prefs);
  if (!chain.length) {
    loading = false;
    setRefreshing(false);
    renderError([{ id: "-", reason: "没有可用的数据源，请在“数据源”中启用至少一个并配置必要 Key" }]);
    return;
  }

  const failures = [];
  for (const id of chain) {
    if (seq !== loadSeq) return; // 已有更新的请求
    if (!force && breakerOpen(id)) {
      failures.push({ id, reason: "熔断冷却中" });
      continue;
    }
    try {
      const result = await fetchWithTimeout(id);
      if (seq !== loadSeq) return;
      markSuccess(id);
      bundle = result;
      bundleOffline = false;
      bundleCachedAt = Date.now();
      writeCache(city, result);
      loading = false;
      setRefreshing(false);
      renderAll({ failovers: failures });
      if (failures.length) {
        toast(`${sourceName(failures[0].id)} ${failures[0].reason}，已切换至 ${result.sourceName}`);
      }
      return;
    } catch (err) {
      const reason = err instanceof SourceError ? err.message : (err?.message || "请求失败");
      failures.push({ id, reason });
      markFailure(id);
    }
  }

  if (seq !== loadSeq) return;
  loading = false;
  setRefreshing(false);

  const cached = readCache(city);
  if (cached) {
    bundle = cached.bundle;
    bundleOffline = true;
    bundleCachedAt = cached.ts;
    renderAll({ failovers: failures, stale: true });
    toast(`全部数据源暂不可用，已显示上次缓存（${clockInTZ(cached.ts, city.tz)}）`);
  } else {
    renderError(failures);
  }
}

/* ---------------- 渲染 ---------------- */
function setRefreshing(on) {
  const btn = $("#refreshBtn");
  btn.classList.toggle("spinning", on);
  btn.disabled = on;
  btn.setAttribute("aria-busy", on ? "true" : "false");
}

function showSkeleton() {
  $("#heroTemp").textContent = "--";
  $("#heroCondText").textContent = "加载中";
  $("#heroCondSub").textContent = "";
  $("#heroNote").textContent = "正在获取最新天气…";
  $("#metricHumidity").textContent = "--";
  $("#metricWindLabel").textContent = "风向风力";
  $("#metricWind").textContent = "--";
  $("#metricRain").textContent = "--";
  $("#heroVisual").innerHTML = "";
  $("#chartAlert").hidden = true;
  $("#weekGrid").innerHTML = Array.from({ length: 7 }).map(() => `
    <article class="day-card is-skeleton" aria-hidden="true">
      <span class="sk" style="width:60%;height:14px"></span>
      <div style="display:flex;gap:9px;margin-top:12px;align-items:center">
        <span class="sk" style="width:42px;height:42px;border-radius:14px"></span>
        <span style="flex:1"><span class="sk" style="width:70%;height:12px"></span><span class="sk" style="width:48%;height:10px;margin-top:7px"></span></span>
      </div>
      <div style="display:flex;justify-content:space-between;margin-top:14px">
        <span class="sk" style="width:72px;height:20px"></span><span class="sk" style="width:34px;height:12px"></span>
      </div>
      <span class="sk" style="width:100%;height:4px;margin-top:12px;border-radius:999px"></span>
    </article>`).join("");
}

function renderAll({ failovers = [], stale = false } = {}) {
  if (!bundle) return;
  renderBanner(failovers, stale);
  renderHero();
  renderChartCard();
  renderWeek();
  renderFooter(failovers);
  if (sourcesOverlayOpen()) renderSourceList();
}

function renderBanner(failovers, stale) {
  const el = $("#banner");
  const parts = [];
  let offline = false;
  if (bundleOffline) {
    offline = true;
    parts.push(`<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 4l16 16M8.5 9.2A5 5 0 0 1 15 9a4.5 4.5 0 0 1 4.3 3.3M5.4 12.4A4.5 4.5 0 0 0 7 21h9.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`);
    parts.push(`<span><b>${navigator.onLine ? "数据源暂不可用" : "离线"}</b> · 上次更新于 ${clockInTZ(bundleCachedAt || bundle.fetchedAt, bundle.tz)}，内容为 ${
      navigator.onLine ? "缓存" : "离线缓存"}数据（${bundle.sourceName}）</span>`);
  } else if (bundle.partial) {
    parts.push(`<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8v5m0 3.2v.2M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
    parts.push(`<span>仅获取到 <b>${bundle.days.length} 天</b>参考预报（${bundle.sourceName}），7 日来源均不可用，不补造剩余日期。</span>`);
  } else if (failovers.length) {
    parts.push(`<span>${sourceName(failovers[0].id)} ${failovers[0].reason}，已自动切换到 <b>${bundle.sourceName}</b>。</span>`);
  }
  el.hidden = !parts.length;
  el.className = `banner${offline ? " is-offline" : ""}`;
  el.innerHTML = parts.join("");
}

function today0() {
  return bundle.days[0];
}

function renderHero() {
  const d0 = today0();
  const cur = bundle.current || {};
  const tz = bundle.tz;
  const temp = cur.temp != null ? Math.round(cur.temp) : Math.round((d0.high + d0.low) / 2);
  $("#heroTemp").textContent = temp;
  $("#heroVisual").innerHTML = weatherIcon(cur.code || d0.code);
  $("#heroCondText").textContent = cur.text || d0.text;

  const sub = [];
  if (cur.feels != null) sub.push(`体感 ${Math.round(cur.feels)}°`);
  sub.push(`最高 ${Math.round(d0.high)}° / 最低 ${Math.round(d0.low)}°`);
  $("#heroCondSub").textContent = sub.join(" · ");

  $("#heroDate").textContent = dateInTZ(d0.date, tz);
  $("#heroNote").textContent = noteForDay(d0, null);

  $("#metricHumidity").textContent = cur.humidity != null ? `${Math.round(cur.humidity)}%` : "—";
  if (cur.windKmh != null) {
    const lvl = windLevel(cur.windKmh);
    const dir = windDirText(cur.windDeg);
    // 风向放小标题、风级放大字，三格等宽下也不会挤出磁贴
    $("#metricWindLabel").textContent = dir || "风向风力";
    $("#metricWind").textContent = lvl != null ? `${lvl}级` : "—";
  } else {
    $("#metricWindLabel").textContent = "风向风力";
    $("#metricWind").textContent = "—";
  }
  $("#metricRain").textContent = d0.rain != null ? `${Math.round(d0.rain)}%` : "—";
  $("#livePill").innerHTML = `<i></i>${bundleOffline ? "离线缓存" : "现在"}`;
}

function renderChartCard() {
  const days = bundle.days;
  $("#chartSub").textContent = `天气与温度走势 · ${city.admin ? `${city.admin.split(" · ").pop()}${city.name}` : city.name}`;
  const txt = alertText(days);
  const alertEl = $("#chartAlert");
  alertEl.hidden = !txt;
  if (txt) $("#chartAlertText").textContent = txt;
  $("#chartHint").textContent = `单位 °C · 更新于 ${clockInTZ(bundle.fetchedAt, bundle.tz)}`;
  renderChart($("#chartWrap"), days);
}

function renderWeek() {
  const days = bundle.days;
  const allLow = Math.min(...days.map(d => d.low));
  const allHigh = Math.max(...days.map(d => d.high));
  const span = Math.max(1, allHigh - allLow);
  $("#weekGrid").innerHTML = days.map((d, i) => {
    const delta = i ? d.high - days[i - 1].high : null;
    const left = ((d.low - allLow) / span * 100).toFixed(1);
    const width = Math.max(4, (d.high - d.low) / span * 100).toFixed(1);
    const tag = deriveTag(d, delta);
    const alert = delta != null && delta <= -5 ? `↓ ${Math.abs(Math.round(delta))}°` : "";
    const cls = ["day-card", i === 0 ? "is-today" : "", alert ? "is-alert" : ""].filter(Boolean).join(" ");
    return `<article class="${cls}">
      <div class="dc-top">
        <div class="dc-title"><span class="dc-day">${dayLabel(i, d.date)}</span><span class="dc-date">${dotDate(d.date)}</span></div>
        ${alert ? `<span class="dc-drop">${alert}</span>` : ""}
      </div>
      <div class="dc-mid">
        <div class="dc-icon">${weatherIcon(d.code)}</div>
        <div><div class="dc-cond">${d.text}</div><div class="dc-tag">${tag}</div></div>
      </div>
      <div class="dc-bottom">
        <div class="dc-temps"><strong>${Math.round(d.high)}°</strong><span>/</span><em>${Math.round(d.low)}°</em></div>
        <div class="dc-rain">${dropSvg()}<span>${d.rain != null ? `${Math.round(d.rain)}%` : "—"}</span></div>
      </div>
      <div class="dc-track" aria-hidden="true"><i style="left:${left}%;width:${width}%"></i></div>
    </article>`;
  }).join("");
}

function renderFooter(failovers) {
  const name = bundle?.sourceName || "—";
  $("#srcName").textContent = name;
  $("#footerDot").className = bundleOffline ? "is-offline" : "";
  $("#srcDot").classList.toggle("is-offline", bundleOffline);
  const ts = bundleOffline && bundleCachedAt ? bundleCachedAt : bundle.fetchedAt;
  $("#updatedAt").textContent = `${shortDate(new Date(ts).toISOString().slice(0, 10))} ${clockInTZ(ts, bundle.tz)} 更新`;
  $("#srcStatus").textContent = `自动切换已开启，${resolveChain(prefs).length} 个来源可切换${
    failovers.length ? ` · 本次跳过 ${failovers.length} 个` : ""}`;

  const attr = $("#attribution");
  if (bundle.attribution?.text) {
    attr.hidden = false;
    attr.textContent = bundle.attribution.text;
    attr.href = bundle.attribution.href || "#";
  } else {
    attr.hidden = true;
  }
}

function renderError(failures) {
  bundle = null;
  $("#banner").hidden = true;
  $("#heroTemp").textContent = "--";
  $("#heroVisual").innerHTML = "";
  $("#heroCondText").textContent = "暂无数据";
  $("#heroCondSub").textContent = "";
  $("#heroNote").textContent = "所有数据源都未能返回结果，请检查网络后在下方重试。";
  $("#metricHumidity").textContent = "—";
  $("#metricWindLabel").textContent = "风向风力";
  $("#metricWind").textContent = "—";
  $("#metricRain").textContent = "—";
  $("#chartAlert").hidden = true;
  $("#chartWrap").innerHTML = `<div class="chart-empty">暂无趋势数据</div>`;
  $("#footerDot").className = "is-error";
  $("#srcDot").classList.add("is-offline");
  $("#srcName").textContent = "—";
  $("#updatedAt").textContent = "—";
  $("#srcStatus").textContent = "全部来源请求失败";
  $("#attribution").hidden = true;

  const detail = failures.map(f => `${sourceName(f.id)}：${f.reason}`).join("；");
  $("#weekGrid").innerHTML = `<div class="state-card">
    <h2>暂时拿不到天气数据</h2>
    <p>${detail || "未知原因"}。<br/>可以检查网络连接、到“数据源”里调整顺序或配置 Key，然后重试。</p>
    <button class="btn btn-primary" id="retryBtn" type="button">重试</button>
  </div>`;
  $("#retryBtn").addEventListener("click", () => loadWeather(true));
}

/* ---------------- 顶栏与城市 ---------------- */
function updateCityUI() {
  $("#cityName").textContent = city.name;
  $("#cityAdmin").textContent = city.admin || "";
}

function openOverlay(el) {
  el.classList.add("open");
  document.body.style.overflow = "hidden";
}
function closeOverlay(el) {
  el.classList.remove("open");
  if (!$$(".overlay.open").length) document.body.style.overflow = "";
}
function anyOverlayOpen() {
  return $$(".overlay.open").length > 0;
}

/* 城市弹窗 */
function openCityModal() {
  openOverlay($("#cityOverlay"));
  renderQuickCities();
  $("#cityResults").innerHTML = `<div class="city-empty">输入城市名开始搜索，或直接选择上方常用城市。</div>`;
  $("#citySearch").value = "";
  setTimeout(() => $("#citySearch").focus(), 160);
}

function renderQuickCities() {
  $("#cityQuick").innerHTML = QUICK_CITIES.map((c, i) => {
    const active = Math.abs(c.lat - city.lat) < 0.01 && Math.abs(c.lon - city.lon) < 0.01;
    return `<button class="city-chip${active ? " is-active" : ""}" type="button" data-quick="${i}">${c.name}</button>`;
  }).join("");
}

function pickCity(next) {
  city = {
    name: next.name,
    admin: next.admin || "",
    lat: Number(next.lat),
    lon: Number(next.lon),
    tz: next.tz || "Asia/Shanghai"
  };
  saveCity(city);
  updateCityUI();
  closeOverlay($("#cityOverlay"));
  toast(`已切换到 ${city.name}，正在获取天气…`, { duration: 2400 });
  loadWeather(true);
}

let geoDebounce = 0;
function onCitySearch() {
  const q = $("#citySearch").value.trim();
  clearTimeout(geoDebounce);
  if (!q) {
    $("#cityResults").innerHTML = `<div class="city-empty">输入城市名开始搜索，或直接选择上方常用城市。</div>`;
    return;
  }
  geoDebounce = setTimeout(() => searchCity(q), 320);
}

const GEO_TOKEN_SPLIT = /[\s,，、·\/]+/;

function parseCoordQuery(q) {
  const m = q.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,，\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

function mapGeoRow(r) {
  const pop = Number.isFinite(Number(r.population)) ? Number(r.population) : 0;
  const admin = [r.admin1, r.admin2].filter(Boolean).join(" · ") || r.country || "";
  const meta = [r.admin1, r.admin2, r.country].filter(Boolean).join(" · ");
  return {
    name: r.name,
    admin,
    meta,
    pop,
    haystack: [r.name, r.admin1, r.admin2, r.admin3, r.admin4, r.country].filter(Boolean).join(" ").toLowerCase(),
    lat: r.latitude,
    lon: r.longitude,
    tz: r.timezone || "Asia/Shanghai",
    cn: r.country_code === "CN"
  };
}

async function geocodeName(name) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6500);
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=20&language=zh&format=json`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return (data.results || []).map(mapGeoRow);
  } finally {
    clearTimeout(timer);
  }
}

function popText(pop) {
  if (!pop) return "";
  return pop >= 10000 ? `人口 ${Math.round(pop / 10000)} 万` : `人口 ${pop}`;
}

async function searchCity(q) {
  const seq = ++geoSeq;
  const box = $("#cityResults");
  const raw = q.trim();
  box.innerHTML = `<div class="city-empty">正在搜索“${escapeHtml(raw)}”…</div>`;
  try {
    // 1) 直接输入经纬度，如 23.02,113.14
    const coord = parseCoordQuery(raw);
    if (coord) {
      const label = `${coord.lat.toFixed(2)}, ${coord.lon.toFixed(2)}`;
      const custom = { name: label, admin: "自定义坐标", lat: coord.lat, lon: coord.lon, tz: "Asia/Shanghai" };
      box.innerHTML = `<button class="city-item" type="button" data-geo="0">
        <span><strong>自定义坐标 ${escapeHtml(label)}</strong><small>按经纬度定位 · 时区 Asia/Shanghai</small></span>
        <span>${escapeHtml(label)}</span>
      </button>`;
      box.querySelector("[data-geo]").addEventListener("click", () => pickCity(custom));
      return;
    }

    // 2) 多关键词：第一个词当地名，其余词当省份/城市限定；找不到匹配时换词序再试一次
    const terms = raw.split(GEO_TOKEN_SPLIT).filter(Boolean);
    if (!terms.length) return;
    const uniq = [];
    terms.forEach(t => { if (!uniq.includes(t)) uniq.push(t); });
    const attempts = uniq.length > 1 ? [uniq[0], uniq[uniq.length - 1]] : [uniq[0]];

    let matched = [];
    let fallback = [];
    let usedName = uniq[0];
    for (const nameTerm of attempts) {
      const filters = terms.filter(t => t !== nameTerm).map(t => t.toLowerCase());
      const rows = await geocodeName(nameTerm);
      if (seq !== geoSeq) return;
      if (!fallback.length) { fallback = rows; usedName = nameTerm; }
      const hit = rows.filter(r => filters.every(f => r.haystack.includes(f)));
      if (hit.length) { matched = hit; usedName = nameTerm; break; }
    }

    const fuzzy = !matched.length;
    const list = (fuzzy ? fallback : matched)
      .sort((a, b) => (Number(b.cn) - Number(a.cn)) || (b.pop - a.pop));
    if (!list.length) {
      box.innerHTML = `<div class="city-empty">没有找到“${escapeHtml(raw)}”。可以试试更完整的地名，或用“南海 佛山”这样加省份 / 城市限定，也支持直接输入“23.02, 113.14”。</div>`;
      return;
    }

    const hint = fuzzy
      ? `<div class="city-empty">没有匹配“${escapeHtml(raw)}”的精确地点，下面是“${escapeHtml(usedName)}”的同名结果，可再加省份或城市限定（结果按人口排序）。</div>`
      : "";

    box.innerHTML = hint + list.map((r, i) => {
      const meta = [r.meta, popText(r.pop)].filter(Boolean).join(" · ");
      return `<button class="city-item" type="button" data-geo="${i}">
        <span><strong>${escapeHtml(r.name)}</strong><small>${escapeHtml(meta)}</small></span>
        <span>${r.lat.toFixed(2)}, ${r.lon.toFixed(2)}</span>
      </button>`;
    }).join("");
    box.querySelectorAll("[data-geo]").forEach(btn => {
      btn.addEventListener("click", () => pickCity(list[Number(btn.dataset.geo)]));
    });
  } catch (err) {
    if (seq !== geoSeq) return;
    box.innerHTML = `<div class="city-empty">搜索服务暂不可用（${escapeHtml(err.name === "AbortError" ? "超时" : err.message)}），请直接选择上方常用城市。</div>`;
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

/* ---------------- 数据源弹窗 ---------------- */
function sourcesOverlayOpen() {
  return $("#sourcesOverlay").classList.contains("open");
}

function openSourcesModal() {
  sourcesDirty = false;
  testResults.clear();
  renderSourceList();
  openOverlay($("#sourcesOverlay"));
}

function sourceRowHtml(id, rank) {
  const meta = SOURCES[id];
  const enabled = !!prefs.enabled[id];
  const configured = isConfigured(id, prefs);
  const testing = testResults.get(id);
  const breaker = breakerOf(id);
  const isCurrent = bundle && bundle.sourceId === id;

  let statusChip;
  if (!enabled) statusChip = `<span class="src-chip slate">已停用</span>`;
  else if (meta.needKey && !configured) statusChip = `<span class="src-chip amber">未配置 Key</span>`;
  else if (meta.requiresProxy && !configured) statusChip = `<span class="src-chip amber">未配置代理</span>`;
  else if (testing?.state === "testing") statusChip = `<span class="src-chip testing">测试中…</span>`;
  else if (testing?.state === "ok") statusChip = `<span class="src-chip">${testing.text}</span>`;
  else if (testing?.state === "fail") statusChip = `<span class="src-chip fail">${testing.text}</span>`;
  else if (breakerOpen(id)) statusChip = `<span class="src-chip amber">熔断中</span>`;
  else if (isCurrent) statusChip = `<span class="src-chip">当前使用</span>`;
  else statusChip = `<span class="src-chip blue">待命</span>`;

  const chips = [
    `<span class="src-chip src-spec slate">${meta.degraded ? "3 日降级" : "7 日"}</span>`,
    meta.needKey ? `<span class="src-chip src-spec amber">需 Key</span>` : `<span class="src-chip src-spec slate">免 Key</span>`,
    meta.requiresProxy ? `<span class="src-chip src-spec amber">需代理</span>` : (meta.needProxy ? `<span class="src-chip src-spec blue">建议代理</span>` : "")
  ].filter(Boolean).join("");

  return `<div class="source-row${enabled ? "" : " is-off"}${meta.degraded ? " pinned" : ""}" data-source="${id}">
    <span class="drag-dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
    <span class="rank">${meta.degraded ? "—" : String(rank + 1).padStart(2, "0")}</span>
    <span class="src-icon ${meta.accent}" aria-hidden="true">${meta.short}</span>
    <span class="src-copy"><strong>${meta.name}</strong><small>${meta.desc}</small></span>
    ${chips}
    ${statusChip}
    ${meta.degraded ? "" : `<span class="move-group">
      <button class="move-btn" type="button" data-dir="up" aria-label="${meta.name} 上移" ${rank === 0 ? "disabled" : ""}><svg viewBox="0 0 12 12" fill="none"><path d="M2.5 7.5 6 4l3.5 3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button class="move-btn" type="button" data-dir="down" aria-label="${meta.name} 下移" ${rank === prefs.order.length - 1 ? "disabled" : ""}><svg viewBox="0 0 12 12" fill="none"><path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </span>`}
    <button class="switch${enabled ? " on" : ""}" type="button" role="switch" aria-checked="${enabled}" aria-label="${meta.name} 启用开关" data-toggle="${id}"></button>
  </div>`;
}

function renderSourceList() {
  const list = $("#sourceList");
  if (!list) return;
  list.innerHTML = prefs.order.map((id, i) => sourceRowHtml(id, i)).join("");

  const deg = $("#degradedList");
  deg.innerHTML = DEGRADED_IDS.map(id => sourceRowHtml(id, 0)).join("");

  const enabledCount = prefs.order.filter(id => prefs.enabled[id]).length;
  const readyCount = resolveChain(prefs).length;
  $("#summaryStrong").textContent = "自动切换已开启";
  $("#summarySub").textContent = `${enabledCount} 个 7 日源已启用，实际可切换 ${readyCount} 个${bundle ? ` · 当前 ${bundle.sourceName}` : ""}`;
  $("#summaryBadge").textContent = `按顺序回退 · 单个超时 ${FETCH_TIMEOUT / 1000}s`;
  $("#qweatherKey").value = prefs.keys.qweather || "";
  $("#proxyUrl").value = prefs.proxy.url || "";
  if (bundle) {
    const cur = $(`#sourceList .source-row[data-source="${bundle.sourceId}"], #degradedList .source-row[data-source="${bundle.sourceId}"]`);
    if (cur) cur.classList.add("pinned");
  }
}

function moveSource(id, dir) {
  const i = prefs.order.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= prefs.order.length) return;
  [prefs.order[i], prefs.order[j]] = [prefs.order[j], prefs.order[i]];
  savePrefs(prefs);
  sourcesDirty = true;
  renderSourceList();
}

function toggleSource(id, on) {
  prefs.enabled[id] = on;
  savePrefs(prefs);
  sourcesDirty = true;
  renderSourceList();
}

async function testAllSources() {
  const btn = $("#testSources");
  btn.disabled = true;
  btn.textContent = "测试中…";
  const ids = [...prefs.order, ...DEGRADED_IDS];
  for (const id of ids) {
    if (!prefs.enabled[id]) {
      testResults.set(id, { state: "fail", text: "已停用" });
      renderSourceList();
      continue;
    }
    if (!isConfigured(id, prefs)) {
      testResults.set(id, { state: "fail", text: SOURCES[id].needKey ? "未配置 Key" : "未配置代理" });
      renderSourceList();
      continue;
    }
    testResults.set(id, { state: "testing", text: "测试中…" });
    renderSourceList();
    try {
      const res = await fetchWithTimeout(id);
      testResults.set(id, { state: "ok", text: `可用 ${res.elapsedMs}ms` });
    } catch (err) {
      const msg = err instanceof SourceError ? err.message : "请求失败";
      testResults.set(id, { state: "fail", text: `失败：${msg}` });
    }
    renderSourceList();
  }
  btn.disabled = false;
  btn.textContent = "测试全部来源";
}

/* ---------------- MSN 参考页 ---------------- */
function openMsnModal() {
  openOverlay($("#msnOverlay"));
  const wrap = $("#msnFrameWrap");
  wrap.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.src = MSN_REFERENCE_URL;
  iframe.title = "MSN 天气 · 佛山（参考）";
  iframe.referrerPolicy = "no-referrer";
  // 不加 allow-top-navigation：避免第三方页面把整个应用带走
  iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");
  iframe.setAttribute("allowfullscreen", "");
  wrap.appendChild(iframe);
  $("#msnExternal").href = MSN_REFERENCE_URL;

  // MSN 通过 CSP frame-ancestors 限制内嵌，被拦截时 iframe 会落到错误页（contentWindow.length 为 0）
  let settled = false;
  const check = () => {
    if (settled) return;
    settled = true;
    if (wrap.firstElementChild !== iframe) return; // 已关闭或已替换
    let blocked = false;
    try {
      blocked = iframe.contentWindow.length === 0;
    } catch {
      blocked = true;
    }
    if (blocked) showMsnFallback(wrap);
  };
  iframe.addEventListener("load", () => setTimeout(check, 450));
  setTimeout(() => {
    if (!settled && wrap.firstElementChild === iframe) {
      settled = true;
      try {
        if (iframe.contentWindow.length === 0) showMsnFallback(wrap);
      } catch { showMsnFallback(wrap); }
    }
  }, 3800);
}

function showMsnFallback(wrap) {
  wrap.innerHTML = `<div class="msn-fallback">
    <span class="msn-fallback-ico" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none"><rect x="7" y="10" width="34" height="26" rx="4" stroke="currentColor" stroke-width="2"/><path d="M7 18h34M13 24h10M13 29h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="m30 30 8-8M38 30l-8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    </span>
    <h3>MSN 不允许被内嵌显示</h3>
    <p>MSN 通过 CSP <code>frame-ancestors</code> 限制只允许自家域名嵌入，浏览器已拦截内嵌加载。本页的 7 日预报来自自动切换的数据源，不受影响；如需对照 MSN，可在新窗口打开。</p>
    <div class="msn-fallback-actions">
      <a class="btn btn-primary" href="${MSN_REFERENCE_URL}" target="_blank" rel="noopener noreferrer">新窗口打开 MSN 天气</a>
      <button class="btn btn-light" type="button" id="msnRetry">重新尝试内嵌</button>
    </div>
  </div>`;
  const retry = $("#msnRetry");
  if (retry) retry.addEventListener("click", openMsnModal);
}
function closeMsnModal() {
  closeOverlay($("#msnOverlay"));
  $("#msnFrameWrap").innerHTML = ""; // 关闭即销毁 iframe，避免长期占用内存
}

/* ---------------- 事件绑定 ---------------- */
function bindEvents() {
  $("#cityBtn").addEventListener("click", openCityModal);
  $("#closeCity").addEventListener("click", () => closeOverlay($("#cityOverlay")));
  $("#cityOverlay").addEventListener("click", e => { if (e.target === e.currentTarget) closeOverlay($("#cityOverlay")); });
  $("#citySearch").addEventListener("input", onCitySearch);
  $("#cityQuick").addEventListener("click", e => {
    const btn = e.target.closest("[data-quick]");
    if (btn) pickCity(QUICK_CITIES[Number(btn.dataset.quick)]);
  });

  $("#openMsn").addEventListener("click", openMsnModal);
  $("#closeMsn").addEventListener("click", closeMsnModal);
  $("#msnOverlay").addEventListener("click", e => { if (e.target === e.currentTarget) closeMsnModal(); });

  $("#openSources").addEventListener("click", openSourcesModal);
  $("#closeSources").addEventListener("click", closeSourcesAndReload);
  $("#sourcesDone").addEventListener("click", closeSourcesAndReload);
  $("#sourcesOverlay").addEventListener("click", e => { if (e.target === e.currentTarget) closeSourcesAndReload(); });
  $("#sourceList").addEventListener("click", onSourceListClick);
  $("#degradedList").addEventListener("click", onSourceListClick);
  $("#resetSources").addEventListener("click", () => {
    const base = defaultPrefs();
    prefs.order = base.order;
    prefs.enabled = { ...prefs.enabled, ...base.enabled };
    savePrefs(prefs);
    sourcesDirty = true;
    testResults.clear();
    renderSourceList();
    toast("已恢复默认顺序");
  });
  $("#testSources").addEventListener("click", testAllSources);
  $("#qweatherKey").addEventListener("change", e => {
    prefs.keys.qweather = e.target.value.trim();
    savePrefs(prefs);
    sourcesDirty = true;
    renderSourceList();
  });
  $("#proxyUrl").addEventListener("change", e => {
    prefs.proxy.url = e.target.value.trim();
    savePrefs(prefs);
    sourcesDirty = true;
    renderSourceList();
  });

  $("#refreshBtn").addEventListener("click", () => loadWeather(true));
  $("#installBtn").addEventListener("click", onInstallClick);

  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if ($("#msnOverlay").classList.contains("open")) return closeMsnModal();
    if ($("#sourcesOverlay").classList.contains("open")) return closeSourcesAndReload();
    if ($("#cityOverlay").classList.contains("open")) return closeOverlay($("#cityOverlay"));
  });

  window.addEventListener("online", () => {
    toast("网络已恢复，正在刷新…", { duration: 1800 });
    loadWeather(true);
  });
  window.addEventListener("offline", () => {
    if (bundle) {
      bundleOffline = true;
      bundleCachedAt = bundleCachedAt || bundle.fetchedAt;
      renderAll();
    }
  });

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (bundle && bundle.days?.length) renderChart($("#chartWrap"), bundle.days);
    }, 140);
  });
}

function onSourceListClick(e) {
  const row = e.target.closest(".source-row");
  if (!row) return;
  const id = row.dataset.source;
  const moveBtn = e.target.closest("[data-dir]");
  if (moveBtn) {
    moveSource(id, moveBtn.dataset.dir);
    return;
  }
  const toggle = e.target.closest("[data-toggle]");
  if (toggle) toggleSource(id, !prefs.enabled[id]);
}

function closeSourcesAndReload() {
  closeOverlay($("#sourcesOverlay"));
  if (sourcesDirty) {
    sourcesDirty = false;
    toast("数据源设置已保存，按新顺序重新请求…", { duration: 2400 });
    loadWeather(true);
  }
}

/* ---------------- 安装与 Service Worker ---------------- */
let deferredPrompt = null;
async function onInstallClick() {
  if (!deferredPrompt) {
    toast("当前浏览器暂未提供安装入口，可通过浏览器菜单选择“安装应用 / 添加到主屏幕”。");
    return;
  }
  deferredPrompt.prompt();
  try {
    const choice = await deferredPrompt.userChoice;
    if (choice?.outcome === "accepted") toast("已添加到桌面");
  } catch { /* ignore */ }
  deferredPrompt = null;
  $("#installBtn").hidden = true;
}

function setupInstall() {
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferredPrompt = e;
    $("#installBtn").hidden = false;
  });
  window.addEventListener("appinstalled", () => {
    $("#installBtn").hidden = true;
    toast("未来天气已安装到桌面");
  });
}

let swRegistration = null;

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!location.protocol.startsWith("http")) return; // file:// 下不注册

  window.addEventListener("load", async () => {
    try {
      // updateViaCache: "none" —— 检查更新时始终绕过 HTTP 缓存读取 sw.js
      const reg = await navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" });
      if (!reg) return;
      swRegistration = reg;
      if (reg.waiting) offerUpdate(reg);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) offerUpdate(reg);
        });
      });
    } catch (err) {
      console.warn("Service Worker 注册失败：", err);
    }
  });

  // 回到前台且联网时主动检查更新（不做定时轮询）：主屏 PWA 长期挂后台只靠导航检查可能数周不触发
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && navigator.onLine) {
      swRegistration?.update().catch(() => {});
    }
  });

  // 仅在用户点击“刷新”启用新版本后才重载，避免首次安装 SW 时无故刷新
  let pendingReload = false;
  navigator.serviceWorker?.addEventListener("controllerchange", () => {
    if (!pendingReload) return;
    pendingReload = false;
    location.reload();
  });
  window.__wbReloadOnControllerChange = () => { pendingReload = true; };
}

function offerUpdate(reg) {
  toast("发现新版本，刷新后生效", {
    actionLabel: "刷新",
    duration: 12000,
    onAction: () => {
      window.__wbReloadOnControllerChange?.();
      reg.waiting?.postMessage({ type: "SKIP_WAITING" });
    }
  });
}

/* ---------------- 启动 ---------------- */
function boot() {
  const ver = $("#appVer");
  if (ver) ver.textContent = `v${APP_VERSION}`;
  updateCityUI();
  bindEvents();
  setupInstall();
  registerServiceWorker();
  showSkeleton();
  loadWeather(true);
}

boot();
