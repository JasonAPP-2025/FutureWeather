# 未来天气 · 7 日天气预报 PWA

可安装、可离线、多数据源自动故障转移的 7 日天气预报。默认城市 **禅城（广东 · 佛山）**，可在页面内搜索切换。

## 运行

```bash
node serve.mjs          # http://localhost:5173
```

无需构建、无第三方依赖。Service Worker 需要 `localhost` 或 HTTPS 才会生效，直接双击 `index.html` 无法离线。

部署到任意静态托管（GitHub Pages / Cloudflare Pages / Netlify / 对象存储）时，把整个目录上传即可，`manifest.webmanifest` 与 `sw.js` 均使用相对路径，可放在子目录下。

## 功能

- **当前天气**：温度、体感、湿度、风向风力、今日降水概率、更新时间。
- **7 日趋势图**：按容器高度自适应绘制；底色按天气语义着色（雨天 ≥40% 降水概率 → 蓝，最高温 ≥30°C → 橙，其余 → 舒适绿）；每个高温点上标温度、低温点下标温度；最高温日变化以胶囊显示在当天最高点与最低点之间，降幅 ≥5°C 转红并与标题行“冷空气 · 最高温下降 N°C”同步。
- **7 日卡片**：天气图标、状态标签、降水概率、温度区间条。
- **数据源与自动切换**：6 个来源，按用户顺序逐个请求，单个超时 4 秒；失败 / 超时 / 非 JSON / 字段缺失 / 有效天数不足即切下一个；连续失败 2 次熔断 5 分钟；一次展示只用单一来源完整数据，不混合拼接。
- **参考天气**：页内弹层加载 MSN 佛山页面（固定），被 CSP 拦截时给出说明与新窗口入口。
- **城市**：常用城市快捷选择 + Open-Meteo 中文地理编码搜索；支持多关键词限定（“南海 佛山”“广东 南海”）、经纬度直输（`23.02,113.14`）；结果按“国内优先 + 人口降序”排序，并显示所属省市与人口；选择后持久化。
- **离线**：应用壳预缓存；天气数据按城市缓存，断网时显示缓存并标注“离线 · 上次更新于 xx:xx”。
- **PWA**：manifest、192/512/maskable 图标、安装按钮（`beforeinstallprompt`）；等待型 Service Worker + 回到前台检查更新，点“刷新”才重载；页脚显示版本号。

## 数据源

| 顺序 | 来源 | Key | 天数 | 说明 |
|---|---|---|---|---|
| 1 | Open-Meteo | 不需要 | 16 | 默认主力，浏览器直连 |
| 2 | Visual Crossing | 可选（本实现匿名） | 15 | 浏览器直连，需署名 |
| 3 | 和风天气 QWeather | 需要 | 7 | 填写 Key 后参与切换，可置顶 |
| 4 | MET Norway | 不需要 | 9 | 免 Key 直连，建议遵守其 UA 约定 |
| 5 | 7Timer | 不需要 | 8（3 小时粒度聚合） | 接口无 CORS 头，需配置代理后才参与切换 |
| — | wttr.in | 不需要 | 3 | 降级参考源，固定在最后；无 CORS 头，需配置代理 |

> 浏览器端直连可用的是前三个（Open-Meteo / Visual Crossing / MET Norway）。和风天气填 Key 后可用；7Timer 与 wttr.in 需要「CORS 代理地址」（格式 `https://your-proxy.example/?url={url}`）。全部 7 日源都失败时，若 wttr.in 可用会进入 3 天降级模式并明确提示，不补造剩余日期。

## 目录

```
index.html                页面骨架与弹层
manifest.webmanifest      PWA 清单
sw.js                     预缓存应用壳 + 天气接口网络优先缓存
serve.mjs                 本地静态服务器
assets/css/app.css        样式
assets/js/config.js       数据源元信息、默认配置、常量
assets/js/store.js        localStorage：偏好 / 城市 / 缓存
assets/js/weather.js      天气代码归一化、图标、文案、时间格式
assets/js/sources.js      6 个来源适配器 + 配置判断 + 统一入口
assets/js/chart.js        趋势图与降温提示
assets/js/app.js          状态、请求链、故障转移、渲染与交互
icons/                    favicon 与 PNG 图标
tests/check-version.mjs   版本四件套一致性检查（发版前必跑）
```

## 版本与升级

版本号是单一真源，发版时以下位置必须一起改（`0.1.0` 是当前版本）：

| 位置 | 内容 |
|---|---|
| `assets/js/config.js` | `export const APP_VERSION = "0.1.0"` |
| `sw.js` | `const VERSION = "0.1.0"`（缓存名 `future-weather-shell-v…` / `future-weather-api-v…` 由它生成，`ASSETS` 自动带 `?v=`） |
| `index.html` | 入口 `app.css?v=0.1.0`、`app.js?v=0.1.0`，页脚 `#appVer` 显示 `v0.1.0` |
| `assets/js/*.js` | 所有相对 import 的 `?v=0.1.0`（app / chart / sources / store） |

改完执行 `node tests/check-version.mjs`，断言以上四处一致、`ASSETS` 覆盖全部版本化资源、页脚显示最新版本；不通过会列出具体文件并退出码 1。

更新机制：
- `serve.mjs` 所有响应 `Cache-Control: no-store`；页面引用的 css/js 与模块 import 都带 `?v=`，`register("./sw.js", { updateViaCache: "none" })`。
- Service Worker 为**等待型**：`install` 不 `skipWaiting`，缓存资源逐个用 `cache: "no-store"` 请求；`activate` 清理非当前版本缓存并 `clients.claim()`。
- 页面仅在 `visibilitychange → visible` 且联网时调用 `registration.update()`（不轮询）；新版本就绪后弹「发现新版本，刷新后生效」，点「刷新」发 `SKIP_WAITING` → `controllerchange` → 重载，不自动打断输入。
- 因为缓存名和资源 URL 都带版本号，新版本激活后旧缓存整体作废，不会再出现“HTML 新、JS/CSS 旧”。

## 已验证

- 真实接口：Open-Meteo / Visual Crossing / MET Norway 返回 7 日数据并正确渲染（禅城 7 日高低温、雨天底色、01-01 下降 8°C）。
- 故障转移：阻断 Open-Meteo 后自动切到 Visual Crossing，弹出提示并显示横幅。
- 降级：7 日源全部失败且 wttr.in 返回 3 天时进入降级模式（3 张卡 + 提示）。
- 全部失败且无缓存时显示错误页与“重试”按钮。
- 来源排序 / 停用持久化，重新加载后仍生效，并在关闭设置后立即按新顺序请求。
- 城市搜索：“南海 佛山”精确到 1 条（广东 · 佛山市 · 人口 367 万），“广东 南海”3 条且佛山置首，`23.02,113.14` 走自定义坐标，“杭州”切换成功并写入本地存储。
- 风向风力：`东南/东北风` 改由小标题展示、风级放大字，左卡加宽到 396px、趋势卡收到 786px；1440 与 390 宽度下三个指标磁贴均不越界。
- Service Worker 离线：断网刷新仍能打开并显示“离线 · 上次更新于 xx:xx”。
- 版本与升级：`node tests/check-version.mjs` 通过；缓存为 `future-weather-shell-v0.1.0`、条目均为 `?v=0.1.0`、页脚显示 `v0.1.0`；模拟发布新版 `sw.js`（仅改 VERSION）后回前台触发更新 → 弹「发现新版本，刷新后生效」且未自动刷新 → 点「刷新」后重载、新缓存 `v0.1.1` 生效、旧缓存 `v0.1.0` 已删除；升级后离线刷新仍可打开。
- 1440 / 1280 / 1024 / 1920 与 390×844 移动端均无横向溢出，图表与容器高度一致。
- MSN 弹层：iframe 被 CSP 拦截后自动切换到说明面板并提供新窗口入口；关闭时销毁 iframe。
