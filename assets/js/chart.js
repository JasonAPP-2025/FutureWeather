// 7 日趋势图：按容器实际高度绘制，底色语义（舒适/雨天/高温）、高低点温度、区间温差胶囊
import { dayLabel, dotDate, shortDate } from "./weather.js?v=0.1.0";

const FONT = "Segoe UI, Microsoft YaHei, sans-serif";
const FONT_CN = "Microsoft YaHei UI, Microsoft YaHei, sans-serif";

export function bandKind(d) {
  // 有降水概率时按 ≥40% 判定；来源不提供概率时退回天气现象判断
  const rainy = d.rain != null ? d.rain >= 40 : !!d.wet;
  if (rainy) return "rain";
  if (d.high >= 30) return "hot";
  return "soft";
}

/** 首个降温 ≥5°C 的日子，用于标题行提示与红色温差胶囊 */
export function sharpDrop(days) {
  for (let i = 1; i < days.length; i++) {
    const delta = days[i].high - days[i - 1].high;
    if (delta <= -5) return { index: i, date: days[i].date, delta };
  }
  return null;
}

function smoothPath(points) {
  if (!points.length) return "";
  const p = [points[0], ...points, points[points.length - 1]];
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 1; i < p.length - 2; i++) {
    const p0 = p[i - 1], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function renderChart(wrap, days) {
  if (!wrap) return;
  if (!Array.isArray(days) || !days.length) {
    wrap.innerHTML = `<div class="chart-empty">暂无趋势数据</div>`;
    return;
  }

  const W = Math.max(280, Math.round(wrap.clientWidth || 774));
  const H = Math.max(260, Math.round(wrap.clientHeight || 330));
  const compact = W < 560;
  const left = compact ? 34 : 46, right = W - (compact ? 14 : 24), top = 50, bottom = H - 72;
  const n = days.length;

  const lows = days.map(d => d.low), highs = days.map(d => d.high);
  const minLow = Math.min(...lows), maxHigh = Math.max(...highs);
  const step = 5;
  let minY = Math.floor((minLow - 1) / step) * step;
  let maxY = Math.ceil((maxHigh + 1) / step) * step;
  if (maxY - minY < 10) { maxY += step; minY -= step; }

  const xs = days.map((_, i) => n === 1 ? (left + right) / 2 : left + (right - left) * i / (n - 1));
  const y = v => top + (maxY - v) / (maxY - minY) * (bottom - top);
  const slot = n === 1 ? (right - left) : (right - left) / (n - 1);
  const bandW = Math.min(compact ? 46 : 168, slot - (compact ? 6 : 12)), bandTop = 12, bandH = H - 64;
  const hp = days.map((d, i) => ({ x: xs[i], y: y(d.high) }));
  const lp = days.map((d, i) => ({ x: xs[i], y: y(d.low) }));
  const drop = sharpDrop(days);

  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="none" role="img" aria-label="未来 ${n} 天最高温与最低温趋势">
    <defs>
      <linearGradient id="bandSoft" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#CDE8D6"/><stop offset="1" stop-color="#EFF9F3"/></linearGradient>
      <linearGradient id="bandRain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C6E2F4"/><stop offset="1" stop-color="#EDF6FC"/></linearGradient>
      <linearGradient id="bandHot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FADCC3"/><stop offset="1" stop-color="#FEF4EB"/></linearGradient>
      <linearGradient id="areaWarm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F9A06B" stop-opacity=".18"/><stop offset="1" stop-color="#F9A06B" stop-opacity="0"/></linearGradient>
      <linearGradient id="lineHigh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFA05A"/><stop offset="1" stop-color="#EE6248"/></linearGradient>
    </defs>`;

  const bandFill = { soft: "url(#bandSoft)", rain: "url(#bandRain)", hot: "url(#bandHot)" };
  days.forEach((d, i) => {
    const kind = bandKind(d);
    s += `<rect x="${(xs[i] - bandW / 2).toFixed(1)}" y="${bandTop}" width="${bandW}" height="${bandH}" rx="20" fill="${bandFill[kind]}" data-kind="${kind}"><title>${dayLabel(i, d.date)} ${d.text} ${Math.round(d.high)}° / ${Math.round(d.low)}°</title></rect>`;
  });

  for (let v = minY; v <= maxY; v += step) {
    const yy = y(v).toFixed(1);
    s += `<line x1="${left - 4}" y1="${yy}" x2="${right + 10}" y2="${yy}" stroke="#D9E6E9" stroke-width="1" stroke-dasharray="2 6" stroke-linecap="round"/>`;
    if (!compact) s += `<text x="8" y="${(+yy + 4).toFixed(1)}" font-family="${FONT}" font-size="11" font-weight="600" fill="#9DB0B8">${v}°</text>`;
  }

  const highCurve = smoothPath(hp);
  const lowCurve = smoothPath(lp);
  if (n > 1) {
    const areaD = `${highCurve} L ${xs[n - 1].toFixed(2)} ${bottom} L ${xs[0].toFixed(2)} ${bottom} Z`;
    s += `<path d="${areaD}" fill="url(#areaWarm)"/>`;
    s += `<path d="${lowCurve}" stroke="#4A86E8" stroke-width="3.1" stroke-linecap="round" stroke-dasharray="8 7"/>`;
    s += `<path d="${highCurve}" stroke="url(#lineHigh)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // 逐日最高温变化胶囊：夹在当天最高点与最低点之间；降幅 ≥5°C 转红，与标题行提示同一阈值
  for (let i = 1; i < n; i++) {
    const delta = Math.round(days[i].high - days[i - 1].high);
    const label = `${delta > 0 ? "↑" : delta < 0 ? "↓" : "→"}${Math.abs(delta)}°`;
    const midY = (hp[i].y + lp[i].y) / 2;
    const isSharp = delta <= -5;
    if (compact) continue; // 窄屏纵向空间不足，温差胶囊交给标题行提示与日期卡片承担
    const fill = isSharp ? "#FFF2EC" : "#FFFFFF";
    const stroke = isSharp ? "#F4B9A7" : "#DCE7EC";
    const ink = isSharp ? "#D15A43" : (delta > 0 ? "#B37A55" : "#6E8E9F");
    const pw = compact ? 32 : 48, ph = compact ? 17 : 22, pr = ph / 2;
    s += `<g class="delta-pill">
      <rect x="${(xs[i] - pw / 2).toFixed(1)}" y="${(midY - ph / 2).toFixed(1)}" width="${pw}" height="${ph}" rx="${pr}" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>
      <text x="${xs[i].toFixed(1)}" y="${(midY + (compact ? 3.2 : 4)).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="${compact ? 9.2 : 11}" font-weight="800" letter-spacing=".2" fill="${ink}">${label}</text>
    </g>`;
  }

  hp.forEach((p, i) => {
    const color = drop && drop.index === i ? "#E35F47" : "#F5824B";
    const isFirst = i === 0;
    if (isFirst) s += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="13" stroke="rgba(245,130,75,.22)" stroke-width="1.5"/>`;
    s += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${isFirst ? 7.2 : 6.2}" fill="#FFFFFF" stroke="${color}" stroke-width="3.2"/>`;
  });

  lp.forEach((p, i) => {
    const size = i === 0 ? 12.5 : 11;
    s += `<rect x="${(p.x - size / 2).toFixed(1)}" y="${(p.y - size / 2).toFixed(1)}" width="${size}" height="${size}" rx="3.6" fill="#FFFFFF" stroke="#4A86E8" stroke-width="3.2"/>`;
  });

  // 最高温标在高点上方，最低温标在低点下方
  days.forEach((d, i) => {
    const hiFill = drop && drop.index === i ? "#D2452F" : "#DB6326";
    s += `<text x="${hp[i].x.toFixed(1)}" y="${(hp[i].y - (i === 0 ? 18 : 16)).toFixed(1)}" text-anchor="middle"
      font-family="${FONT}" font-size="${compact ? 10.5 : 12.5}" font-weight="800"
      fill="${hiFill}" stroke="#FFFFFF" stroke-width="${compact ? 2.4 : 3}" paint-order="stroke" stroke-linejoin="round">${Math.round(d.high)}°</text>`;
    s += `<text x="${lp[i].x.toFixed(1)}" y="${(lp[i].y + (i === 0 ? 24 : 22)).toFixed(1)}" text-anchor="middle"
      font-family="${FONT}" font-size="${compact ? 10.5 : 12.5}" font-weight="800"
      fill="#2C76CE" stroke="#FFFFFF" stroke-width="${compact ? 2.4 : 3}" paint-order="stroke" stroke-linejoin="round">${Math.round(d.low)}°</text>`;
  });

  days.forEach((d, i) => {
    const color = i === 0 ? "#2D70C7" : (drop && drop.index === i) ? "#D25B45" : "#1D3A45";
    s += `<text x="${xs[i].toFixed(1)}" y="${H - 34}" text-anchor="middle" font-family="${FONT_CN}" font-size="${compact ? 11 : 13.5}" font-weight="800" fill="${color}">${dayLabel(i, d.date)}</text>`;
    s += `<text x="${xs[i].toFixed(1)}" y="${H - 16}" text-anchor="middle" font-family="${FONT}" font-size="${compact ? 9 : 10.5}" font-weight="600" fill="#91A7AF">${dotDate(d.date)}</text>`;
  });

  s += `</svg>`;
  wrap.innerHTML = s;
}

export function alertText(days) {
  const drop = sharpDrop(days);
  if (!drop) return "";
  return `${shortDate(drop.date)} 冷空气 · 最高温下降 ${Math.abs(Math.round(drop.delta))}°C`;
}
