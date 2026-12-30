// 各天气数据源适配器：统一输出 { current, days[] }
import { SOURCES } from "./config.js?v=0.1.0";
import {
  wmoKind, textKind, isWetKind, KIND_TEXT, localDateKey, windLevel
} from "./weather.js?v=0.1.0";

export class SourceError extends Error {
  constructor(message, code = "E_SOURCE") {
    super(message);
    this.name = "SourceError";
    this.code = code;
  }
}

async function getJSON(url, { signal, headers } = {}) {
  let res;
  try {
    res = await fetch(url, { signal, headers: headers || {}, cache: "no-store" });
  } catch (err) {
    if (err && err.name === "AbortError") throw new SourceError("请求超时", "E_TIMEOUT");
    throw new SourceError("网络不可用", "E_NETWORK");
  }
  if (!res.ok) {
    if (res.status === 429) throw new SourceError("请求过于频繁（429）", "E_HTTP");
    if (res.status === 401 || res.status === 403) throw new SourceError(`需要授权（${res.status}）`, "E_AUTH");
    throw new SourceError(`HTTP ${res.status}`, "E_HTTP");
  }
  try {
    return await res.json();
  } catch {
    throw new SourceError("返回内容不是有效 JSON", "E_PARSE");
  }
}

function withProxy(target, prefs) {
  const proxy = (prefs.proxy?.url || prefs.proxy?.met || "").trim();
  if (!proxy) return target;
  return proxy.includes("{url}") ? proxy.replace("{url}", encodeURIComponent(target)) : proxy + encodeURIComponent(target);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function finish(code, text, wetHint) {
  const kind = code || textKind(text);
  return { code: kind, text: text || KIND_TEXT[kind] || "", wet: wetHint != null ? wetHint : isWetKind(kind) };
}

/* ---------------- Open-Meteo ---------------- */
async function openMeteo(city, prefs, signal) {
  const p = new URLSearchParams({
    latitude: String(city.lat),
    longitude: String(city.lon),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: city.tz || "auto",
    forecast_days: "7",
    wind_speed_unit: "kmh"
  });
  const data = await getJSON(`https://api.open-meteo.com/v1/forecast?${p}`, { signal });
  const d = data.daily;
  if (!d || !Array.isArray(d.time)) throw new SourceError("返回字段缺失", "E_SCHEMA");

  const days = d.time.map((date, i) => {
    const kind = wmoKind(d.weather_code?.[i]);
    return {
      date,
      high: num(d.temperature_2m_max?.[i]),
      low: num(d.temperature_2m_min?.[i]),
      code: kind,
      text: KIND_TEXT[kind],
      rain: num(d.precipitation_probability_max?.[i]),
      wet: isWetKind(kind)
    };
  });

  const cur = data.current || {};
  const curKind = wmoKind(cur.weather_code);
  return {
    current: {
      temp: num(cur.temperature_2m),
      feels: num(cur.apparent_temperature),
      code: curKind,
      text: KIND_TEXT[curKind],
      humidity: num(cur.relative_humidity_2m),
      windKmh: num(cur.wind_speed_10m),
      windDeg: num(cur.wind_direction_10m),
      precip: num(cur.precipitation)
    },
    days
  };
}

/* ---------------- Visual Crossing ---------------- */
function vcIconKind(icon, conditions) {
  const s = `${icon || ""} ${conditions || ""}`.toLowerCase();
  if (/thunder/.test(s)) return "thunder";
  if (/sleet|ice|freezing/.test(s)) return "sleet";
  if (/snow|blizzard/.test(s)) return "snow";
  if (/shower|rain|drizzle/.test(s)) return /heavy|torrential/.test(s) ? "heavy" : "rain";
  if (/fog|haze|mist/.test(s)) return "fog";
  if (/partly/.test(s)) return "partly";
  if (/cloud|overcast/.test(s)) return "cloudy";
  if (/clear|sun/.test(s)) return "clear";
  return textKind(conditions);
}

async function visualCrossing(city, prefs, signal) {
  const q = new URLSearchParams({
    unitGroup: "metric",
    include: "days,current",
    elements: "datetime,tempmax,tempmin,temp,feelslike,humidity,windspeed,winddir,precip,precipprob,conditions,icon",
    lang: "zh",
    contentType: "json",
    forecastDays: "7"
  });
  const url = `https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${city.lat},${city.lon}?${q}`;
  const data = await getJSON(url, { signal });
  if (!Array.isArray(data.days) || !data.days.length) throw new SourceError("返回字段缺失", "E_SCHEMA");

  const days = data.days.slice(0, 7).map(d => {
    const kind = vcIconKind(d.icon, d.conditions);
    return {
      date: d.datetime,
      high: num(d.tempmax),
      low: num(d.tempmin),
      code: kind,
      text: KIND_TEXT[kind],
      rain: num(d.precipprob),
      wet: isWetKind(kind)
    };
  });

  const c = data.current || {};
  const curKind = vcIconKind(c.icon, c.conditions);
  return {
    current: {
      temp: num(c.temp),
      feels: num(c.feelslike),
      code: curKind,
      text: KIND_TEXT[curKind],
      humidity: num(c.humidity),
      windKmh: num(c.windspeed),
      windDeg: num(c.winddir),
      precip: num(c.precip)
    },
    days
  };
}

/* ---------------- 和风天气 QWeather ---------------- */
async function qweather(city, prefs, signal) {
  const key = (prefs.keys?.qweather || "").trim();
  if (!key) throw new SourceError("未配置和风天气 Key", "E_KEY");
  const loc = `${city.lon.toFixed(4)},${city.lat.toFixed(4)}`;
  const base = "https://devapi.qweather.com/v7/weather";
  const [nowRes, dayRes] = await Promise.all([
    getJSON(`${base}/now?location=${loc}&key=${key}&lang=zh`, { signal }),
    getJSON(`${base}/7d?location=${loc}&key=${key}&lang=zh`, { signal })
  ]);
  if (dayRes.code !== "200" || !Array.isArray(dayRes.daily)) {
    const msg = dayRes.code === "401" || dayRes.code === "403" ? "Key 无效或无权限" : `接口返回 ${dayRes.code || "错误"}`;
    throw new SourceError(msg, "E_AUTH");
  }

  const days = dayRes.daily.slice(0, 7).map(d => {
    const kind = textKind(d.textDay);
    return {
      date: d.fxDate,
      high: num(d.tempMax),
      low: num(d.tempMin),
      code: kind,
      text: KIND_TEXT[kind],
      rain: null,
      wet: isWetKind(kind)
    };
  });

  let current = null;
  if (nowRes.code === "200" && nowRes.now) {
    const n = nowRes.now;
    const kind = textKind(n.text);
    current = {
      temp: num(n.temp),
      feels: num(n.feelsLike),
      code: kind,
      text: KIND_TEXT[kind],
      humidity: num(n.humidity),
      windKmh: num(n.windSpeed),
      windDeg: null,
      precip: num(n.precip)
    };
  }
  return { current, days };
}

/* ---------------- MET Norway ---------------- */
function metSymbolKind(code) {
  const s = String(code || "");
  if (/thunder/.test(s)) return "thunder";
  if (/sleet/.test(s)) return "sleet";
  if (/snow/.test(s)) return "snow";
  if (/heavyrain|rainandthunder/.test(s)) return "heavy";
  if (/rain/.test(s)) return /shower|light/.test(s) ? "rain" : "heavy";
  if (/fog/.test(s)) return "fog";
  if (/partlycloudy/.test(s)) return "partly";
  if (/cloudy/.test(s)) return "cloudy";
  if (/clearsky|fair/.test(s)) return s === "fair" ? "partly" : "clear";
  return "partly";
}

async function metNorway(city, prefs, signal) {
  const url = withProxy(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${city.lat}&lon=${city.lon}`, prefs);
  const data = await getJSON(url, { signal, headers: { Accept: "application/json" } });
  const series = data?.properties?.timeseries;
  if (!Array.isArray(series) || !series.length) throw new SourceError("返回字段缺失", "E_SCHEMA");

  const tz = city.tz || "Asia/Shanghai";
  const groups = new Map();
  for (const item of series) {
    const ms = Date.parse(item.time);
    if (!Number.isFinite(ms)) continue;
    const key = localDateKey(ms, tz);
    const det = item.data?.instant?.details || {};
    const next = item.data?.next_1_hours || item.data?.next_6_hours || item.data?.next_12_hours || {};
    if (!groups.has(key)) groups.set(key, { temps: [], sample: null, bestDist: 99 });
    const g = groups.get(key);
    const t = num(det.air_temperature);
    if (t != null) g.temps.push(t);
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(new Date(ms)));
    const dist = Math.abs(hour - 13);
    if (dist < g.bestDist && next.summary?.symbol_code) {
      g.bestDist = dist;
      g.sample = { symbol: next.summary.symbol_code, time: ms };
    }
  }

  const days = [...groups.entries()].slice(0, 7).map(([date, g]) => {
    const kind = metSymbolKind(g.sample?.symbol);
    return {
      date,
      high: g.temps.length ? Math.max(...g.temps) : null,
      low: g.temps.length ? Math.min(...g.temps) : null,
      code: kind,
      text: KIND_TEXT[kind],
      rain: null,
      wet: isWetKind(kind)
    };
  });

  const first = series[0];
  const det = first.data?.instant?.details || {};
  const sym = first.data?.next_1_hours?.summary?.symbol_code || first.data?.next_6_hours?.summary?.symbol_code;
  const curKind = metSymbolKind(sym);
  return {
    current: {
      temp: num(det.air_temperature),
      feels: null,
      code: curKind,
      text: KIND_TEXT[curKind],
      humidity: num(det.relative_humidity),
      windKmh: det.wind_speed != null ? Math.round(num(det.wind_speed) * 3.6) : null,
      windDeg: num(det.wind_from_direction),
      precip: num(first.data?.next_1_hours?.details?.precipitation_amount)
    },
    days
  };
}

/* ---------------- 7Timer ---------------- */
function sevenTimerKind(w) {
  const s = String(w || "");
  if (s === "clearsky") return "clear";
  if (s === "pcloudy" || s === "mcloudy") return "partly";
  if (s === "cloudy" || s === "humid" || s === "windy" || s === "windycloudy") return "cloudy";
  if (s === "fog") return "fog";
  if (s === "lightrain" || s === "oshower" || s === "ishower" || s === "raindrizzle") return "rain";
  if (s === "rainsnow") return "sleet";
  if (s === "snow") return "snow";
  if (s === "ts" || s === "tsrain") return "thunder";
  if (s === "rain") return "heavy";
  return "partly";
}

async function sevenTimer(city, prefs, signal) {
  const url = withProxy(`https://www.7timer.info/bin/api.pl?lon=${city.lon}&lat=${city.lat}&product=civil&output=json`, prefs);
  const data = await getJSON(url, { signal });
  const init = String(data.init || "");
  const series = data.dataseries;
  if (!/^\d{10,12}$/.test(init) || !Array.isArray(series)) throw new SourceError("返回字段缺失", "E_SCHEMA");

  const initMs = Date.UTC(
    Number(init.slice(0, 4)), Number(init.slice(4, 6)) - 1, Number(init.slice(6, 8)),
    Number(init.slice(8, 10)) || 0, 0, 0
  );
  const tz = city.tz || "Asia/Shanghai";
  const groups = new Map();
  for (const item of series) {
    const ms = initMs + Number(item.time) * 3600 * 1000;
    if (!Number.isFinite(ms)) continue;
    const key = localDateKey(ms, tz);
    if (!groups.has(key)) groups.set(key, { temps: [], items: [] });
    const g = groups.get(key);
    const t = num(item.temp);
    if (t != null) g.temps.push(t);
    g.items.push(item);
  }

  const all = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  // 当天可能只剩少量采样点，取采样点 >= 4 的日期，保证高低温有代表性
  const days = [];
  for (let i = 0; i < all.length && days.length < 7; i++) {
    const [date, g] = all[i];
    if (g.items.length < 4 && days.length === 0) continue; // 跳过残留的当天尾巴
    const mid = g.items[Math.floor(g.items.length / 2)] || g.items[0];
    const kind = sevenTimerKind(mid.weather);
    days.push({
      date,
      high: g.temps.length ? Math.max(...g.temps) : null,
      low: g.temps.length ? Math.min(...g.temps) : null,
      code: kind,
      text: KIND_TEXT[kind],
      rain: null,
      wet: isWetKind(kind)
    });
  }

  const first = series[0] || {};
  const curKind = sevenTimerKind(first.weather);
  return {
    current: {
      temp: num(first.temp),
      feels: null,
      code: curKind,
      text: KIND_TEXT[curKind],
      humidity: num(first.rh),
      windKmh: first.wind != null ? Math.round(num(first.wind) * 3.6) : null,
      windDeg: null,
      precip: num(first.prec_amount)
    },
    days
  };
}

/* ---------------- wttr.in（3 日降级） ---------------- */
function wwoKind(code) {
  const c = Number(code);
  if (c === 113) return "clear";
  if ([116].includes(c)) return "partly";
  if ([119, 122].includes(c)) return "cloudy";
  if ([143, 248, 260].includes(c)) return "fog";
  if ([200, 386, 389, 392, 395].includes(c)) return "thunder";
  if ([179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].includes(c)) return "snow";
  if ([362, 365, 374, 377].includes(c)) return "sleet";
  if ([176, 263, 266, 281, 284, 353, 356].includes(c)) return "drizzle";
  if ([299, 302, 305, 308, 311, 314].includes(c)) return "rain";
  if ([359].includes(c)) return "heavy";
  return "partly";
}

async function wttr(city, prefs, signal) {
  const url = withProxy(`https://wttr.in/${city.lat},${city.lon}?format=j1&lang=zh`, prefs);
  const data = await getJSON(url, { signal });
  const list = data.weather;
  if (!Array.isArray(list) || !list.length) throw new SourceError("返回字段缺失", "E_SCHEMA");

  const days = list.slice(0, 3).map(d => {
    const hourly = Array.isArray(d.hourly) ? d.hourly : [];
    const noon = hourly.find(h => String(h.time) === "1200") || hourly[Math.floor(hourly.length / 2)] || hourly[0] || {};
    const kind = wwoKind(noon.weatherCode);
    const chance = hourly.map(h => num(h.chanceofrain)).filter(v => v != null);
    return {
      date: d.date,
      high: num(d.maxtempC),
      low: num(d.mintempC),
      code: kind,
      text: KIND_TEXT[kind],
      rain: chance.length ? Math.max(...chance) : null,
      wet: isWetKind(kind)
    };
  });

  const cc = (data.current_condition || [])[0] || {};
  const curKind = wwoKind(cc.weatherCode);
  return {
    current: {
      temp: num(cc.temp_C),
      feels: num(cc.FeelsLikeC),
      code: curKind,
      text: KIND_TEXT[curKind],
      humidity: num(cc.humidity),
      windKmh: num(cc.windspeedKmph),
      windDeg: num(cc.winddirDegree),
      precip: num(cc.precipMM)
    },
    days
  };
}

/* ---------------- 注册表与统一入口 ---------------- */

const ADAPTERS = {
  "open-meteo": openMeteo,
  "visual-crossing": visualCrossing,
  "qweather": qweather,
  "met-norway": metNorway,
  "seventimer": sevenTimer,
  "wttr": wttr
};

export function isConfigured(id, prefs) {
  const meta = SOURCES[id];
  if (!meta) return false;
  if (meta.needKey && !(prefs.keys?.[id] || "").trim()) return false;
  // 浏览器直连会被 CORS 拦截的来源，必须配置代理才参与自动切换
  if (meta.requiresProxy && !(prefs.proxy?.url || "").trim()) return false;
  return true;
}

/** 解析当前请求链：已启用的 7 日源按用户顺序，末尾追加降级源 */
export function resolveChain(prefs) {
  const seven = prefs.order.filter(id => prefs.enabled[id] && isConfigured(id, prefs));
  const degraded = Object.keys(SOURCES).filter(id => SOURCES[id].degraded && prefs.enabled[id] && isConfigured(id, prefs));
  return [...seven, ...degraded];
}

export async function fetchFromSource(id, city, prefs, signal) {
  const adapter = ADAPTERS[id];
  const meta = SOURCES[id];
  if (!adapter) throw new SourceError("未知数据源", "E_UNKNOWN");

  const started = performance.now();
  const raw = await adapter(city, prefs, signal);
  const days = (raw.days || []).filter(d =>
    d && d.date && Number.isFinite(d.high) && Number.isFinite(d.low)
  );
  if (!days.length) throw new SourceError("没有可用的预报数据", "E_EMPTY");
  if (!meta.degraded && days.length < 7) throw new SourceError(`有效天数不足 7 天（${days.length} 天）`, "E_SHORT");

  return {
    sourceId: id,
    sourceName: meta.name,
    attribution: meta.attribution,
    fetchedAt: Date.now(),
    tz: city.tz || "Asia/Shanghai",
    partial: days.length < 7,
    elapsedMs: Math.round(performance.now() - started),
    current: raw.current || null,
    days: days.slice(0, 7)
  };
}

export { windLevel };
