// 版本号：发版时与 sw.js 的 VERSION、index.html 与各模块 import 的 ?v= 一并递增（见 README「版本与升级」）
export const APP_VERSION = "0.1.0";

// 数据源元信息与默认配置
export const SOURCES = {
  "open-meteo": {
    id: "open-meteo",
    name: "Open-Meteo",
    desc: "免 Key 直连 · 16 日预报 · 非商业免费",
    short: "OM",
    accent: "om",
    days: 7,
    needKey: false,
    keyLabel: "",
    attribution: { text: "Weather data by Open-Meteo.com", href: "https://open-meteo.com/" }
  },
  "visual-crossing": {
    id: "visual-crossing",
    name: "Visual Crossing",
    desc: "匿名可直连 · 15 日预报 · 需署名",
    short: "VC",
    accent: "vc",
    days: 7,
    needKey: false,
    keyLabel: "",
    attribution: { text: "Weather data provided by Visual Crossing Weather", href: "https://www.visualcrossing.com/weather-data" }
  },
  "qweather": {
    id: "qweather",
    name: "和风天气 QWeather",
    desc: "中国区到区县 · 7 日预报 · 需自己的 Key",
    short: "QW",
    accent: "qw",
    days: 7,
    needKey: true,
    keyLabel: "和风天气 Key",
    attribution: { text: "天气数据由和风天气 QWeather 提供", href: "https://www.qweather.com/" }
  },
  "met-norway": {
    id: "met-norway",
    name: "MET Norway",
    desc: "全球兜底 · 9 日预报 · 免 Key 直连",
    short: "MET",
    accent: "met",
    days: 7,
    needKey: false,
    keyLabel: "",
    needProxy: false,
    attribution: { text: "Weather data by MET Norway (CC BY 4.0)", href: "https://www.met.no/en/free-meteorological-data" }
  },
  "seventimer": {
    id: "seventimer",
    name: "7Timer",
    desc: "估算值 · 3 小时粒度聚合 · 浏览器直连受 CORS 限制",
    short: "7T",
    accent: "seven",
    days: 7,
    needKey: false,
    keyLabel: "",
    requiresProxy: true,
    attribution: { text: "Weather data by 7Timer!", href: "http://www.7timer.info/" }
  },
  "wttr": {
    id: "wttr",
    name: "wttr.in",
    desc: "仅 3 天 · 全部 7 日源失败后的降级参考 · 需代理",
    short: "WT",
    accent: "wttr",
    days: 3,
    needKey: false,
    keyLabel: "",
    requiresProxy: true,
    degraded: true,
    attribution: { text: "Weather data by wttr.in", href: "https://wttr.in/" }
  }
};

// 7 日主链默认顺序（wttr.in 固定为降级源，不参与排序）
export const DEFAULT_ORDER = ["open-meteo", "visual-crossing", "qweather", "met-norway", "seventimer"];
export const DEGRADED_IDS = ["wttr"];

export const DEFAULT_CITY = {
  name: "禅城",
  admin: "广东 · 佛山",
  lat: 23.02022,
  lon: 113.12824,
  tz: "Asia/Shanghai"
};

export const QUICK_CITIES = [
  { name: "禅城", admin: "广东 · 佛山", lat: 23.02022, lon: 113.12824, tz: "Asia/Shanghai" },
  { name: "广州", admin: "广东 · 广州", lat: 23.1291, lon: 113.2644, tz: "Asia/Shanghai" },
  { name: "深圳", admin: "广东 · 深圳", lat: 22.5431, lon: 114.0579, tz: "Asia/Shanghai" },
  { name: "北京", admin: "北京", lat: 39.9042, lon: 116.4074, tz: "Asia/Shanghai" },
  { name: "上海", admin: "上海", lat: 31.2304, lon: 121.4737, tz: "Asia/Shanghai" },
  { name: "成都", admin: "四川 · 成都", lat: 30.5728, lon: 104.0668, tz: "Asia/Shanghai" },
  { name: "杭州", admin: "浙江 · 杭州", lat: 30.2741, lon: 120.1551, tz: "Asia/Shanghai" }
];

export const MSN_REFERENCE_URL =
  "https://www.msn.cn/zh-cn/weather/forecast/in-%E5%B9%BF%E4%B8%9C%E7%9C%81,%E4%BD%9B%E5%B1%B1%E5%B8%82" +
  "?loc=eyJsIjoi5L2b5bGx5biCIiwiciI6IuW5v%2BS4nOecgSIsImMiOiLkuK3ljY7kurrmsJHlhbHlkozlm70iLCJpIjoiQ04iLCJnIjoiemgtY24iLCJ4IjoiMTEzLjE2MjM2MTE0NTAxOTUzIiwieSI6IjIzLjAyNjY0MTg0NTcwMzEyNSJ9" +
  "&weadegreetype=C";

export const FETCH_TIMEOUT = 4000;      // 单个来源超时（ms）
export const BREAKER_THRESHOLD = 2;     // 连续失败 N 次后熔断
export const BREAKER_COOLDOWN = 5 * 60 * 1000;
export const CACHE_TTL = 15 * 60 * 1000; // 缓存有效期 15 分钟
