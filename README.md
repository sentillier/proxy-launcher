# Proxy Launcher · 代理注入启动器

跨平台多应用进程级代理注入启动器（基于 [antigravity-launcher](https://github.com/Ikaros-521/antigravity-launcher) 架构重构）。不开启 TUN、不修改系统代理、不需要管理员权限，仅在启动目标桌面应用或终端 CLI 时将代理环境变量和可选的 Chromium 启动参数精准注入其进程树。

## 功能特性

- **多应用自定义配置**：自由添加、编辑、删除桌面应用（`.app` / `.exe` / 二进制）与终端 CLI（`codex`、`agy` 等），支持按需使用快捷模板。
- **精细化注入控制**：可按应用配置是否注入 `--proxy-server` / `--proxy-bypass-list`，以及自定义额外启动参数（如 `--remote-debugging-port=0`）与环境变量。
- **全局代理探测与诊断**：自动读取系统代理与常见本地端口，经真实 HTTP CONNECT / SOCKS5 握手验证，支持 Google / GitHub / Cloudflare / OpenAI 延迟测速与双出口 IP 对比。
- **多应用独立进程追踪**：按各自可执行路径追踪运行中实例与外部残留实例，支持一键终止残留旧实例。
- **配置导入 / 导出**：支持将应用配置列表导出为 JSON 或从 JSON 导入合并。

## 运行源码

```bash
npm install
npm start
```

运行测试：

```bash
npm test
```

## 打包

```bash
npm run dist:mac
npm run dist:win
npm run dist:linux
```

### macOS 放行（Gatekeeper）

未签名/未公证构建首次打开若被拦截，可右键应用图标选择「打开」，或在终端执行：

```bash
xattr -d com.apple.quarantine "/Applications/Proxy Launcher.app"
```
