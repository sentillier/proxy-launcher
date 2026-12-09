const { spawn, spawnSync, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const appResolve = require('./app-resolve');

function parseProcessList(text, platform = process.platform) {
  if (platform === 'win32') {
    return String(text || '').split('\n').map(line => {
      const m = line.match(/^"([^"]+)","(\d+)"/);
      return m ? { name: m[1], comm: m[1], pid: Number(m[2]), ppid: 0 } : null;
    }).filter(Boolean);
  }
  return String(text || '').split('\n').map(line => {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
    if (!m) return null;
    const comm = m[3].trim();
    return { pid: Number(m[1]), ppid: Number(m[2]), comm, name: path.basename(comm) };
  }).filter(Boolean);
}

function parseProcessArgsOutput(text, platform = process.platform) {
  const map = new Map();
  if (!text) return map;
  if (platform === 'win32') {
    const trimmed = String(text).trim();
    if (!trimmed) return map;
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (item && Number.isInteger(Number(item.ProcessId)) && Number(item.ProcessId) > 0) {
            map.set(Number(item.ProcessId), String(item.CommandLine || '').trim());
          }
        }
        return map;
      } catch {
        /* fallback to line parsing */
      }
    }
    for (const line of trimmed.split(/\r?\n/)) {
      const idx = line.indexOf('|');
      if (idx <= 0) continue;
      const pid = Number(line.slice(0, idx).trim());
      if (Number.isInteger(pid) && pid > 0) {
        map.set(pid, line.slice(idx + 1).trim());
      }
    }
    return map;
  }

  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    if (Number.isInteger(pid) && pid > 0) {
      map.set(pid, m[2].trim());
    }
  }
  return map;
}

function getProcessArgs(pids, platform = process.platform) {
  const uniquePids = Array.from(new Set(
    (Array.isArray(pids) ? pids : []).map(Number).filter(p => Number.isInteger(p) && p > 0),
  ));
  if (!uniquePids.length) return Promise.resolve(new Map());

  if (platform === 'win32') {
    const idFilter = uniquePids.map(p => `ProcessId=${p}`).join(' OR ');
    const script = `Get-CimInstance Win32_Process -Filter "${idFilter}" | ForEach-Object { "$($_.ProcessId)|$($_.CommandLine)" }`;
    return new Promise(resolve => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
        windowsHide: true,
        timeout: 4000,
        maxBuffer: 2 * 1024 * 1024,
      }, (_err, stdout) => {
        resolve(parseProcessArgsOutput(String(stdout || ''), 'win32'));
      });
    });
  }

  return new Promise(resolve => {
    execFile('ps', ['-p', uniquePids.join(','), '-o', 'pid=,args='], {
      timeout: 4000,
      maxBuffer: 2 * 1024 * 1024,
    }, (_err, stdout) => {
      resolve(parseProcessArgsOutput(String(stdout || ''), platform));
    });
  });
}

function listProcesses() {
  const [cmd, args] = process.platform === 'win32'
    ? ['tasklist', ['/FO', 'CSV', '/NH']]
    : ['ps', ['-axo', 'pid=,ppid=,comm=']];
  return new Promise(resolve => {
    execFile(cmd, args, { windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024 }, (_err, stdout) => {
      resolve(parseProcessList(String(stdout || ''), process.platform));
    });
  });
}

function bundleRootOf(execPath) {
  if (!execPath || typeof execPath !== 'string') return null;
  const m = execPath.match(/^(.+\.app)\/Contents\/MacOS\/.+$/i);
  return m ? `${m[1]}/` : null;
}

function buildTargetPathSet(targetPath) {
  const paths = new Set();
  if (!targetPath) return paths;
  paths.add(targetPath);
  try {
    paths.add(fs.realpathSync(targetPath));
  } catch { /* target may not exist on disk */ }
  return paths;
}

function matchProcesses(list, appProfile, { platform = process.platform, selfPid = process.pid, selfExecPath = process.execPath } = {}) {
  if (!appProfile || !appProfile.path) return [];
  const selfBundleRoot = platform !== 'win32' ? bundleRootOf(selfExecPath) : null;
  const targetPaths = buildTargetPathSet(appProfile.path);
  const baseNames = new Set(Array.from(targetPaths).map(p => path.basename(p).toLowerCase()));

  return list.filter(p => {
    if (!p || p.pid === selfPid) return false;
    if (platform !== 'win32') {
      if (selfExecPath && p.comm === selfExecPath) return false;
      if (selfBundleRoot && p.comm && p.comm.startsWith(selfBundleRoot)) return false;
      if (p.comm && p.comm.startsWith('/')) {
        return targetPaths.has(p.comm);
      }
    }
    return baseNames.has((p.name || '').toLowerCase());
  });
}

function pickRunning(list, appProfile, opts) {
  if (!appProfile || appProfile.kind === 'cli') return [];
  return matchProcesses(list, appProfile, opts);
}

function pickCliSessions(list, appProfile, opts) {
  if (!appProfile || appProfile.kind !== 'cli') return [];
  return matchProcesses(list, appProfile, opts);
}

function processStartEpoch(pid) {
  if (process.platform !== 'win32' || !Number.isInteger(pid) || pid <= 0) return Promise.resolve(null);
  const script = `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { ([DateTimeOffset]$p.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds() }`;
  return new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 15000 }, (_err, stdout) => {
        const ms = Number(String(stdout || '').trim());
        resolve(ms > 0 ? ms : null);
      });
  });
}

function killInstances(pids) {
  const targets = (pids || []).map(Number).filter(p => Number.isInteger(p) && p > 0 && p !== process.pid);
  if (!targets.length) return;
  if (process.platform === 'win32') {
    for (const pid of targets) {
      spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { encoding: 'utf8' });
    }
  } else {
    for (const pid of targets) {
      try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
    }
  }
}

function urlFor(ep, scheme) {
  const auth = ep.user ? `${encodeURIComponent(ep.user)}:${encodeURIComponent(ep.pass || '')}@` : '';
  return `${scheme}://${auth}${ep.host}:${ep.port}`;
}

function redact(ep) {
  if (!ep) return 'DIRECT';
  return ep.user ? `${ep.scheme}://***:***@${ep.host}:${ep.port}` : `${ep.scheme}://${ep.host}:${ep.port}`;
}

const LOOPBACK_NO_PROXY = ['localhost', '127.0.0.1', '::1'].join(',');
const NO_PROXY_VALUE = Array.from(new Set(
  [LOOPBACK_NO_PROXY, process.env.PROXY_LAUNCHER_NO_PROXY || process.env.AGY_NO_PROXY || process.env.NO_PROXY || '']
    .join(',').split(',').map(s => s.trim()).filter(Boolean),
)).join(',');

function buildEnv(ep, extraEnv = {}, { nodeEnvProxy = false } = {}) {
  const base = {};
  if (ep) {
    const httpVal = ep.kind === 'socks5' ? urlFor(ep, 'socks5') : urlFor(ep, 'http');
    const socksVal = urlFor(ep, 'socks5');
    Object.assign(base, {
      HTTP_PROXY: httpVal,
      HTTPS_PROXY: httpVal,
      http_proxy: httpVal,
      https_proxy: httpVal,
      ALL_PROXY: socksVal,
      all_proxy: socksVal,
      NO_PROXY: NO_PROXY_VALUE,
      no_proxy: NO_PROXY_VALUE,
    });
    if (ep.kind !== 'socks5') {
      base.grpc_proxy = httpVal;
      base.no_grpc_proxy = NO_PROXY_VALUE;
    }
    if (nodeEnvProxy) {
      base.NODE_USE_ENV_PROXY = '1';
    }
  }
  if (extraEnv && typeof extraEnv === 'object') {
    for (const [k, v] of Object.entries(extraEnv)) {
      const key = String(k).trim();
      if (key) base[key] = v === undefined || v === null ? '' : String(v);
    }
  }
  return base;
}

function shouldInjectChromiumFlags(appProfile, platform = process.platform) {
  if (!appProfile || appProfile.kind !== 'desktop') return false;
  if (appProfile.injectChromiumFlags) return true;
  const routeMode = appResolve.resolveEffectiveRouteMode(appProfile, platform);
  if (routeMode === 'direct-mihomo' || routeMode === 'hybrid') {
    const bundlePath = appResolve.inferBundlePath(appProfile, platform);
    if (bundlePath && appResolve.isChromiumMacBundle(bundlePath)) {
      return true;
    }
  }
  return false;
}

function buildLaunchArgs(ep, appProfile) {
  const args = [];
  if (ep && shouldInjectChromiumFlags(appProfile)) {
    const scheme = ep.kind === 'socks5' ? 'socks5' : 'http';
    args.push(
      `--proxy-server=${scheme}://${ep.host}:${ep.port}`,
      '--proxy-bypass-list=localhost;127.0.0.1;[::1]',
    );
  }
  if (appProfile && Array.isArray(appProfile.extraArgs)) {
    for (const a of appProfile.extraArgs) {
      const s = String(a).trim();
      if (s) args.push(s);
    }
  }
  return args;
}

function buildProxyCommands(ep) {
  const isWin = process.platform === 'win32';
  const isMac = process.platform === 'darwin';
  const isLinux = process.platform === 'linux';

  const httpVal = ep ? (ep.kind === 'socks5' ? urlFor(ep, 'socks5') : urlFor(ep, 'http')) : '';
  const socksVal = ep ? urlFor(ep, 'socks5') : '';
  const hostPort = ep ? `${ep.host}:${ep.port}` : '';

  const shellExport = ep
    ? `export HTTP_PROXY="${httpVal}" && export HTTPS_PROXY="${httpVal}" && export ALL_PROXY="${socksVal}" && export NO_PROXY="${NO_PROXY_VALUE}" && export http_proxy="${httpVal}" && export https_proxy="${httpVal}" && export all_proxy="${socksVal}" && export no_proxy="${NO_PROXY_VALUE}"`
    : '';
  const shellUnset = 'unset HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY http_proxy https_proxy all_proxy no_proxy';

  const powershell = ep
    ? `$env:HTTP_PROXY="${httpVal}"; $env:HTTPS_PROXY="${httpVal}"; $env:ALL_PROXY="${socksVal}"; $env:NO_PROXY="${NO_PROXY_VALUE}"; $env:http_proxy="${httpVal}"; $env:https_proxy="${httpVal}"; $env:all_proxy="${socksVal}"; $env:no_proxy="${NO_PROXY_VALUE}"`
    : '';
  const powershellUnset = 'Remove-Item env:HTTP_PROXY, env:HTTPS_PROXY, env:ALL_PROXY, env:NO_PROXY, env:http_proxy, env:https_proxy, env:all_proxy, env:no_proxy -ErrorAction SilentlyContinue';

  const cmd = ep
    ? `set "HTTP_PROXY=${httpVal}" && set "HTTPS_PROXY=${httpVal}" && set "ALL_PROXY=${socksVal}" && set "NO_PROXY=${NO_PROXY_VALUE}"`
    : '';
  const cmdUnset = 'set "HTTP_PROXY=" && set "HTTPS_PROXY=" && set "ALL_PROXY=" && set "NO_PROXY="';

  const git = ep
    ? `git config --global http.proxy ${httpVal} && git config --global https.proxy ${httpVal}`
    : '';
  const gitUnset = 'git config --global --unset http.proxy && git config --global --unset https.proxy';

  let sysProxy = '';
  let sysProxyUnset = '';
  if (isWin) {
    sysProxy = ep
      ? `reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 1 /f && reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer /t REG_SZ /d "${hostPort}" /f`
      : '';
    sysProxyUnset = 'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable /t REG_DWORD /d 0 /f';
  } else if (isMac) {
    sysProxy = ep
      ? `networksetup -setwebproxy "Wi-Fi" ${ep.host} ${ep.port} && networksetup -setsecurewebproxy "Wi-Fi" ${ep.host} ${ep.port}`
      : '';
    sysProxyUnset = 'networksetup -setwebproxystate "Wi-Fi" off && networksetup -setsecurewebproxystate "Wi-Fi" off';
  } else if (isLinux) {
    sysProxy = ep
      ? `gsettings set org.gnome.system.proxy mode 'manual' && gsettings set org.gnome.system.proxy.http host '${ep.host}' && gsettings set org.gnome.system.proxy.http port ${ep.port}`
      : '';
    sysProxyUnset = "gsettings set org.gnome.system.proxy mode 'none'";
  }

  let launchTerminalCmd = '';
  if (isWin) {
    launchTerminalCmd = ep
      ? `powershell -NoExit -Command "$env:HTTP_PROXY='${httpVal}'; $env:HTTPS_PROXY='${httpVal}'; $env:ALL_PROXY='${socksVal}'; Write-Host '[PROXY] Proxy environment set -> ${httpVal}'"`
      : 'powershell -NoExit';
  } else {
    launchTerminalCmd = ep
      ? `bash -c "export HTTP_PROXY='${httpVal}' && export HTTPS_PROXY='${httpVal}' && export ALL_PROXY='${socksVal}' && echo '[PROXY] Proxy environment set' && exec bash"`
      : 'bash';
  }

  return {
    platform: process.platform,
    shell: shellExport,
    shellUnset,
    powershell,
    powershellUnset,
    cmd,
    cmdUnset,
    git,
    gitUnset,
    sysProxy,
    sysProxyUnset,
    launchTerminalCmd,
  };
}

const RAISE_PS = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public class AggyRaiseW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(uint pid);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
$want = [uint32]__PID__
$best = $null
$bestArea = 0
$cb = [AggyRaiseW+EnumProc]{
  param($h, $l)
  $p = [uint32]0
  [void][AggyRaiseW]::GetWindowThreadProcessId($h, [ref]$p)
  if ($p -ne $want) { return $true }
  if (-not [AggyRaiseW]::IsWindowVisible($h)) { return $true }
  if (([AggyRaiseW]::GetWindowLong($h, -20) -band 0x80) -ne 0) { return $true }
  $r = New-Object AggyRaiseW+RECT
  [void][AggyRaiseW]::GetWindowRect($h, [ref]$r)
  $area = [math]::Abs(($r.Right - $r.Left) * ($r.Bottom - $r.Top))
  if ($area -gt $script:bestArea) { $script:bestArea = $area; $script:best = $h }
  return $true
}
$deadline = (Get-Date).AddSeconds(75)
while ((Get-Date) -lt $deadline) {
  $script:best = $null; $script:bestArea = 0
  [void][AggyRaiseW]::EnumWindows($cb, [IntPtr]::Zero)
  if ($null -ne $script:best) { break }
  Start-Sleep -Milliseconds 500
}
if ($null -eq $script:best) { 'RAISE timeout: no visible window for pid ' + $want; exit }
$h = $script:best
[void][AggyRaiseW]::AllowSetForegroundWindow([uint32]0)
[void][AggyRaiseW]::SystemParametersInfo(0x2000, 0, [IntPtr]::Zero, 2)
[void][AggyRaiseW]::ShowWindow($h, 9)
$fp = [uint32]0
[void][AggyRaiseW]::GetWindowThreadProcessId([AggyRaiseW]::GetForegroundWindow(), [ref]$fp)
$mine = [AggyRaiseW]::GetCurrentThreadId()
$other = [AggyRaiseW]::GetWindowThreadProcessId([AggyRaiseW]::GetForegroundWindow(), [ref]$fp)
[void][AggyRaiseW]::AttachThreadInput($mine, $other, $true)
[void][AggyRaiseW]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
[void][AggyRaiseW]::BringWindowToTop($h)
$ok = [AggyRaiseW]::SetForegroundWindow($h)
[void][AggyRaiseW]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
if (-not $ok) {
  [void][AggyRaiseW]::ShowWindow($h, 6)
  Start-Sleep -Milliseconds 200
  [void][AggyRaiseW]::ShowWindow($h, 9)
  $ok = [AggyRaiseW]::SetForegroundWindow($h)
}
[void][AggyRaiseW]::AttachThreadInput($mine, $other, $false)
Start-Sleep -Milliseconds 300
$nowp = [uint32]0
[void][AggyRaiseW]::GetWindowThreadProcessId([AggyRaiseW]::GetForegroundWindow(), [ref]$nowp)
'RAISE hwnd=' + $h + ' area=' + $script:bestArea + ' setFG=' + $ok + ' foregroundIsTarget=' + ($nowp -eq $want)
`;

function raiseWindow(pid, appName, onResult) {
  const p = Number(pid);
  if (!Number.isInteger(p) || p <= 0) return;
  const done = typeof appName === 'function' ? appName : onResult;
  const targetName = typeof appName === 'string' && appName ? appName : 'Application';
  let cmd, args;
  if (process.platform === 'win32') {
    cmd = 'powershell.exe';
    args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', RAISE_PS.replace('__PID__', String(p))];
  } else if (process.platform === 'darwin') {
    const safeName = targetName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    cmd = 'osascript';
    args = ['-e', `tell application "${safeName}" to activate`];
  } else {
    cmd = 'wmctrl';
    args = ['-a', targetName];
  }
  try {
    const child = spawn(cmd, args, { detached: false, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let out = '';
    child.stdout.on('data', d => { out += d.toString(); });
    child.on('error', err => { if (done) done('raise helper unavailable: ' + err.message); });
    child.on('close', () => { if (done) done(out.trim() || 'raise helper returned nothing'); });
    child.unref();
  } catch (err) {
    if (done) done('raise failed: ' + err.message);
  }
}

async function launchDesktop(ep, appProfile, onRaise, onSpawn) {
  const env = {
    ...process.env,
    ...buildEnv(ep, appProfile.extraEnv, { nodeEnvProxy: appProfile.nodeEnvProxy !== false }),
  };
  const args = buildLaunchArgs(ep, appProfile);
  const child = spawn(appProfile.path, args, {
    env,
    cwd: path.dirname(appProfile.path),
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  if (onSpawn && child.pid) onSpawn(child.pid);
  let spawnError = null;
  let exitInfo = null;
  child.on('error', err => { spawnError = err; });
  child.on('exit', (code, signal) => { exitInfo = { code, signal }; });
  child.unref();

  await new Promise(r => setTimeout(r, 400));
  if (spawnError) return { pid: child.pid, spawnError };
  await new Promise(r => setTimeout(r, 900));
  if (exitInfo) return { pid: child.pid, spawnError: null, earlyExit: exitInfo };

  const appName = appProfile.bundlePath
    ? path.basename(appProfile.bundlePath, '.app')
    : appProfile.name;
  raiseWindow(child.pid, appName, msg => { if (onRaise) onRaise(msg); });
  return { pid: child.pid, spawnError: null };
}

const escapePosixSingle = s => `'${String(s).replace(/'/g, "'\\''")}'`;
const escapePowerShellSingle = s => `'${String(s).replace(/'/g, "''")}'`;
const escapeCmdValue = s => String(s).replace(/"/g, '""');
const escapeAppleScriptString = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

function openTerminal({ type = 'powershell', workDir, ep, runCommand, extraArgs = [], extraEnv = {}, nodeEnvProxy = false }) {
  const validDir = workDir && fs.existsSync(workDir)
    ? workDir
    : (process.env.USERPROFILE || process.env.HOME || process.cwd());
  const injectedEnv = buildEnv(ep, extraEnv, { nodeEnvProxy });
  const env = { ...process.env, ...injectedEnv };

  if (process.platform === 'win32') {
    if (type === 'cmd') {
      const envCmds = Object.entries(injectedEnv)
        .map(([k, v]) => `set "${k}=${escapeCmdValue(v)}"`)
        .join(' && ');
      const argsTail = extraArgs.length
        ? ' ' + extraArgs.map(a => `"${escapeCmdValue(a)}"`).join(' ')
        : '';
      const tail = runCommand ? ` && "${escapeCmdValue(runCommand)}"${argsTail}` : '';
      const banner = ep ? `echo [PROXY] Proxy environment set` : `echo [PROXY] Terminal ready`;
      const cmdScript = `cd /d "${escapeCmdValue(validDir)}"${envCmds ? ` && ${envCmds}` : ''} && ${banner}${tail}`;
      const child = spawn('cmd.exe', ['/c', 'start', '""', 'cmd.exe', '/K', cmdScript], {
        cwd: validDir,
        env,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      return { ok: true, dir: validDir };
    }

    const envPs = Object.entries(injectedEnv)
      .map(([k, v]) => `$env:${k}=${escapePowerShellSingle(v)}`)
      .join('; ');
    const argsTail = extraArgs.length
      ? ' ' + extraArgs.map(escapePowerShellSingle).join(' ')
      : '';
    const tail = runCommand ? `; & ${escapePowerShellSingle(runCommand)}${argsTail}` : '';
    const banner = ep
      ? `Write-Host '[PROXY] Proxy environment set' -ForegroundColor Cyan`
      : `Write-Host '[PROXY] Terminal ready' -ForegroundColor Yellow`;
    const psScript = `Set-Location ${escapePowerShellSingle(validDir)}; ${envPs ? `${envPs}; ` : ''}${banner}${tail}`;
    const child = spawn('cmd.exe', ['/c', 'start', '""', 'powershell.exe', '-NoExit', '-Command', psScript], {
      cwd: validDir,
      env,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    return { ok: true, dir: validDir };
  }

  const envExports = Object.entries(injectedEnv)
    .map(([k, v]) => `export ${k}=${escapePosixSingle(v)}`)
    .join(' && ');
  const argsTail = extraArgs.length
    ? ' ' + extraArgs.map(escapePosixSingle).join(' ')
    : '';
  const tail = runCommand ? ` && ${escapePosixSingle(runCommand)}${argsTail}` : '';
  const banner = ep ? `echo '[PROXY] Proxy environment set'` : `echo '[PROXY] Terminal ready'`;
  const shellCmd = `cd ${escapePosixSingle(validDir)}${envExports ? ` && ${envExports}` : ''} && ${banner}${tail}`;

  if (process.platform === 'darwin') {
    const script = `tell application "Terminal" to do script "${escapeAppleScriptString(shellCmd)}"`;
    spawn('osascript', ['-e', script], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true, dir: validDir };
  }

  const fullLinuxCmd = `${shellCmd}; exec bash`;
  const child = spawn('x-terminal-emulator', ['-e', `bash -c ${escapePosixSingle(fullLinuxCmd)}`], {
    cwd: validDir,
    env,
    detached: true,
    stdio: 'ignore',
  });
  child.on('error', () => {
    spawn('gnome-terminal', ['--', 'bash', '-c', fullLinuxCmd], {
      cwd: validDir,
      env,
      detached: true,
      stdio: 'ignore',
    }).unref();
  });
  child.unref();
  return { ok: true, dir: validDir };
}

function launchCli(ep, appProfile, { type, workDir } = {}) {
  const t = type || (process.platform === 'win32' ? 'powershell' : 'terminal');
  return openTerminal({
    type: t,
    workDir,
    ep,
    runCommand: appProfile.path,
    extraArgs: appProfile.extraArgs || [],
    extraEnv: appProfile.extraEnv || {},
    nodeEnvProxy: appProfile.nodeEnvProxy !== false,
  });
}

module.exports = {
  parseProcessList,
  parseProcessArgsOutput,
  getProcessArgs,
  listProcesses,
  bundleRootOf,
  pickRunning,
  pickCliSessions,
  processStartEpoch,
  killInstances,
  buildEnv,
  shouldInjectChromiumFlags,
  buildLaunchArgs,
  buildProxyCommands,
  openTerminal,
  launchCli,
  launchDesktop,
  urlFor,
  redact,
  raiseWindow,
  NO_PROXY_VALUE,
};
