# 从零搭建 Proxy Launcher + ProxyBridge + Mihomo 独立代理环境（小白全流程指南）

> **适用人群**：完全零基础、第一次在新电脑上搭建这套环境的朋友。  
> **适用系统**：以 **macOS（Apple Silicon M 系列 / Intel）** 为主，文末附 Windows 差异说明。  
> **预计耗时**：10–15 分钟，按步骤复制命令、点按钮即可完成。

---

## 0. 先用 30 秒搞懂：这套环境到底在干嘛？

很多人用代理时都有两个痛点：
1. **开全局 TUN 容易误伤**：国内软件、公司内网、飞书、微信、网盘全被拖慢或断连。
2. **不开 TUN 时，某些 AI 桌面 App 不听话**：比如 Apple 原生 App（`Gemini.app`、`ChatGPT.app`）经常无视终端代理变量，或者被日常的 `Clash Verge` 抢走流量导致报错。

这套环境的做法是**把「日常上网」和「核心 AI / 开发工具」彻底分开**：

- **日常软件（浏览器 / 微信 / 飞书 / 网易云等）**：继续走你平时的网络或 `Clash Verge`（系统代理 `:7897`），**不开全局 TUN**。
- **核心软件（Antigravity / Gemini / ChatGPT / 终端 CLI 等）**：全部走独立的 **Mihomo 专线（`:7890`）**，互不打架。

整个工具链由 3 个组件配合完成：

```mermaid
flowchart LR
  subgraph Daily["日常应用（保持原样）"]
    B["浏览器 / 微信 / 飞书"] --> CV["Clash Verge :7897 或直连"]
  end

  subgraph Core["核心应用（由 Proxy Launcher 统一管理）"]
    A1["Antigravity / Electron / 终端 CLI"] -->|"直连 CH01（零中转）"| M["CH01 Mihomo 内核 :7890"]
    A2["Gemini / ChatGPT 等原生 App"] -->|"被系统扩展按进程接管"| PB["CH02 ProxyBridge"]
    PB -->|"自动脱壳防抢流"| UB["本地脱壳桥 :17890"]
    UB --> M
  end

  M -->|"高速加密隧道"| VPS["你的代理节点 / 外网"]
```

### 你只需要记住 3 个名字和 4 个端口

| 组件 / 端口 | 通俗理解 | 默认端口 |
|---|---|---|
| **Mihomo（CH01）** | 真正的代理内核，负责把流量加密发往海外节点 | `127.0.0.1:7890`（代理口）<br>`127.0.0.1:19090`（Web 面板口） |
| **ProxyBridge（CH02）** | 透明桥接工具，专门帮不认环境变量的原生 App 强制改道 | 转发给本地脱壳桥 `127.0.0.1:17890` |
| **Proxy Launcher** | 你日常操作的**总控面板**，自动管理前两者，无需手改复杂配置 | 自动托管，无需手动记端口 |
| **Clash Verge（可选共存）** | 你平时用来刷网页的代理软件（保持**不开 TUN**即可） | `127.0.0.1:7897` |

> **零维护优势**：`Mihomo` 和 `ProxyBridge` 都使用官方原版程序，社区更新后直接升级即可；所有性能优化规则由 `Proxy Launcher` 在隔离目录自动生成，绝不破坏原版配置。

---

## 1. 开始前准备清单

请先确认手头已有以下东西：
1. 一台联网的 Mac 电脑（知道本机开机密码，安装系统网络扩展时需要输入一次）。
2. 一条 **Clash / Mihomo 格式的订阅链接**，或者一份本地 `.yaml` 节点配置文件（从你的机场 / 节点服务商后台复制「Clash 订阅地址」）。
3. 知道怎么打开「终端（Terminal）」：按键盘 **`⌘ Command + 空格`**，输入 `Terminal`（或中文「终端」），按回车即可打开。

---

## 2. 安装基础环境（Homebrew + Node.js）

> 如果你电脑上已经装过 `brew` 和 `node`（终端输入 `node -v` 能看到版本号，建议 Node.js 18 及以上），可以直接跳过这一步，进入第 3 步。

### 2.1 安装 Homebrew（macOS 软件管家）

打开「终端」，粘贴下面这行命令并按回车（中途需要输入一次开机密码，输入时屏幕**不会显示星号**，正常输完按回车就行）：

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

> **如果国内网络下载很慢或超时**，可以改用国内镜像脚本（二选一）：
> ```bash
> /bin/zsh -c "$(curl -fsSL https://gitee.com/cunkai/HomebrewCN/raw/master/Homebrew.sh)"
> ```

安装完成后，如果是 **M1 / M2 / M3 / M4 芯片的 Mac**，终端最后会提示运行两行 `eval` 命令把 `brew` 加入环境变量，照着执行即可（或者直接运行下面这两行）：

```bash
echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
eval "$(/opt/homebrew/bin/brew shellenv)"
```

验证是否安装成功：

```bash
brew -v
```
能看到类似 `Homebrew 4.x.x` 就说明成功了。

### 2.2 安装 Node.js 与 Git

继续在终端运行：

```bash
brew install node git
```

验证版本：

```bash
node -v && npm -v
```
看到 `v20.x.x` 或更高版本即成功。

---

## 3. 安装 Mihomo 内核（CH01 专属代理）

在终端中执行一行命令即可安装官方最新版 Mihomo：

```bash
brew install mihomo
```

验证安装成功：

```bash
mihomo -v
```
看到类似 `Mihomo Meta v1.19.x` 即表示内核安装完毕。

> [!IMPORTANT]
> **小白避坑提醒**：
> - **不需要**手动去运行 `brew services start mihomo`！
> - **不需要**自己去写复杂的 `config.yaml`！
> - `Proxy Launcher` 启动后会自动找到刚装好的 `mihomo` 内核，并自动生成带性能优化的隔离配置。

---

## 4. 安装 ProxyBridge 并放行 macOS 权限（CH02 透明桥接）

> 如果你只打算代理 `Antigravity`、终端 CLI 等支持环境变量的工具，这一步甚至可以后装；但如果你想让 **`Gemini.app`、`ChatGPT.app`** 等原生桌面软件也走独立专线，**必须安装 ProxyBridge**。

### 4.1 下载并安装

1. 打开浏览器访问官方下载页：<https://proxybridge.interceptsuite.com/download/>（或 GitHub Releases：<https://github.com/InterceptSuite/ProxyBridge/releases>）。
2. 下载最新的 **macOS** 安装包（`.dmg` 或 `.pkg`）。
3. 打开安装包，把 **`ProxyBridge.app`** 拖进 **`应用程序（/Applications）`** 文件夹。

### 4.2 首次放行 macOS 网络扩展权限（最关键的一步！）

这一步只在**新电脑第一次安装**时需要做，以后就一劳永逸了：

1. 在「应用程序」里**双击打开一次 `ProxyBridge.app`**。
2. 弹窗提示「系统扩展已阻挡」时，点击 **打开系统设置**：
   - 路径：**系统设置 → 通用 → 登录项与扩展 → 网络扩展（Network Extensions）**（点击右侧小 `i` 图标）。
   - 找到 **`ProxyBridge`**，把开关拨为 **开启**，输入开机密码确认。
3. 回到 ProxyBridge 界面，如果提示「ProxyBridge 想要添加代理/VPN 配置」，点击 **允许（Allow）** 并输入密码。
4. **【极重要】权限放行完毕后，请彻底退出 ProxyBridge.app！**
   - 点击屏幕顶部菜单栏的 ProxyBridge 图标 → 选择 **Quit**（或在 ProxyBridge 窗口按 **`⌘ + Q`**）。
   - **原因**：接下来会由 `Proxy Launcher` 用更轻量的托管 CLI 模式自动拉起 ProxyBridge，如果手动开着 GUI 窗口，两者会互斥报错。

---

## 5. 安装并启动 Proxy Launcher（总控面板）

根据你拿到软件的方式，选择 **方式 A** 或 **方式 B**：

### 方式 A：源码启动（推荐，更新最方便）

1. 在终端进入你想存放代码的目录（例如桌面或用户目录），克隆或拷贝 `proxy-launcher` 文件夹后进入：

```bash
cd /path/to/proxy-launcher
```

2. 安装依赖（只需首次执行，约 1–2 分钟）：

```bash
npm install
```

3. 启动 Proxy Launcher：

```bash
npm start
```

> **想打包成双击即开的 macOS 桌面 App？**  
> 运行 `npm run dist:mac`，打包完成后在 `dist/` 文件夹里就能拿到 `.dmg` 安装包，拖进「应用程序」即可像普通软件一样使用。

### 方式 B：直接安装已打包好的 `.dmg`

1. 双击 `.dmg`，将 **`Proxy Launcher.app`** 拖入「应用程序」。
2. **首次打开若提示「已损坏」或「无法验证开发者」**（因为开源工具未做苹果付费公证）：
   - 在终端执行一次放行命令即可：
     ```bash
     xattr -dr com.apple.quarantine "/Applications/Proxy Launcher.app"
     ```
   - 然后正常双击打开。

---

## 6. 在 Proxy Launcher 里完成首次配置（5 分钟）

打开 `Proxy Launcher` 后，按**从上到下**的顺序点 4 下就全部配好了：

### 第 1 步：配置并启动 CH01（Mihomo 托管）

1. 确认顶部代理模式处于 **`Mihomo 托管`**（默认就是这个）。
2. 在 **CH01 MIHOMO** 卡片上点击 **`⚙ 配置`**，按如下填写：
   - **内核路径**：留空即可（程序会自动识别刚才 `brew install mihomo` 装好的内核）。
   - **配置来源**：
     - 如果你有订阅链接：选 **订阅 URL**，把你的 Clash/Mihomo 订阅链接粘贴进去。
     - 如果你已有本地配置文件：选 **本地文件**，浏览选择你的 `.yaml` 文件。
   - **代理端口**：保持 **`7890`**（避免和 Clash Verge 的 `7897` 冲突）。
   - **控制器端口**：保持 **`19090`**。
   - **引擎优化选项**：保持以下 3 项全部勾选（默认已开启）：
     - `开启低延迟内核调优`（并发拨号 + 关闭进程反查 + IP 规则补 `no-resolve` + TLS SNI 纯 IP 嗅探）
     - `AnyTLS 会话池常驻预热`（消除空闲 30 秒后突然卡 3 秒的问题）
     - `自动容灾择优（⚡Auto-Best）`（自动选最快节点，单节点抽风自动切换）
   - 点击 **保存**。
3. 如果填的是订阅 URL，先点一次 **`↓ 更新订阅`** 拉取节点；然后点击 **`▶ 启动 Mihomo`**。
4. 等待几秒，CH01 卡片变成绿色 **`运行中 · :7890`** 即成功！

### 第 2 步：挑选最快节点（很关键，别漏！）

1. 在 CH01 卡片点击 **`Web 面板`**，浏览器会自动打开 Mihomo 节点管理界面。
2. 点击左侧 **「代理（Proxies）」**。
3. 找到主策略组 **`Proxies`**（或你订阅里的主代理组）：
   - 推荐切换为首位的 **`⚡Auto-Best`**（会自动按延迟挑选最快节点并在断流时自动切走）。
   - **小提醒**：留意一下节点名字，如果机场里有带 **`3x流量` / `高倍`** 字样的昂贵节点而你不想消耗多倍流量，也可以在 `Proxies` 里手动选一个延迟低、1x 倍率的稳定节点（如 `US 02`、`Hy2` 等）。

### 第 3 步：启动 CH02（ProxyBridge 透明桥接）

1. 在 **CH02 PROXYBRIDGE** 卡片点击 **`⚙ 配置`** 检查一下（新版默认已经全部配好，一般不用改）：
   - **运行模式**：**`CLI 模式`**
   - **动态托管（`--profile -`）**：开启（自动生成规则并关闭冗余日志锁，零卡顿）
   - **本地脱壳桥**：开启（默认端口 `17890`，用来从 Clash Verge `:7897` 手里精准夺回受管 App 的流量）
   - **关闭全系统 DNS 拦截**：开启（避免拖慢全电脑 DNS 解析）
2. 点击 CH02 卡片的 **启动** 按钮：
   - 首次启动时，macOS 可能会再弹一次网络配置授权，点 **允许**。
   - 几秒后 CH02 变为绿色运行状态。
   - 如果你此时开着 Clash Verge 系统代理（`:7897`），CH02 会显示 **`CLI · 已隔离系统代理 :7897 → :17890`**——看到这行字说明**双代理并存已经完美生效**！

> [!TIP]
> **小白必读：看不懂「动态托管 `--profile -`」和「本地脱壳桥」？两句话搞懂**
> - **动态托管（`--profile -`）**：新用户**完全不需要**打开 ProxyBridge GUI 去手工配 Proxy 或 Rules！`-` 表示让原版 ProxyBridge 不读 GUI 里的旧配置，而是直接读取 `Proxy Launcher` 实时生成并喂给它的临时 JSON 规则（自动收集应用进程指纹、自动关闭冗余日志与全系统 DNS 拦截）；与 GUI 配置完全隔离、互不污染，你在启动台增删应用时会自动热同步。
> - **本地脱壳桥（`:17890`）**：开着 Clash Verge 系统代理（`:7897`）时，Gemini / ChatGPT 这类苹果原生 App 会主动把请求发往 `127.0.0.1:7897`。ProxyBridge 会精准拦截这些受管 App 发往 `:7897` 的连接，套一层外盒发给脱壳桥 `:17890`；脱壳桥把外层 `CONNECT 127.0.0.1:7897` 剥掉，把里面真正的 `CONNECT gemini.google.com:443` 原样交给 Mihomo `:7890`（避免代理套娃、保住完整域名、本机耗时仅 1–2 ms，且完全不影响浏览器走 Clash Verge）。

### 第 4 步：添加你要走专线的软件（启动台）

在下方 **「多应用注入与启动」** 区域点击 **`+ 新增`**，把你需要走 Mihomo 专线的软件一个个加进来：

| 常见软件类型 | 举例 | 路由通道怎么选？ | 背后的实际效果 |
|---|---|---|---|
| **Electron / IDE 类** | `Antigravity`、`Cursor`、`VS Code` | 选 **`自动识别`** | 自动走 **直连 CH01**（自动注入 `--proxy-server` + 全套代理变量，零中转延迟最低） |
| **苹果原生 App** | `Gemini.app`、`ChatGPT.app` | 选 **`自动识别`** | 自动走 **经 CH02 桥接**（自动提取进程指纹、热同步规则到 ProxyBridge，并经脱壳桥进 Mihomo） |
| **命令行 CLI 工具** | `agy`、`codex`、`claude`、`git` | 类型选 **CLI**，路由选 **`自动识别`** | 点启动会弹出一个已注入 Mihomo 代理的独立终端窗口 |

> **如何启动目标软件？**  
> 在应用卡片上点 **`LAUNCH · 注入并启动`**。如果卡片提示「检测到未注入代理的旧实例」，点 **`终止并重启`**，确保软件是用新的代理环境拉起来的。

---

## 7. 三分钟验收清单（确认一切 100% 跑通）

配置完成后，按顺序做下面 3 个检查，全部绿灯就大功告成：

- [ ] **检查 1：外网测速与出口 IP**  
  点击拓扑图右上角的 **`测速 / 刷新 IP`**。  
  - 预期结果：本地 IP 显示你的国内宽带 IP，出口 IP 显示海外节点 IP；`accounts.google.com`、`github.com`、`1.1.1.1`、`api.openai.com` 四个通道全部显示绿色毫秒数。
- [ ] **检查 2：链路压测**  
  点击 **`链路压测`**，查看底部实时日志。  
  - 预期结果：看到 `HTTP 握手=0~2ms · SOCKS5=0~2ms · 冷首包=... · Keep-Alive 热请求=...`，说明本地链路几乎零损耗。
- [ ] **检查 3：双代理共存实测**  
  - 打开你从启动台拉起的 **Antigravity** 或 **Gemini**，确认能正常登录、拉取历史消息与对话。
  - 同时打开日常浏览器（或微信 / 飞书），确认你原来的 **Clash Verge（系统代理 `:7897`）或国内直连完全不受影响**。

---

## 8. 日常怎么用？以后再加新软件怎么办？

- **平时开机使用**：
  1. 打开 `Proxy Launcher`
  2. 点 **`▶ 启动 Mihomo`**（CH01）
  3. 点启动 **ProxyBridge**（CH02，如需使用 Gemini / ChatGPT 等原生 App）
  4. 在启动台点 **`LAUNCH`** 启动你的应用
- **以后想让新软件也走这条专线**：
  - 点启动台 **`+ 新增`** → 选中该软件 → 路由通道留 **`自动识别`** → 保存。
  - 如果是原生 App，ProxyBridge 托管规则会**自动热同步**，完全不用自己去写规则！

---

## 9. CH01 / CH02 配置文件默认保存路径速查

所有托管文件统一放在 `Proxy Launcher` 的隔离数据目录下，**不会修改**系统里的其他软件配置：

- **macOS**：`~/Library/Application Support/proxy-launcher/`
- **Windows**：`%APPDATA%\proxy-launcher\`
- **Linux**：`~/.config/proxy-launcher/`

目录内的文件分工如下（以下路径以 macOS 为例，Windows/Linux 替换前缀即可）：

| 模块 | 默认保存路径 | 用途说明 |
|---|---|---|
| **总控配置** | `~/Library/Application Support/proxy-launcher/config.json` | 保存 CH01/CH02 开关、端口、启动台应用列表与路由策略 |
| **CH01（Mihomo）运行时配置** | `~/Library/Application Support/proxy-launcher/mihomo/runtime.yaml` | **Mihomo 实际加载的配置**（由 Proxy Launcher 自动注入端口、性能调优、AnyTLS 会话池、`⚡Auto-Best`、纯 IP Sniffer，每次启动自动刷新） |
| **CH01 订阅缓存** | `~/Library/Application Support/proxy-launcher/mihomo/subscription.yaml` | 使用「订阅 URL」模式时，下载缓存的原始订阅 YAML |
| **CH01 节点记忆库** | `~/Library/Application Support/proxy-launcher/mihomo/cache.db` | Mihomo 保存的策略组选择记忆（你在 Web 面板切换的节点存在这里） |
| **CH01 日志与面板** | `~/Library/Application Support/proxy-launcher/mihomo/mihomo.log`<br>`~/Library/Application Support/proxy-launcher/mihomo/ui/` | Mihomo 运行日志与本地内置 Web 面板静态文件 |
| **CH02（ProxyBridge）托管规则快照** | `~/Library/Application Support/proxy-launcher/proxybridge/runtime.pbprofile` | 动态托管模式自动生成的 JSON 规则副本（启动时通过 `--cli --profile -` 喂给 ProxyBridge，可直接打开检查当前生效规则） |
| **CH02 运行日志** | `~/Library/Application Support/proxy-launcher/proxybridge/proxybridge.log` | ProxyBridge CLI 的启动状态与扩展加载日志 |

> **附注（两处不会被改动的位置）**：
> - 若 CH01 使用「本地文件」作为配置源（例如 Homebrew 默认路径 `/opt/homebrew/etc/mihomo/config.yaml`），Proxy Launcher **只读取、绝不修改**你的源文件。
> - ProxyBridge GUI 自身的历史配置保存在 macOS 偏好设置 `~/Library/Preferences/com.interceptsuite.ProxyBridge.plist`；CH02 动态托管模式**不会读写它**，二者彻底隔离。

---

## 10. 常见问题排错（小白救急箱）

### Q1：点击启动 ProxyBridge 时报错「检测到 ProxyBridge GUI 正在运行，已阻止启动 CLI」？
**解决**：看电脑屏幕最右上角的菜单栏，找到 ProxyBridge 图标 → 点 **Quit** 彻底退出它，再回到 `Proxy Launcher` 点启动即可。

### Q2：和 Clash Verge 同时开着会冲突吗？需要关 Clash Verge 吗？
**不需要关**。只需满足两个条件即可永久和平共存：
1. Clash Verge **不要开 TUN 模式**（只开普通「系统代理」即可，默认端口 `7897`）。
2. Proxy Launcher 里的 Mihomo 端口保持 `7890`（控制器 `19090`），不要改成 `7897`。

### Q3：点击「测速 / 刷新 IP」时，某一个站点（比如 `accounts.google.com`）总是 `FAIL` 或延迟很高？
**原因**：通常是当前 Mihomo 选中的**具体代理节点**对 Google 抽风或限流，不是你配置错了。  
**解决**：点 CH01 的 **`Web 面板`** →「代理」→ 把 `Proxies` 切换为 **`⚡Auto-Best`**，或手动换一个延迟更低的节点后再重新测速。

### Q4：打开 Gemini.app 一直转圈登不上？
按顺序排查这 3 件事：
1. 确认 CH01（Mihomo）和 CH02（ProxyBridge）都是**绿色运行中**。
2. 确认 CH02 是 **`CLI 模式`** 且勾选了「动态托管」与「本地脱壳桥」（不要切回旧的 GUI 模式）。
3. 彻底退出 `Gemini.app`（`⌘ + Q`），再从 Proxy Launcher 启动台重新启动一次。

### Q5：如何彻底还原 / 卸载？
这套环境对系统是**零侵入**的：
- 关闭 Proxy Launcher（如果勾选了退出时停止，Mihomo 与 ProxyBridge 会自动停止）。
- 如需卸载组件：在「应用程序」删除 `ProxyBridge.app` 与 `Proxy Launcher.app`，终端运行 `brew uninstall mihomo` 即可恢复如初，不会残留任何修改过的系统代理设置。

---

## 11. Windows 用户差异速览

如果你在 **Windows 10 / 11** 上搭建，整体流程与上面完全一致，仅以下 3 处不同：

1. **安装基础工具**：直接从官网下载安装 [Node.js LTS](https://nodejs.org/)（无需 Homebrew）。
2. **安装 Mihomo 内核**：从 [Mihomo GitHub Releases](https://github.com/MetaCubeX/mihomo/releases) 下载 `mihomo-windows-amd64-*.zip`，解压出 `mihomo.exe` 放到固定目录（如 `C:\Tools\mihomo\mihomo.exe`），在 Proxy Launcher 的 CH01 **`⚙ 配置`** 中手动选择该文件路径即可。
3. **安装 ProxyBridge**：从官方下载页下载 Windows x64 安装包安装（基于 WinDivert 驱动，首次启动需在 UAC 弹窗点「是」授权，没有 macOS 的网络扩展设置步骤；并且 Windows 端支持精准的 UDP:443 QUIC 阻断加速）。
