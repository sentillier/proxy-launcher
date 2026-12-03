# Proxy Launcher · 代理注入启动器 — 技术设计方案

> 基于 [`antigravity-launcher`](https://github.com/Ikaros-521/antigravity-launcher) 的进程级代理注入架构重构，面向 `proxy-launcher` 仓库持续演进：
> - **v1.1（已实现）**：多应用配置模型（桌面客户端 + 终端 CLI）与独立 Mihomo 托管引擎（严格端口锁定）。
> - **v1.2（已实现）**：新增 **ProxyBridge** 并行透明代理进程管理（拉起、测试、打开界面、停止、进程状态、配置）与 **模块化界面显隐控制**（核心常驻 + 辅助模块通过标题栏单菜单按钮控制）。
> - **v1.3（已实现）**：新增 **AG Mobile Bridge** 并行远程守护桥托管（`CH03 MOBILE BRIDGE`，支持 `serve` 按需进程与 `LaunchAgent` 开机自启双模式、精简启停/重启/自检/配置，并纳入标题栏模块菜单按需显隐）。
> - **v1.4（已实现）**：新增 **Tailscale** 并行组网与私有 Serve 托管（`CH04 TAILSCALE`，支持 GUI/CLI 双模式、定向 `serve` 反代与 3 层诊断），并将 4 通道外网测速升级为 **真实端到端 TLS 握手测速**（修复原 `CONNECT 200` 秒回导致的 `~2ms` 假延迟，并修正全通道状态灯联动）。
> - **v1.5（本次新增规划）**：**统一网络拓扑与启动工作台（`TOPOLOGY & LAUNCH DECK`）**——将原上下分离的「隧道与网络诊断」与「多应用启动台」融合为端到端实时网络拓扑工作台：左侧 `LOCAL` 虚线机箱内置单行折叠态应用卡片（点击「展开」弹出居中详情弹窗，`+ 新增` 弹出居中编辑弹窗保存后入图，不挤压拓扑高度）；出站流量从各应用卡片右缘出发先经 **`CH02 ProxyBridge`** 再进入 **`CH01 Mihomo`** 后直连远端 **`VPS`** 与 4 条完整域名单列 TLS 测速通道；下路从 **`Antigravity`** 左缘绕过卡片底部引出 **`CH03 Mobile Bridge`** → **`CH04 Tailscale / Tunnel`** → **`Mobile Phone`**，并将顶部 `CH01~CH04` 运行状态实时联动到拓扑节点与带方向箭头的 SVG 连线动画。

---

## 1. 背景与目标

许多桌面开发/AI 客户端（Electron / Chromium、Go 后端、Node 运行时等）以及部分不遵循标准代理环境变量的原生客户端存在网络栈代理读取不一致的问题：
- **Electron / Chromium 层**：优先读取操作系统代理或 `--proxy-server` 启动参数。
- **Go `net/http` / Rust / Python / CLI 工具**：读取进程环境变量（`HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` 及小写变体）。
- **Node 核心网络模块**：通常需要环境变量或显式代理配置。
- **绕过环境变量或无代理设置的应用**：需要操作系统层按应用/规则透明转发（如 macOS Network Extension / Windows WinDivert / Linux eBPF）。

**核心目标**：
1. **进程级精准注入（v1.1 已实现）**：不开启 TUN、不修改系统代理，在创建目标进程时将代理环境变量与可选的 Chromium 启动参数精准注入该进程树；支持多个应用同时以代理模式独立运行、互不干扰。
2. **独立 Mihomo 托管引擎（v1.1 已实现）**：自动探测独立安装的 `mihomo`（拒绝 Clash Verge 路径），基于订阅 URL 或本地只读 YAML 生成隔离的 `runtime.yaml`，并严格锁定 `mixed-port` 与 `external-controller`，支持热重载与本地/在线 Metacubexd Web UI。
3. **ProxyBridge 透明代理并行托管（v1.2 已实现）**：与 Mihomo / 外部代理并行存在，提供跨平台 ProxyBridge 的进程拉起、GUI/CLI 双模式配置与互斥保护、运行状态与来源识别（托管 vs 外部运行）、窗口置顶（打开界面）、优雅停止以及分层自检与无代理真实连通性测试。
4. **AG Mobile Bridge 远程守护桥并行托管（v1.3 已实现）**：在顶部引擎面板新增与 Mihomo / ProxyBridge 同级的 **`CH03 MOBILE BRIDGE`** 通道，支持 **按需 `serve` 进程托管（默认，不开机自启）** 与 **`LaunchAgent` 系统常驻（可选开启开机自启）** 双模式切换，提供精简的启动/停止、重启、自检（`doctor`）与配置管理，以及 `/api/health` + plist + 进程表无子进程开销状态监控。
5. **Tailscale 组网托管与真实 TLS 端到端测速（v1.4 已实现）**：新增 **`CH04 TAILSCALE`** 通道（GUI/CLI 双模式、定向 `serve` 私有 HTTPS 反代、Peer 在线状态与 `ping` 探测）；同时将 4 通道测速从仅测本地代理 `CONNECT` 握手改为通过代理完成目标站点真实 TLS 握手计时。
6. **统一网络拓扑与启动工作台（v1.5 规划）**：将手稿级全链路拓扑落地为单一工作台——在 `LOCAL` 虚线框内收纳单行紧凑应用卡并通过居中详情弹窗操作启停/编辑，按 `应用 → CH02 ProxyBridge → CH01 Mihomo → VPS` 与 `Antigravity → CH03 Mobile Bridge → CH04 Tailscale / Tunnel → Mobile Phone` 两条路径贯通实时拓扑图。
7. **模块化界面精简治理（v1.2–v1.5 持续演进）**：采用「核心常驻 + 模块可控」布局，通过标题栏单菜单按钮统一控制辅助模块（右侧拓扑画布开关、注入预览、实时日志）与可选通道（`CH03 MOBILE BRIDGE`、`CH04 TAILSCALE`）的 `visible` 状态并持久化。
8. **跨平台轻量化架构**：保持 macOS / Windows / Linux 跨平台支持与原生 HTML/CSS/JS（无前端构建器负担）的 Electron 架构。

---

## 2. 目录与仓库规划

```text
/Users/senti/Desktop/AW/ProxyInsertLancher/
├── antigravity-launcher/           # 上游参考仓库（只读参考）
├── ProxyBridge/                    # ProxyBridge 参考源码（只读参考）
└── proxy-launcher/                 # 独立 Git 项目目录（proxy-launcher@1.1.0 -> v1.5）
    ├── .git/
    ├── .gitignore
    ├── DESIGN.md                   # 纳入仓库追踪的设计文档（v1.5）
    ├── package.json                # productName: "Proxy Launcher", appId 等
    ├── README.md
    ├── build/                      # 应用图标与打包资源
    ├── tools/                      # 图标生成脚本
    ├── tests/
    │   └── core.test.js            # 核心单元测试（配置、路径解析、TLS 代理测速、Mihomo、ProxyBridge、MobileBridge、Tailscale）
    └── src/
        ├── main.js                 # Electron 主进程、多应用/Mihomo/ProxyBridge/MobileBridge/Tailscale 状态与 IPC 调度
        ├── preload.js              # contextIsolation + sandbox 安全桥接
        ├── core/
        │   ├── config.js           # 持久化配置管理（代理/Mihomo/ProxyBridge/MobileBridge/Tailscale/uiPanels/apps/launchedDesktops）
        │   ├── app-resolve.js      # 路径解析（macOS .app Info.plist 解析、文件校验、模板定义）
        │   ├── proxy.js            # 系统代理读取、端口扫描、真实握手、端到端 TLS 测速与前置校验
        │   ├── mihomo.js           # [v1.1] 独立 Mihomo 进程托管、订阅拉取、runtime.yaml 覆写与 Web UI
        │   ├── proxybridge.js      # [v1.2] ProxyBridge 双模式进程管理、扩展/参数探测与分层测试
        │   ├── mobilebridge.js     # [v1.3] AG Mobile Bridge 外部 Node>=22 探测、serve/LaunchAgent 双模式托管与自检
        │   ├── tailscale.js        # [v1.4] Tailscale GUI/CLI 双模式托管、定向 serve 开关、Peer 状态与 3 层测试
        │   └── launch.js           # 进程表枚举（含 getProcessArgs）、按应用 PID 追踪、拉起与终端启动
        └── renderer/
            ├── index.html          # 主界面（标题栏模块菜单、四通道引擎区、v1.5 统一拓扑工作台、居中详情/配置弹窗）
            ├── style.css           # 玻璃拟态赛博仪表盘样式（v1.5 拓扑画布、SVG 连线动画、居中弹窗、单/双列自适应）
            ├── i18n.js             # 中 / EN 双语字典（日志按 key 动态重译）
            └── app.js              # 渲染进程状态机、四通道联动、SVG 拓扑连线引擎与居中弹窗交互逻辑
```

---

## 3. 数据模型与持久化设计

配置文件位于 Electron `app.getPath('userData')/config.json`，完整结构（含已有字段与 v1.2 新增字段）如下：

```json
{
  "version": 2,
  "proxyMode": "mihomo",
  "proxyUrl": null,
  "preflight": true,
  "workDir": null,
  "activeAppId": "app_1732600000000",
  "apps": [
    {
      "id": "app_1732600000000",
      "name": "Antigravity",
      "kind": "desktop",
      "path": "/Applications/Antigravity.app/Contents/MacOS/Electron",
      "bundlePath": "/Applications/Antigravity.app",
      "injectChromiumFlags": true,
      "extraArgs": ["--remote-debugging-port=0"],
      "extraEnv": {}
    }
  ],
  "launchedDesktops": {
    "app_1732600000000": {
      "pid": 12345,
      "at": 1732600123456,
      "bootAt": 1732500000000
    }
  },
  "mihomo": {
    "binPath": "",
    "sourceType": "url",
    "subscriptionUrl": "",
    "localConfigPath": "",
    "port": 7890,
    "ctrlPort": 19090,
    "secret": "pl_xxxxxxxxxxxx",
    "stopOnQuit": false,
    "lastSubUpdatedAt": null
  },
  "mihomoRuntime": {
    "pid": 12346,
    "at": 1732600123456,
    "bootAt": 1732500000000,
    "port": 7890,
    "ctrlPort": 19090
  },
  "proxybridge": {
    "mode": "gui",
    "guiPath": "",
    "cliPath": "",
    "cliArgs": "--profile Default",
    "stopOnQuit": false,
    "testUrl": "https://www.google.com/generate_204"
  },
  "proxybridgeRuntime": {
    "pid": 23456,
    "mode": "gui",
    "at": 1732600123456,
    "bootAt": 1732500000000
  },
  "mobilebridge": {
    "launchMode": "serve",
    "nodePath": "",
    "entryScript": "",
    "stateDir": "",
    "port": 58470,
    "allowSleep": false,
    "stopOnQuit": false
  },
  "mobilebridgeRuntime": {
    "pid": 34567,
    "launchMode": "serve",
    "port": 58470,
    "at": 1732600123456,
    "bootAt": 1732500000000
  },
  "tailscale": {
    "mode": "gui",
    "guiPath": "",
    "cliPath": "",
    "cliArgs": "",
    "autoServe": false,
    "servePort": 58470,
    "serveHttpsPort": 443,
    "testPeer": "",
    "stopOnQuit": false
  },
  "tailscaleRuntime": {
    "mode": "gui",
    "pid": 45678,
    "managed": true,
    "at": 1732600123456,
    "bootAt": 1732500000000
  },
  "uiPanels": {
    "tunnel": false,
    "envmap": false,
    "console": true,
    "mobilebridge": true,
    "tailscale": true
  }
}
```

### 字段说明

#### 应用与全局基础字段（已有）

| 字段 | 类型 | 说明 |
|---|---|---|
| `version` | `number` | 配置结构版本（固定 `2`） |
| `proxyMode` | `'mihomo' \| 'external'` | Launch Deck 注入与诊断使用的全局代理来源模式（默认 `'mihomo'`） |
| `proxyUrl` | `string \| null` | `external` 模式下用户手动指定的代理 URL |
| `preflight` | `boolean` | 启动应用前是否执行 Google `generate_204` 前置校验（默认 `true`） |
| `workDir` | `string \| null` | 终端 CLI 与快捷终端默认工作目录 |
| `activeAppId` | `string \| null` | 当前选中的应用 ID |
| `apps` | `AppProfile[]` | 多应用配置列表（`id`, `name`, `kind`, `path`, `bundlePath`, `injectChromiumFlags`, `extraArgs`, `extraEnv`） |
| `launchedDesktops` | `Record<string, RuntimeRecord>` | 按 `appId` 记录本工具拉起的桌面应用 PID、`at` 与 `bootAt` |

#### Mihomo 托管引擎字段（已有）

| 字段 | 类型 | 说明 |
|---|---|---|
| `mihomo.binPath` | `string` | 独立 `mihomo` 二进制路径（留空则自动探测，严禁 Clash Verge 路径） |
| `mihomo.sourceType` | `'url' \| 'file'` | 配置来源：直连订阅 URL 或只读本地 YAML 文件 |
| `mihomo.subscriptionUrl` | `string` | 订阅链接 URL |
| `mihomo.localConfigPath` | `string` | 本地 YAML 配置路径 |
| `mihomo.port` | `number` | 覆写后的 `mixed-port`（默认 `7890`，范围 `1024-65535`） |
| `mihomo.ctrlPort` | `number` | 覆写后的 `external-controller` 端口（默认 `19090`，避免与 `port` 冲突） |
| `mihomo.secret` | `string` | 控制器 Bearer Secret（首次启动自动生成 `pl_<hex>`） |
| `mihomo.stopOnQuit` | `boolean` | 退出启动器时是否同步停止 Mihomo（默认 `false`） |
| `mihomo.lastSubUpdatedAt` | `number \| null` | 最近一次订阅更新时间戳 |
| `mihomoRuntime` | `object \| null` | 记录托管 Mihomo 的 `pid`、`at`、`bootAt`、`port`、`ctrlPort` |

#### ProxyBridge 托管字段（v1.2 新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| `proxybridge.mode` | `'gui' \| 'cli'` | 启动模式：`gui` 拉起桌面界面应用，`cli` 以无头命令行参数拉起（默认 `'gui'`） |
| `proxybridge.guiPath` | `string` | ProxyBridge GUI 路径（留空自动探测，macOS 支持 `.app` 自动解析） |
| `proxybridge.cliPath` | `string` | ProxyBridge CLI 路径（留空自动探测，如 `/usr/local/bin/proxybridge`） |
| `proxybridge.cliArgs` | `string` | CLI 模式下纯手动输入的完整参数字符串（默认 `'--profile Default'`） |
| `proxybridge.stopOnQuit` | `boolean` | 退出 Proxy Launcher 时是否自动停止当前托管的 ProxyBridge（默认 `false`，后台常驻） |
| `proxybridge.testUrl` | `string` | 分层测试第 4 步「无代理环境变量真实探针」的目标 URL（默认 `'https://www.google.com/generate_204'`） |
| `proxybridgeRuntime` | `object \| null` | 本工具拉起的 ProxyBridge 运行记录：`{ pid, mode, at, bootAt }`；若进程已退出则在状态轮询中自动清空 |

#### Mobile Bridge 托管字段（v1.3 新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| `mobilebridge.launchMode` | `'serve' \| 'launchagent'` | 启动方式（默认 `'serve'`）：`serve` 由 Proxy Launcher 按需拉起独立进程（不写 plist、不开机自启）；`launchagent` 通过 `install-agent` / `uninstall-agent` 注册 macOS LaunchAgent（Linux 为 systemd user），支持开机自启与崩溃自动拉起 |
| `mobilebridge.nodePath` | `string` | 独立外部 `node`（>= 22）路径（留空自动探测，严禁使用 Electron 自身 `process.execPath`） |
| `mobilebridge.entryScript` | `string` | `ag-mobile-bridge.mjs` 入口脚本路径（留空默认探测 `~/.local/share/ag-mobile-bridge/bin/ag-mobile-bridge.mjs`） |
| `mobilebridge.stateDir` | `string` | 可选覆盖 `AG_MOBILE_STATE_DIR` 状态目录（留空默认 `~/.gemini/ag-mobile-bridge`） |
| `mobilebridge.port` | `number` | 监听端口（默认 `58470`，范围 `1024-65535`） |
| `mobilebridge.allowSleep` | `boolean` | 仅 `serve` 模式生效（默认 `false`）：默认保持 `caffeinate -i -s` 防休眠以确保离开电脑后手机不断连；勾选后透传 `--allow-sleep` 允许系统正常休眠 |
| `mobilebridge.stopOnQuit` | `boolean` | 仅 `serve` 模式生效（默认 `false`）：退出 Proxy Launcher 时是否同步停止托管的 `serve` 进程；`launchagent` 模式下强制忽略，绝不误删系统自启服务 |
| `mobilebridgeRuntime` | `object \| null` | 本工具在 `serve` 模式下拉起的守护进程记录：`{ pid, launchMode, port, at, bootAt }`；进程退出后在状态轮询中自动清空 |

#### Tailscale 托管字段（v1.4 已实现）

| 字段 | 类型 | 说明 |
|---|---|---|
| `tailscale.mode` | `'gui' \| 'cli'` | 启动方式（默认 `'gui'`）：`gui` 拉起 `Tailscale.app` 后执行 `tailscale up`；`cli` 仅执行 `tailscale up`（适用于 `tailscaled`） |
| `tailscale.guiPath` | `string` | Tailscale GUI 路径（留空自动探测 `/Applications/Tailscale.app`） |
| `tailscale.cliPath` | `string` | `tailscale` CLI 路径（留空优先探测 App 内置 `Contents/MacOS/Tailscale`） |
| `tailscale.cliArgs` | `string` | `cli` 模式下可选附加 `up` 参数（如 `--accept-routes`） |
| `tailscale.autoServe` | `boolean` | 启动 Tailscale 成功连接后是否自动确保开启定向 `serve --bg`（默认 `false`） |
| `tailscale.servePort` | `number` | Tailscale Serve 转发的本地目标端口（默认 `58470`，范围 `1024-65535`） |
| `tailscale.serveHttpsPort` | `number` | Tailnet 对外 HTTPS 端口（默认 `443`，范围 `1-65535`） |
| `tailscale.testPeer` | `string` | 3 层自检中 `tailscale ping` 的目标节点名或 IP（留空则自动选取首个在线对端） |
| `tailscale.stopOnQuit` | `boolean` | 退出 Proxy Launcher 时是否同步断开本次托管启动的 Tailscale（默认 `false`，后台常驻） |
| `tailscaleRuntime` | `object \| null` | 记录托管启动的 `{ mode, pid, managed, at, bootAt }` |

#### 界面模块显隐字段（v1.2–v1.5）

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `uiPanels.tunnel` | `boolean` | `false` | **[v1.5 更新]** 控制统一工作台中「右侧网络拓扑视图（Gateway / VPS / 4 通道测速 / Mobile 链路）」的显隐；关闭时工作台仅展示精简 `LOCAL` 应用列表且跳过 4 通道 TLS 测速与外部 IP 拉取 |
| `uiPanels.envmap` | `boolean` | `false` | 是否显示「注入变量预览（INJECTION MAP）」模块 |
| `uiPanels.console` | `boolean` | `true` | 是否显示右侧「实时日志（CONSOLE）」模块 |
| `uiPanels.mobilebridge` | `boolean` | `true` | **[v1.3 已实现]** 是否显示顶部引擎区的「CH03 MOBILE BRIDGE」通道行；隐藏时自动跳过 `/api/health` 轮询探测 |
| `uiPanels.tailscale` | `boolean` | `true` | **[v1.4 已实现]** 是否显示顶部引擎区的「CH04 TAILSCALE」通道行；隐藏时自动跳过 `tailscale status --json` 轮询探测 |

### JSON 导入 / 导出格式
- **导出**：仅导出 `{ version: 2, exportedAt, apps: [...] }` 到用户选择的 `.json` 文件（不包含本机运行时 PID 记录，也不导出本机 `mihomo` / `proxybridge` / `mobilebridge` / `tailscale` 二进制路径与密钥）。
- **导入**：校验 JSON 结构与字段合法性；按 `id` 更新或追加 `apps`，即时持久化并刷新界面。

---

## 4. 核心机制设计

### 4.1 全局代理探测与通用诊断（`src/core/proxy.js`）
- **双源模式**：
  - `proxyMode === 'mihomo'`（严格锁定）：仅检测 `127.0.0.1:<mihomo.port>`；若 Mihomo 未运行返回 `lockedReason: 'stopped'`，端口不可达返回 `lockedReason: 'unreachable'`，不回退扫描系统代理或其他端口。
  - `proxyMode === 'external'`：手动指定 `proxyUrl` 优先 → 系统代理（`scutil --proxy` / Windows 注册表 / GNOME `gsettings`）→ 常见本地端口（`10808 / 10809 / 7890 / 7897 / 7891 / 1080 / 20171 / 8118`）。
- **真实握手分类**：对每个候选同时做 HTTP CONNECT 与 SOCKS5 真实握手，判定 `mixed` / `http` / `socks5` / `dead`；域名交由代理解析，避免本机 DNS 污染。
- **真实端到端 TLS 隧道延迟诊断与前置校验（v1.4 更新）**：
  - 4 通道延迟（`pingTargets()`）：`accounts.google.com:443`、`github.com:443`、`1.1.1.1:443`、`api.openai.com:443`。由于 Mihomo / sing-box 等代理内核会对本地 `CONNECT` 握手秒回 `200`，`pingTargets` 通过 `tlsPingOverProxy()` / `tlsPingDirect()` 在建立隧道后继续完成远端 TLS 握手（监听 `secureConnect`），以完整握手耗时作为真实 RTT（默认超时 `5000ms`）；同时通过 `tlsTargetOptions()` 对 IP 目标（`1.1.1.1`）省略 `servername` 仅传 `host`，兼容 Node.js 25 RFC 6066 SNI 约束。
  - 前置校验（Preflight）：开启时启动前发起带 TLS 校验的 `GET https://www.google.com/generate_204`，失败自动重试一次。

### 4.2 Mihomo 独立托管引擎（`src/core/mihomo.js`，已实现）
- **独立探测与隔离**：自动搜索常见路径与 `PATH`，通过 `isClashVergePath()` 显式拒绝任何包含 `clash verge` / `clash-verge` / `verge-mihomo` 的路径；工作目录固定隔离在 `app.getPath('userData')/mihomo/`。
- **配置生成（不改源文件）**：支持纯直连拉取订阅 YAML（`fetchDirect`，跳过系统代理）或只读本地 YAML，校验必填 Clash 节后剥离冲突顶层键（`port`, `mixed-port`, `external-controller`, `secret`, `tun` 等），生成 `runtime.yaml` 强制写入 `127.0.0.1:<port>`、`127.0.0.1:<ctrlPort>`、`secret`、`external-ui: "ui"` 与 `tun.enable: false`。
- **进程与热重载**：拉起 `mihomo -d <dataDir> -f <runtimePath>` 并轮询 `GET /version` 确认就绪；运行中可通过 `PUT /configs?force=true` 热重载配置；支持自动下载或回退打开 Metacubexd Web UI；`stopOnQuit` 控制退出时是否终止。

### 4.3 ProxyBridge 独立进程管理与分层测试（`src/core/proxybridge.js`，v1.2 新增）

#### 定位：独立并行托管 + 弱联动
- ProxyBridge 与现有的 **Mihomo 托管 / 外部代理** 保持并行独立关系，不新增或改变 `proxyMode`，也不改变 Launch Deck 的环境变量/Chromium 参数注入行为。
- 仅在启动或测试 ProxyBridge 时做**弱联动提示**：读取当前活跃上游代理状态（如 Mihomo 是否正在运行、外部代理是否探测到），在控制台日志与测试报告中提示上游代理是否就绪，但不强制阻塞或自动启停 Mihomo。

#### 跨平台路径自动探测
- **GUI 候选路径**：
  - macOS：`/Applications/ProxyBridge.app`（通过 `appResolve.resolveSelectedPath` 解析出 `/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge` 与 `bundlePath`）、`~/Applications/ProxyBridge.app`
  - Windows：`C:\Program Files\ProxyBridge\ProxyBridge.exe`、`%LOCALAPPDATA%\ProxyBridge\ProxyBridge.exe`
  - Linux：`/usr/local/bin/ProxyBridgeGUI`、`/usr/bin/ProxyBridgeGUI`、`which ProxyBridgeGUI`
- **CLI 候选路径**：
  - macOS：`/usr/local/bin/proxybridge`（官方安装包生成的 wrapper，内部执行 `exec "/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge" --cli "$@"`），若缺失则回退探测 `/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge`（启动时自动前置 `--cli`）。
  - Windows：`C:\Program Files\ProxyBridge\ProxyBridge_CLI.exe`、`ProxyBridge.exe`（视版本/安装方式调用 CLI 子模式或独立 CLI 二进制）与 `where` 查找。
  - Linux：`/usr/local/bin/ProxyBridge`、`/usr/bin/ProxyBridge`、`which ProxyBridge`。
- 用户配置了自定义 `guiPath` / `cliPath` 时优先使用配置路径（macOS 选择 `.app` 时自动解析内部可执行文件）。

#### 进程识别、GUI/CLI 区分与外部实例接管
- **关键架构约束（macOS 实测确认）**：
  1. 在 macOS 下，ProxyBridge 的 GUI 与 CLI 使用**同一个二进制** `/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge`（`/usr/local/bin/proxybridge` 也是 `exec` 到它），仅通过命令行参数是否包含 `--cli` / `--profile` 区分运行模式。
  2. 系统同时常驻独立的 Network Extension 守护进程 `com.interceptsuite.ProxyBridge.extension`，进程匹配时**必须排除** `.systemextension` 进程，仅识别主控 GUI/CLI 进程。
  3. 现有 `launch.listProcesses()` 在 Unix 上执行 `ps -axo pid=,ppid=,comm=` 不包含参数。为此在 `src/core/launch.js` 新增轻量辅助函数 `getProcessArgs(pids)`（仅针对命中的少数 ProxyBridge PID：macOS/Linux 执行 `ps -p <pids> -o pid=,args=`，Windows 通过 PowerShell 查询 `Win32_Process.CommandLine`），判断命令行是否含 `--cli` 或 `--profile`，从而精确区分当前实例是 `gui` 还是 `cli` 模式。
- **外部已运行实例自动识别与接管**：
  - 若系统已有 ProxyBridge 进程运行但 PID 不匹配 `proxybridgeRuntime`，状态识别为 `{ running: true, mode: 'gui' | 'cli', pid, source: 'external' }`；
  - 若 PID 匹配 `proxybridgeRuntime`（且校验 `bootAt` / Windows 启动时间一致），识别为 `{ running: true, mode, pid, source: 'managed' }`；若已退出则清理 `proxybridgeRuntime`。
  - 允许对**外部实例**直接执行「打开界面」（仅 GUI 态）与「停止」，并在界面以徽标明确区分 `托管中` 与 `外部运行`。

#### 双模式启停与严格互斥约束
ProxyBridge（macOS `CLIRunner.swift` 等实现）规定 GUI 与 CLI 不能同时控制 Network Extension，本模块强制执行以下互斥规则：

| 当前运行状态 | 用户触发操作 | 行为与反馈 |
|---|---|---|
| 未运行 | 点击「启动」（当前配置 `mode === 'gui'`） | 校验 `guiPath` 存在 → macOS 通过 `open -a <bundlePath>` 或直接 `spawn`（`detached: true`）拉起，Windows/Linux 直接 `spawn` → 轮询进程表确认存活并置顶一次，记录 `proxybridgeRuntime` (`mode: 'gui'`) |
| 未运行 | 点击「启动」（当前配置 `mode === 'cli'`） | 校验 `cliPath` 存在、解析 `cliArgs`（如 `--profile Default`）→ 若目标指向 `.app/Contents/MacOS/ProxyBridge` 则自动补 `--cli` → `spawn(..., { detached: true, stdio: ['ignore', logFd, logFd] })`，将输出写入 `userData/proxybridge/proxybridge.log` → 观测 1200ms 无早期退出即判定就绪，若秒退则读取尾部日志返回明确错误 |
| **CLI 运行中** | 点击「打开界面」按钮 | UI 层**直接禁用「打开界面」按钮**并显示互斥提示；主进程 `proxybridge:open-ui` 同样二次校验拦截，返回 `{ ok: false, errKey: 'err.pbMutexCliRunning' }` 并在日志提示「请先手动停止 CLI 后再打开界面」 |
| **CLI 运行中** | 切配置为 GUI 后直接点「启动」 | 拦截并返回 `{ ok: false, errKey: 'err.pbMutexCliRunning' }`，要求先手动「停止」 |
| **GUI 运行中** | 切配置为 CLI 后直接点「启动」 | 拦截并返回 `{ ok: false, errKey: 'err.pbMutexGuiRunning' }`，要求先手动「停止」 |
| **GUI 运行中** | 点击「打开界面」 | 调用置顶聚焦（macOS `open -a` / `osascript` 激活窗口，Windows/Linux 调用 `launch.raiseWindow`） |
| **任意模式运行中** | 点击「停止」 | **CLI 模式**：发送 `SIGINT`（Unix）或 `taskkill /F /T /PID`（Windows），让 ProxyBridge CLI 触发优雅清理规则并关闭隧道；超时未退再补 `SIGTERM`。<br>**GUI 模式**：macOS 优先 `osascript -e 'tell application "ProxyBridge" to quit'` 优雅退出，超时回退 `SIGTERM`；Windows `taskkill /F /T /PID`；Linux `SIGTERM`。轮询确认进程消失后清空 `proxybridgeRuntime` |

- **退出生命周期（`before-quit`）**：若 `proxybridge.stopOnQuit === true` 且存在由本工具拉起并活跃的 `proxybridgeRuntime`，退出时同步执行停止清理；默认 `stopOnQuit === false`，保持后台常驻，下次启动自动重连识别。

#### 分层自检与连通性测试（`proxybridge:test`）
点击「测试」按钮顺序执行以下 4 层验证，返回结构化步骤列表 `{ steps: [{ id, ok, warn, summary, detail }], elapsedMs }`，并逐行输出到 Console 日志：
1. **层 1 · 安装与系统扩展状态**：
   - 检查 GUI / CLI 二进制存在性，执行 `proxybridge --version` 获取版本号。
   - **macOS**：执行 `systemextensionsctl list` 检查 `com.interceptsuite.ProxyBridge.extension` 是否处于 `[activated enabled]`；未启用时明确标记告警并提示系统设置路径（`System Settings → General → Login Items & Extensions → Network Extensions`）。
   - **Linux**：检查 `/run/proxybridge/ctl.sock` 或 `systemctl is-active proxybridge` 服务状态。
   - **Windows**：检查安装目录与 `WinDivert` 驱动文件存在性。
2. **层 2 · 进程 / 模式与参数校验**：
   - 检查当前运行态（`running`、`mode`、`pid`、`source`）。
   - 若为 CLI 模式，校验 `cliArgs` 非空并解析语法，同时调用 `proxybridge --list-profiles`（仅读取信息）输出已保存 Profile 列表；macOS 下额外汇总当前 Profile 的已启用规则数。
3. **层 3 · 上游代理可达性（弱联动 + 端口一致性比对）**：
   - 检查当前 `proxyMode` 下活跃的上游代理（Mihomo 端口或外部代理）是否运行且本地端口连通；在 Mihomo 模式下比对 ProxyBridge 生效代理端口与 Mihomo 端口是否一致，不一致则标记告警（不中断第 4 层测试）。
4. **层 4 · ProxyBridge 代理链路端到端探针（仿 Proxy Checker）**：
   - 读取 ProxyBridge 生效配置中的默认代理服务器（如 macOS `com.interceptsuite.ProxyBridge` 的 `proxyConfigs`），通过该代理端点（`SOCKS5` / `HTTP`）对目标 URL（默认 `https://www.google.com/generate_204`，超时 6s）发起真实握手 + TLS 请求，记录状态码、RTT 与代理出口 IP。
   - 若无法读取 ProxyBridge 代理配置（如非 macOS 或尚未配置代理），回退为直连探针并明确提示「无代理直连仅在当前进程命中规则时走 ProxyBridge」。

### 4.4 AG Mobile Bridge 并行远程守护桥管理（`src/core/mobilebridge.js`，v1.3 新增）

#### 定位与独立性
- AG Mobile Bridge 与 **Mihomo / 外部代理**、**ProxyBridge** 保持并行独立，不改变 `proxyMode` 及 Launch Deck 注入逻辑。
- `ag-mobile-bridge` 本身由主 Node 守护进程（默认 `0.0.0.0:58470`）、局域网 Bonjour 广播（`dns-sd`）、Cloudflare Quick Tunnel（`cloudflared`）、零知识加密信标（`ntfy.sh` AES-256-GCM）以及防休眠守护（`caffeinate -i -s`）组成。

#### 其他环境的初始安装与零配置前置要求
- `ag-mobile-bridge` 为纯 Node.js（`>= 22`）ESM 项目，**零 npm 依赖**；`cloudflared` 使用免费 Quick Tunnel，**免登录、免 Cloudflare 账号、免手写配置**。
- 新环境只需安装 `node >= 22` 与 `cloudflared` 并克隆仓库到 `~/.local/share/ag-mobile-bridge`（无需 `npm install`、无需手动执行 `install-agent`）；在 Proxy Launcher 中首次点击「启动」后运行一次 `node ~/.local/share/ag-mobile-bridge/bin/ag-mobile-bridge.mjs pair` 完成手机扫码/PIN 绑定即可，后续启停全部在 Proxy Launcher 内完成，配对凭据（`~/.gemini/ag-mobile-bridge/config.json`）永久保留。

#### 外部 Node（>= 22）与脚本探测
- **严禁使用 Electron 自身二进制**：Electron 主进程的 `process.execPath` 不是标准 Node 运行时，且打包后的 macOS GUI 应用默认 `PATH` 不含 `/opt/homebrew/bin`；同时 `install-agent` 会把执行它的 Node 路径写入 LaunchAgent plist。
- **探测优先级**：
  1. `node`：用户配置 `mobilebridge.nodePath` → 已存在 `dev.agmobile.bridge.plist` 的 `ProgramArguments[0]` → 常见路径（`/opt/homebrew/bin/node`、`/usr/local/bin/node`、nvm/fnm/volta）→ `which node`；校验 `node -v` 主版本 `>= 22`。
  2. 脚本：用户配置 `mobilebridge.entryScript` → `~/.local/share/ag-mobile-bridge/bin/ag-mobile-bridge.mjs` → `which ag-mobile-bridge`。
- **子进程环境补齐**：拉起 `serve`、`install-agent`、`uninstall-agent` 或 `doctor` 时，统一注入补齐后的 `PATH`（前置 `~/.local/bin:/opt/homebrew/bin:/usr/local/bin`）与可选 `AG_MOBILE_STATE_DIR`，保证 `cloudflared` 与 `agy` 可被正常找到。

#### 双启动模式与统一兜底停止（方案 B）

| 场景 / 操作 | `serve` 按需托管模式（默认） | `launchagent` 系统常驻模式（可选） |
|---|---|---|
| **启动**（`mobilebridge:start`） | `spawn(nodeBin, [entryScript, 'serve', '--port', String(port), ...(allowSleep ? ['--allow-sleep'] : [])], { detached: true })`，stdout/stderr 重定向至 `<stateDir>/logs/`；**不写 plist、不开机自启**；轮询 `GET http://127.0.0.1:<port>/api/health`（超时 15s）确认就绪并记录 `mobilebridgeRuntime`。 | 执行 `<nodeBin> <entryScript> install-agent --port <port>`（macOS 写入并加载 `~/Library/LaunchAgents/dev.agmobile.bridge.plist`，Linux 注册 systemd user unit，超时 30s）；自带开机自启与 `KeepAlive` 崩溃自愈，保留原有配对凭据。 |
| **防休眠策略** | 默认 `allowSleep: false`（自动拉起 `caffeinate -i -s` 防休眠，确保离开电脑不断连）；配置弹窗可勾选 `--allow-sleep` 允许正常休眠。 | 沿用官方 `install-agent` 默认行为（`caffeinate -i -s` 防休眠），配置弹窗中该项置灰说明。 |
| **重启**（`mobilebridge:restart`） | 先执行统一停止，再按当前配置重新 `spawn` `serve` 进程并等待 `/api/health` 就绪。 | 执行 `<nodeBin> <entryScript> install-agent --force --port <port>` 热重载 LaunchAgent。 |
| **退出 Proxy Launcher（`before-quit`）** | 遵循 `mobilebridge.stopOnQuit`（默认 `false`：后台常驻，下次打开自动重连；勾选则同步停止托管进程）。 | **恒不自动停止/卸载**（`stopOnQuit` 置灰禁用，防止关闭启动器误删系统开机自启）。 |
| **停止**（`mobilebridge:stop`，**统一兜底**） | **两种模式共享同一套兜底停止链路**：① 若检测到 `dev.agmobile.bridge.plist`（或 Linux systemd unit）存在，先执行 `<nodeBin> <entryScript> uninstall-agent`（立即停止 `launchd` 守护进程连带 `cloudflared` 与 `caffeinate`，并移除 plist，保留 `~/.gemini/ag-mobile-bridge/config.json`）；② 随后检查是否仍有运行中的 `ag-mobile-bridge.mjs serve` 进程，若有则发送 `SIGTERM`（超时 3s 回退 `SIGKILL`）；③ 轮询确认 `/api/health` 不可达与进程完全退出，清空 `mobilebridgeRuntime`。彻底杜绝切换模式后「点停止却被 `KeepAlive` 拉活」问题。 |

#### 双层状态查看与按需自检
1. **周期轻量轮询（并入 `processStatus()` / `status` IPC，零子进程开销）**：
   - 当 `uiPanels.mobilebridge === false`（用户隐藏了 `CH03`）时跳过周期轮询；重新勾选显示时立即触发一次刷新。
   - **只读配置**：读取 `<stateDir>/config.json` 提取 `port` / `hostName`（绝不向渲染层或日志暴露 `bearerToken` / `hmacSecret` / `pin6`）。
   - **HTTP 健康探针**：直连 `GET http://127.0.0.1:<port>/api/health`（绕过系统代理、超时 1000ms），实时获取 `version`、`hostName`、`port`、`lanUrl`、`tailscaleUrl`、`funnelUrl`、`tunnelVerified`、`rendezvousSynced`、`acpReady`、`inFlightCount`。
   - **自启与进程匹配**：通过 `fs.existsSync(plistPath)` 判定 LaunchAgent 是否已安装；复用单次 `launch.listProcesses()` + `launch.getProcessArgs()` 匹配主 `node ... ag-mobile-bridge.mjs serve` PID 与其 `cloudflared` 子进程 PID，区分 4 种运行态：`running + agentInstalled`（系统常驻）、`running + managed/external serve`（按需/外部运行）、`!running + agentInstalled`（自启异常离线）、`!running + !agentInstalled`（已停止）。
2. **按需自检（`mobilebridge:doctor`）**：
   - 点击「自检」执行 `<nodeBin> <entryScript> doctor`，解析 JSON 诊断报告并逐条写入 Console 日志（守护在线状态、LaunchAgent 状态、LAN/公网 Tunnel 地址、Named Tunnel 状态、`agy` 二进制可用性、代理模式与本地会话库数量）。

### 4.5 Tailscale 组网与定向 Serve 管理（`src/core/tailscale.js`，v1.4 已实现）
- **GUI / CLI 双模式托管**：优先探测 `Tailscale.app` 及其内置 CLI（`Contents/MacOS/Tailscale`），回退系统 `PATH`；`gui` 模式拉起桌面客户端后执行 `tailscale up`，`cli` 模式仅执行 `tailscale up`（可选附加 `cliArgs`），遇到 `NeedsLogin` 时自动提取授权 URL 提示。
- **状态与 Peer 感知**：解析 `tailscale status --json` 提取 `BackendState`、`TailscaleIPs`、`Self.DNSName`、版本不一致告警以及在线对端列表 `peers[]`（供拓扑图 `Mobile Phone` 节点与弹窗快捷 Peer Chip 使用）。
- **定向 Serve 反代（不破坏既有规则）**：开启或关闭时仅操作指定 HTTPS 端口（`tailscale serve --bg --https=<httpsPort> <servePort>` / `tailscale serve --https=<httpsPort> off`），**绝不调用 `tailscale serve reset`**，避免影响其他服务端口。
- **3 层诊断自检（`tailscale:test`）**：依次校验「客户端/守护进程安装与模式」「Tailnet 连通与定向 Serve 映射」「对端 `tailscale ping --c 2 --timeout 4s`（直连 / DERP 中继与 RTT）」。

### 4.6 进程注入与启动（`src/core/launch.js`）
1. **环境变量构建**：注入 `HTTP_PROXY`, `HTTPS_PROXY`, `http_proxy`, `https_proxy`（HTTP）、`ALL_PROXY`, `all_proxy`（SOCKS5）、`NO_PROXY`, `no_proxy`（合并 loopback 与宿主机既有变量），再叠加当前应用的 `extraEnv`。
2. **桌面应用启动（`kind === 'desktop'`）**：按 `injectChromiumFlags` 自动附加 `--proxy-server=http://<host>:<port>` 与 `--proxy-bypass-list=localhost;127.0.0.1;[::1]`，并追加 `extraArgs`；捕获 400ms `spawnError` 与 900ms `earlyExit`，驻留后置顶窗口。
3. **终端 CLI 启动（`kind === 'cli'`）**：打开系统终端，切至 `workDir`，导出全局代理变量与 `extraEnv` 并执行目标命令。
4. **进程参数查询（v1.2+）**：提供 `getProcessArgs(pids)`，供 `proxybridge.js`、`mobilebridge.js` 与 `tailscale.js` 按 PID 查询完整命令行以精确识别共享二进制。

### 4.7 多应用独立进程追踪与残留实例修复
- 单次 `listProcesses()` 扫描全应用共享，分别匹配桌面应用运行中 PID（区分 `launchedDesktops` 本工具拉起 vs 外部残留实例）与 CLI 会话数；提供 `quit-instances` 彻底终止并轮询确认退出。

### 4.8 macOS `.app` 解析与快捷模板（`src/core/app-resolve.js`）
- 选择 `.app` 时读取 `Contents/Info.plist` 自动提取 `CFBundleExecutable`、`CFBundleDisplayName` / `CFBundleName`，并检测 Chromium 框架以自动建议 `injectChromiumFlags`。
- 新增/编辑应用弹窗支持按需快捷模板（Antigravity / T3 Code / Gemini / Codex CLI / agy CLI 等）并自动尝试探测本机安装路径。

---

## 5. 界面与交互设计（v1.2–v1.5 模块化仪表盘与统一拓扑工作台）

延续玻璃拟态赛博仪表盘视觉体系（自动/浅色/深色主题、中/英双语、无边框标题栏、最小化暂停动画）。

### 5.1 「核心常驻 + 模块可控」架构

主界面划分为 **3 个常驻核心区** 与 **5 个可由标题栏菜单控制显隐的模块**：

#### 常驻核心区（不可隐藏）
1. **顶部标题栏（`header.rail`）**：
   - 左侧：品牌铭牌 `PROXY·LAUNCHER MK-1`。
   - 右侧控制条（`.rail-right`）：系统/版本徽标、**`⊞ 模块`（视图控制菜单按钮，含已开启计数如 `3/5`）**、语言切换（`中 / EN`）、主题切换（`◐ / ☀ / ☾`）、窗口控制按钮。
2. **统一四通道引擎面板（`section.engines.glass`）**：
   采用**多通道紧凑行纵向紧排**在同一玻璃面板内（`CH01` / `CH02` 常驻，`CH03` / `CH04` 由菜单控制显隐）：
   - **第一行 · `CH01` 代理源 / MIHOMO**：
     - 集成 `proxyModeSeg`（`Mihomo 托管` / `外部代理` 切换，确保隐藏右侧拓扑视图时仍可随时切换模式）。
     - **Mihomo 模式**：状态灯、`CH01 MIHOMO`、端口/版本、`严格锁定`徽标、操作按钮（`启动/停止 Mihomo`、`重启`、`Web 面板`、`更新订阅`、`配置`）、全局 `● 校验`（Preflight）开关，以及精简元信息行。
     - **外部代理模式**：状态灯、`CH01 PROXY`、探测结果与来源、操作按钮（`重新探测`、`手动指定` + 内联输入条）、`● 校验` 开关。
   - **第二行 · `CH02` 透明代理 / PROXYBRIDGE**：
     - 状态灯（绿：运行中 / 灰：未启动 / 红：异常或缺失）、`CH02 PROXYBRIDGE` 标签、状态摘要、`GUI/CLI` 与 `托管/外部` 徽标、操作按钮组（`启动/停止`、`测试`、`打开界面`、`配置`）及元信息行。
   - **第三行（可选显隐）· `CH03` 远程守护桥 / MOBILE BRIDGE（`#ch03`，v1.3 已实现）**：
     - 受 `uiPanels.mobilebridge` 控制显隐（`[hidden]` 时彻底脱离流、不占高度并自动跳过 `/api/health` 轮询）。
     - 状态灯、`CH03 MOBILE BRIDGE` 标签、托管形态（`按需` / `自启守护`）与隧道状态徽标（`Tunnel OK` / `仅局域网`）、操作按钮组（`启动/停止`、`重启`、`自检`、`配置`）及元信息行。
   - **第四行（可选显隐）· `CH04` 私有组网 / TAILSCALE（`#ch04`，v1.4 已实现）**：
     - 受 `uiPanels.tailscale` 控制显隐（`[hidden]` 时彻底脱离流、不占高度并自动跳过 `tailscale status --json` 轮询）。
     - 状态灯、`CH04 TAILSCALE` 标签、`GUI/CLI` 与 `托管/外部` 徽标、操作按钮组（`启动/停止`、`测试`、`打开界面`、`配置`）及元信息行（版本、Tailnet IP/在线 Peer 数、`Serve` 映射摘要、最近测试结果）。
3. **统一拓扑与启动工作台（`main.topo-deck` / `TOPOLOGY & LAUNCH DECK`，v1.5 重构）**：
   - 将原独立上下排列的 `TUNNEL & DIAGNOSTICS` 面板与 `LAUNCH DECK` 启动台合并为单一玻璃工作台区域：
     - 当 `uiPanels.tunnel === false`（默认精简视图）时，工作台仅展示紧凑的应用卡片网格并跳过外网测速与 IP 拉取；
     - 当 `uiPanels.tunnel === true` 时，工作台展开为**全链路端到端实时拓扑画布**（左侧 `LOCAL` 虚线框收纳应用，中间网关边界映射 `CH01~CH03`，右侧映射 `VPS` / `CH04` / 4 通道测速 / `Mobile Phone`）。

#### 可控模块（通过标题栏单菜单按钮控制 `visible`）
1. **`mobilebridge` — Mobile Bridge 通道（`#ch03`，默认开启）**：控制顶部引擎区第三行 `CH03 MOBILE BRIDGE` 显隐，隐藏时跳过健康轮询。
2. **`tailscale` — Tailscale 通道（`#ch04`，默认开启）**：控制顶部引擎区第四行 `CH04 TAILSCALE` 显隐，隐藏时跳过 Tailscale CLI 状态探测。
3. **`tunnel` — 链路拓扑与网络诊断（v1.5 更新，默认关闭）**：控制 `TOPOLOGY & LAUNCH DECK` 右侧网络拓扑画布（网关节点 / `VPS` / 4 通道测速 / Mobile 链路）的显隐；隐藏时工作台退化为纯应用列表并跳过耗时的 4 通道 TLS 测速与外部 IP 拉取，勾选开启时立即自动触发一次 `diagnose-network` 刷新。
4. **`envmap` — 注入变量预览（`section.envmap.glass`，默认关闭）**：显示 `注入预览 · <应用名>`、环境变量、参数预览与快捷终端复制栏。
5. **`console` — 实时日志（`aside.console.glass`，默认开启）**：右侧边栏实时控制台日志。

---

### 5.2 统一网络拓扑与启动工作台详细设计（v1.5 核心方案）

对照手稿结构与技术流量路径，将工作台从「上下割裂两块」重构为**左右贯通的端到端拓扑画布**，同时承载「应用启停管理」与「`CH01~CH04` 全链路状态观测」。

#### 5.2.1 整体拓扑架构图

```mermaid
flowchart LR
  subgraph LOCAL["LOCAL · 139.159.170.81 (Guangzhou)"]
    AG["● Antigravity  [展开]"]
    GM["● Gemini       [展开]"]
    CG["● ChatGPT      [展开]"]
  end

  subgraph GW["本机网关边界"]
    CH01["CH01 MIHOMO :7890"]
    CH02["CH02 PROXYBRIDGE · GUI/CLI"]
    CH03["CH03 MOBILE BRIDGE :58470"]
  end

  subgraph RELAY["中继与出口节点"]
    VPS["VPS · 107.149.81.114 (US)"]
    CH04["CH04 TAILSCALE / TUNNEL"]
  end

  subgraph TARGETS["远端目标与终端"]
    L1["GOOGLE · accounts.google.com · 3001ms"]
    L2["GITHUB · github.com · 880ms"]
    L3["CLOUDFLARE · 1.1.1.1 · 1007ms"]
    L4["OPENAI · api.openai.com · 1966ms"]
    PH["Mobile Phone · 18pm / Web"]
  end

  AG --> CH02
  GM --> CH02
  CG --> CH02
  CH02 -->|"先经透明桥接再转入"| CH01
  CH01 --> VPS
  VPS --> L1
  VPS --> L2
  VPS --> L3
  VPS --> L4

  AG -.->|"从左侧绕过卡片底部引出"| CH03
  CH03 --> CH04
  CH04 --> PH
```

#### 5.2.2 布局分区与视觉规范
1. **统一顶栏（`.deck-head`）**：
   - 左侧标题：`TOPOLOGY & LAUNCH DECK ／ 链路拓扑与多应用启动`（当 `uiPanels.tunnel === false` 时显示 `LAUNCH DECK ／ 多应用注入与启动`）。
   - 右侧动作条：常驻 `+ 新增`、`导入`、`导出`；**当 `uiPanels.tunnel === true` 时同栏右侧追加** IP 脱敏开关（`#btnToggleIp`）与 `测速 / 刷新 IP`（`#btnDiagnose`），不再单独占用一行标题栏空间。
2. **四列网格拓扑画布（`.topo-canvas`，仅 `uiPanels.tunnel === true` 时展示）**：
   - **SVG 层级穿透规范（关键）**：底层 `svg.topo-wires` 置于 `z-index: 10`（`pointer-events: none`）；`#nodeLocalBox`（`LOCAL` 虚线机箱背景与边框）**不创建独立层叠上下文**（保持 `z-index: auto`），而机箱内的标题栏、每张应用卡片及第 2–4 列节点均设置 `z-index: 20`。由此保证从各应用卡片右缘或 `Antigravity` 左缘出发的 SVG 连线在机箱内部**完整可见、绝不被 `LOCAL` 背景遮挡**。
   - **连线绘制**：使用带方向箭头（`<marker>`）的**三次贝塞尔曲线（Cubic Bézier）**连接各个 DOM 节点锚点，并通过 `ResizeObserver` 与窗口 `resize` / 列表滚动监听自动重算坐标。
   - **第 1 列 · `LOCAL` 虚线机箱（`.topo-local`）**：
     - 虚线边框容器（左侧预留内凹槽、底部预留弯道空间，供下路曲线流畅绕出），左上角标题栏固定显示 `LOCAL` 与直连出口 IP/归属地（如 `139.159.170.81 · Guangzhou`，受 `ipMasked` 脱敏开关控制，未探测时回退 `127.0.0.1`）。
     - 内部为单列紧凑应用卡片列表（`.topo-apps`）：每张卡片**永久保持单行固定高度**，仅包含 **`[状态灯] + [应用名称] + [展开]`** 三个元素。
   - **第 2 列 · 网关边界列（`.topo-gateway`）**：
     - **上路出站网关簇（`.gw-outbound`）**：上方为 **`CH01 MIHOMO`（或外部代理）**（`:7890 · MIXED`），下方紧邻 **`CH02 PROXYBRIDGE`**（`GUI/CLI · 托管/外部`）。**流量方向为：各应用卡片右缘 → `CH02 ProxyBridge` 左缘 → 由 `CH02` 上缘向上箭头连入 `CH01 Mihomo` 下缘 → `CH01` 右缘出站至 `VPS`**。
     - **下路远程入站网关**：**`CH03 MOBILE BRIDGE`** 节点（显示 `:58470 · 按需/自启 · Tunnel 摘要`），承接来自 `Antigravity` 左缘绕出的远程控制入口。
   - **第 3 列 · 远端中继与出口列（`.topo-relay`）**：
     - **上路远端出口节点**：**`VPS`** 卡片（显示代理探测出口 IP 与国家/地区，如 `107.149.81.114 (United States)`，同样受 `ipMasked` 脱敏控制；代理未就绪时显示 `等待代理 / 未探测`）。
     - **下路组网传输节点**：**`CH04 TAILSCALE / TUNNEL`** 节点——优先反映 Tailscale 状态（如 `Running · 100.x · Serve :443` 或 `已停止`）；若未开 Tailscale 但 Mobile Bridge 已打通 Cloudflare Quick Tunnel，则副标题提示 `Cloudflare Tunnel` / `LAN Only` 降级通道。
   - **第 4 列 · 远端目标与终端列（`.topo-targets`）**：
     - **上路 4 通道单列纵向堆栈（`.lanes-col`）**：由旧版 2×2 改为**单列 4 行**（`GOOGLE` / `GITHUB` / `CLOUDFLARE` / `OPENAI`），横向空间充裕，**完整展示 `accounts.google.com`、`github.com`、`1.1.1.1`、`api.openai.com` 域名与真实 TLS RTT（如 `3001ms` / `FAIL`）**，不再发生截断省略号。
     - **下路终端节点**：**`Mobile Phone`** 卡片（汇总展示 Tailscale 在线手机/对端设备如 `18pm · online` 与 Mobile Bridge 健康/在途请求状态，点击可直接触发 Tailscale Peer `ping` 或查看配对信息）。

#### 5.2.3 `CH01~CH04` 与应用状态 → 拓扑节点与连线联动映射

顶部 `CH01~CH04` 与应用卡片的实时状态变化（4 秒轮询、启停操作、配置切换）直接同步到拓扑节点状态灯、边框光效与 SVG 连线动画：

| 链路对象 | 运行态 / 正常态（`live`） | 过渡态 / 探测中（`scan`） | 停止 / 未启用（`idle`） | 异常 / 残留 / 阻断（`dead`） |
|---|---|---|---|---|
| **应用卡片 → `CH02 ProxyBridge` 连线** | 应用已注入运行且 `CH02` & `CH01` 均就绪 → **绿色实线 + 流动脉冲** | 测速/启动探测中 → **琥珀色脉冲** | 应用未启动或 `CH02` 未启动 → **暗灰虚线** | 应用运行但 `CH02` 已开而 `CH01` 阻断，或检测到外部残留实例 → **红色告警线** |
| **`CH02 ProxyBridge` 节点 & `→ CH01` 连线** | `CH02` 运行中且 `CH01` 可用 → **绿灯绿框 + 向上绿脉冲连入 `CH01`** | `CH02` 4 层测试/测速中 → **琥珀脉冲** | `CH02` 未启动 → **暗灰虚线轮廓** | `CH02` 已启动但上游 `CH01` 不可达或扩展异常 → **红框/红线告警** |
| **`CH01` 节点 & `→ VPS` 连线** | `state.best` 可用（Mihomo 或外部代理握手通过）→ **绿框微光 + 绿脉冲流向 `VPS`** | 代理扫描 / Mihomo 启动重启中 → **琥珀光 + 扫描脉冲** | Mihomo 未启动 → **暗灰待命** | 严格锁定端口不可达或外部无可用代理 → **红框告警 + 断线** |
| **`VPS` → 4 通道连线** | 对应目标真实 TLS 握手成功（`ok: true`）→ **绿色边框 + 绿线 + 实测 `xxxms`** | 正在 `diagnose-network` 测速 → **琥珀脉冲** | 未测速 → **暗灰 `—`** | 代理不可用或目标 TLS 握手失败/超时 → **红色边框 + `FAIL`** |
| **`Antigravity` 左缘 → `CH03 Mobile Bridge`** | Mobile Bridge 在线（`running: true`）→ **绿线从 `Antigravity` 左缘绕出卡片底部连通 `CH03`** | 启停/自检中 → **琥珀脉冲** | 已停止 → **暗灰虚线** | Node/脚本缺失或 LaunchAgent 健康检查失败 → **红框告警** |
| **`CH03` → `CH04 Tailscale / Tunnel` → `Mobile Phone`** | Tailscale `Running`（且有在线 Peer 或 Serve 激活）或 Cloudflare Tunnel 已验证 → **绿线直连 `Mobile Phone`** | 连接中 / Peer 测试中 → **琥珀脉冲** | 均未开启 → **暗灰虚线（仅 `LAN`）** | `NeedsLogin` / 守护异常 / 无可用远端通道 → **琥珀或红色告警提示** |

#### 5.2.4 居中应用详情弹窗与「+ 新增 / 编辑」弹窗交互规范
为保证 `LOCAL` 虚线框与所有 SVG 连线锚点在交互过程中**零高度抖动、零连线错位**，应用详情展示与配置编辑均采用**屏幕居中模态弹窗（Centered Modal）**：
1. **卡片固定单行**：`LOCAL` 内所有 `.app-card` 始终保持单行高度（`[状态灯] [应用名称] [展开]`），选中态仅改变卡片边框高亮（琥珀描边）并同步刷新 `INJECTION MAP` 预览，不撑高容器。
2. **居中应用详情弹窗（`#appDetailModal.modal-backdrop`）**：
   - 点击某张卡片的「展开」按钮时，在窗口正中央弹出玻璃拟态详情卡片（遮罩背景居中对齐），支持点击遮罩空白处、`×` 按钮或按 `Esc` 关闭。
   - 弹窗内部展示该应用完整信息与控制区：
     - 头部：状态灯、应用名、`APP/CLI` 徽标、**`编辑`** 按钮、关闭（`×`）按钮；
     - 路径行：完整可执行文件路径；
     - 标签行：`Chromium Proxy` / `原生环境变量` / `Terminal Env` + 自定义参数芯片 + `+N ENV`；
     - 状态行：运行 PID / CLI 活跃会话 / 外部残留实例 / 缺失提示；
     - 操作区：`LAUNCH · 注入并启动` / `聚焦窗口 · PID xxx` + `停止` / `终止旧实例` + `终止并重启`。
   - 后台 4 秒轮询触发 `renderDeck()` / `applyStatus()` 时，若 `#appDetailModal` 处于打开状态，**原地刷新弹窗内的状态与按钮**，不关闭也不闪烁重建。
3. **「+ 新增 / 编辑」配置弹窗（`#appModal`）**：
   - 点击工作台顶栏 **`+ 新增`** 时，**不直接向拓扑图追加默认卡片**，而是先居中打开 `#appModal` 配置编辑弹窗（含快捷模板条、应用名称、桌面/CLI 类型、路径浏览、Chromium 参数开关、自定义启动参数与环境变量）；仅当用户编辑完成并点击 **「保存」** 校验通过后，新应用才正式持久化并出现在 `LOCAL` 拓扑图中（同时重绘连线）。
   - 在居中详情弹窗内点击 **`编辑`** 时，关闭详情弹窗并平滑切换为带当前应用配置预填与 **「删除应用」** 按钮的 `#appModal`；保存或删除后立即同步更新拓扑图与 SVG 连线。

#### 5.2.5 下路源应用锚定、节点交互与响应式策略
- **下路源应用锚定**：自动匹配 `apps` 中名称（不区分大小写）或路径包含 `antigravity` 的卡片作为下路连线起点，**直接从该卡片左缘引出**一条在 `LOCAL` 左内边距凹槽内向下弯折、绕过最后一张应用卡底部再从 `LOCAL` 右下侧接入 `CH03 Mobile Bridge` 左缘的贝塞尔曲线；若用户列表中不存在 Antigravity，则自动回退到最后一张应用卡片（或 `LOCAL` 左下角锚点）。
- **拓扑节点交互**：点击拓扑图中的 `CH01` / `CH02` / `CH03` / `CH04` 节点可直接高亮并滚动聚焦到顶部引擎区对应通道行（或直接打开其配置弹窗）；点击 `Mobile Phone` 可快捷执行 `tailscale:test` 刷新手机端延迟。
- **窄屏与隐藏态降级**：
  - 当 `uiPanels.tunnel === false` 时，不渲染拓扑列与 SVG 层，`LOCAL` 容器退化为原来的响应式多列（2 列 / 无 Console 宽屏 3 列）紧凑卡片网格，点击「展开」依然弹出统一的居中详情弹窗。
  - 当 `uiPanels.tunnel === true` 且窗口宽度较小（如 `< 960px`）时，`.topo-canvas` 启用平滑横向滚动（保持各列最小可读宽度），保证 4 通道域名、IP 与节点文本不被压缩截断。
- **零新增后端 IPC**：v1.5 所需全部实时数据（本机/代理出口 IP、4 通道 TLS RTT、应用进程状态、`CH01~CH04` 运行状态、Tailscale 在线 Peers 与 Serve 状态、Mobile Bridge LAN/Tunnel URL）均已由现有 `boot`、`probe`、`status`、`diagnose-network` 提供，无需改动主进程探测协议。

---

### 5.3 标题栏「模块」菜单交互与布局自适应
- **默认精简视图**：首次启动默认 `uiPanels = { mobilebridge: true, tailscale: true, tunnel: false, envmap: false, console: true }`（计数 `3/5`），优先保证主控区简洁。
- **菜单交互**：点击标题栏 `⊞ 模块` 按钮展开玻璃拟态下拉菜单（`.modules-popover`），支持点击外部区域或按 `Esc` 收起：
  - **模块开关**（独立复选开关，即时生效并持久化到 `config.json`）：
    - `[x] Mobile Bridge 通道`（`mobilebridge` · `CH03 MOBILE BRIDGE`）
    - `[x] Tailscale 通道`（`tailscale` · `CH04 TAILSCALE`）
    - `[ ] 链路拓扑与网络诊断`（`tunnel` · `TOPOLOGY & DIAGNOSTICS`）
    - `[ ] 注入变量预览`（`envmap` · `INJECTION MAP`）
    - `[x] 实时日志`（`console` · `CONSOLE`）
  - **快捷预设按钮**：
    - `精简模式`（`mobilebridge: on, tailscale: on, tunnel: off, envmap: off, console: on`）
    - `完整模式`（全部开启，展示完整拓扑工作台与全部通道）
    - `极简模式`（全部关闭，仅保留 `CH01` + `CH02` + 应用列表）
- **CSS 网格自适应**：
  - `.chassis` 依据 `data-has-console="true|false"` 在双列（`minmax(0, 1fr) 268px`）与单列（`minmax(0, 1fr)`）间切换。
  - v1.5 合并 `tunnel-panel` 与 `deck` 后，`.chassis` 纵向行简化为 `rail` → `engines` → `deck`（`minmax(0, 1fr)`）→ `env`；隐藏 `envmap` / `console` / `CH03` / `CH04` 时通过 `display: none` 彻底脱离流，`main.topo-deck` 自动伸展填满剩余空间。

### 5.4 新增 / 配置弹窗
- **新增 / 编辑应用弹窗（`#appModal`）**：保持现有模板条、应用名、类型（桌面/CLI）、路径浏览（macOS `.app` 自动解析）、Chromium 参数开关、自定义参数与环境变量。
- **Mihomo 配置弹窗（`#mihomoModal`）**：保持现有独立二进制选择、订阅 URL/本地 YAML 切换、端口与 Secret 配置、安全覆写预览、`stopOnQuit` 开关。
- **ProxyBridge 配置弹窗（`#proxybridgeModal`，v1.2 已实现）**：保持现有启动模式（GUI/CLI）、路径与参数、测试探针 URL、`stopOnQuit` 开关。
- **Mobile Bridge 配置弹窗（`#mobilebridgeModal`，v1.3 已实现）**：保持启动方式（`serve` / `LaunchAgent`）、外部 Node（>= 22）与脚本路径、监听端口与状态目录、`allowSleep` / `stopOnQuit` 开关及初始化命令提示。
- **Tailscale 配置弹窗（`#tailscaleModal`，v1.4 已实现）**：
  - **运行模式切换**：`GUI 模式` / `CLI 模式`（含可选自定义 `up` 参数）。
  - **GUI 与 CLI 路径**：自动探测 + `浏览…`。
  - **Tailscale Serve 私有 HTTPS 反代**：`autoServe` 自动确保开启开关、本地目标端口（默认 `58470`）、Tailnet HTTPS 端口（默认 `443`）、实时状态指示与独立 `开启/关闭 Serve` 按钮。
  - **测试目标 Peer**：输入框 + 在线对端快捷点选 Chip（留空自动选取首个在线对端）。
  - **`stopOnQuit` 开关**与保存/取消按钮。

---

## 6. IPC 通信契约（`main.js` ↔ `preload.js`）

| Channel | 方向 | 说明 |
|---|---|---|
| `boot` | invoke | 返回平台、版本、完整 `config`（含 `mihomo` / `proxybridge` / `mobilebridge` / `tailscale` / `uiPanels`）、`apps[]`、`mihomoStatus`、`proxybridgeStatus`、`mobilebridgeStatus`、`tailscaleStatus`、窗口状态 |
| `probe` | invoke | 扫描当前代理源（`mihomo` / `external`）+ 获取全量应用与 4 通道引擎运行状态（若 `tunnel` / `mobilebridge` / `tailscale` 隐藏可按需跳过对应探测） |
| `status` | invoke | 轮询全量运行状态（`{ byAppId, mihomoStatus, proxybridgeStatus, mobilebridgeStatus, tailscaleStatus }`） |
| `launch` / `quit-instances` | invoke | 并发启动指定应用、终止运行中或残留应用进程 |
| `app:*` | invoke | `focus`, `save`, `delete`, `select`, `pick-path`, `detect-template`, `export-json`, `import-json` |
| `set-proxy` / `set-proxy-mode` / `set-preflight` / `choose-work-dir` | invoke | 全局外部代理、代理模式切换（`mihomo` / `external`）、前置校验与工作目录配置 |
| `set-ui-panels` | invoke | `{ tunnel, envmap, console, mobilebridge, tailscale }` 更新并持久化模块显隐配置 |
| `diagnose-network` / `open-terminal` / `get-proxy-commands` / `open-external` | invoke | 4 通道 TLS 端到端测速与直连/代理 IP 诊断、打开代理终端、生成快捷命令、打开外部链接 |
| `mihomo:*` | invoke | `status`, `save-config`, `start`, `stop`, `restart`, `update-sub`, `open-web-ui`, `pick-binary`, `pick-yaml` |
| `proxybridge:*` | invoke | `status`, `save-config`, `start`, `stop`, `open-ui`, `test`, `pick-path` |
| `mobilebridge:status` | invoke | **[v1.3]** 返回外部 Node 探测/版本、脚本探测、LaunchAgent 安装态、运行态、PID、`cloudflared` 状态、`/api/health` 摘要（端口、LAN/Tunnel URL、验证态）与托管来源 |
| `mobilebridge:save-config` | invoke | **[v1.3]** 校验并持久化 `mobilebridge` 配置，返回最新 `mobilebridgeStatus` |
| `mobilebridge:start` | invoke | **[v1.3]** 按 `launchMode` 启动（`serve` 直接托管拉起或 `launchagent` 执行 `install-agent`），等待健康检查就绪并返回最新状态 |
| `mobilebridge:stop` | invoke | **[v1.3]** 执行统一兜底停止（存在 plist 先 `uninstall-agent`，存在 `serve` 进程再发 `SIGTERM`），确认退出并清理 `mobilebridgeRuntime` |
| `mobilebridge:restart` | invoke | **[v1.3]** 按当前模式重启服务（`serve` 停后重拉 / `launchagent` 执行 `install-agent --force`） |
| `mobilebridge:doctor` | invoke | **[v1.3]** 执行 `node <entryScript> doctor`，返回结构化诊断结果并逐条写入 Console 日志 |
| `mobilebridge:pick-path` | invoke | **[v1.3]** `{ target: 'node' \| 'script' \| 'stateDir' }` 打开文件/目录选择框并返回路径 |
| `tailscale:status` | invoke | **[v1.4]** 返回 GUI/CLI 探测、版本、Tailnet 连接态、IPv4/DNSName、在线 `peers[]` 与定向 `serve` 状态 |
| `tailscale:save-config` | invoke | **[v1.4]** 校验并持久化 `tailscale` 配置（含 `servePort` / `serveHttpsPort` / `testPeer`），返回最新 `tailscaleStatus` |
| `tailscale:start` / `tailscale:stop` | invoke | **[v1.4]** 按 `gui` / `cli` 模式执行连接（支持 `autoServe`）或断开并退出托管客户端 |
| `tailscale:open-ui` | invoke | **[v1.4]** GUI 模式下打开或激活 `Tailscale.app`（失败回退 Admin Console）；CLI 模式拦截提示 |
| `tailscale:serve-toggle` | invoke | **[v1.4]** 定向开启 `serve --bg --https=<port> <target>` 或关闭 `--https=<port> off` |
| `tailscale:test` | invoke | **[v1.4]** 执行 3 层 Tailscale 诊断（安装/模式 → Tailnet/Serve → `tailscale ping` 对端 RTT） |
| `tailscale:pick-path` | invoke | **[v1.4]** `{ target: 'gui' \| 'cli' }` 打开文件选择框并返回路径 |

---

## 7. 实施里程碑

### v1.2 – v1.4（已完成）
- **v1.2（已完成）**：ProxyBridge 双模式进程管理、4 层自检测试、标题栏模块显隐菜单与单/双列网格自适应。
- **v1.3（已完成）**：AG Mobile Bridge（`CH03`）外部 Node >= 22 探测、`serve` / `LaunchAgent` 双模式托管、统一兜底停止与 `doctor` 诊断。
- **v1.4（已完成）**：Tailscale（`CH04`）GUI/CLI 双模式托管、定向 `serve` 开关、3 层诊断与 `ping`，以及 `proxy.js` 真实端到端 TLS 握手测速重构。

### v1.5（统一网络拓扑与启动工作台）实施计划
1. **阶段一：HTML 结构合并与统一顶栏（`src/renderer/index.html`）**
   - 移除独立的 `section#panelTunnel.tunnel-panel`，将其合并入 `main#topoDeck.topo-deck.glass`。
   - 构建统一顶栏（标题、`#btnToggleIp`、`#btnDiagnose`、`+ 新增`、`导入`、`导出`）与 4 列拓扑结构（`.topo-local` / `.topo-gateway` / `.topo-relay` / `.topo-targets`）及带方向 `<marker>` 箭头的底层 `svg#topoWires.topo-wires`。
   - 新增居中应用详情弹窗容器 `#appDetailModal.modal-backdrop`（默认 `hidden`），复用既有居中编辑弹窗 `#appModal`。
2. **阶段二：拓扑画布、单列 4 通道与居中详情弹窗样式（`src/renderer/style.css` + `src/renderer/i18n.js`）**
   - 简化 `.chassis` 网格行定义（合并 `tunnel` 与 `deck`）；定义 `.topo-canvas` 4 列布局、`LOCAL` 虚线边框（含左内凹槽与底部弯道留白，且保持 `z-index: auto` 避免遮挡内部 SVG 连线）、单列 `.lanes-col`（完整域名不截断）、`CH01` 与 `CH02` 上下出站网关簇、`CH03` / `CH04` / `VPS` / `Mobile Phone` 节点状态样式。
   - 编写 `.topo-wire` SVG 线条与箭头状态样式（`live` 流动虚线/脉冲、`scan` 琥珀扫描、`idle` 暗灰虚线、`dead` 红色告警）与 `#appDetailModal` 居中弹窗样式。
   - 补充中英双语节点标签与拓扑视图文案（`i18n.js`）。
3. **阶段三：SVG 连线引擎、`CH01~CH04` 联动与居中弹窗交互（`src/renderer/app.js`）**
   - 重构 `renderDeck()` 与 `renderTunnel()` 为统一工作台渲染：依据 `uiPanels.tunnel` 切换「纯应用列表模式」与「4 列拓扑画布模式」；实现 `CH01~CH04` 状态到拓扑节点与连线的实时映射。
   - 实现 `drawTopologyWires()` + `ResizeObserver`：按 `应用右缘 → CH02 → CH01 → VPS → 4 通道` 以及 `Antigravity 左缘 → 左侧绕出卡片底部 → CH03 → CH04 → Mobile Phone` 路径绘制带方向箭头的贝塞尔曲线。
   - 实现 `openAppDetailModal(appId)` / `closeAppDetailModal()`：居中弹窗展示详情与启停控制；点击「编辑」无缝切至 `#appModal`，点击 `+ 新增` 先弹出 `#appModal` 保存校验后再渲染入图；4 秒轮询时原地刷新已打开的详情弹窗。
4. **阶段四：测试与多场景实测验收**
   - 运行 `npm test` 确认全部核心单元测试通过，并执行渲染层 JS 语法检查。
   - 运行 `npm start` 在本机 macOS 实测：
     - 验证默认 `uiPanels.tunnel === false` 精简列表态、点击 `展开` 弹出居中详情弹窗、点击 `+ 新增` 弹出编辑弹窗并在保存后加入拓扑图；
     - 验证开启 `链路拓扑与网络诊断` 后，连线从各应用卡片边缘清晰出发（`应用 → CH02 → CH01 → VPS`、`Antigravity 左侧 → CH03`），不被 `LOCAL` 背景遮挡；
     - 验证启停 `CH01`（Mihomo）、`CH02`（ProxyBridge）、`CH03`（Mobile Bridge）、`CH04`（Tailscale）及应用进程时，对应拓扑节点状态灯、文本与 SVG 连线动画实时同步；
     - 验证打开居中详情弹窗期间 `LOCAL` 卡片高度与拓扑连线零抖动、窗口拖拽缩放及 `< 960px` 窄屏横向滚动流畅。
