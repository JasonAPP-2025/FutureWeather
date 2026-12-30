// 天气代码归一化、图标、文案与时间格式

export const KIND_TEXT = {
  clear: "晴",
  partly: "多云",
  cloudy: "阴",
  overcast: "阴",
  fog: "雾",
  drizzle: "小雨",
  rain: "小雨",
  heavy: "大雨",
  thunder: "雷阵雨",
  snow: "小雪",
  sleet: "雨夹雪"
};

const CLOUD = "M15 37c-4 0-7-2.6-7-6.2 0-3.2 2.4-5.8 5.7-6.2C14.9 20.6 18.6 18 23 18c5.5 0 10 4 10.5 9.3 3.6.3 6.5 2.7 6.5 5.7 0 2.3-1.9 4-4.6 4H15Z";

function drops(count, color = "#4A8FE7") {
  const xs = count >= 5 ? [13, 19.5, 26, 32.5, 38] : [16, 24, 32];
  return xs.slice(0, count).map(x => `<path d="M${x} 37.5 ${x - 1.7} 43" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>`).join("");
}

export function weatherIcon(kind) {
  const c = KIND_TEXT[kind] ? kind : "partly";
  const sun = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFB45C"/>`;
  const sunRays = (cx, cy, r) => {
    const rays = [];
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      const x1 = cx + Math.cos(a) * (r + 2.4), y1 = cy + Math.sin(a) * (r + 2.4);
      const x2 = cx + Math.cos(a) * (r + 5), y2 = cy + Math.sin(a) * (r + 5);
      rays.push(`<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`);
    }
    return `<g stroke="#FFB45C" stroke-width="1.9" stroke-linecap="round" opacity=".92">${rays.join("")}</g>`;
  };

  if (c === "clear") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">${sun(24, 24, 10.5)}${sunRays(24, 24, 10.5)}</svg>`;
  }
  if (c === "partly") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      ${sun(15.5, 14, 6.6)}${sunRays(15.5, 14, 6.6)}
      <path d="${CLOUD}" fill="#FFFFFF" stroke="#C4DAE7" stroke-width="1.8" stroke-linejoin="round" transform="translate(4 8) scale(.92)"/>
    </svg>`;
  }
  if (c === "cloudy") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g transform="translate(8 -2) scale(.78)" opacity=".72"><path d="${CLOUD}" fill="#D6E8F2" stroke="#C2D7E3" stroke-width="1.8" stroke-linejoin="round"/></g>
      <g transform="translate(-1 4)"><path d="${CLOUD}" fill="#FFFFFF" stroke="#BDD5E3" stroke-width="1.8" stroke-linejoin="round"/></g>
    </svg>`;
  }
  if (c === "overcast") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g transform="translate(10 -3) scale(.74)" opacity=".78"><path d="${CLOUD}" fill="#C9DCE8" stroke="#B7CEDC" stroke-width="1.8" stroke-linejoin="round"/></g>
      <g transform="translate(-2 5)"><path d="${CLOUD}" fill="#EAF3F8" stroke="#AEC8D8" stroke-width="1.8" stroke-linejoin="round"/></g>
    </svg>`;
  }
  if (c === "fog") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g opacity=".9">${sun(24, 17, 7.4)}</g>
      <g stroke="#B9CDD8" stroke-width="2.2" stroke-linecap="round">
        <path d="M9 27h30"/><path d="M13 33h22"/><path d="M17 39h14"/>
      </g>
      <path d="${CLOUD}" fill="#FFFFFF" stroke="#C4DAE7" stroke-width="1.8" stroke-linejoin="round" transform="translate(3 3) scale(.9)" opacity=".75"/>
    </svg>`;
  }
  if (c === "drizzle" || c === "rain") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g transform="translate(0 -6)">
        ${sun(15, 13, 6.2)}
        <g stroke="#FFB45C" stroke-width="1.9" stroke-linecap="round" opacity=".92">
          <path d="M15 3.2v2.4"/><path d="m6.2 5.8 1.7 1.7"/><path d="m23.8 5.8-1.7 1.7"/><path d="M4 14h2.3"/><path d="M23.7 14H26"/>
        </g>
        <path d="${CLOUD}" fill="#FFFFFF" stroke="#C4DAE7" stroke-width="1.8" stroke-linejoin="round"/>
      </g>
      ${drops(c === "drizzle" ? 3 : 3)}
    </svg>`;
  }
  if (c === "heavy") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="${CLOUD}" fill="#DCEAF2" stroke="#A9C4D5" stroke-width="1.8" stroke-linejoin="round" transform="translate(1 0)"/>
      <g stroke="#4A8FE7" stroke-width="2.6" stroke-linecap="round">
        <path d="M13 38 11.2 44"/><path d="M19.5 38 17.7 44"/><path d="M26 38 24.2 44"/><path d="M32.5 38 30.7 44"/><path d="M38 38 36.2 44"/>
      </g>
    </svg>`;
  }
  if (c === "thunder") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="${CLOUD}" fill="#D3E3ED" stroke="#A2BCCE" stroke-width="1.8" stroke-linejoin="round" transform="translate(1 -1)"/>
      <path d="M25 31.5 19.5 40h4.6l-1.6 6.5L29 37.4h-4.6l1.6-5.9Z" fill="#F7B33F" stroke="#E79B22" stroke-width="1" stroke-linejoin="round"/>
      <g stroke="#4A8FE7" stroke-width="2.4" stroke-linecap="round"><path d="M13 37.5 11.6 42"/><path d="M36 37.5 34.6 42"/></g>
    </svg>`;
  }
  if (c === "snow") {
    return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="${CLOUD}" fill="#FFFFFF" stroke="#C4DAE7" stroke-width="1.8" stroke-linejoin="round"/>
      <g stroke="#7FB4E8" stroke-width="1.9" stroke-linecap="round">
        <path d="M15 40.5h.01"/><path d="M24 43h.01"/><path d="M33 40.5h.01"/>
        <path d="M19.5 41.5v2.4M18.3 42.7l2.4 0"/><path d="M28.5 41.5v2.4M27.3 42.7l2.4 0"/>
      </g>
      <g fill="#9CC6EE"><circle cx="15" cy="40.5" r="2.1"/><circle cx="24" cy="43" r="2.1"/><circle cx="33" cy="40.5" r="2.1"/></g>
    </svg>`;
  }
  // sleet
  return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path d="${CLOUD}" fill="#FFFFFF" stroke="#C4DAE7" stroke-width="1.8" stroke-linejoin="round"/>
    <g stroke="#4A8FE7" stroke-width="2.4" stroke-linecap="round"><path d="M16 37.5 14.5 42"/><path d="M32 37.5 30.5 42"/></g>
    <circle cx="24" cy="41.5" r="2.2" fill="#9CC6EE"/>
  </svg>`;
}

export function dropSvg(color = "#5F8DB5") {
  return `<svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 1.6c1.9 2.3 3 3.8 3 5.3a3 3 0 1 1-6 0c0-1.5 1.1-3 3-5.3Z" stroke="${color}" stroke-width="1.5" fill="none"/></svg>`;
}

/* ---------- 代码 → 图标类别 ---------- */

export function wmoKind(code) {
  const c = Number(code);
  if (c === 0) return "clear";
  if (c === 1) return "partly";
  if (c === 2) return "partly";
  if (c === 3) return "cloudy";
  if (c === 45 || c === 48) return "fog";
  if ([51, 53, 55, 56, 57].includes(c)) return "drizzle";
  if ([61, 80].includes(c)) return "rain";
  if ([63, 65, 66, 67, 81, 82].includes(c)) return "heavy";
  if ([71, 73, 75, 77, 85, 86].includes(c)) return "snow";
  if ([95, 96, 99].includes(c)) return "thunder";
  return "partly";
}

export function textKind(text) {
  const t = String(text || "");
  if (/雨夹雪/.test(t)) return "sleet";
  if (/雷/.test(t)) return "thunder";
  if (/暴雨|大雨|中雨/.test(t)) return "heavy";
  if (/毛毛雨|细雨/.test(t)) return "drizzle";
  if (/雨|阵雨/.test(t)) return "rain";
  if (/雪/.test(t)) return "snow";
  if (/雾|霾|沙|尘/.test(t)) return "fog";
  if (/阴/.test(t)) return "cloudy";
  if (/多云|少云|晴间/.test(t)) return "partly";
  if (/晴/.test(t)) return "clear";
  return "partly";
}

export function isWetKind(kind) {
  return ["rain", "heavy", "thunder", "drizzle", "snow", "sleet"].includes(kind);
}

/* ---------- 风级 ---------- */

const BEAUFORT = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
export function windLevel(kmh) {
  const v = Number(kmh);
  if (!Number.isFinite(v)) return null;
  let lvl = 0;
  for (const edge of BEAUFORT) {
    if (v >= edge) lvl++;
  }
  return Math.min(lvl, 12);
}

export function windDirText(deg) {
  if (!Number.isFinite(Number(deg))) return "";
  const dirs = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
  return dirs[Math.round(((Number(deg) % 360) / 45)) % 8] + "风";
}

/* ---------- 日期与时间 ---------- */

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function parseISODate(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function weekdayOf(dateStr) {
  return WEEKDAYS[parseISODate(dateStr).getUTCDay()];
}

export function shortDate(dateStr) {
  const [, m, d] = String(dateStr).split("-");
  return `${m}-${d}`;
}

export function dotDate(dateStr) {
  const [, m, d] = String(dateStr).split("-");
  return `${m}.${d}`;
}

export function dayLabel(index, dateStr) {
  if (index === 0) return "今天";
  if (index === 1) return "明天";
  return weekdayOf(dateStr);
}

export function dateInTZ(dateStr) {
  const dt = parseISODate(dateStr);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return `${dt.getUTCMonth() + 1}月${dt.getUTCDate()}日 · ${weekdayOf(dateStr)}`;
}

export function clockInTZ(ts, tz) {
  try {
    return new Intl.DateTimeFormat("zh-CN", { timeZone: tz || "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts));
  } catch {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}

export function localDateKey(ms, tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  } catch {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
}

/* ---------- 卡片文案 ---------- */

export function deriveTag(day, delta) {
  const wet = day.wet || isWetKind(day.code);
  if (delta != null && delta <= -5) return "降温添衣";
  if ((day.rain != null && day.rain >= 40) || (wet && (day.rain == null || day.rain >= 40))) return "记得带伞";
  if (day.high >= 30) return "注意防暑";
  if ((day.rain != null && day.rain > 0) || wet) return "外出备伞";
  if (day.low <= 5) return "早晚添衣";
  if (day.code === "fog") return "注意能见度";
  if (day.high >= 18 && day.low >= 10) return "体感舒适";
  return "适宜出行";
}

export function noteForDay(day, delta) {
  const wet = day.wet || isWetKind(day.code);
  const rainy = day.rain != null ? day.rain >= 40 : wet;
  if (delta != null && delta <= -5) return `冷空气到来，最高温较前日下降 ${Math.abs(Math.round(delta))}°C，注意添衣保暖。`;
  if (day.high >= 30) return `最高温 ${Math.round(day.high)}°C，注意防暑补水。`;
  if (rainy) {
    return day.rain != null ? `${day.text}，降水概率 ${Math.round(day.rain)}%，出门记得带伞。` : `${day.text}，出门记得带伞。`;
  }
  if ((day.rain != null && day.rain > 0) || wet) return `可能有零星降水（${day.rain != null ? `${Math.round(day.rain)}%` : "概率较低"}），外出建议备把伞。`;
  if (day.low <= 5) return `早晚偏凉，最低 ${day.low}°C，注意添衣。`;
  if (day.code === "fog") return "能见度较低，出行注意安全。";
  if (day.high >= 18 && day.low >= 10) return "体感舒适，适合外出与晾晒。";
  return "天气平稳，适合安排出行。";
}
