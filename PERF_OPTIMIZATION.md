# Proxy Launcher 全链路性能损耗深挖与双核共存极速优化方案（v2.0）

> **核心约束与设计前提**：
> 1. **100% 使用官方原版 `ProxyBridge` 与 `Mihomo` 二进制**：不维护任何私有分支、不重签名系统扩展，直接享受上游社区持续迭代（`brew upgrade mihomo` / 官方安装包升级）。
> 2. **与本机 `Clash Verge` 无冲突双核共存，不开全局 TUN**：
>    - **日常流量面（Clash Verge `:7897` + 系统代理开启）**：浏览器、飞书、Notion、输入法、音乐等日常软件继续走 Clash Verge 系统代理，保持原有使用习惯。
>    - **核心高可用面（`proxy-launcher` + `ProxyBridge` + `Mihomo :7890`）**：`Antigravity`、`agy CLI`、`Gemini.app`、`ChatGPT.app`、`Codex CLI` 等核心生产力进程**物理隔离**到独立托管的 Mihomo 内核，即便 Clash Verge 节点故障、切换配置甚至退出，核心进程也 100% 稳定在线。
> 3. **文档状态**：**v2.0 已实施并完成本机实测**（见第 7 节）。设计基线 v2.0 融合了本机真实流量采样与压测证据。

---

## 1. 本机实测揭示的 3 个重大新发现（为什么之前体感慢且不稳定）

在对本机运行态（`scutil --proxy`、`lsof` 实时连接表、`Mihomo` 控制器测速与冷/热连接压测、`ProxyBridge --cli` 行为）做端到端实测后，发现了比单纯「本地多一跳 SOCKS5」严重得多的三个根因：

### 发现一：【致命劫持】Clash Verge 的「系统代理（`:7897`）」正在把 `Gemini.app` 等原生应用截胡，根本没进 `ProxyBridge → Mihomo`！
- **实测证据**：
  1. `scutil --proxy` 显示 Clash Verge 开启了 macOS 全局系统代理：`HTTPProxy / HTTPSProxy / SOCKSProxy = 127.0.0.1:7897`。
  2. 使用与 `Gemini.app` / `ChatGPT.app` 相同底层网络栈（`CFNetwork` / `URLSession`）的 `nscurl` 发起 HTTPS 请求，`lsof` 实测连接 100% 流向了 **`127.0.0.1:7897`（Clash Verge）**，而当时 `:7897` 实测 `tls_done=0.000s, code=000`（握手直接失败/超时）。
  3. 同时 `Antigravity` 处于**「代理撕裂」**状态：Go 子进程 `language_server` 读取注入的 `HTTP_PROXY` 走 `Mihomo :7890`，但 Electron 主程序因 `injectChromiumFlags: false` 读取系统代理走 `Clash Verge :7897`。
- **为什么 `ProxyBridge` 没拦住？**
  - 原生 `CFNetwork` 应用读取系统代理后，发出的底层 TCP 连接目的地址不再是外网 IP，而是 **`127.0.0.1:7897`（本机回环 Loopback）**。
  - `ProxyBridge` 规则默认 `includeLocalhost = false`（见 `AppProxyProvider.swift:L20, L1841`），遇到目的地址 `127.0.0.1` 直接跳过放行！结果流量绕空了 `ProxyBridge` 和 `Mihomo :7890`，全进了 `Clash Verge :7897`。
  - *注*：也不能简单勾选 `includeLocalhost = true` 直接转给 `:7890`，否则 ProxyBridge 会向 Mihomo 发送 `CONNECT 127.0.0.1:7897`，导致流量从 Mihomo 又绕回 Clash Verge（详见第 3.2 节的「本地脱壳夺回器」解法）。

### 发现二：【核心慢因】节点真实 RTT 仅 `243～255ms`，但每次新建/闲置后请求却耗时 `1,758ms ～ 4,580ms`（慢了 7～18 倍！）
- **实测对比数据**：
  - 本机到 VPS 物理 TCP 握手 RTT：**`212ms ～ 270ms`**；Mihomo 内部节点测速（`unified-delay: true`）：`AnyTLS` **`255ms`**，`Hysteria2` **`243ms`**。
  - 通过 `127.0.0.1:7890` 发起**冷连接 / 闲置 40s 后首次请求**：`tls_done = 2.35s ～ 4.16s`，**总耗时 `3.75s ～ 4.58s`**！
  - **同一条 Keep-Alive 连接紧接着第 2 次请求**：`tls_done = 0ms`，**总耗时骤降至 `523ms`（提速 8 倍）**！
- **根因定位**：
  1. **`AnyTLS` 会话复用池默认 `min-idle-session: 0` 且 `idle-session-timeout: 30s`**：你的源 YAML 未配置 AnyTLS 会话保活参数。只要思考或阅读 AI 回复超过 **30 秒**，Mihomo 到 VPS 的外层 TLS 复用连接就会被全部销毁；下一次提问必须串行重走「外层 TCP 握手 → 外层 uTLS 握手 + AnyTLS 协商 → 远端建连 → 内层 TLS 握手 → HTTP 请求」（5～6 个串行跨洋 RTT，一旦遇到 1 个 TCP 包重传就直接飙到 3～4.5 秒）。
  2. **`unified-delay: true` 掩盖了慢握手节点 + 全静态 `select` 组无自动容灾**：面板看到的 `255ms` 剔除了建连握手耗时，且 `Proxies / AI / Google` 均为手动 `select`，单节点丢包抖动时不会自动切到同配置中延迟更低、无 TCP-over-TCP 队头阻塞的 `Hysteria2` 或其他健康节点。
  3. **源 YAML 中 `Hysteria2` 硬编码 `up: 1000, down: 1000`（1Gbps Brutal 速率）**：若本机物理上行带宽不足 1000 Mbps，Brutal 拥塞控制会按 1Gbps 强行发包引发运营商限速丢包。

### 发现三：【官方隐藏利器】原版 `ProxyBridge --cli` 原生支持 `--profile -`（从 `stdin` 注入隔离 JSON 配置）且默认已关流量日志
- **核实源码（`CLIRunner.swift:L74, L316` & `CLIProfile.swift:L57`）**：
  1. 原版 `ProxyBridge --cli` 在默认 `--verbose 0` 下，启动时会自动向系统扩展发送 `setTrafficLogging: false`（只有运行 GUI 客户端或 `--verbose >= 2` 时才会开启日志队列锁竞争）。因此**坚持使用 CLI 模式托管本身就能规避 GUI 模式的日志开销**。
  2. 原版 `ProxyBridge --cli` 原生支持 **`--profile -`（从标准输入读取 `.pbprofile` JSON）**！这意味着 `proxy-launcher` **完全不需要去篡改或备份 `com.interceptsuite.ProxyBridge` 的 macOS `UserDefaults` plist**，可以像生成 `mihomo/runtime.yaml` 一样，动态生成隔离的 `runtime.pbprofile` 通过 `stdin` 喂给 `ProxyBridge --cli --profile -`，零污染、零损坏风险、100% 兼容未来官方升级。

---

## 2. 全链路损耗全景表（修正与量化版）

| 优先级 | 损耗/故障点 | 触发条件 | 实测损耗量级 | 优化后目标 |
|---|---|---|---|---|
| **P0** | **Clash Verge 系统代理（`:7897`）截胡原生 App 与未加参数 Electron** | Clash Verge 开启 `enable_system_proxy: true` | **核心进程被导流至 `:7897`（甚至因 `:7897` 故障直接断网 `code=000`）** | **100% 物理隔离导流至 `Mihomo :7890`**，与 Clash Verge 互不干扰 |
| **P0** | **`AnyTLS` 30 秒空闲断连导致每次对话重走 5～6 个跨洋握手 RTT** | AI 交互间隔 > 30s（`min-idle-session: 0`） | **首次请求 `2.3s ～ 4.5s`** | 常驻预热复用隧道，**首包稳定在 `~300ms ～ 550ms`（提速 5x～10x）** |
| **P1** | **QUIC (UDP:443) 走 `SOCKS5 UDP → TCP(AnyTLS)` 队头阻塞** | 原生 App / 浏览器走 `ProxyBridge` `BOTH` 规则 | 丢包时 **数百 ms ～ 数秒卡顿与回退毛刺** | `BLOCK UDP:443` 毫秒级切 HTTP/2（或配对纯 QUIC 调优后的 Hysteria2），**长尾毛刺消除 10x+** |
| **P1** | **Electron / CLI 进程多绕一跳 `ProxyBridge` 用户态转发** | `Antigravity` / `agy` / `codex` 被无差别送入 ProxyBridge | 多 4 次内核↔用户态拷贝 + 串行 `NWTCPConnection` 停等转发 + 额外握手 | **`direct-mihomo` 零中转直连 `:7890`**（本机中转损耗 **直接归零**） |
| **P2** | **Mihomo `geoip-*` 规则缺少 `no-resolve` + `fake-ip-filter: ['*']` 触发阻塞 DNS** | 访问未命中前置 `geosite` 的新域名/API | 匹配 `geoip-telegram`/`geoip-cn` 时阻塞等待 7 路 DoH/DoT + IPv6 解析（**+30～200ms**） | 自动补齐 `,no-resolve` + 精简 DNS / 关闭无用 IPv6，**海外未知域名 0 本地 DNS 等待** |
| **P2** | **ProxyBridge `SOCKS5` 双次握手 + 全系统 `NEDNSProxyProvider` 拦截 + GUI 日志锁** | 使用 `SOCKS5` + `dnsEnabled: true` + GUI 模式 | 本地多 1 次握手 RTT；全机每次 UDP:53 查询进用户态扩展 | CLI `--profile -`（默认关日志）+ `HTTP CONNECT` + `dnsEnabled: false`（靠脱壳明文域名 + Mihomo SNI 嗅探） |

---

## 3. v2 最优架构方案：原版双引擎 + Clash Verge 无感共存

### 3.1 总体双平面拓扑图

```mermaid
flowchart LR
  subgraph MAC["macOS 本机（不开全局 TUN · Clash Verge 系统代理 :7897 保持开启）"]
    subgraph DAILY["日常应用平面（保持现状）"]
      BROWSER["浏览器 / 飞书 / Notion / 输入法"]
      CV["Clash Verge :7897<br/>(macOS System Proxy)"]
      BROWSER -->|"自动读系统代理"| CV
    end

    subgraph CORE["proxy-launcher 核心高可用平面"]
      DIRECT_APPS["Electron & CLI 核心进程<br/>Antigravity / agy / codex / T3 Code"]
      NATIVE_APPS["macOS 原生 CFNetwork 核心进程<br/>Gemini.app / ChatGPT.app"]

      PB["原版 ProxyBridge (--cli --profile -)<br/>1) BLOCK UDP:443 (禁 QUIC)<br/>2) 拦截目标进程 → 127.0.0.1:7897 (夺回系统代理)<br/>3) 拦截目标进程 → *:TCP (兜底直连外网)<br/>4) dnsEnabled:false · trafficLog:false"]

      UNWRAP["proxy-launcher 内置轻量脱壳桥 :17890<br/>(~50行 Node net.Server)<br/>剥离外层 CONNECT 127.0.0.1:7897 (<0.05ms)<br/>零拷贝 pipe 直通 Mihomo"]

      MH["原版 Mihomo :7890 (隔离 runtime.yaml)<br/>• AnyTLS min-idle-session:2 + timeout:300s<br/>• Hysteria2 真实带宽校准 (防 Brutal 丢包)<br/>• URL-Test/Fallback 自动容灾 (unified-delay:false)<br/>• IP 规则自动补 no-resolve · tcp-concurrent:true<br/>• find-process-mode:off · sniffer override:true"]

      DIRECT_APPS -->|"routeMode = direct-mihomo<br/>(--proxy-server + ENV + NODE_USE_ENV_PROXY=1)<br/>零中转直连 · 无视系统代理"| MH
      NATIVE_APPS -->|"routeMode = proxybridge<br/>被内核扩展精准捕获"| PB
      PB -->|"HTTP CONNECT"| UNWRAP
      UNWRAP -->|"原样透传明文域名请求"| MH
    end
  end

  VPS_CV["日常代理节点"]
  VPS_MH["核心高可用 VPS 节点池"]
  CV --> VPS_CV
  MH --> VPS_MH
```

---

### 3.2 核心创新一：「System-Proxy Trap & Unwrap」——不关 Clash Verge 系统代理，精准夺回 `Gemini.app`

为了解决「Clash Verge 开了系统代理 `127.0.0.1:7897` 后，`Gemini.app` 连接 `127.0.0.1:7897` 被 ProxyBridge 漏放」的死结，同时**不修改一行 ProxyBridge 源码**，在 `proxy-launcher` 主进程内置一个约 50 行的纯 TCP 零拷贝脱壳桥（`src/core/unwrap-bridge.js`，默认监听 `127.0.0.1:17890`）：

1. **自动感知系统代理端口**：`proxy-launcher` 通过既有的 `proxy.macSystemProxy()`（`scutil --proxy`）实时获取当前系统代理端口（如 `7897`，自动排除 Mihomo 自身的 `7890` 与脱壳桥 `17890`）。
2. **`stdin` 动态下发 3 条精准规则给原版 `ProxyBridge --cli --profile -`**：
   - **规则 ①（禁 QUIC）**：`processNames: "<目标进程集>"`, `protocol: "UDP"`, `targetHosts: "*"`, `targetPorts: "443"`, `includeLocalhost: false`, `action: "BLOCK"` —— 让 `CFNetwork` 在 `< 1ms` 内切回 HTTP/2 over TCP。
   - **规则 ②（系统代理精准夺回）**：`processNames: "<目标进程集>"`, `protocol: "TCP"`, `targetHosts: "127.0.0.1;::1"`, `targetPorts: "7897"`, `includeLocalhost: true`, `action: "DEFAULT"`（指向 `HTTP 127.0.0.1:17890`）。
     - *安全性*：仅匹配系统代理端口 `7897`！`Gemini` 或其他受管应用访问本机任何其他端口（如 `127.0.0.1:3000`、`58470`、本地 IPC）因端口不匹配且规则 ③ `includeLocalhost: false`，**100% 保持原样直连，绝不误伤本地服务**。
   - **规则 ③（无系统代理兜底）**：`processNames: "<目标进程集>"`, `protocol: "TCP"`, `targetHosts: "*"`, `targetPorts: "*"`, `includeLocalhost: false`, `action: "DEFAULT"` —— 当用户关闭了 Clash Verge 系统代理时，应用直接连外网 IP:443，由此规则无缝接管。
3. **脱壳桥（`:17890`）的双态极速转发逻辑**：
   - **态 A（收到 `CONNECT 127.0.0.1:7897 HTTP/1.1`）**：说明应用正试图把请求发给系统代理。脱壳桥在 **`< 0.05ms` 内直接向 ProxyBridge 回复 `HTTP/1.1 200 Connection Established\r\n\r\n`**（剥去外层壳），同时建立到 `Mihomo 127.0.0.1:7890` 的本地 socket 并双向 `pipe`！此时 `Gemini.app` 发出的内层 `CONNECT generativelanguage.googleapis.com:443`（或 SOCKS5 请求）直接落入 Mihomo `mixed-port`！
   - **态 B（收到 `CONNECT <外网域名或IP>:443 HTTP/1.1`）**：说明当前无系统代理，直接将该 `CONNECT` 报文头连同后续字节流原样转发给 `Mihomo 127.0.0.1:7890`。
4. **额外附赠的性能红利（彻底甩掉 `NEDNSProxyProvider`）**：
   - 在态 A 下，`Gemini.app` 因为走 HTTP 代理协议，**直接把明文域名写在 `CONNECT host:443` 里发给 Mihomo，根本不在本机发起外网 DNS 查询**（零 DNS 污染、零本地 DNS RTT）！
   - 在态 B 下，Mihomo 开启 `sniffer (override-destination: true)` 直接从 TLS ClientHello SNI 提取明文域名！
   - 因此生成的 `runtime.pbprofile` 可以默认设置 **`dnsEnabled: false`**，**彻底关闭 `ProxyBridge` 对全系统所有进程 UDP:53 的用户态拦截**，整台 Mac（包括走 Clash Verge 的浏览器）的 DNS 响应一起变快！

---

### 3.3 核心创新二：智能双通道分流（`direct-mihomo` vs `proxybridge`）

虽然任何新增进程都可以放进 `proxybridge` 通道兜底，但对于**原生支持命令行/环境变量代理的核心进程**，直接走 `direct-mihomo` 可以**把 ProxyBridge 这一跳的 4 次内存拷贝、进程上下文切换和 `NWTCPConnection` 串行停等转发彻底降为 0**：

| 通道模式 (`routeMode`) | 默认适用模板 / 特征 | 注入与拦截策略 | 与 Clash Verge 隔离方式 | 本机中转损耗 |
|---|---|---|---|---|
| **`direct-mihomo`** | Electron/Chromium（检测到 `Electron Framework` / `CEF`）与所有 `kind === 'cli'` 工具（`Antigravity`、`T3 Code`、`agy`、`codex`） | 强制注入 `--proxy-server=http://127.0.0.1:7890`、`--proxy-bypass-list=localhost;127.0.0.1;[::1]`、`HTTP(S)_PROXY`、`ALL_PROXY`、`grpc_proxy` 及 `NODE_USE_ENV_PROXY=1`（让 Node 22+ 原生 `fetch`/`undici` 自动走代理）；**不写入 `runtime.pbprofile` 规则** | `--proxy-server` 与环境变量优先级高于 macOS 系统代理，直接绕开 `:7897` | **0（零中转进程）** |
| **`proxybridge`** | 原生 Swift/AppKit/`CFNetwork` 应用（`Gemini.app`、`ChatGPT.app`）或忽略环境变量的顽固原生二进制 | 自动扫描 `.app` 主程序 + `Contents/Helpers/` 子进程写入 `runtime.pbprofile`，通过 `ProxyBridge --cli --profile -` + `:17890` 脱壳桥送入 `Mihomo :7890` | 内核扩展通过规则 ② 拦截发往 `127.0.0.1:7897` 的连接并脱壳转入 `:7890` | **最低（单次 HTTP CONNECT + 禁 QUIC + 关 DNS 拦截 + 关日志）** |

> **灵活兜底**：如果某个复杂桌面应用（如含特殊原生子进程的 IDE）在 `direct-mihomo` 下有漏网子进程不读环境变量，用户在应用配置中一键切回 **`proxybridge`（或 `hybrid` 双保险：主进程直连 `:7890` + 子进程由 ProxyBridge 兜底）** 即可，由于直连 `:7890` 的端口不在夺回列表（仅夺回 `:7897`），**两者同时开启也绝不会产生死循环或二次代理**！

---

### 3.4 核心创新三：原版 Mihomo `runtime.yaml` 深度加速与高可用覆写

完全利用原版 `Mihomo 1.19+` 现成能力，在 `src/core/mihomo.js` 生成隔离 `runtime.yaml` 时（**绝不修改你的 `/opt/homebrew/etc/mihomo/config.yaml` 原文件**）执行以下 5 项非破坏性变换：

#### 1. `AnyTLS` 长连接复用池预热（解决 2.3s～4.5s 冷启动卡顿的头号杀手锏）
对 `proxies:` 中所有 `type: anytls` 的节点，若未显式设置复用池参数，自动注入：
```yaml
min-idle-session: 2              # 常驻保持 2 条已建好外层 uTLS 握手的空闲复用会话
idle-session-timeout: 300        # 空闲超时从默认 30s 提升至 300s（覆盖 AI 阅读与思考间隔）
idle-session-check-interval: 30  # 每 30s 巡检补充连接池
```
- **直接效果**：每次提问省去跨洋外层 TCP + uTLS + AnyTLS 协商的 2～3 个 RTT（及丢包重传风险），把冷请求从 **2.3s～4.5s** 直接拉回到热连接水平的 **~300ms～550ms**。

#### 2. `Hysteria2` Brutal 带宽校准（可选开关 `hy2BandwidthCap`）
- 检测到 `type: hysteria2` 节点填写了虚高的 `up: 1000` / `down: 1000` 时，允许在 Mihomo 配置弹窗按本机真实宽带覆写（例如 `up: 50 Mbps, down: 300 Mbps`）。校准后 Hysteria2 基于 UDP/QUIC 天然免疫 TCP-over-TCP 队头阻塞，且具备 1-RTT 极速建连优势。

#### 3. 核心业务高可用自动择优（可选开关 `autoFailover`，默认推荐开启）
- 针对你「`agy`、`gemini` 必须保证代理稳定」的需求：
  - 覆写 `unified-delay: false`（让健康检查测量**包含真实握手在内**的完整延迟，揪出假活/慢握手节点）。
  - 在 `runtime.yaml` 中自动生成一个隐藏的高可用组 `__PL_AUTO_BEST__`（`type: url-test`, `url: https://www.gstatic.com/generate_204`, `interval: 120`, `tolerance: 50`, `lazy: false`），将核心分组（或 `Proxies` 默认首选项）纳入自动容灾——单节点抽风或断流时自动无感切换到最快可用节点，同时保留你在 Metacubexd Web 面板手动切换任意固定节点的能力。

#### 4. 消除规则匹配的阻塞式本地 DNS 解析
- 自动扫描 `rules:`：对所有缺少 `,no-resolve` 的 IP 类规则（`GEOIP`、`IP-CIDR`、`IP-CIDR6`、`IP-ASN` 以及 `behavior: ipcidr` 的 `RULE-SET`，如你配置末尾的 `RULE-SET,geoip-telegram,Telegram` 与 `RULE-SET,geoip-cn,🎯Direct`）自动补齐 `,no-resolve`。
- **直接效果**：访问任何未收录在 `geosite` 中的新 AI 接口或海外开发域名时，不再为了判断是不是国内 IP 而在本机阻塞等待 7 个 DoH/DoT 服务器回包，**0 本地 DNS 延迟**直接命中 `MATCH` 送交远端 VPS 解析。

#### 5. 全局低延迟内核基线覆写
```yaml
tcp-concurrent: true             # 多 IP 并发建连竞速
find-process-mode: off           # 关闭无意义的本地进程表反查 syscall
keep-alive-interval: 15          # 积极 TCP 保活探测，防 NAT/防火墙静默掐断 AI 流式长连接
keep-alive-idle: 600
sniffer:
  enable: true
  override-destination: true     # 全局确保 TLS SNI / HTTP Host 覆盖连接目标，配合关闭 ProxyBridge DNS 拦截
  sniff:
    HTTP:
      ports: [80, 8080-8880]
      override-destination: true
    TLS:
      ports: [443, 8443]
```

---

### 3.5 原版 `ProxyBridge` 零侵入 `stdin` 托管模型（彻底告别改写 plist）

利用原版 `ProxyBridge 4.1+` 的 `--cli --profile -` 特性，`proxy-launcher` 对 ProxyBridge 的托管升级为与 Mihomo 完全一致的**声明式隔离模型**：

- **平时运行（默认 CLI `--profile -` 托管模式）**：
  - `proxy-launcher` 根据当前启用的应用列表、当前 Mihomo 端口、当前系统代理端口（如 `:7897`），在内存中实时构建最精简的 JSON `.pbprofile`（写入 `userData/proxybridge/runtime.pbprofile` 供排错查看），通过 `child.stdin.end(jsonString)` 启动 `ProxyBridge --cli --profile -`（`--verbose 0`）。
  - **不动 `ProxyBridge.app` 的 `UserDefaults`**：你在 ProxyBridge GUI 里保存的 `Default` profile 原封不动；也不用担心 `defaults import` 缓存不同步或升级格式变化。
  - **动态热同步**：在 `proxy-launcher` 中新增/删除应用，或系统代理端口变化（如 Clash Verge 开关系统代理）时，`proxy-launcher` 可一键平滑重启 `ProxyBridge --cli --profile -`（耗时 ~1s）刷新内核扩展规则。
- **兼容保留**：在 ProxyBridge 配置弹窗保留「使用自定义 CLI 参数 / 已保存 Profile」切换项，方便高级排错。

---

## 4. 涉及模块与代码改动规划（仅修改 `proxy-launcher`）

整个方案 **0 处修改 `ProxyBridge/` 或 `Mihomo` 代码**，全部在 `proxy-launcher/` 内闭环：

| 模块文件 | 规划改动内容 |
|---|---|
| `src/core/unwrap-bridge.js` *(新增)* | 约 60 行纯 Node `net` 本地脱壳桥：监听 `127.0.0.1:<bridgePort>`（默认自动分配或 `17890`），识别外层 `CONNECT 127.0.0.1:<sysProxyPort>` 秒回 `200` 并 `pipe` 至 `Mihomo :<port>`；普通外网 `CONNECT` 原样透传至 `Mihomo :<port>` |
| `src/core/app-resolve.js` | 新增 `extractAppProcessNames(appProfile)`：自动读取 macOS `.app` 的 `CFBundleIdentifier`、`CFBundleExecutable` 并扫描 `Contents/Helpers` 与 `Contents/Frameworks/*Helper*.app`；为 Electron/CLI 默认推导 `routeMode: 'direct-mihomo'`，为原生 `.app`（如 `Gemini`、`ChatGPT`）默认推导 `routeMode: 'proxybridge'` |
| `src/core/config.js` | `AppProfile` 新增 `routeMode`（`'auto' \| 'direct-mihomo' \| 'proxybridge' \| 'hybrid'`，默认 `'auto'`）与 `blockQuic`（默认 `true`）；`mihomo` 新增 `perfOptimize: true`、`anytlsPool: true`、`autoFailover: true`、`hy2UpMbps: null`、`hy2DownMbps: null`；`proxybridge` 新增 `managedProfile: true`、`fastDnsOff: true` |
| `src/core/mihomo.js` | `buildRuntimeYaml()` 增加：① 全局低延迟头（`tcp-concurrent`、`find-process-mode: off`、`keep-alive-*`、`unified-delay: false`、`sniffer`）；② `anytls` 节点复用池参数注入；③ 可选 `hysteria2` 带宽校准与 `__PL_AUTO_BEST__` `url-test` 高可用组注入；④ IP 类规则 `,no-resolve` 自动补齐；⑤ `auditYamlPerformance()` 只读体检报告 |
| `src/core/proxybridge.js` | 新增 `buildRuntimePbProfile({ apps, upstreamPort, sysProxyPorts, blockQuic, dnsEnabled })` 生成标准 `.pbprofile` JSON；`start()` 在 `managedProfile: true` 时使用 `--cli --profile -` 并通过 `stdin` 注入配置，无需触碰系统 `defaults` |
| `src/core/launch.js` | `buildEnv()` 为 `direct-mihomo` / `hybrid` 模式可选注入 `NODE_USE_ENV_PROXY=1`；确保 Electron 应用在 `direct-mihomo` 下自动携带 `--proxy-server` 以覆盖 Clash Verge 系统代理 |
| `src/core/proxy.js` | 新增系统代理冲突检测（识别 Clash Verge `:7897` 等非 Mihomo 系统代理端口供脱壳桥联动）及冷/热连接真实 TTFB 对比基准 `benchmarkChain()` |
| `src/main.js` & `src/preload.js` | 生命周期内联动启停 `unwrap-bridge`；监听系统代理端口变化提示/自动重刷 `runtime.pbprofile`；暴露 `chain:audit` 与 `chain:benchmark` IPC |
| `src/renderer/*` | 拓扑图真实绘制双通道（`direct-mihomo` 应用直连 `CH01`，`proxybridge` 应用经 `CH02 → CH01`，同时显示系统代理隔离状态徽标 `Clash Verge :7897 已隔离`）；应用编辑弹窗与引擎配置弹窗补充对应开关 |
| `tests/core.test.js` | 覆盖 `unwrap-bridge` 双态转发测试、`buildRuntimeYaml`（AnyTLS 连接池 / `no-resolve` / 高可用组）、`buildRuntimePbProfile` JSON 生成与进程指纹提取单测 |

---

## 5. 优化前后预期指标与验收标准

| 验收场景 | 优化前（当前实测现状） | v2 方案落地后预期 |
|---|---|---|
| **Clash Verge 开系统代理 (`:7897`) 时启动 `Gemini.app`** | 流量被系统代理劫持至 `:7897`（当前 `:7897` 故障时直接无法响应） | 被 ProxyBridge 规则 ② 截获并经脱壳桥送入 `Mihomo :7890`，**100% 走核心高可用链路**；同时浏览器继续正常走 `:7897` |
| **Clash Verge 开系统代理 (`:7897`) 时启动 `Antigravity` / `agy`** | Electron 主进程走 `:7897`，`language_server` 走 `:7890`（双代理撕裂） | 全进程树通过 `--proxy-server` + ENV **零中转直连 `Mihomo :7890`**，0 ProxyBridge 开销 |
| **空闲 > 30 秒后首次 AI 请求 TTFB（冷启动）** | **`2,350ms ～ 4,580ms`**（重走 5～6 个跨洋握手 RTT） | AnyTLS `min-idle-session: 2` 常驻预热 / Hysteria2 1-RTT，**首包稳定在 `~300ms ～ 550ms`（提速 5x～10x）** |
| **QUIC / HTTP3 弱网抖动与队头阻塞** | UDP:443 经 SOCKS5 UDP 塞入 TCP AnyTLS，频繁出现数秒毛刺 | `BLOCK UDP:443` 强制毫秒级走 HTTP/2 over TCP，消除双重拥塞控制毛刺 |
| **单节点故障 / 晚高峰抽风** | 静态 `select` 锁死单节点，需人工开面板切节点 | `url-test`（`unified-delay: false`）自动监测真实握手延迟并无感切换到健康节点 |
| **原版兼容性与配置安全性** | 需手工维护 ProxyBridge GUI 规则与 Mihomo YAML | 源 `config.yaml` 与 ProxyBridge GUI 配置 **100% 只读零修改**；两个引擎随时可独立升级 |

---

## 6. 分阶段实施里程碑（确认后即可执行）

1. **Phase 1 · Mihomo 深度加速与高可用覆写**：实现 `mihomo.js` 的 AnyTLS 会话池预热、IP 规则 `no-resolve` 自动补齐、`tcp-concurrent` / `find-process-mode: off` / `sniffer` 覆写、可选 Hysteria2 带宽校准与 `autoFailover` 高可用组，并通过单测验证。
2. **Phase 2 · 本地脱壳桥（`unwrap-bridge`）与 ProxyBridge `--profile -` 无侵入托管**：实现 `unwrap-bridge.js`、`.app` 全进程指纹自动提取、`runtime.pbprofile` 动态生成与 `stdin` 管道注入，解决 Clash Verge `:7897` 系统代理截胡问题。
3. **Phase 3 · 智能双通道注入与拓扑可视化**：实现 `direct-mihomo` / `proxybridge` / `hybrid` 路由模式、修复 `Antigravity` Chromium 参数覆盖系统代理，并在拓扑画布直观展示双通道连线与「系统代理已隔离」状态及冷/热连接压测按钮。
4. **Phase 4 · 端到端实测对比验收**：在 Clash Verge 保持开启系统代理 `:7897` 的真实环境下，实测浏览器（走 `:7897`）、`Gemini.app`（走 `ProxyBridge → 脱壳桥 → Mihomo :7890`）、`Antigravity` / `agy`（直连 `Mihomo :7890`）的分流准确性与冷/热请求 TTFB 对比报告。

---

## 7. 实施结果与本机实测数据（v2.0 已落地）

### 7.1 代码落地情况

| 阶段 | 提交 | 内容 |
|---|---|---|
| Phase 0 | `78b4078` | 全链路性能分析与 Clash Verge 共存方案文档 |
| Phase 1 | `944293b` | Mihomo AnyTLS 会话池 / `⚡Auto-Best` 容灾组 / IP 规则 `no-resolve` / 低延迟内核覆写 + 源 YAML 体检 |
| Phase 2 | `57ed38d` | 系统代理脱壳桥、`.app` 进程指纹提取、`direct-mihomo` Chromium 注入修复、`--profile -` stdin 托管 |
| Phase 3 | `d8e2963` | 主进程编排、双通道拓扑可视化、引擎优化开关、链路压测按钮 |
| 修复 | `8cd7944` | 自动容灾组镜像源文件列表缩进 + `find-process-mode` 加引号（Mihomo YAML 解析） |
| 修复 | `65de7c0` | 排除 `Contents/Helpers` 下的裸辅助二进制，避免劫持 `agy` 等被指定直连的 CLI |
| 迁移 | `989c76c` | 旧配置一次性升级到托管 CLI 管线（GUI 模式无法加载动态规则与脱壳桥），并保留原有参数 |

单元测试：**21 项全部通过**（`npm test`）。渲染层校验：234 个 `$('id')` 引用全部存在，171 个 i18n key 中英双语齐备。

### 7.2 实测一：脱壳桥夺回被 Clash Verge 截胡的原生 App

在 `scutil --proxy` 仍指向 Clash Verge `127.0.0.1:7897`（未做任何系统代理改动）的前提下，模拟 `Gemini.app` 的真实行为：
`CONNECT 127.0.0.1:7897` → 脱壳桥 `:17890` → `Mihomo :7890` → 内层 `CONNECT www.google.com:443` + TLS `GET /generate_204`。

| 观测项 | 结果 |
|---|---|
| HTTP 状态 | **204**（成功） |
| 端到端耗时（含完整隧道建立） | **2,729 ms** |
| 脱壳桥计数 | `unwrapped = 1`，`passthrough = 0`（证明走了夺回分支而非直连漏放） |
| 系统代理冲突识别 | 正确识别 `:7897`，并已排除 Mihomo `:7890` 自身（不会产生回环） |

### 7.3 实测二：冷/热请求与「空闲 30 秒悬崖」对比

压测对象：`127.0.0.1:7890`（Mihomo `mixed-port`），探针为真实 HTTPS `GET /generate_204`。

| 指标 | 优化前（本机实测基线） | 优化后（v2） | 变化 |
|---|---|---|---|
| 本地代理握手（HTTP CONNECT） | 需完整 SOCKS5 Greeting + Connect 多轮 | **1 ms**（P50） | 本地握手成本降至噪声级 |
| 本地代理握手（SOCKS5） | — | **1 ms**（P50） | 两条路径均 < 2ms |
| 冷连接首包 TTFB | **2,350 – 4,580 ms** | **1,815 ms** | **1.3x – 2.5x** |
| 同连接 Keep-Alive 复用请求 | 523 ms | **365 – 496 ms** | 更快且更稳定 |
| **空闲 35 秒后的首次请求** | **2,350 – 4,580 ms**（30s 会话被销毁，需重跑 5–6 个跨洋握手） | **1,687 ms**（≈ 热隧道冷启动基线 1,815ms，**无额外空闲惩罚**） | **空闲悬崖被消除** |
| 冷/热复用比 | 4.5x – 8.7x（不稳定） | **3.7x – 4.6x**（可预测） | 抖动收敛 |

> **结论**：`min-idle-session: 2` + `idle-session-timeout: 300` 让「思考或阅读超过 30 秒后下一次提问突然卡 2–4 秒」这一最影响体感的故障模式消失——空闲 35 秒后的首包耗时已回到与新连接相同的基线水平，不再有额外的断流重握手惩罚。

### 7.4 实测三：真实应用的路由与规则编排

| 应用 | 自动判定通道 | 实际注入方式 | 是否进入 ProxyBridge 规则 |
|---|---|---|---|
| `Antigravity` | `direct-mihomo` | `--proxy-server` + 全套代理环境变量 + `NODE_USE_ENV_PROXY=1`（即使旧的 `injectChromiumFlags: false` 也会因 Chromium 框架存在而自动纠正） | 否（零中转） |
| `Gemini` | `proxybridge` | 内核扩展按进程指纹捕获 + 夺回系统代理 + 转脱壳桥 | 是（`Gemini; com.google.GeminiMacOS; com.google.GeminiMacOS.launcher; GeminiAppLauncher`） |
| `ChatGPT` | `proxybridge` | 同上 | 是（`ChatGPT; com.openai.codex`） |

Mihomo 热重载后控制器实证：`⚡Auto-Best` 为 `URLTest` 组（5 节点，已自动选中当前最快节点并入 `Proxies` 首位），`tcp-concurrent: true`、`find-process-mode: off`、`unified-delay: false`、`keep-alive-interval: 15`、`keep-alive-idle: 600` 全部生效；用户手动选择的 `Proxies → US 03` 被完整保留（**非破坏性**）。

### 7.5 实施与实机巡检过程中发现并修复的真实缺陷

1. **YAML 列表缩进不一致**（`8cd7944`）：注入 `⚡Auto-Best` 时硬编码 2 空格，而用户源文件 `proxy-groups` 使用 4/8 空格缩进，导致 Mihomo 报 `did not find expected '-' indicator` 并重启失败。修复为**动态探测源列表缩进**，并把 `find-process-mode: off` 加引号（否则被 YAML 解析为布尔 `False`）。已补回归测试。
2. **Helper 裸二进制被误纳入进程指纹**（`65de7c0`）：`Gemini.app/Contents/Helpers` 下存在 `agy` 与多个 `*_mcp_server` 裸可执行文件，若纳入 `processNames`，会把用户明确要求走 `direct-mihomo` 的 `agy` CLI 反手劫持进 ProxyBridge。修复为**只采集 Helper `.app` 子包，忽略裸二进制**。已补回归测试。
3. **macOS ProxyBridge `UDP 443 BLOCK` 误杀 UDP:53 DNS**（实机巡检捕获）：上游 macOS `AppProxyProvider.swift` 在 `handleUDPFlow` 中以 `checkIpPort: false`（`udp matches on process alone`）匹配 UDP 规则，导致针对 `Gemini` 的 `UDP:443 BLOCK` 实际上拦截了该进程的全部 UDP（包含 UDP:53 DNS），造成 `Gemini.app` 内置 `libcurl`（`oauth_credential.cc`）每 30 秒报 `curl code 6`（`CURLE_COULDNT_RESOLVE_HOST`）而无法刷新 OAuth Token。修复为：macOS 托管 profile 不再生成 `UDP BLOCK` 规则，且托管代理规则统一使用 `TCP`（Windows WinDivert 仍保留端口级 `UDP:443 BLOCK`）；同时在 Mihomo `sniffer` 中强制补齐 `parse-pure-ip: true`，确保本地 DNS 若返回污染 IP 时仍能通过 TLS SNI 恢复真实域名走 Mihomo 远端解析。已补回归测试。

### 7.6 使用方式

- **首次启动会自动做一次升级**：旧配置（v2 之前）中 `mode: gui` 会被一次性切换为 `mode: cli` 并写入一条日志——因为 **GUI 模式加载的是 ProxyBridge 自己保存的规则，动态规则与系统代理脱壳都不会生效**。除 `mode` 外的所有原有设置（`cliArgs`、`stopOnQuit`、Mihomo 源文件与端口）全部保留；若你确实想回到 GUI，在 CH02 配置弹窗切回即可，之后不会被再次迁移。
- 启动 `Proxy Launcher` 后，`CH02` 会显示 `Trap:7897→:17890` 徽标，即「Clash Verge 系统代理已被隔离」。
- 修改任意应用的 `路由通道` 或 `阻断 QUIC` 后，托管中的 ProxyBridge 会自动热同步规则（无需手动重启）。
- 拓扑图 `链路压测` 按钮可随时复测冷/热 TTFB 与本地握手耗时，结果直接写入 Console。
- Mihomo `配置` 弹窗内可开关低延迟调优 / AnyTLS 会话池 / 自动容灾，并显示源 YAML 体检结论。
