const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const { spawn, spawnSync, execFile } = require('child_process');
const appResolve = require('./app-resolve');
const launch = require('./launch');
const proxy = require('./proxy');

const DEFAULT_TEST_URL = 'https://www.google.com/generate_204';
const EXTENSION_BUNDLE_ID = 'com.interceptsuite.ProxyBridge.extension';

function isRegularFile(filePath) {
  try {
    return Boolean(filePath) && fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDir(dirPath) {
  try {
    return Boolean(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

function findInPath(binNames, platform = process.platform) {
  const cmd = platform === 'win32' ? 'where' : 'which';
  for (const name of binNames) {
    const r = spawnSync(cmd, [name], { encoding: 'utf8', timeout: 3000, windowsHide: true });
    if (r.status !== 0 || !r.stdout) continue;
    const lines = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    for (const p of lines) {
      if (isRegularFile(p)) return p;
    }
  }
  return null;
}

function defaultGuiCandidates(platform = process.platform) {
  const home = os.homedir();
  if (platform === 'darwin') {
    return [
      '/Applications/ProxyBridge.app',
      path.join(home, 'Applications', 'ProxyBridge.app'),
    ];
  }
  if (platform === 'win32') {
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [
      path.join(progFiles, 'ProxyBridge', 'ProxyBridge.exe'),
      path.join(localAppData, 'ProxyBridge', 'ProxyBridge.exe'),
    ];
  }
  return [
    '/usr/local/bin/ProxyBridgeGUI',
    '/usr/bin/ProxyBridgeGUI',
    path.join(home, '.local', 'bin', 'ProxyBridgeGUI'),
  ];
}

function defaultCliCandidates(platform = process.platform) {
  const home = os.homedir();
  if (platform === 'darwin') {
    return [
      '/usr/local/bin/proxybridge',
      '/opt/homebrew/bin/proxybridge',
      '/Applications/ProxyBridge.app/Contents/MacOS/ProxyBridge',
      path.join(home, 'Applications', 'ProxyBridge.app', 'Contents', 'MacOS', 'ProxyBridge'),
    ];
  }
  if (platform === 'win32') {
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    return [
      path.join(progFiles, 'ProxyBridge', 'ProxyBridge_CLI.exe'),
      path.join(progFiles, 'ProxyBridge', 'ProxyBridge.exe'),
      path.join(localAppData, 'ProxyBridge', 'ProxyBridge_CLI.exe'),
      path.join(localAppData, 'ProxyBridge', 'ProxyBridge.exe'),
    ];
  }
  return [
    '/usr/local/bin/ProxyBridge',
    '/usr/bin/ProxyBridge',
    '/usr/local/bin/proxybridge',
    path.join(home, '.local', 'bin', 'ProxyBridge'),
  ];
}

function resolveGuiCandidate(targetPath, platform = process.platform) {
  if (!targetPath) return { found: false, path: '', bundlePath: null };
  if (platform === 'darwin' && (targetPath.toLowerCase().endsWith('.app') || isDir(targetPath))) {
    const resolved = appResolve.resolveSelectedPath(targetPath, 'darwin');
    if (resolved.ok) {
      return { found: true, path: resolved.path, bundlePath: resolved.bundlePath };
    }
    return { found: false, path: targetPath, bundlePath: null };
  }
  if (isRegularFile(targetPath)) {
    const m = platform === 'darwin' ? targetPath.match(/^(.+\.app)\/Contents\/MacOS\/.+$/i) : null;
    return { found: true, path: targetPath, bundlePath: m ? m[1] : null };
  }
  return { found: false, path: targetPath, bundlePath: null };
}

function isMacAppExecutable(filePath, platform = process.platform) {
  return platform === 'darwin' && /\/Contents\/MacOS\/ProxyBridge$/i.test(String(filePath || ''));
}

function detectGuiBinary(configuredPath, platform = process.platform) {
  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    const r = resolveGuiCandidate(trimmed, platform);
    return { ...r, source: r.found ? 'configured' : 'missing' };
  }
  for (const cand of defaultGuiCandidates(platform)) {
    const r = resolveGuiCandidate(cand, platform);
    if (r.found) return { ...r, source: 'detected' };
  }
  const pathNames = platform === 'win32'
    ? ['ProxyBridge.exe']
    : (platform === 'linux' ? ['ProxyBridgeGUI', 'proxybridge-gui'] : []);
  const fromPath = pathNames.length ? findInPath(pathNames, platform) : null;
  if (fromPath) {
    return { found: true, path: fromPath, bundlePath: null, source: 'path' };
  }
  return { found: false, path: '', bundlePath: null, source: 'missing' };
}

function detectCliBinary(configuredPath, platform = process.platform) {
  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    if (platform === 'darwin' && trimmed.toLowerCase().endsWith('.app') && isDir(trimmed)) {
      const r = appResolve.resolveSelectedPath(trimmed, 'darwin');
      if (r.ok) {
        return {
          found: true,
          path: r.path,
          needsCliFlag: true,
          source: 'configured',
        };
      }
    }
    if (isRegularFile(trimmed)) {
      return {
        found: true,
        path: trimmed,
        needsCliFlag: isMacAppExecutable(trimmed, platform),
        source: 'configured',
      };
    }
    return { found: false, path: trimmed, needsCliFlag: false, source: 'missing' };
  }

  for (const cand of defaultCliCandidates(platform)) {
    if (isRegularFile(cand)) {
      return {
        found: true,
        path: cand,
        needsCliFlag: isMacAppExecutable(cand, platform),
        source: 'detected',
      };
    }
  }

  const pathNames = platform === 'win32'
    ? ['ProxyBridge_CLI.exe', 'proxybridge.exe', 'ProxyBridge.exe']
    : ['proxybridge', 'ProxyBridge'];
  const fromPath = findInPath(pathNames, platform);
  if (fromPath) {
    return {
      found: true,
      path: fromPath,
      needsCliFlag: isMacAppExecutable(fromPath, platform),
      source: 'path',
    };
  }
  return { found: false, path: '', needsCliFlag: false, source: 'missing' };
}

function isSystemExtensionProcess(proc) {
  if (!proc) return false;
  const comm = String(proc.comm || '').toLowerCase();
  const name = String(proc.name || '').toLowerCase();
  return comm.includes('.systemextension')
    || comm.includes('proxybridge.extension')
    || name.endsWith('.extension');
}

function pickProxyBridgeProcesses(processList, { guiPath = '', cliPath = '', platform = process.platform, selfPid = process.pid } = {}) {
  if (!Array.isArray(processList)) return [];
  const targets = new Set();
  for (const p of [guiPath, cliPath]) {
    if (!p) continue;
    targets.add(p);
    try { targets.add(fs.realpathSync(p)); } catch { /* ignore */ }
  }
  const knownNames = new Set(
    platform === 'win32'
      ? ['proxybridge.exe', 'proxybridge_cli.exe', 'proxybridgegui.exe']
      : ['proxybridge', 'proxybridgegui'],
  );

  return processList.filter(p => {
    if (!p || p.pid === selfPid) return false;
    if (isSystemExtensionProcess(p)) return false;
    const comm = String(p.comm || '');
    const nameLower = String(p.name || '').toLowerCase();
    if (platform !== 'win32' && comm.startsWith('/')) {
      if (targets.has(comm)) return true;
      return knownNames.has(nameLower) && comm.toLowerCase().includes('proxybridge');
    }
    return knownNames.has(nameLower);
  });
}

function classifyInstanceMode(proc, cmdArgs = '', { guiPath = '', cliPath = '', platform = process.platform } = {}) {
  const argsStr = String(cmdArgs || '');
  if (/(?:^|\s)(--cli|--profile)(?:\s|=|$)/i.test(argsStr)) {
    return 'cli';
  }
  const nameLower = String(proc?.name || '').toLowerCase();
  const comm = String(proc?.comm || '');
  if (platform === 'win32') {
    if (nameLower.includes('cli')) return 'cli';
  } else if (platform === 'linux') {
    if (nameLower === 'proxybridge') return 'cli';
    if (nameLower === 'proxybridgegui') return 'gui';
  }
  if (cliPath && guiPath && cliPath !== guiPath && comm === cliPath) {
    return 'cli';
  }
  return 'gui';
}

function parseVersionText(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const m = raw.match(/(\d+\.\d+\.\d+(?:[-+.\w]*)?)/);
  return m ? m[1] : raw.split(/\r?\n/)[0].trim();
}

function parseProfilesOutput(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const profiles = [];
  for (const line of lines) {
    if (line.startsWith('(') || line.startsWith('No saved profiles')) continue;
    const active = line.startsWith('*');
    const name = line.replace(/^\*\s*/, '').trim();
    if (name) profiles.push({ name, active });
  }
  return profiles;
}

function runCliSubcommand(cliBin, subArgs, timeoutMs = 3000) {
  if (!cliBin || !cliBin.found) return Promise.resolve({ ok: false, reason: 'cli binary missing' });
  const args = cliBin.needsCliFlag ? ['--cli', ...subArgs] : [...subArgs];
  return new Promise(resolve => {
    execFile(cliBin.path, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      const out = String(stdout || '').trim();
      const errOut = String(stderr || '').trim();
      if (err) {
        resolve({ ok: false, stdout: out, stderr: errOut, reason: errOut || err.message });
      } else {
        resolve({ ok: true, stdout: out, stderr: errOut });
      }
    });
  });
}

async function queryVersion(cliBin) {
  const r = await runCliSubcommand(cliBin, ['--version'], 3000);
  if (!r.ok) return { ok: false, version: null, reason: r.reason };
  return { ok: true, version: parseVersionText(r.stdout || r.stderr) };
}

async function queryProfiles(cliBin) {
  const r = await runCliSubcommand(cliBin, ['--list-profiles'], 3000);
  if (!r.ok) return { ok: false, profiles: [], reason: r.reason };
  return { ok: true, profiles: parseProfilesOutput(r.stdout), raw: r.stdout };
}

function checkSystemExtension(platform = process.platform, guiInfo = null) {
  if (platform === 'darwin') {
    return new Promise(resolve => {
      execFile('systemextensionsctl', ['list'], { timeout: 4000 }, (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, state: 'unknown', detail: stderr || err.message });
          return;
        }
        const lines = String(stdout || '').split(/\r?\n/);
        const hit = lines.find(l => l.includes(EXTENSION_BUNDLE_ID));
        if (!hit) {
          resolve({
            ok: false,
            state: 'missing',
            detail: `${EXTENSION_BUNDLE_ID} not registered (enable in System Settings → General → Login Items & Extensions → Network Extensions)`,
          });
          return;
        }
        const active = /\[activated\s+enabled\]/i.test(hit);
        resolve({
          ok: active,
          state: active ? 'active' : 'inactive',
          detail: active
            ? hit.trim()
            : `${hit.trim()} (enable in System Settings → General → Login Items & Extensions → Network Extensions)`,
        });
      });
    });
  }

  if (platform === 'linux') {
    const hasSock = fs.existsSync('/run/proxybridge/ctl.sock');
    if (hasSock) {
      return Promise.resolve({ ok: true, state: 'active', detail: '/run/proxybridge/ctl.sock' });
    }
    return new Promise(resolve => {
      execFile('systemctl', ['is-active', 'proxybridge'], { timeout: 3000 }, (_err, stdout) => {
        const s = String(stdout || '').trim();
        resolve({
          ok: s === 'active',
          state: s === 'active' ? 'active' : 'inactive',
          detail: `proxybridge.service: ${s || 'unknown'}`,
        });
      });
    });
  }

  const baseDir = guiInfo && guiInfo.path ? path.dirname(guiInfo.path) : '';
  const hasDriver = Boolean(baseDir && (isRegularFile(path.join(baseDir, 'WinDivert.dll')) || isRegularFile(path.join(baseDir, 'WinDivert64.sys'))));
  return Promise.resolve({
    ok: hasDriver,
    state: hasDriver ? 'active' : 'unknown',
    detail: hasDriver ? `WinDivert present in ${baseDir}` : 'WinDivert check unavailable',
  });
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function xmlUnescape(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractProfileArg(cliArgsStr) {
  const tokens = appResolve.parseArgsString(cliArgsStr || '');
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] === '--profile' && i + 1 < tokens.length) {
      const val = tokens[i + 1];
      return val && val !== '-' ? val : null;
    }
    if (tokens[i].startsWith('--profile=')) {
      const val = tokens[i].slice('--profile='.length);
      return val && val !== '-' ? val : null;
    }
  }
  return null;
}

function parseMacDefaultsPlist(xml, requestedProfile = null) {
  const src = String(xml || '');
  if (!src.includes('<plist')) {
    return { ok: false, reason: 'Invalid plist XML' };
  }

  const pickString = key => {
    const m = src.match(new RegExp(`<key>${escapeRegExp(key)}</key>\\s*<string>([^<]*)</string>`));
    return m ? xmlUnescape(m[1].trim()) : null;
  };
  const pickData = key => {
    const m = src.match(new RegExp(`<key>${escapeRegExp(key)}</key>\\s*<data>([\\s\\S]*?)</data>`));
    if (!m) return null;
    try {
      return Buffer.from(m[1].replace(/\s+/g, ''), 'base64').toString('utf8');
    } catch {
      return null;
    }
  };
  const pickArrayBlock = key => {
    const m = src.match(new RegExp(`<key>${escapeRegExp(key)}</key>\\s*<array>([\\s\\S]*?)</array>`));
    return m ? m[1] : null;
  };

  const activeProfile = pickString('activeProfile');
  const targetProfile = requestedProfile || activeProfile || 'Default';
  const useWorkingKeys = !requestedProfile || !activeProfile || requestedProfile === activeProfile;
  const prefix = useWorkingKeys ? '' : `profile.${targetProfile}.`;

  let proxies = [];
  const rawConfigs = pickData(`${prefix}proxyConfigs`);
  if (rawConfigs) {
    try {
      const parsed = JSON.parse(rawConfigs);
      if (Array.isArray(parsed)) proxies = parsed;
    } catch {
      /* ignore malformed JSON */
    }
  }

  const defaultProxyId = pickString(`${prefix}defaultProxyId`);
  const defaultProxy = (defaultProxyId && proxies.find(p => p && p.id === defaultProxyId))
    || proxies[0]
    || null;

  const rulesBlock = pickArrayBlock(`${prefix}proxyRules`);
  const totalRules = rulesBlock ? (rulesBlock.match(/<dict>/g) || []).length : 0;
  const enabledRules = rulesBlock ? (rulesBlock.match(/<key>enabled<\/key>\s*<true\/>/g) || []).length : 0;

  return {
    ok: true,
    profileName: targetProfile,
    activeProfile,
    defaultProxy,
    proxies,
    totalRules,
    enabledRules,
  };
}

function readActiveProfile(platform = process.platform, requestedProfile = null) {
  if (platform !== 'darwin') {
    return Promise.resolve({ ok: false, reason: 'Profile inspection supported on macOS only' });
  }
  return new Promise(resolve => {
    execFile('defaults', ['export', 'com.interceptsuite.ProxyBridge', '-'], {
      encoding: 'utf8',
      timeout: 3000,
      maxBuffer: 4 * 1024 * 1024,
    }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, reason: (stderr || err.message || 'defaults export failed').trim() });
        return;
      }
      resolve(parseMacDefaultsPlist(stdout, requestedProfile));
    });
  });
}

async function probeViaProxyBridgeServer(pbProxy, urlStr = DEFAULT_TEST_URL, timeoutMs = 6000) {
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    return { ok: false, status: null, rtt: 0, via: '', reason: `Invalid URL: ${urlStr}` };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, status: null, rtt: 0, via: '', reason: `Unsupported protocol: ${parsed.protocol}` };
  }
  if (!pbProxy || !pbProxy.host || !pbProxy.port) {
    return { ok: false, status: null, rtt: 0, via: '', reason: 'No proxy server configured in ProxyBridge' };
  }

  const kind = String(pbProxy.type || '').toLowerCase() === 'socks5' ? 'socks5' : 'http';
  const ep = {
    host: pbProxy.host,
    port: Number(pbProxy.port),
    kind,
    scheme: kind,
    user: pbProxy.username || undefined,
    pass: pbProxy.password || undefined,
  };
  const via = `${kind}://${ep.host}:${ep.port}`;
  const target = {
    host: parsed.hostname,
    port: Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80),
    path: `${parsed.pathname || '/'}${parsed.search || ''}`,
  };

  if (parsed.protocol === 'https:') {
    const started = Date.now();
    try {
      const probeRes = await proxy.httpsOverProxy(ep, target, timeoutMs);
      return {
        ok: true,
        status: probeRes.status,
        rtt: probeRes.ms,
        via,
        proxyName: pbProxy.name || '',
        exitIp: null,
        reason: '',
      };
    } catch (err) {
      return {
        ok: false,
        status: null,
        rtt: Date.now() - started,
        via,
        proxyName: pbProxy.name || '',
        exitIp: null,
        reason: err.message || 'proxy probe failed',
      };
    }
  }

  // Plain HTTP target via HTTP proxy or SOCKS5 fallback
  const started = Date.now();
  if (kind === 'http') {
    return new Promise(resolve => {
      const headers = { Host: parsed.host, 'User-Agent': 'ProxyLauncher-PBTest/1.2' };
      if (ep.user) {
        headers['Proxy-Authorization'] = `Basic ${Buffer.from(`${ep.user}:${ep.pass || ''}`).toString('base64')}`;
      }
      const req = http.get({
        host: ep.host,
        port: ep.port,
        path: urlStr,
        headers,
        timeout: timeoutMs,
      }, res => {
        res.resume();
        const status = res.statusCode || 0;
        const rtt = Date.now() - started;
        resolve({
          ok: status >= 200 && status < 400,
          status,
          rtt,
          via,
          proxyName: pbProxy.name || '',
          exitIp: null,
          reason: status >= 200 && status < 400 ? '' : `HTTP ${status}`,
        });
      });
      req.on('timeout', () => req.destroy(new Error('Request timeout')));
      req.on('error', err => resolve({
        ok: false,
        status: null,
        rtt: Date.now() - started,
        via,
        proxyName: pbProxy.name || '',
        exitIp: null,
        reason: err.code || err.message || 'proxy error',
      }));
    });
  }

  const conn = await proxy.socks5Connect(ep, { host: target.host, port: target.port }, timeoutMs);
  return {
    ok: conn.ok,
    status: conn.ok ? 200 : null,
    rtt: conn.rtt || (Date.now() - started),
    via,
    proxyName: pbProxy.name || '',
    exitIp: null,
    reason: conn.ok ? '' : (conn.reason || 'socks5 connect failed'),
  };
}

function probeDirectUrl(urlStr = DEFAULT_TEST_URL, timeoutMs = 6000) {
  const started = Date.now();
  return new Promise(resolve => {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      resolve({ ok: false, reason: `Invalid URL: ${urlStr}`, rtt: 0 });
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      resolve({ ok: false, reason: `Unsupported protocol: ${parsed.protocol}`, rtt: 0 });
      return;
    }
    const client = parsed.protocol === 'https:' ? https : http;
    // Node's built-in http/https ignores HTTP_PROXY / HTTPS_PROXY env vars directly.
    const req = client.get(parsed, {
      timeout: timeoutMs,
      headers: { 'User-Agent': 'ProxyLauncher-PBTest/1.2' },
    }, res => {
      res.resume();
      const status = res.statusCode || 0;
      const rtt = Date.now() - started;
      resolve({
        ok: status >= 200 && status < 400,
        status,
        rtt,
        reason: status >= 200 && status < 400 ? '' : `HTTP ${status}`,
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.on('error', err => {
      resolve({
        ok: false,
        status: null,
        rtt: Date.now() - started,
        reason: err.code || err.message || 'request error',
      });
    });
  });
}

function buildCliSpawnArgs(cliBin, cliArgsStr, { useStdinProfile = false } = {}) {
  if (useStdinProfile) {
    const args = ['--profile', '-'];
    if (cliBin.needsCliFlag) args.unshift('--cli');
    return { ok: true, args };
  }
  const parsed = appResolve.parseArgsString(cliArgsStr || '');
  if (!parsed.length) return { ok: false, errKey: 'err.pbCliArgsEmpty', args: [] };
  const args = [...parsed];
  if (cliBin.needsCliFlag && !args.includes('--cli')) {
    args.unshift('--cli');
  }
  return { ok: true, args };
}

function buildRuntimePbProfile({
  apps = [],
  proxyHost = '127.0.0.1',
  proxyPort = 17890,
  trapPorts = [],
  dnsEnabled = false,
  platform = process.platform,
} = {}) {
  const safePort = Number(proxyPort) || 17890;
  const cleanTraps = Array.from(new Set(
    (Array.isArray(trapPorts) ? trapPorts : [])
      .map(Number)
      .filter(p => Number.isInteger(p) && p > 0 && p <= 65535 && p !== safePort),
  ));

  const proxyId = 'pl-managed-http';
  const proxyConfigs = [
    {
      id: proxyId,
      name: 'ProxyLauncher Managed HTTP',
      type: 'http',
      host: proxyHost,
      port: safePort,
      sendDomain: true,
    },
  ];

  const proxyRules = [];
  const routedApps = [];
  let ruleSeq = 1;

  for (const app of Array.isArray(apps) ? apps : []) {
    if (!app) continue;
    const effectiveRoute = appResolve.resolveEffectiveRouteMode(app, platform);
    if (effectiveRoute !== 'proxybridge' && effectiveRoute !== 'hybrid') continue;

    const procList = appResolve.extractAppProcessNames(app, platform);
    const processNames = procList.join(';');
    if (!processNames) continue;

    const blockQuic = app.blockQuic !== false;
    // On macOS, ProxyBridge's NEAppProxyUDPFlow evaluates UDP rules with
    // checkIpPort=false ("udp matches on process alone"), so a UDP port-443
    // BLOCK rule blocks ALL UDP for that process — including UDP:53 DNS
    // (breaking embedded libcurl/c-ares clients such as Gemini OAuth).
    // Only emit the port-443 UDP QUIC block rule on platforms that filter UDP by port.
    const emitUdpQuicBlock = blockQuic && platform !== 'darwin';
    routedApps.push({
      id: app.id,
      name: app.name,
      routeMode: effectiveRoute,
      blockQuic,
      blockQuicApplied: emitUdpQuicBlock,
      processNames: procList,
    });

    if (emitUdpQuicBlock) {
      proxyRules.push({
        localId: `pl-rule-${ruleSeq++}`,
        name: `${app.name} - Block QUIC`,
        processNames,
        targetHosts: '*',
        targetPorts: '443',
        protocol: 'UDP',
        action: 'BLOCK',
        enabled: true,
        includeLocalhost: false,
      });
    }

    if (cleanTraps.length > 0) {
      proxyRules.push({
        localId: `pl-rule-${ruleSeq++}`,
        name: `${app.name} - Reclaim SysProxy`,
        processNames,
        targetHosts: '127.0.0.1;::1',
        targetPorts: cleanTraps.join(','),
        protocol: 'TCP',
        action: 'DEFAULT',
        enabled: true,
        includeLocalhost: true,
      });
    }

    proxyRules.push({
      localId: `pl-rule-${ruleSeq++}`,
      name: `${app.name} - Proxy`,
      processNames,
      targetHosts: '*',
      targetPorts: '*',
      // Managed upstream is HTTP (TCP-only); keeping TCP avoids ProxyBridge
      // udp-http warnings and lets UDP:53 DNS pass through untouched on macOS.
      protocol: 'TCP',
      action: 'DEFAULT',
      enabled: true,
      includeLocalhost: false,
    });
  }

  return {
    profile: {
      name: 'ProxyLauncher-Managed',
      defaultProxyId: proxyId,
      dnsEnabled: Boolean(dnsEnabled),
      trafficLoggingEnabled: false,
      closeToMenuBar: false,
      runAtStartup: false,
      proxyConfigs,
      proxyRules,
    },
    routedApps,
    ruleCount: proxyRules.length,
    trapPorts: cleanTraps,
  };
}

function createManager(dataDir, deps = {}) {
  const platform = deps.platform || process.platform;
  const spawnFn = deps.spawn || spawn;
  const listProcessesFn = deps.listProcesses || launch.listProcesses;
  const getProcessArgsFn = deps.getProcessArgs || launch.getProcessArgs;
  const checkExtFn = deps.checkSystemExtension || checkSystemExtension;
  const queryVerFn = deps.queryVersion || queryVersion;
  const queryProfilesFn = deps.queryProfiles || queryProfiles;
  const probeUrlFn = deps.probeDirectUrl || probeDirectUrl;
  const readActiveProfileFn = deps.readActiveProfile || readActiveProfile;
  const probeViaProxyFn = deps.probeViaProxy || probeViaProxyBridgeServer;
  const processStartEpochFn = deps.processStartEpoch || launch.processStartEpoch;
  const logPath = path.join(dataDir, 'proxybridge.log');
  const runtimeProfilePath = path.join(dataDir, 'runtime.pbprofile');

  let cachedExt = null;
  let cachedExtAt = 0;
  let cachedVer = null;
  let cachedVerAt = 0;
  const CACHE_TTL_MS = 30000;

  function readSavedRuntimeProfile() {
    try {
      const parsed = JSON.parse(fs.readFileSync(runtimeProfilePath, 'utf8'));
      if (parsed && Array.isArray(parsed.proxyConfigs) && Array.isArray(parsed.proxyRules)) {
        return parsed;
      }
    } catch { /* missing or invalid */ }
    return null;
  }

  function writeRuntimeProfile(profile) {
    if (!profile) return null;
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(runtimeProfilePath, JSON.stringify(profile, null, 2), 'utf8');
    return runtimeProfilePath;
  }

  function readLogTail(maxLines = 8) {
    try {
      const text = fs.readFileSync(logPath, 'utf8');
      return text.trim().split(/\r?\n/).filter(Boolean).slice(-maxLines).join('\n');
    } catch {
      return '';
    }
  }

  async function inspectLive(pbCfg = {}, runtimeRecord = null, processList = null) {
    const gui = detectGuiBinary(pbCfg.guiPath, platform);
    const cli = detectCliBinary(pbCfg.cliPath, platform);
    const list = Array.isArray(processList) ? processList : await listProcessesFn();
    const matches = pickProxyBridgeProcesses(list, {
      guiPath: gui.path,
      cliPath: cli.path,
      platform,
    });

    if (!matches.length) {
      return { gui, cli, running: false, pid: null, mode: null, source: null, matches: [] };
    }

    const pids = matches.map(m => m.pid);
    const argsMap = await getProcessArgsFn(pids, platform);

    const classified = matches.map(m => ({
      ...m,
      mode: classifyInstanceMode(m, argsMap.get(m.pid) || '', {
        guiPath: gui.path,
        cliPath: cli.path,
        platform,
      }),
    }));

    const recPid = runtimeRecord && Number.isInteger(runtimeRecord.pid) ? runtimeRecord.pid : null;
    let managedHit = null;
    if (recPid) {
      const candidate = classified.find(c => c.pid === recPid);
      if (candidate) {
        let sameBoot = true;
        if (platform === 'win32' && runtimeRecord.at) {
          const startedAt = await processStartEpochFn(recPid);
          sameBoot = startedAt !== null && Math.abs(startedAt - runtimeRecord.at) < 15000;
        } else if (runtimeRecord.bootAt) {
          sameBoot = Math.abs((Date.now() - os.uptime() * 1000) - runtimeRecord.bootAt) < 3600 * 1000;
        }
        if (sameBoot) managedHit = candidate;
      }
    }
    const chosen = managedHit || classified.find(c => c.mode === 'cli') || classified[0];

    return {
      gui,
      cli,
      running: true,
      pid: chosen.pid,
      mode: chosen.mode,
      source: managedHit ? 'managed' : 'external',
      matches: classified,
    };
  }

  async function getStatus(pbCfg = {}, runtimeRecord = null, processList = null, { includeExt = false, includeVersion = false } = {}) {
    const live = await inspectLive(pbCfg, runtimeRecord, processList);
    const now = Date.now();

    if (includeExt || !cachedExt || now - cachedExtAt > CACHE_TTL_MS) {
      cachedExt = await checkExtFn(platform, live.gui);
      cachedExtAt = Date.now();
    }
    if ((includeVersion || !cachedVer || now - cachedVerAt > CACHE_TTL_MS) && live.cli.found) {
      const v = await queryVerFn(live.cli);
      if (v.ok) {
        cachedVer = v.version;
        cachedVerAt = Date.now();
      }
    }

    const configMode = pbCfg.mode === 'cli' ? 'cli' : 'gui';
    const managedProfileActive = Boolean(platform === 'darwin' && configMode === 'cli' && pbCfg.managedProfile !== false);
    const savedRuntime = readSavedRuntimeProfile();
    const runtimeProfileSummary = savedRuntime
      ? {
        ruleCount: savedRuntime.proxyRules.length,
        dnsEnabled: Boolean(savedRuntime.dnsEnabled),
        proxyPort: savedRuntime.proxyConfigs[0]?.port || null,
        proxyType: savedRuntime.proxyConfigs[0]?.type || null,
      }
      : null;

    return {
      running: live.running,
      pid: live.pid,
      mode: live.mode,
      source: live.source,
      configMode,
      configMismatch: Boolean(live.running && live.mode && live.mode !== configMode),
      cliArgs: pbCfg.cliArgs || '',
      managedProfile: managedProfileActive,
      runtimeProfilePath,
      runtimeProfileSummary,
      guiDetected: live.gui.found,
      guiPath: live.gui.path,
      guiBundlePath: live.gui.bundlePath,
      cliDetected: live.cli.found,
      cliPath: live.cli.path,
      version: cachedVer,
      extension: cachedExt,
      logPath,
    };
  }

  async function start(pbCfg = {}, runtimeRecord = null, { runtimeProfile = null } = {}) {
    const wantMode = pbCfg.mode === 'cli' ? 'cli' : 'gui';
    const live = await inspectLive(pbCfg, runtimeRecord);

    if (live.running) {
      if (live.mode === wantMode) {
        return {
          ok: true,
          alreadyRunning: true,
          pid: live.pid,
          mode: live.mode,
          source: live.source,
        };
      }
      return {
        ok: false,
        errKey: live.mode === 'cli' ? 'err.pbMutexCliRunning' : 'err.pbMutexGuiRunning',
        runningPid: live.pid,
        runningMode: live.mode,
      };
    }

    if (wantMode === 'gui') {
      if (!live.gui.found) {
        return { ok: false, errKey: 'err.pbGuiMissing' };
      }
      try {
        if (platform === 'darwin' && live.gui.bundlePath) {
          const child = spawnFn('open', ['-a', live.gui.bundlePath], { detached: true, stdio: 'ignore' });
          child.unref();
        } else {
          const child = spawnFn(live.gui.path, [], {
            cwd: path.dirname(live.gui.path),
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          });
          child.unref();
        }
      } catch (err) {
        return { ok: false, errKey: 'err.pbSpawnFail', reason: err.message };
      }

      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 300));
        const after = await inspectLive(pbCfg, null);
        if (after.running && after.mode === 'gui') {
          if (platform !== 'darwin') {
            launch.raiseWindow(after.pid, 'ProxyBridge');
          }
          return {
            ok: true,
            alreadyRunning: false,
            pid: after.pid,
            mode: 'gui',
            at: Date.now(),
            bootAt: Date.now() - os.uptime() * 1000,
          };
        }
      }
      return { ok: false, errKey: 'err.pbSpawnFail', reason: 'GUI process did not appear in time' };
    }

    if (!live.cli.found) {
      return { ok: false, errKey: 'err.pbCliMissing' };
    }

    const useStdinProfile = Boolean(platform === 'darwin' && pbCfg.managedProfile !== false && runtimeProfile);
    const built = buildCliSpawnArgs(live.cli, pbCfg.cliArgs, { useStdinProfile });
    if (!built.ok) {
      return { ok: false, errKey: built.errKey };
    }

    let profileJson = '';
    if (useStdinProfile) {
      writeRuntimeProfile(runtimeProfile);
      profileJson = JSON.stringify(runtimeProfile);
    }

    fs.mkdirSync(dataDir, { recursive: true });
    let logFd;
    try {
      logFd = fs.openSync(logPath, 'w');
    } catch (err) {
      return { ok: false, errKey: 'err.pbSpawnFail', reason: err.message };
    }

    let child;
    try {
      child = spawnFn(live.cli.path, built.args, {
        cwd: dataDir,
        detached: true,
        stdio: [useStdinProfile ? 'pipe' : 'ignore', logFd, logFd],
        windowsHide: true,
      });
    } catch (err) {
      try { fs.closeSync(logFd); } catch { /* ignore */ }
      return { ok: false, errKey: 'err.pbSpawnFail', reason: err.message };
    }
    try { fs.closeSync(logFd); } catch { /* ignore */ }

    let spawnError = null;
    let exitInfo = null;
    child.on('error', err => { spawnError = err; });
    child.on('exit', (code, signal) => { exitInfo = { code, signal }; });

    if (useStdinProfile && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(profileJson, 'utf8');
    }
    child.unref();

    await new Promise(r => setTimeout(r, 1200));
    if (spawnError) {
      return { ok: false, errKey: 'err.pbSpawnFail', reason: spawnError.message };
    }
    if (exitInfo) {
      return {
        ok: false,
        errKey: 'err.pbEarlyExit',
        reason: readLogTail(8) || `exit code ${exitInfo.code ?? exitInfo.signal}`,
      };
    }

    const after = await inspectLive(pbCfg, null);
    const pid = after.running && after.mode === 'cli' ? after.pid : child.pid;
    return {
      ok: true,
      alreadyRunning: false,
      pid,
      mode: 'cli',
      managedProfile: useStdinProfile,
      ruleCount: useStdinProfile ? runtimeProfile.proxyRules.length : null,
      at: Date.now(),
      bootAt: Date.now() - os.uptime() * 1000,
    };
  }

  async function stop(pbCfg = {}, runtimeRecord = null, { sync = false } = {}) {
    if (sync) {
      const pid = runtimeRecord && Number.isInteger(runtimeRecord.pid) ? runtimeRecord.pid : null;
      if (pid && pid !== process.pid) {
        if (platform === 'win32') {
          spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { encoding: 'utf8', windowsHide: true });
        } else {
          const sig = runtimeRecord.mode === 'cli' ? 'SIGINT' : 'SIGTERM';
          try { process.kill(pid, sig); } catch { /* already gone */ }
        }
      }
      return { ok: true, stoppedPid: pid, stoppedMode: runtimeRecord?.mode || null };
    }

    const live = await inspectLive(pbCfg, runtimeRecord);
    if (!live.running) {
      return { ok: true, stoppedPid: null, stoppedMode: null };
    }

    const targetPids = live.matches.map(m => m.pid);
    if (platform === 'win32') {
      for (const pid of targetPids) {
        spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { encoding: 'utf8', windowsHide: true });
      }
    } else if (live.mode === 'cli') {
      for (const pid of targetPids) {
        try { process.kill(pid, 'SIGINT'); } catch { /* ignore */ }
      }
    } else if (platform === 'darwin') {
      spawnSync('osascript', ['-e', 'tell application "ProxyBridge" to quit'], { encoding: 'utf8', timeout: 3000 });
    } else {
      for (const pid of targetPids) {
        try { process.kill(pid, 'SIGTERM'); } catch { /* ignore */ }
      }
    }

    const deadline = Date.now() + 2500;
    let remaining = targetPids;
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 250));
      const check = await inspectLive(pbCfg, null);
      if (!check.running) {
        remaining = [];
        break;
      }
      remaining = check.matches.map(m => m.pid);
    }

    if (remaining.length && platform !== 'win32') {
      for (const pid of remaining) {
        try { process.kill(pid, 'SIGTERM'); } catch { /* ignore */ }
      }
      await new Promise(r => setTimeout(r, 400));
    }

    return { ok: true, stoppedPid: live.pid, stoppedMode: live.mode };
  }

  async function restart(pbCfg = {}, runtimeRecord = null, startOpts = {}) {
    await stop(pbCfg, runtimeRecord);
    return start(pbCfg, null, startOpts);
  }

  async function openUi(pbCfg = {}, runtimeRecord = null) {
    const live = await inspectLive(pbCfg, runtimeRecord);
    if (live.running && live.mode === 'cli') {
      return { ok: false, errKey: 'err.pbMutexCliRunning', runningPid: live.pid };
    }
    if (!live.running) {
      return { ok: false, errKey: 'err.pbStopped' };
    }

    if (platform === 'darwin') {
      const target = live.gui.bundlePath || 'ProxyBridge';
      const child = spawn('open', ['-a', target], { detached: true, stdio: 'ignore' });
      child.on('error', () => { launch.raiseWindow(live.pid, 'ProxyBridge'); });
      child.on('exit', code => {
        if (code && code !== 0) launch.raiseWindow(live.pid, 'ProxyBridge');
      });
      child.unref();
    } else {
      launch.raiseWindow(live.pid, 'ProxyBridge');
    }
    return { ok: true, pid: live.pid };
  }

  async function runTest(pbCfg = {}, runtimeRecord = null, { upstreamChecker, expectedUpstreamPort } = {}) {
    const startedAt = Date.now();
    const steps = [];
    const configMode = pbCfg.mode === 'cli' ? 'cli' : 'gui';
    const requestedProfile = configMode === 'cli' ? extractProfileArg(pbCfg.cliArgs) : null;

    // Layer 1: Install & System Extension
    const gui = detectGuiBinary(pbCfg.guiPath, platform);
    const cli = detectCliBinary(pbCfg.cliPath, platform);
    const useManagedProfile = Boolean(platform === 'darwin' && configMode === 'cli' && pbCfg.managedProfile !== false);
    const savedManaged = useManagedProfile ? readSavedRuntimeProfile() : null;
    const [verRes, extRes, pbProfile] = await Promise.all([
      cli.found ? queryVerFn(cli) : Promise.resolve({ ok: false, version: null }),
      checkExtFn(platform, gui),
      savedManaged
        ? Promise.resolve({
          ok: true,
          profileName: savedManaged.name || 'ProxyLauncher-Managed',
          defaultProxy: savedManaged.proxyConfigs[0] || null,
          proxies: savedManaged.proxyConfigs,
          totalRules: savedManaged.proxyRules.length,
          enabledRules: savedManaged.proxyRules.filter(r => r && r.enabled !== false).length,
          managed: true,
        })
        : readActiveProfileFn(platform, requestedProfile),
    ]);
    cachedExt = extRes;
    cachedExtAt = Date.now();
    if (verRes.ok) {
      cachedVer = verRes.version;
      cachedVerAt = Date.now();
    }

    const binOk = gui.found || cli.found;
    const layer1Ok = binOk && extRes.ok;
    steps.push({
      id: 'install',
      ok: layer1Ok,
      warn: binOk && !extRes.ok,
      summary: [
        verRes.version ? `ProxyBridge ${verRes.version}` : (binOk ? 'Binary found' : 'Binary missing'),
        `Ext: ${extRes.state}`,
      ].join(' · '),
      detail: extRes.detail || '',
    });

    // Layer 2: Process / Mode, CLI Profiles & Rules
    const live = await inspectLive(pbCfg, runtimeRecord);
    let profilesInfo = '';
    if (cli.found) {
      const profRes = await queryProfilesFn(cli);
      if (profRes.ok && profRes.profiles.length) {
        profilesInfo = `profiles: ${profRes.profiles.map(p => (p.active ? `*${p.name}` : p.name)).join(', ')}`;
      }
    }
    const rulesInfo = pbProfile && pbProfile.ok
      ? `${pbProfile.enabledRules}/${pbProfile.totalRules} rules (${pbProfile.profileName})`
      : '';
    const cliArgsOk = configMode !== 'cli' || Boolean(appResolve.parseArgsString(pbCfg.cliArgs || '').length);
    const mismatch = Boolean(live.running && live.mode !== configMode);
    steps.push({
      id: 'process',
      ok: live.running && cliArgsOk && !mismatch,
      warn: !live.running || mismatch,
      summary: live.running
        ? `RUNNING (${String(live.mode).toUpperCase()}, ${live.source}, PID ${live.pid})`
        : `STOPPED (cfg: ${configMode.toUpperCase()})`,
      detail: [rulesInfo, profilesInfo, mismatch ? `mode mismatch (cfg=${configMode})` : ''].filter(Boolean).join(' · '),
    });

    // Layer 3: Upstream Proxy Weak Link + Port Consistency Check
    let upstream = { ok: true, warn: false, summary: 'No upstream checker', detail: '' };
    if (typeof upstreamChecker === 'function') {
      try {
        upstream = await upstreamChecker();
      } catch (err) {
        upstream = { ok: false, warn: true, summary: err.message, detail: '' };
      }
    }
    let portMismatchNote = '';
    if (expectedUpstreamPort && pbProfile && pbProfile.ok && pbProfile.defaultProxy && !pbProfile.managed) {
      const pbPort = Number(pbProfile.defaultProxy.port);
      if (Number.isInteger(pbPort) && pbPort !== Number(expectedUpstreamPort)) {
        portMismatchNote = `port mismatch: ProxyBridge :${pbPort} != Mihomo :${expectedUpstreamPort}`;
      }
    }
    steps.push({
      id: 'upstream',
      ok: Boolean(upstream.ok) && !portMismatchNote,
      warn: Boolean(upstream.warn ?? !upstream.ok) || Boolean(portMismatchNote),
      summary: upstream.summary || '—',
      detail: [portMismatchNote, upstream.detail || ''].filter(Boolean).join(' · '),
    });

    // Layer 4: End-to-End Proxy Chain Probe (via ProxyBridge configured proxy)
    const targetUrl = pbCfg.testUrl || DEFAULT_TEST_URL;
    if (pbProfile && pbProfile.ok && pbProfile.defaultProxy) {
      const probe = await probeViaProxyFn(pbProfile.defaultProxy, targetUrl, 6000);
      const viaLabel = probe.via || `${pbProfile.defaultProxy.type || 'proxy'}://${pbProfile.defaultProxy.host}:${pbProfile.defaultProxy.port}`;
      steps.push({
        id: 'probe',
        ok: Boolean(probe.ok),
        warn: false,
        summary: probe.ok
          ? `HTTP ${probe.status} · ${probe.rtt}ms via ${viaLabel}`
          : `${probe.reason || 'failed'} via ${viaLabel} (${probe.rtt}ms)`,
        detail: probe.ok
          ? [targetUrl, probe.exitIp ? `exit ${probe.exitIp}` : ''].filter(Boolean).join(' · ')
          : `${targetUrl} — check ProxyBridge Proxy Settings and upstream proxy`,
      });
    } else {
      const probe = await probeUrlFn(targetUrl, 6000);
      steps.push({
        id: 'probe',
        ok: Boolean(probe.ok),
        warn: !probe.ok,
        summary: probe.ok
          ? `HTTP ${probe.status} · ${probe.rtt}ms (direct)`
          : `${probe.reason || 'failed'} (${probe.rtt}ms)`,
        detail: probe.ok
          ? targetUrl
          : `${targetUrl} — ProxyBridge proxy config unreadable; direct probe only routes via ProxyBridge when this app matches a rule`,
      });
    }

    const status = await getStatus(pbCfg, runtimeRecord);
    const allOk = steps.every(s => s.ok);
    const probeStep = steps[3];
    const summary = probeStep.ok
      ? `${allOk ? 'PASS' : 'WARN'} (${steps[3].summary.match(/(\d+ms)/)?.[1] || `${Date.now() - startedAt}ms`})`
      : `${probeStep.warn ? 'WARN' : 'FAIL'} (${probeStep.summary})`;

    return {
      ok: probeStep.ok,
      allOk,
      steps,
      summary,
      elapsedMs: Date.now() - startedAt,
      status,
    };
  }

  return {
    dataDir,
    logPath,
    runtimeProfilePath,
    readLogTail,
    writeRuntimeProfile,
    readSavedRuntimeProfile,
    getStatus,
    start,
    stop,
    restart,
    openUi,
    runTest,
  };
}

module.exports = {
  DEFAULT_TEST_URL,
  EXTENSION_BUNDLE_ID,
  defaultGuiCandidates,
  defaultCliCandidates,
  detectGuiBinary,
  detectCliBinary,
  isSystemExtensionProcess,
  pickProxyBridgeProcesses,
  classifyInstanceMode,
  parseVersionText,
  parseProfilesOutput,
  buildCliSpawnArgs,
  buildRuntimePbProfile,
  checkSystemExtension,
  extractProfileArg,
  parseMacDefaultsPlist,
  readActiveProfile,
  probeViaProxyBridgeServer,
  probeDirectUrl,
  createManager,
};
