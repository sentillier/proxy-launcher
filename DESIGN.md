# Proxy Launcher · 代理注入启动器 — 技术设计方案

> 基于 [`antigravity-launcher`](https://github.com/Ikaros-521/antigravity-launcher) 的进程级代理注入架构重构，面向 `proxy-launcher` 仓库持续演进：
> - **v1.1**：多应用配置模型（桌面客户端 + 终端 CLI）与独立 Mihomo 托管引擎（严格端口锁定）。
> - **v1.2（本次新增规划）**：新增 **ProxyBridge** 并行透明代理进程管理（拉起、测试、打开界面、停止、进程状态、配置）与 **模块化界面显隐控制**（核心常驻 + 辅助模块通过标题栏单菜单按钮控制）。

---

## 1. 背景与目标

许多桌面开发/AI 客户端（Electron / Chromium、Go 后端、Node 运行时等）以及部分不遵循标准代理环境变量的原生客户端存在网络栈代理读取不一致的问题：
- **Electron / Chromium 层**：优先读取操作系统代理或 `--proxy-server` 启动参数。
- **Go `net/http` / Rust / Python / CLI 工具**：读取进程环境变量（`HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` 及小写变体）。
- **Node 核心网络模块**：通常需要环境变量或显式代理配置。
- **绕过环境变量或无代理设置的应用**：需要操作系统层按应用/规则透明转发（如 macOS Network Extension / Windows WinDivert / Linux eBPF）。

**核心目标**：
1. **进程级精准注入（v1.1）**：不开启 TUN、不修改系统代理，在创建目标进程时将代理环境变量与可选的 Chromium 启动参数精准注入该进程树；支持多个应用同时以代理模式独立运行、互不干扰。
2. **独立 Mihomo 托管引擎（v1.1 已实现）**：自动探测独立安装的 `mihomo`（拒绝 Clash Verge 路径），基于订阅 URL 或本地只读 YAML 生成隔离的 `runtime.yaml`，并严格锁定 `mixed-port` 与 `external-controller`，支持热重载与本地/在线 Metacubexd Web UI。
3. **ProxyBridge 透明代理并行托管（v1.2 新增）**：与 Mihomo / 外部代理并行存在，提供跨平台 ProxyBridge 的进程拉起、GUI/CLI 双模式配置与互斥保护、运行状态与来源识别（托管 vs 外部运行）、窗口置顶（打开界面）、优雅停止以及分层自检与无代理真实连通性测试。
4. **模块化界面精简治理（v1.2 新增）**：采用「核心常驻 + 辅助可控」布局，将标题栏单菜单按钮作为统一入口控制辅助模块（隧道诊断、注入预览、实时日志）的 `visible` 状态并持久化，避免模块过多造成视觉拥挤。
5. **跨平台轻量化架构**：保持 macOS / Windows / Linux 跨平台支持与原生 HTML/CSS/JS（无前端构建器负担）的 Electron 架构。

---

## 2. 目录与仓库规划

```text
/Users/senti/Desktop/AW/ProxyInsertLancher/
├── DESIGN.md                       # 根目录总设计文档（与 proxy-launcher/DESIGN.md 同步）
├── antigravity-launcher/           # 上游参考仓库（只读参考）
├── ProxyBridge/                    # ProxyBridge 参考源码（只读参考）
└── proxy-launcher/                 # 独立 Git 项目目录（proxy-launcher@1.1.0 -> v1.2）
    ├── .git/
    ├── .gitignore
    ├── DESIGN.md                   # v1.2 新增：纳入仓库追踪的设计文档
    ├── package.json                # productName: "Proxy Launcher", appId 等
    ├── README.md
    ├── build/                      # 应用图标与打包资源
    ├── tools/                      # 图标生成脚本
    ├── tests/
    │   └── core.test.js            # 核心单元测试（配置、路径解析、代理、Mihomo、v1.2 新增 ProxyBridge）
    └── src/
        ├── main.js                 # Electron 主进程、多应用/Mihomo/ProxyBridge 状态与 IPC 调度
        ├── preload.js              # contextIsolation + sandbox 安全桥接
        ├── core/
        │   ├── config.js           # 持久化配置管理（代理/Mihomo/ProxyBridge/uiPanels/apps/launchedDesktops）
        │   ├── app-resolve.js      # 路径解析（macOS .app Info.plist 解析、文件校验、模板定义）
        │   ├── proxy.js            # 系统代理读取、端口扫描、真实握手、通用诊断与前置校验
        │   ├── mihomo.js           # [已有] 独立 Mihomo 进程托管、订阅拉取、runtime.yaml 覆写与 Web UI
        │   ├── proxybridge.js      # [v1.2 新增] ProxyBridge 双模式进程管理、扩展/参数探测与分层测试
        │   └── launch.js           # 进程表枚举（v1.2 补充 getProcessArgs）、按应用 PID 追踪、拉起与终端启动
        └── renderer/
            ├── index.html          # 主界面（标题栏模块菜单、双通道引擎区、可显隐辅助面板、弹窗）
            ├── style.css           # 玻璃拟态赛博仪表盘样式（支持辅助面板隐藏后的网格自适应）
            ├── i18n.js             # 中 / EN 双语字典（日志按 key 动态重译）
            └── app.js              # 渲染进程状态机、ProxyBridge 控制与模块显隐联动逻辑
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
  "uiPanels": {
    "tunnel": false,
    "envmap": false,
    "console": true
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

#### 界面辅助模块显隐字段（v1.2 新增）

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `uiPanels.tunnel` | `boolean` | `false` | 是否显示「隧道与网络诊断（TUNNEL & DIAGNOSTICS）」模块 |
| `uiPanels.envmap` | `boolean` | `false` | 是否显示「注入变量预览（INJECTION MAP）」模块 |
| `uiPanels.console` | `boolean` | `true` | 是否显示右侧「实时日志（CONSOLE）」模块 |

### JSON 导入 / 导出格式
- **导出**：仅导出 `{ version: 2, exportedAt, apps: [...] }` 到用户选择的 `.json` 文件（不包含本机运行时 PID 记录，也不导出本机 `mihomo` / `proxybridge` 二进制路径与密钥）。
- **导入**：校验 JSON 结构与字段合法性；按 `id` 更新或追加 `apps`，即时持久化并刷新界面。

---

## 4. 核心机制设计

### 4.1 全局代理探测与通用诊断（`src/core/proxy.js`）
- **双源模式**：
  - `proxyMode === 'mihomo'`（严格锁定）：仅检测 `127.0.0.1:<mihomo.port>`；若 Mihomo 未运行返回 `lockedReason: 'stopped'`，端口不可达返回 `lockedReason: 'unreachable'`，不回退扫描系统代理或其他端口。
  - `proxyMode === 'external'`：手动指定 `proxyUrl` 优先 → 系统代理（`scutil --proxy` / Windows 注册表 / GNOME `gsettings`）→ 常见本地端口（`10808 / 10809 / 7890 / 7897 / 7891 / 1080 / 20171 / 8118`）。
- **真实握手分类**：对每个候选同时做 HTTP CONNECT 与 SOCKS5 真实握手，判定 `mixed` / `http` / `socks5` / `dead`；域名交由代理解析，避免本机 DNS 污染。
- **隧道延迟诊断与前置校验**：
  - 4 通道延迟：`accounts.google.com:443`、`github.com:443`、`1.1.1.1:443`、`api.openai.com:443`。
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

### 4.4 进程注入与启动（`src/core/launch.js`）
1. **环境变量构建**：注入 `HTTP_PROXY`, `HTTPS_PROXY`, `http_proxy`, `https_proxy`（HTTP）、`ALL_PROXY`, `all_proxy`（SOCKS5）、`NO_PROXY`, `no_proxy`（合并 loopback 与宿主机既有变量），再叠加当前应用的 `extraEnv`。
2. **桌面应用启动（`kind === 'desktop'`）**：按 `injectChromiumFlags` 自动附加 `--proxy-server=http://<host>:<port>` 与 `--proxy-bypass-list=localhost;127.0.0.1;[::1]`，并追加 `extraArgs`；捕获 400ms `spawnError` 与 900ms `earlyExit`，驻留后置顶窗口。
3. **终端 CLI 启动（`kind === 'cli'`）**：打开系统终端，切至 `workDir`，导出全局代理变量与 `extraEnv` 并执行目标命令。
4. **新增进程参数查询（v1.2）**：补充 `getProcessArgs(pids)`，供 `proxybridge.js` 按 PID 查询完整命令行以区分共享二进制的 GUI/CLI 模式。

### 4.5 多应用独立进程追踪与残留实例修复
- 单次 `listProcesses()` 扫描全应用共享，分别匹配桌面应用运行中 PID（区分 `launchedDesktops` 本工具拉起 vs 外部残留实例）与 CLI 会话数；提供 `quit-instances` 彻底终止并轮询确认退出。

### 4.6 macOS `.app` 解析与快捷模板（`src/core/app-resolve.js`）
- 选择 `.app` 时读取 `Contents/Info.plist` 自动提取 `CFBundleExecutable`、`CFBundleDisplayName` / `CFBundleName`，并检测 Chromium 框架以自动建议 `injectChromiumFlags`。
- 新增/编辑应用弹窗支持按需快捷模板（Antigravity / T3 Code / Gemini / Codex CLI / agy CLI 等）并自动尝试探测本机安装路径。

---

## 5. 界面与交互设计（v1.2 模块化仪表盘）

延续玻璃拟态赛博仪表盘视觉体系（自动/浅色/深色主题、中/英双语、无边框标题栏、最小化暂停动画）。

### 5.1 「核心常驻 + 辅助可控」模块架构

为解决同时展示过多面板导致的视觉拥挤，v1.2 将主界面划分为 **3 个常驻核心区** 与 **3 个可由菜单控制显隐的辅助模块**：

#### 常驻核心区（不可隐藏）
1. **顶部标题栏（`header.rail`）**：
   - 左侧：品牌铭牌 `PROXY·LAUNCHER MK-1`。
   - 右侧控制条（`.rail-right`）：系统/版本徽标、**`⊞ 模块`（视图控制菜单按钮，含已开启计数如 `1/3`）**、语言切换（`中 / EN`）、主题切换（`◐ / ☀ / ☾`）、窗口控制按钮。
2. **统一双通道代理引擎面板（`section.engines.glass`）**：
   采用**双通道紧凑行纵向紧排**在同一玻璃面板内，确保一屏内同时掌握所有本地代理/隧道引擎状态：
   - **第一行 · `CH01` 代理源 / MIHOMO**：
     - 集成 `proxyModeSeg`（`Mihomo 托管` / `外部代理` 切换，确保即使隐藏「隧道诊断」仍可随时切换模式）。
     - **Mihomo 模式**：状态灯、`CH01 MIHOMO`、端口/版本、`严格锁定`徽标、操作按钮（`启动/停止 Mihomo`、`重启`、`Web 面板`、`更新订阅`、`配置`）、全局 `● 校验`（Preflight）开关，以及精简元信息行（二进制、订阅源、端口锁定状态）。
     - **外部代理模式**：状态灯、`CH01 PROXY`、探测结果与来源、操作按钮（`重新探测`、`手动指定` + 内联输入条）、`● 校验` 开关。
   - **第二行 · `CH02` 透明代理 / PROXYBRIDGE**：
     - 状态灯（绿：运行中 / 灰：未启动 / 红：异常或缺失）、`CH02 PROXYBRIDGE` 标签、状态摘要（如 `RUNNING · PID 71996` / `STOPPED`）。
     - 模式与来源徽标：`GUI` 或 `CLI` 徽标 + `托管`（绿）或 `外部`（琥珀/青）来源徽标。
     - 操作按钮组：
       - 主按钮：`启动 ProxyBridge`（未运行时琥珀色） / `停止`（运行中红色）
       - `测试`（执行 4 层自检与无代理连通性测试，执行中显示脉冲/禁用防重复）
       - `打开界面`（GUI 运行中置顶窗口；**CLI 运行中强制禁用**并提示互斥原因；未运行时禁用或提示先启动）
       - `配置`（打开 ProxyBridge 配置弹窗）
     - 紧凑元信息行（`.pb-meta`）：显示版本/二进制路径摘要、系统扩展状态（如 macOS `Ext: Active` / `Ext: Inactive`）、当前模式与 CLI 参数或测试状态摘要。
3. **多应用启动台（`main.deck` / `LAUNCH DECK`）**：
   - 头部集成 `+ 新增`、`导入`、`导出` 按钮，支持 2 列（当右侧 `console` 隐藏且窗口较宽时自适应 3 列）应用卡片网格、并发启动、窗口聚焦与残留终止。

#### 可控辅助模块（通过标题栏单菜单按钮控制 `visible`）
1. **`tunnel` — 隧道与网络诊断（`section.tunnel-panel.glass`）**：
   - 原 `.scope` 上半部独立成卡片，包含：本地出口 IP（脱敏开关） ↔ 代理节点 ↔ 4 条诊断通道（Google / GitHub / Cloudflare / OpenAI）实时 RTT，以及 `测速 / 刷新 IP` 按钮。
   - **性能联动**：当 `tunnel` 处于隐藏状态时，启动与刷新跳过 4 通道测速与外部 IP 拉取；用户从菜单勾选开启 `tunnel` 时立即自动触发一次诊断刷新。
2. **`envmap` — 注入变量预览（`section.envmap.glass`）**：
   - 显示 `注入预览 · <应用名>`、全局代理变量 + 选中应用 `extraEnv` + `ARGS` 命令行预览、快捷终端与复制命令条。
3. **`console` — 实时日志（`aside.console.glass`）**：
   - 右侧边栏实时控制台日志（Mihomo、ProxyBridge 分层测试结果、Launch Deck 操作均记录于此）。

### 5.2 标题栏「模块」菜单交互与布局自适应
- **默认精简视图**：首次启动默认 `uiPanels = { tunnel: false, envmap: false, console: true }`（仅显示常驻引擎 + 启动台 + 实时日志），最大限度压缩无效视觉占用，把空间留给核心控制与启动台。
- **菜单交互**：点击标题栏 `⊞ 模块` 按钮展开玻璃拟态下拉菜单（`.modules-popover`），支持点击外部区域或按 `Esc` 收起：
  - **辅助模块开关**（独立复选开关，即时生效并持久化到 `config.json`）：
    - `[ ] 隧道与网络诊断`（`tunnel`）
    - `[ ] 注入变量预览`（`envmap`）
    - `[x] 实时日志`（`console`）
  - **快捷预设按钮**：
    - `精简模式`（`tunnel: off, envmap: off, console: on`）
    - `完整模式`（全部开启）
    - `极简模式`（全部关闭，仅保留核心引擎 + 启动台）
- **CSS 网格自适应**：
  - `.chassis` 依据 `data-has-console="true|false"` 在双列（`minmax(0, 1fr) 268px`）与单列（`minmax(0, 1fr)`）间切换。
  - `.tunnel-panel[hidden]`、`.envmap[hidden]`、`.console[hidden]` 均采用 `display: none` 彻底脱离网格流；隐藏上下辅助模块后，`grid-template-rows` 中 `auto` 行折叠为 0，`main.deck`（`minmax(0, 1fr)`）自动伸展填满剩余垂直空间。

### 5.3 新增 / 配置弹窗
- **新增 / 编辑应用弹窗（`#appModal`）**：保持现有模板条、应用名、类型（桌面/CLI）、路径浏览（macOS `.app` 自动解析）、Chromium 参数开关、自定义参数与环境变量。
- **Mihomo 配置弹窗（`#mihomoModal`）**：保持现有独立二进制选择、订阅 URL/本地 YAML 切换、端口与 Secret 配置、安全覆写预览、`stopOnQuit` 开关。
- **ProxyBridge 配置弹窗（`#proxybridgeModal`，v1.2 新增）**：
  - **启动模式分段切换**：`GUI 模式` / `CLI 模式`。
  - **GUI 应用路径**：输入框 + `浏览…`（macOS 支持选择 `ProxyBridge.app` 自动解析）+ 自动探测结果提示。
  - **CLI 可执行文件路径**：输入框 + `浏览…` + 自动探测结果提示（如 `/usr/local/bin/proxybridge`）。
  - **CLI 自定义参数**（仅 CLI 模式展示/高亮）：纯手动文本输入框，默认 `--profile Default`（支持引号与多参数解析，附提示：macOS 下与 GUI 互斥，运行前需确保 GUI 已退出）。
  - **测试探针 URL**：默认 `https://www.google.com/generate_204`。
  - **生命周期开关**：`关闭 Proxy Launcher 时自动停止托管的 ProxyBridge`（`stopOnQuit`，默认关闭）。
  - 保存 / 取消按钮。

---

## 6. IPC 通信契约（`main.js` ↔ `preload.js`）

| Channel | 方向 | 说明 |
|---|---|---|
| `boot` | invoke | 返回平台、版本、完整 `config`（含 `mihomo` / `proxybridge` / `uiPanels`）、`apps[]`、`mihomoStatus`、`proxybridgeStatus`、窗口状态 |
| `probe` | invoke | 扫描当前代理源（`mihomo` / `external`）+ 获取全量应用与引擎运行状态（若 `tunnel` 隐藏可按需跳过耗时的 4 通道/IP 诊断） |
| `status` | invoke | 轮询全量运行状态（`{ byAppId, mihomoStatus, proxybridgeStatus }`） |
| `launch` / `quit-instances` | invoke | 并发启动指定应用、终止运行中或残留应用进程 |
| `app:*` | invoke | `focus`, `save`, `delete`, `select`, `pick-path`, `detect-template`, `export-json`, `import-json` |
| `set-proxy` / `set-proxy-mode` / `set-preflight` / `choose-work-dir` | invoke | 全局外部代理、代理模式切换（`mihomo` / `external`）、前置校验与工作目录配置 |
| `set-ui-panels` | invoke | **[v1.2 新增]** `{ tunnel, envmap, console }` 更新并持久化辅助模块显隐配置 |
| `diagnose-network` / `open-terminal` / `get-proxy-commands` | invoke | 网络诊断、打开代理终端、生成快捷命令 |
| `mihomo:*` | invoke | `status`, `save-config`, `start`, `stop`, `restart`, `update-sub`, `open-web-ui`, `pick-binary`, `pick-yaml` |
| `proxybridge:status` | invoke | **[v1.2 新增]** 返回 ProxyBridge 探测路径、版本、系统扩展状态、运行状态、模式（`gui`/`cli`/null）、PID 与来源（`managed`/`external`/null） |
| `proxybridge:save-config` | invoke | **[v1.2 新增]** 校验并持久化 `proxybridge` 配置 |
| `proxybridge:start` | invoke | **[v1.2 新增]** 按配置模式拉起 ProxyBridge（严格检查 GUI/CLI 互斥），返回最新 `proxybridgeStatus` |
| `proxybridge:stop` | invoke | **[v1.2 新增]** 优雅停止运行中的 ProxyBridge（托管或外部实例）并轮询确认退出，清理 `proxybridgeRuntime` |
| `proxybridge:open-ui` | invoke | **[v1.2 新增]** 置顶聚焦 ProxyBridge GUI 窗口；若检测到 CLI 运行中则拒绝并返回 `err.pbMutexCliRunning` |
| `proxybridge:test` | invoke | **[v1.2 新增]** 执行 4 层分层自检与无代理真实连通性探针，输出分步结果与 Console 日志 |
| `proxybridge:pick-path` | invoke | **[v1.2 新增]** `{ target: 'gui' \| 'cli' }` 打开文件选择框并解析路径（macOS 支持 `.app` 解析） |

---

## 7. 实施里程碑（v1.2）

1. **阶段一：配置与核心层开发（`src/core/` + `tests/core.test.js`）**
   - 扩展 `config.js`：新增 `proxybridge`、`proxybridgeRuntime`、`uiPanels` 的默认值、清洗校验与 setter。
   - 扩展 `launch.js`：新增 `getProcessArgs(pids)` 跨平台命令行参数查询。
   - 新增 `src/core/proxybridge.js`：实现跨平台 GUI/CLI 路径探测、进程模式识别（排除 `.systemextension`）、GUI/CLI 互斥拦截、双模式启停与日志捕获、窗口置顶与 4 层自检测试。
   - 在 `tests/core.test.js` 补充 `Config` 新字段、CLI 参数区分、互斥校验与路径探测单元测试。
2. **阶段二：主进程与 IPC 接入（`src/main.js`、`src/preload.js`）**
   - 注册 `proxybridge:*` 与 `set-ui-panels` IPC 通道；在 `boot`、`status`、`before-quit` 中集成 ProxyBridge 状态同步与退出清理。
   - 在 `preload.js` 暴露对应安全桥接 API。
3. **阶段三：渲染进程界面模块化与 ProxyBridge 交互（`src/renderer/`）**
   - 重构 `index.html` 与 `style.css`：标题栏加入 `⊞ 模块` 下拉菜单；合并顶部引擎区为双通道紧凑面板（`CH01` + `CH02 PROXYBRIDGE`）；拆分独立可隐藏的 `.tunnel-panel`；实现 `hidden` 后的单/双列网格自适应。
   - 补充 `i18n.js` 中英双语词条；在 `app.js` 实现 ProxyBridge 状态渲染、互斥按钮禁用/提示、4 层测试日志渲染、`#proxybridgeModal` 弹窗与模块显隐持久化及懒诊断联动。
4. **阶段四：自动化测试与本机 macOS 实测验证**
   - 运行 `npm test` 确认全部核心单元测试通过。
   - 运行 `npm start` 在本机 macOS 环境实测：
     - 验证标题栏「模块」菜单切换 `tunnel` / `envmap` / `console` 的布局自适应与重启持久化；
     - 验证外部已运行的 `ProxyBridge.app` 识别、置顶「打开界面」与「停止」；
     - 验证 GUI 与 CLI 模式切换、CLI 运行时禁用「打开界面」与互斥报错；
     - 验证 `proxybridge:test` 4 层自检（含 `systemextensionsctl` 与无代理环境变量真实请求探针）。
