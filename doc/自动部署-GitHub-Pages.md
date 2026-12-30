# 自动部署到 GitHub Pages

> 参考 `IPad主屏幕应用-方程求解/doc/自动部署-GitHub-Pages.md` 的六步流程。
> 线上地址：https://jasonapp-2025.github.io/FutureWeather/
> 仓库：https://github.com/JasonAPP-2025/FutureWeather

## 1. 前置

- 纯静态 PWA：`index.html`、`assets/`、`icons/`、`manifest.webmanifest`、`sw.js`；全部相对路径，`manifest` 的 `start_url/scope` 为 `./`，SW 注册 `./sw.js`。
- 本机 Windows + PowerShell 5.1 + git + curl.exe + node；GitHub 凭据在 Windows 凭据管理器（`git:https://github.com`），token 需 `repo` 权限；token 只在内存变量中使用，不打印、不落盘。
- 发版先改版本四件套并跑 `node tests/run_tests.mjs`（内含版本一致性 + 语法 + 相对路径自检）。

## 2. 标准流程（`doc/deploy-github-pages.ps1`）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "E:\chuxuan\me-test\ipa-pwa-7日天气预报\doc\deploy-github-pages.ps1" `
  -ProjectDir "E:\chuxuan\me-test\ipa-pwa-7日天气预报" -RepoName FutureWeather `
  -CommitMessage "feat: 未来天气 7 日预报 PWA v0.1.0"
```

六步：跑 `tests/run_tests.mjs` → 读凭据校验账号 → 无仓库则 `POST /user/repos` 创建 → clone 到 `E:\chuxuan\me-test\github-pages\FutureWeather` 复制文件并 commit/push → `POST/PUT /repos/.../pages`（`main` / `/`）→ 轮询首页 200 且线上 `sw.js` 出现 `future-weather-shell-v<版本>`。

本项目的 SW 版本写法是 `const VERSION = "0.1.0"` + `const SHELL_CACHE = \`future-weather-shell-v${VERSION}\``，脚本已扩展识别该写法（marker = `future-weather-shell-v0.1.0`）。

## 3. 网络受限时的替代：GitHub Git Data API 提交

本次执行时 `git clone/push github.com` 走本机代理返回 `CONNECT tunnel failed, response 502`（直连超时），但 `api.github.com` 正常，因此改用 REST API 生成提交：

1. `POST /git/blobs`（base64）逐个上传文件；
2. `POST /git/trees` 生成树（无 `base_tree`）；
3. `GET /git/ref/heads/main` 取父提交（空仓 404 则无父）；
4. `POST /git/commits` 生成提交；
5. 空仓 `POST /git/refs` 建 `refs/heads/main`，已有则 `PATCH /git/ref/heads/main`；
6. 之后照常 `POST/PUT /pages` 并轮询。

对应脚本在本次临时目录 `%TEMP%\workbuddy\ipa-pwa-7日天气预报\tools\deploy-api.ps1`（不随仓库发布；网络恢复后仍建议用第 2 节标准脚本）。

## 4. 线上验收

- 首页、`sw.js`、`manifest.webmanifest`、`assets/css/app.css?v=0.1.0`、`assets/js/app.js?v=0.1.0`、各模块、图标全部 200；
- 线上 `sw.js` 含 `future-weather-shell-v0.1.0`；
- 无头 Chrome：页脚 `v0.1.0`、SW `active` 且 `controller=true`、缓存 `future-weather-shell-v0.1.0`、真实天气渲染 7 天卡、控制台 0 错。

## 5. 本次部署记录

| 项 | 值 |
|---|---|
| 日期 | 2026-12-30 |
| 仓库 | `JasonAPP-2025/FutureWeather`（公开，`main`） |
| 线上地址 | https://jasonapp-2025.github.io/FutureWeather/ |
| 版本 | v0.1.0（`future-weather-shell-v0.1.0`） |
| 提交方式 | Git Data API（本机 git 走代理 502） |
| 提交 | 见下方“部署日志” |
| 回归测试 | `ALL PASS: 27 assertions` |
| 就绪耗时 | 见部署日志 |
| 验收 | 见部署日志 |

### 部署日志

（由部署脚本/验收步骤回填）
