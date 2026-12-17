const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn, spawnSync, execFile } = require('child_process');
const appResolve = require('./app-resolve');
const launch = require('./launch');

const DEFAULT_SERVE_PORT = 58470;
const DEFAULT_SERVE_HTTPS_PORT = 443;
const ADMIN_CONSOLE_URL = 'https://login.tailscale.com/admin/machines';
const MAC_EXTENSION_BUNDLE_ID = 'io.tailscale.ipn.macsys.network-extension';
const MAC_LOCALAPI_DIR = '/Library/Tailscale';
const UNIX_LOCALAPI_SOCKETS = [
  '/var/run/tailscale/tailscaled.sock',
  '/run/tailscale/tailscaled.sock',
];
const STATUS_CACHE_TTL_MS = 15000;
const VERSION_CACHE_TTL_MS = 30000;

const sleep = ms => new Promise(r => setTimeout(r, ms));
const bootTime = () => Date.now() - os.uptime() * 1000;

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
    try {
      const r = spawnSync(cmd, [name], { encoding: 'utf8', timeout: 3000, windowsHide: true });
      if (r.status !== 0 || !r.stdout) continue;
      const lines = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      for (const p of lines) {
        if (isRegularFile(p)) return p;
      }
    } catch { /* ignore */ }
  }
  return null;
}

function defaultGuiCandidates(platform = process.platform, homeDir = os.homedir(), env = process.env) {
  if (platform === 'darwin') {
    return [
      '/Applications/Tailscale.app',
      path.join(homeDir, 'Applications', 'Tailscale.app'),
    ];
  }
  if (platform === 'win32') {
    const progFiles = (env && env.ProgramFiles) || 'C:\\Program Files';
    const localAppData = (env && env.LOCALAPPDATA) || path.join(homeDir, 'AppData', 'Local');
    return [
      path.join(progFiles, 'Tailscale', 'tailscale-ipn.exe'),
      path.join(localAppData, 'Tailscale', 'tailscale-ipn.exe'),
    ];
  }
  return [];
}

function defaultCliCandidates(platform = process.platform, homeDir = os.homedir(), env = process.env) {
  if (platform === 'darwin') {
    return [
      '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
      path.join(homeDir, 'Applications', 'Tailscale.app', 'Contents', 'MacOS', 'Tailscale'),
      '/opt/homebrew/bin/tailscale',
      '/usr/local/bin/tailscale',
      '/usr/bin/tailscale',
    ];
  }
  if (platform === 'win32') {
    const progFiles = (env && env.ProgramFiles) || 'C:\\Program Files';
    const localAppData = (env && env.LOCALAPPDATA) || path.join(homeDir, 'AppData', 'Local');
    return [
      path.join(progFiles, 'Tailscale', 'tailscale.exe'),
      path.join(localAppData, 'Tailscale', 'tailscale.exe'),
    ];
  }
  return [
    '/usr/bin/tailscale',
    '/usr/local/bin/tailscale',
    path.join(homeDir, '.local', 'bin', 'tailscale'),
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

function detectGuiBinary(configuredPath, platform = process.platform, homeDir = os.homedir(), env = process.env) {
  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    const r = resolveGuiCandidate(trimmed, platform);
    return { ...r, source: r.found ? 'configured' : 'missing' };
  }
  for (const cand of defaultGuiCandidates(platform, homeDir, env)) {
    const r = resolveGuiCandidate(cand, platform);
    if (r.found) return { ...r, source: 'detected' };
  }
  const pathNames = platform === 'win32'
    ? ['tailscale-ipn.exe']
    : (platform === 'linux' ? ['tailscale-systray'] : []);
  const fromPath = pathNames.length ? findInPath(pathNames, platform) : null;
  if (fromPath) {
    return { found: true, path: fromPath, bundlePath: null, source: 'path' };
  }
  return { found: false, path: '', bundlePath: null, source: 'missing' };
}

function detectCliBinary(configuredPath, platform = process.platform, homeDir = os.homedir(), env = process.env) {
  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    if (platform === 'darwin' && trimmed.toLowerCase().endsWith('.app') && isDir(trimmed)) {
      const r = appResolve.resolveSelectedPath(trimmed, 'darwin');
      if (r.ok) {
        return { found: true, path: r.path, source: 'configured' };
      }
    }
    if (isRegularFile(trimmed)) {
      return { found: true, path: trimmed, source: 'configured' };
    }
    return { found: false, path: trimmed, source: 'missing' };
  }

  for (const cand of defaultCliCandidates(platform, homeDir, env)) {
    if (isRegularFile(cand)) {
      return { found: true, path: cand, source: 'detected' };
    }
  }

  const pathNames = platform === 'win32' ? ['tailscale.exe'] : ['tailscale'];
  const fromPath = findInPath(pathNames, platform);
  if (fromPath) {
    return { found: true, path: fromPath, source: 'path' };
  }
  return { found: false, path: '', source: 'missing' };
}

function isTailscaleAuxProcess(proc) {
  if (!proc) return false;
  const comm = String(proc.comm || '').toLowerCase();
  const name = String(proc.name || '').toLowerCase();
  return comm.includes('.systemextension')
    || comm.includes('network-extension')
    || comm.includes('.appex')
    || comm.includes('ipn-widgets')
    || name.endsWith('.extension')
    || name === 'tailscaled'
    || name === 'tailscaled.exe';
}

function pickTailscaleGuiProcesses(processList, { guiPath = '', platform = process.platform, selfPid = process.pid } = {}) {
  if (!Array.isArray(processList)) return [];
  const targets = new Set();
  if (guiPath) {
    targets.add(guiPath);
    try { targets.add(fs.realpathSync(guiPath)); } catch { /* ignore */ }
  }

  return processList.filter(p => {
    if (!p || p.pid === selfPid) return false;
    if (isTailscaleAuxProcess(p)) return false;
    const comm = String(p.comm || '');
    const commLower = comm.toLowerCase();
    const nameLower = String(p.name || '').toLowerCase();

    if (platform === 'darwin') {
      if (targets.has(comm)) return true;
      return commLower.includes('tailscale.app/contents/macos/tailscale');
    }
    if (platform === 'win32') {
      if (targets.has(comm)) return true;
      return nameLower === 'tailscale-ipn.exe';
    }
    if (targets.has(comm)) return true;
    return nameLower === 'tailscale-systray';
  });
}

function extractJsonObject(rawText) {
  const src = String(rawText || '').trim();
  if (!src) return null;
  const start = src.indexOf('{');
  const end = src.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(src.slice(start, end + 1));
  } catch {
    return null;
  }
}

function parseVersionOutput(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const firstLine = raw.split(/\r?\n/)[0].trim();
  const m = firstLine.match(/(\d+\.\d+\.\d+(?:[-+.\w]*)?)/);
  return m ? m[1] : firstLine || null;
}

function parseStatusJson(rawText) {
  const d = extractJsonObject(rawText);
  if (!d || typeof d !== 'object') {
    return {
      ok: false,
      version: '',
      backendState: 'Unknown',
      running: false,
      authUrl: '',
      tailscaleIps: [],
      ipv4: '',
      dnsName: '',
      hostName: '',
      selfRelay: '',
      httpsCertEnabled: false,
      certDomains: [],
      peers: [],
    };
  }

  const selfIps = Array.isArray(d.TailscaleIPs)
    ? d.TailscaleIPs
    : (Array.isArray(d.Self?.TailscaleIPs) ? d.Self.TailscaleIPs : []);
  const ipv4 = selfIps.find(ip => /^\d+\.\d+\.\d+\.\d+$/.test(String(ip))) || '';
  const dnsName = String(d.Self?.DNSName || '').replace(/\.$/, '');
  const certDomains = Array.isArray(d.CertDomains) ? d.CertDomains.filter(Boolean) : [];
  const backendState = String(d.BackendState || 'Unknown');

  const peers = [];
  if (d.Peer && typeof d.Peer === 'object') {
    for (const p of Object.values(d.Peer)) {
      if (!p || typeof p !== 'object') continue;
      const pDns = String(p.DNSName || '').replace(/\.$/, '');
      const pIps = Array.isArray(p.TailscaleIPs) ? p.TailscaleIPs : [];
      const pIpv4 = pIps.find(ip => /^\d+\.\d+\.\d+\.\d+$/.test(String(ip))) || '';
      const shortDns = pDns ? pDns.split('.')[0] : '';
      const hostName = String(p.HostName || '');
      const name = shortDns || (hostName && hostName !== 'localhost' ? hostName : '') || pIpv4 || hostName;
      peers.push({
        id: String(p.ID || ''),
        name,
        dnsName: pDns,
        hostName,
        ipv4: pIpv4,
        os: String(p.OS || ''),
        online: Boolean(p.Online),
        active: Boolean(p.Active),
        relay: String(p.Relay || ''),
        curAddr: String(p.CurAddr || ''),
      });
    }
  }
  peers.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const authUrl = typeof d.AuthURL === 'string' && /^https?:\/\//i.test(d.AuthURL.trim())
    ? d.AuthURL.trim()
    : '';

  return {
    ok: true,
    version: String(d.Version || ''),
    backendState,
    running: backendState === 'Running',
    authUrl,
    tailscaleIps: selfIps,
    ipv4,
    dnsName,
    hostName: String(d.Self?.HostName || ''),
    selfRelay: String(d.Self?.Relay || ''),
    httpsCertEnabled: certDomains.length > 0,
    certDomains,
    peers,
  };
}

function parseServeStatusJson(rawText, targetPort = DEFAULT_SERVE_PORT, targetHttpsPort = DEFAULT_SERVE_HTTPS_PORT) {
  const portNum = Number(targetPort) || DEFAULT_SERVE_PORT;
  const httpsPortNum = Number(targetHttpsPort) || DEFAULT_SERVE_HTTPS_PORT;
  const empty = {
    active: false,
    url: null,
    host: '',
    httpsPort: httpsPortNum,
    targetPort: portNum,
    proxyTarget: '',
    entries: [],
  };

  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object' || !parsed.Web || typeof parsed.Web !== 'object') {
    return empty;
  }

  const targetPortRe = new RegExp(`:(?:${portNum})(?:/|$)`);
  const allowFunnel = parsed.AllowFunnel || {};
  const entries = [];
  let matched = null;

  for (const [hostKey, cfg] of Object.entries(parsed.Web)) {
    const [host, rawPort] = hostKey.split(':');
    const hp = Number(rawPort) || 443;
    const handlers = cfg && typeof cfg === 'object' ? (cfg.Handlers || {}) : {};
    for (const [mount, h] of Object.entries(handlers)) {
      const proxyTarget = typeof h?.Proxy === 'string' ? h.Proxy : '';
      const entry = {
        hostKey,
        host: host || '',
        httpsPort: hp,
        mount,
        proxyTarget,
        funnel: allowFunnel[hostKey] === true,
      };
      entries.push(entry);
      if (!matched && proxyTarget && targetPortRe.test(proxyTarget) && hp === httpsPortNum) {
        matched = entry;
      }
    }
  }

  // Fallback: match targetPort on any HTTPS port if exact httpsPortNum was not hit
  if (!matched) {
    matched = entries.find(e => e.proxyTarget && targetPortRe.test(e.proxyTarget)) || null;
  }

  if (!matched || !matched.host) {
    return { ...empty, entries };
  }

  const url = matched.httpsPort !== 443
    ? `https://${matched.host}:${matched.httpsPort}`
    : `https://${matched.host}`;

  return {
    active: true,
    url,
    host: matched.host,
    httpsPort: matched.httpsPort,
    targetPort: portNum,
    proxyTarget: matched.proxyTarget,
    entries,
  };
}

function durationToMs(valueStr, unitStr) {
  const num = Number(valueStr);
  if (!Number.isFinite(num)) return 0;
  const u = String(unitStr || 'ms').toLowerCase();
  if (u === 'µs' || u === 'us') return Math.max(0.1, Math.round((num / 1000) * 10) / 10);
  if (u === 's') return Math.round(num * 1000);
  return Math.round(num * 10) / 10;
}

function parsePingOutput(stdout, stderr = '') {
  const combined = [stdout, stderr].filter(Boolean).join('\n');
  const lines = combined.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const pongRe = /^pong from\s+([^\s(]+)\s*\(([^)]+)\)\s+via\s+(.+?)\s+in\s+([\d.]+)\s*(µs|us|ms|s)\b/i;

  const pongs = [];
  for (const line of lines) {
    const m = line.match(pongRe);
    if (!m) continue;
    const peer = m[1];
    const ip = m[2];
    const route = m[3].trim();
    const rttMs = durationToMs(m[4], m[5]);
    const derpMatch = route.match(/^DERP\(([^)]+)\)/i);
    if (derpMatch) {
      pongs.push({
        ok: true,
        peer,
        ip,
        kind: 'relay',
        relay: derpMatch[1],
        directAddr: '',
        routeLabel: `via DERP(${derpMatch[1]})`,
        rttMs,
        raw: line,
      });
    } else if (/^peer-relay/i.test(route)) {
      pongs.push({
        ok: true,
        peer,
        ip,
        kind: 'peer-relay',
        relay: route,
        directAddr: '',
        routeLabel: route,
        rttMs,
        raw: line,
      });
    } else {
      pongs.push({
        ok: true,
        peer,
        ip,
        kind: 'direct',
        relay: '',
        directAddr: route,
        routeLabel: `direct (${route})`,
        rttMs,
        raw: line,
      });
    }
  }

  if (pongs.length > 0) {
    const directHit = pongs.find(p => p.kind === 'direct');
    return directHit || pongs[pongs.length - 1];
  }

  const errLine = lines.find(l => !/^20\d\d\/\d\d\/\d\d\s+direct connection not established/i.test(l))
    || lines[0]
    || 'No pong received';
  return {
    ok: false,
    peer: '',
    ip: '',
    kind: 'error',
    relay: '',
    directAddr: '',
    routeLabel: '',
    rttMs: null,
    reason: errLine,
    raw: combined.trim(),
  };
}

function buildUpArgs(cliArgsStr = '') {
  const extra = appResolve.parseArgsString(cliArgsStr || '');
  if (!extra.length) return ['up'];
  return extra[0] === 'up' ? extra : ['up', ...extra];
}

function pickDefaultTestPeer(peers, configuredPeer = '') {
  const explicit = typeof configuredPeer === 'string' ? configuredPeer.trim() : '';
  if (explicit) return explicit;
  if (!Array.isArray(peers) || !peers.length) return '';
  const activeOnline = peers.find(p => p && p.online && p.active && (p.name || p.ipv4));
  if (activeOnline) return activeOnline.name || activeOnline.ipv4;
  const anyOnline = peers.find(p => p && p.online && (p.name || p.ipv4));
  if (anyOnline) return anyOnline.name || anyOnline.ipv4;
  const firstPeer = peers.find(p => p && (p.name || p.ipv4));
  return firstPeer ? (firstPeer.name || firstPeer.ipv4) : '';
}

function buildCleanCliEnv(baseEnv = process.env) {
  const env = { ...(baseEnv || {}) };
  for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
    delete env[key];
  }
  env.NO_PROXY = '*';
  env.no_proxy = '*';
  return env;
}

function execFileAsync(bin, args, opts = {}) {
  return new Promise(resolve => {
    execFile(bin, args, { maxBuffer: 4 * 1024 * 1024, windowsHide: true, ...opts }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err ? (err.code || 1) : 0,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        error: err || null,
      });
    });
  });
}

function extractAuthUrlFromText(text) {
  const m = String(text || '').match(/https:\/\/login\.tailscale\.com\/[^\s"'<>]+/i);
  return m ? m[0] : '';
}

function isDaemonMissingError(text) {
  return /failed to connect to local tailscaled|is tailscaled running|no such file or directory.*tailscaled|cannot connect to.*tailscaled/i.test(String(text || ''));
}

function isMacAppBundleCli(cliPath, platform = process.platform) {
  if (platform !== 'darwin' || !cliPath) return false;
  const target = String(cliPath);
  if (/\.app\/Contents\/MacOS\//i.test(target)) return true;
  try {
    const resolved = fs.realpathSync(target);
    if (/\.app\/Contents\/MacOS\//i.test(resolved)) return true;
  } catch { /* ignore */ }
  try {
    const stat = fs.statSync(target);
    if (stat.isFile() && stat.size > 0 && stat.size <= 2048) {
      const content = fs.readFileSync(target, 'utf8');
      if (content.startsWith('#!') && /Tailscale\.app\/Contents\/MacOS\//i.test(content)) {
        return true;
      }
    }
  } catch { /* ignore */ }
  return false;
}

function hasStandaloneTailscaled(processList) {
  if (!Array.isArray(processList)) return false;
  return processList.some(p => {
    if (!p) return false;
    const name = String(p.name || '').toLowerCase();
    const comm = String(p.comm || '').toLowerCase();
    return name === 'tailscaled'
      || name === 'tailscaled.exe'
      || /[/\\]tailscaled(?:\.exe)?$/.test(comm);
  });
}

function discoverLocalApiEndpoint({
  platform = process.platform,
  macSysDir = MAC_LOCALAPI_DIR,
  unixSocketPaths = UNIX_LOCALAPI_SOCKETS,
} = {}) {
  if (platform === 'darwin' && macSysDir) {
    try {
      const ipnPortPath = path.join(macSysDir, 'ipnport');
      let portStr = '';
      try {
        portStr = fs.readlinkSync(ipnPortPath);
      } catch {
        portStr = fs.readFileSync(ipnPortPath, 'utf8');
      }
      const port = Number(String(portStr || '').trim());
      if (Number.isInteger(port) && port > 0 && port <= 65535) {
        const tokenCandidates = [
          path.join(macSysDir, `sameuserproof-ro-${port}`),
          path.join(macSysDir, `sameuserproof-${port}`),
        ];
        for (const tokenPath of tokenCandidates) {
          try {
            const token = fs.readFileSync(tokenPath, 'utf8').trim();
            if (token) {
              return { kind: 'tcp', host: '127.0.0.1', port, token };
            }
          } catch { /* try next */ }
        }
      }
    } catch { /* fallback to unix socket */ }
  }

  if (platform === 'darwin' || platform === 'linux') {
    for (const sockPath of (unixSocketPaths || [])) {
      try {
        if (sockPath && fs.statSync(sockPath).isSocket()) {
          return { kind: 'unix', socketPath: sockPath };
        }
      } catch { /* ignore */ }
    }
  }

  return null;
}

function requestLocalApi(endpoint, apiPath, timeoutMs = 2500) {
  return new Promise(resolve => {
    if (!endpoint || !apiPath) {
      resolve({ ok: false, statusCode: 0, body: '', error: new Error('Invalid LocalAPI endpoint') });
      return;
    }

    const headers = { Host: 'local-tailscaled.sock' };
    const reqOpts = {
      method: 'GET',
      path: apiPath,
      headers,
      timeout: timeoutMs,
    };

    if (endpoint.kind === 'tcp') {
      reqOpts.host = endpoint.host || '127.0.0.1';
      reqOpts.port = endpoint.port;
      if (endpoint.token) {
        headers.Authorization = `Basic ${Buffer.from(`:${endpoint.token}`).toString('base64')}`;
      }
    } else if (endpoint.kind === 'unix') {
      reqOpts.socketPath = endpoint.socketPath;
    } else {
      resolve({ ok: false, statusCode: 0, body: '', error: new Error('Unsupported LocalAPI endpoint kind') });
      return;
    }

    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = http.request(reqOpts, res => {
      const chunks = [];
      let totalBytes = 0;
      const maxBytes = 4 * 1024 * 1024;
      res.on('data', chunk => {
        totalBytes += chunk.length;
        if (totalBytes <= maxBytes) chunks.push(chunk);
      });
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const statusCode = res.statusCode || 0;
        finish({
          ok: statusCode >= 200 && statusCode < 300,
          statusCode,
          body,
          error: null,
        });
      });
      res.on('error', err => {
        finish({ ok: false, statusCode: res.statusCode || 0, body: '', error: err });
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('LocalAPI request timed out'));
    });
    req.on('error', err => {
      finish({ ok: false, statusCode: 0, body: '', error: err });
    });
    req.end();
  });
}

function createManager(dataDir, deps = {}) {
  const platform = deps.platform || process.platform;
  const homeDir = deps.homeDir || os.homedir();
  const env = deps.env || process.env;
  const listProcessesFn = deps.listProcesses || launch.listProcesses;
  const execFileFn = deps.execFile || execFileAsync;
  const spawnFn = deps.spawn || spawn;
  const detectGuiFn = deps.detectGuiBinary || ((cfgPath) => detectGuiBinary(cfgPath, platform, homeDir, env));
  const detectCliFn = deps.detectCliBinary || ((cfgPath) => detectCliBinary(cfgPath, platform, homeDir, env));
  const openExternalFn = deps.openExternal || null;
  const statusCacheTtlMs = Number.isFinite(deps.statusCacheTtlMs) ? deps.statusCacheTtlMs : STATUS_CACHE_TTL_MS;
  const hasCustomLocalApi = deps.localApiRequest !== undefined
    || deps.localApiDir !== undefined
    || deps.localApiSocketPaths !== undefined;
  const localApiRequestFn = deps.localApiRequest !== undefined
    ? deps.localApiRequest
    : (deps.execFile && !hasCustomLocalApi
      ? null
      : async (apiPath, timeoutMs = 2500) => {
        const endpoint = discoverLocalApiEndpoint({
          platform,
          macSysDir: deps.localApiDir !== undefined ? deps.localApiDir : MAC_LOCALAPI_DIR,
          unixSocketPaths: deps.localApiSocketPaths !== undefined ? deps.localApiSocketPaths : UNIX_LOCALAPI_SOCKETS,
        });
        if (!endpoint) {
          return { ok: false, statusCode: 0, body: '', error: new Error('LocalAPI endpoint not found') };
        }
        return requestLocalApi(endpoint, apiPath, timeoutMs);
      });

  let cachedVer = null;
  let cachedVerAt = 0;
  let cachedProbe = null;
  let cachedProbeAt = 0;

  function invalidateProbeCache() {
    cachedProbe = null;
    cachedProbeAt = 0;
  }

  async function runCli(cliBin, args, timeoutMs = 8000) {
    if (!cliBin || !cliBin.found) {
      return { ok: false, code: 1, stdout: '', stderr: 'tailscale CLI not found' };
    }
    return execFileFn(cliBin.path, args, {
      env: buildCleanCliEnv(env),
      timeout: timeoutMs,
    });
  }

  async function inspectLive(tsCfg = {}, runtimeRecord = null, processList = null, { forceRefresh = false } = {}) {
    const gui = detectGuiFn(tsCfg.guiPath);
    const cli = detectCliFn(tsCfg.cliPath);
    const list = Array.isArray(processList) ? processList : await listProcessesFn();
    const guiProcs = pickTailscaleGuiProcesses(list, { guiPath: gui.path, platform });
    const guiRunning = guiProcs.length > 0;
    const guiPid = guiProcs[0] ? guiProcs[0].pid : null;
    const servePort = Number(tsCfg.servePort) || DEFAULT_SERVE_PORT;
    const serveHttpsPort = Number(tsCfg.serveHttpsPort) || DEFAULT_SERVE_HTTPS_PORT;
    const cacheKey = `${gui.path}|${cli.path}|${servePort}|${serveHttpsPort}`;
    const now = Date.now();

    let statusInfo = null;
    let statusRawErr = '';
    let versionWarning = '';
    let serve = parseServeStatusJson('', servePort, serveHttpsPort);
    let probeSource = 'none';

    const cacheHit = !forceRefresh
      && statusCacheTtlMs > 0
      && cachedProbe
      && cachedProbe.cacheKey === cacheKey
      && cachedProbe.guiRunning === guiRunning
      && (now - cachedProbeAt) < statusCacheTtlMs;

    if (cacheHit) {
      statusInfo = cachedProbe.statusInfo;
      statusRawErr = cachedProbe.statusRawErr;
      versionWarning = cachedProbe.versionWarning;
      serve = cachedProbe.serve;
      probeSource = cachedProbe.probeSource;
    } else {
      let localApiUsed = false;
      if (typeof localApiRequestFn === 'function') {
        const apiRes = await localApiRequestFn('/localapi/v0/status', 2500);
        if (apiRes && apiRes.ok) {
          const parsed = parseStatusJson(apiRes.body);
          if (parsed.ok) {
            statusInfo = parsed;
            localApiUsed = true;
            probeSource = 'localapi';
          }
        }
      }

      if (localApiUsed) {
        if (guiRunning || (statusInfo && statusInfo.running)) {
          const svApiRes = await localApiRequestFn('/localapi/v0/serve-config', 2500);
          if (svApiRes && svApiRes.ok) {
            serve = parseServeStatusJson(svApiRes.body, servePort, serveHttpsPort);
          }
        }
      } else {
        const cliTouchesMacApp = isMacAppBundleCli(cli.path, platform);
        const allowCliProbe = cli.found && (!cliTouchesMacApp || guiRunning || hasStandaloneTailscaled(list));

        if (allowCliProbe) {
          probeSource = 'cli';
          const stRes = await runCli(cli, ['status', '--json'], 5000);
          const combinedWarn = `${stRes.stdout}\n${stRes.stderr}`;
          if (/!= tailscaled server version/i.test(combinedWarn)) {
            versionWarning = combinedWarn.split(/\r?\n/).find(l => /!= tailscaled server version/i.test(l)) || '';
          }
          const parsed = parseStatusJson(stRes.stdout);
          if (parsed.ok) {
            statusInfo = parsed;
          } else {
            statusRawErr = (stRes.stderr || stRes.stdout || (stRes.error && stRes.error.message) || '').trim();
          }

          if (guiRunning || (statusInfo && statusInfo.running)) {
            const svRes = await runCli(cli, ['serve', 'status', '--json'], 4000);
            serve = parseServeStatusJson(svRes.stdout, servePort, serveHttpsPort);
          }
        }
      }

      if (statusInfo && statusInfo.version) {
        cachedVer = parseVersionOutput(statusInfo.version) || statusInfo.version;
        cachedVerAt = now;
      } else if (!localApiUsed && cli.found && (!cachedVer || now - cachedVerAt > VERSION_CACHE_TTL_MS)) {
        const cliTouchesMacApp = isMacAppBundleCli(cli.path, platform);
        const allowVersionProbe = !cliTouchesMacApp || guiRunning || hasStandaloneTailscaled(list);
        if (allowVersionProbe) {
          const vRes = await runCli(cli, ['version'], 3000);
          if (vRes.ok) {
            const parsedVer = parseVersionOutput(vRes.stdout || vRes.stderr);
            if (parsedVer) {
              cachedVer = parsedVer;
              cachedVerAt = Date.now();
            }
          }
        }
      }

      cachedProbe = {
        cacheKey,
        guiRunning,
        statusInfo,
        statusRawErr,
        versionWarning,
        serve,
        probeSource,
      };
      cachedProbeAt = Date.now();
    }

    const running = Boolean(statusInfo && statusInfo.running);
    const backendState = statusInfo ? statusInfo.backendState : (guiRunning ? 'Starting' : 'Stopped');
    const mode = guiRunning ? 'gui' : (running ? 'cli' : null);

    let source = null;
    if (running || guiRunning) {
      const sameBoot = Boolean(
        runtimeRecord
        && runtimeRecord.managed
        && (!runtimeRecord.bootAt || Math.abs(bootTime() - runtimeRecord.bootAt) < 3600 * 1000),
      );
      source = sameBoot ? 'managed' : 'external';
    }

    return {
      gui,
      cli,
      guiRunning,
      guiPid,
      statusInfo,
      statusRawErr,
      versionWarning: versionWarning.trim(),
      serve,
      running,
      backendState,
      mode,
      source,
      probeSource,
    };
  }

  async function getStatus(tsCfg = {}, runtimeRecord = null, processList = null, { skipProbe = false, forceRefresh = false } = {}) {
    const configMode = tsCfg.mode === 'cli' ? 'cli' : 'gui';
    const servePort = Number(tsCfg.servePort) || DEFAULT_SERVE_PORT;
    const serveHttpsPort = Number(tsCfg.serveHttpsPort) || DEFAULT_SERVE_HTTPS_PORT;

    if (skipProbe) {
      return {
        skipped: true,
        running: false,
        guiRunning: false,
        guiPid: null,
        state: 'idle',
        backendState: 'Stopped',
        authUrl: '',
        mode: null,
        configMode,
        configMismatch: false,
        source: null,
        version: cachedVer || '',
        versionWarning: '',
        ipv4: '',
        dnsName: '',
        selfRelay: '',
        httpsCertEnabled: false,
        peers: [],
        onlinePeerCount: 0,
        serve: parseServeStatusJson('', servePort, serveHttpsPort),
        guiDetected: false,
        guiPath: '',
        guiBundlePath: null,
        cliDetected: false,
        cliPath: '',
        daemonMissing: false,
      };
    }

    const live = await inspectLive(tsCfg, runtimeRecord, processList, { forceRefresh });
    const st = live.statusInfo;
    const daemonMissing = Boolean(live.statusRawErr && isDaemonMissingError(live.statusRawErr));

    let uiState = 'idle';
    if (!live.cli.found && !live.gui.found) {
      uiState = 'fail';
    } else if (live.backendState === 'NeedsLogin') {
      uiState = 'fail';
    } else if (live.running) {
      uiState = 'ok';
    } else if (live.backendState === 'Starting' || live.guiRunning) {
      uiState = 'scan';
    }

    const peers = st ? st.peers : [];
    const onlinePeerCount = peers.filter(p => p.online).length;
    const configMismatch = Boolean(
      (live.running || live.guiRunning)
      && live.mode
      && live.mode !== configMode,
    );

    return {
      skipped: false,
      running: live.running,
      guiRunning: live.guiRunning,
      guiPid: live.guiPid,
      state: uiState,
      backendState: live.backendState,
      authUrl: (st && st.authUrl) || '',
      mode: live.mode,
      configMode,
      configMismatch,
      source: live.source,
      version: cachedVer || '',
      versionWarning: live.versionWarning,
      ipv4: (st && st.ipv4) || '',
      dnsName: (st && st.dnsName) || '',
      selfRelay: (st && st.selfRelay) || '',
      httpsCertEnabled: Boolean(st && st.httpsCertEnabled),
      peers,
      onlinePeerCount,
      serve: live.serve,
      guiDetected: live.gui.found,
      guiPath: live.gui.path,
      guiBundlePath: live.gui.bundlePath,
      cliDetected: live.cli.found,
      cliPath: live.cli.path,
      daemonMissing,
      probeSource: live.probeSource,
    };
  }

  async function spawnGuiApp(gui) {
    if (platform === 'darwin' && gui.bundlePath) {
      const child = spawnFn('open', ['-a', gui.bundlePath], { detached: true, stdio: 'ignore' });
      child.unref?.();
      return;
    }
    const child = spawnFn(gui.path, [], {
      cwd: path.dirname(gui.path),
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref?.();
  }

  async function ensureServeIfRequested(tsCfg, cli) {
    const servePort = Number(tsCfg.servePort) || DEFAULT_SERVE_PORT;
    const httpsPort = Number(tsCfg.serveHttpsPort) || DEFAULT_SERVE_HTTPS_PORT;
    const svBefore = await runCli(cli, ['serve', 'status', '--json'], 4000);
    const parsedBefore = parseServeStatusJson(svBefore.stdout, servePort, httpsPort);
    if (parsedBefore.active) {
      return { serveApplied: true, serve: parsedBefore, serveWarning: '' };
    }
    const res = await runCli(cli, ['serve', '--bg', `--https=${httpsPort}`, String(servePort)], 10000);
    const svAfter = await runCli(cli, ['serve', 'status', '--json'], 4000);
    const parsedAfter = parseServeStatusJson(svAfter.stdout, servePort, httpsPort);
    if (res.ok || parsedAfter.active) {
      return { serveApplied: true, serve: parsedAfter, serveWarning: '' };
    }
    const msg = (res.stderr || res.stdout || 'tailscale serve failed').trim().slice(0, 200);
    return { serveApplied: false, serve: parsedAfter, serveWarning: msg };
  }

  async function start(tsCfg = {}, runtimeRecord = null) {
    invalidateProbeCache();
    const wantMode = tsCfg.mode === 'cli' ? 'cli' : 'gui';
    const gui = detectGuiFn(tsCfg.guiPath);
    const cli = detectCliFn(tsCfg.cliPath);

    if (wantMode === 'gui' && !gui.found) {
      return { ok: false, errKey: 'err.tsGuiMissing' };
    }
    if (!cli.found) {
      return { ok: false, errKey: wantMode === 'cli' ? 'err.tsCliMissing' : 'err.tsGuiMissing' };
    }

    let guiPid = null;
    if (wantMode === 'gui') {
      const listBefore = await listProcessesFn();
      const procsBefore = pickTailscaleGuiProcesses(listBefore, { guiPath: gui.path, platform });
      if (procsBefore.length > 0) {
        guiPid = procsBefore[0].pid;
      } else {
        try {
          await spawnGuiApp(gui);
        } catch (err) {
          return { ok: false, errKey: 'err.tsSpawnFail', reason: err.message };
        }
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
          await sleep(350);
          const listNow = await listProcessesFn();
          const procsNow = pickTailscaleGuiProcesses(listNow, { guiPath: gui.path, platform });
          if (procsNow.length > 0) {
            guiPid = procsNow[0].pid;
            const probe = await runCli(cli, ['status', '--json'], 3000);
            if (parseStatusJson(probe.stdout).ok) break;
          }
        }
      }
    }

    // Check current daemon state before calling `up` so NeedsLogin does not hang
    const preSt = await runCli(cli, ['status', '--json'], 4000);
    const preParsed = parseStatusJson(preSt.stdout);
    if (!preParsed.ok) {
      const rawErr = (preSt.stderr || preSt.stdout || '').trim();
      if (isDaemonMissingError(rawErr)) {
        return { ok: false, errKey: 'err.tsDaemonMissing', reason: rawErr.slice(0, 240) };
      }
    }
    if (preParsed.ok && preParsed.backendState === 'NeedsLogin') {
      return {
        ok: false,
        errKey: 'err.tsNeedsLogin',
        authUrl: preParsed.authUrl || ADMIN_CONSOLE_URL,
        reason: 'NeedsLogin',
      };
    }

    if (!preParsed.ok || !preParsed.running) {
      const upArgs = wantMode === 'cli'
        ? buildUpArgs(tsCfg.cliArgs)
        : (tsCfg.cliArgs && tsCfg.cliArgs.trim() ? buildUpArgs(tsCfg.cliArgs) : ['up']);
      const upRes = await runCli(cli, upArgs, 15000);
      if (!upRes.ok) {
        const combined = `${upRes.stderr}\n${upRes.stdout}`.trim();
        const authUrl = extractAuthUrlFromText(combined);
        if (authUrl || /needslogin|login/i.test(combined)) {
          return {
            ok: false,
            errKey: 'err.tsNeedsLogin',
            authUrl: authUrl || ADMIN_CONSOLE_URL,
            reason: combined.slice(0, 240),
          };
        }
        if (isDaemonMissingError(combined)) {
          return { ok: false, errKey: 'err.tsDaemonMissing', reason: combined.slice(0, 240) };
        }
        return { ok: false, errKey: 'err.tsUpFail', reason: combined.slice(0, 240) || 'tailscale up failed' };
      }

      const deadline = Date.now() + 8000;
      let isRunning = false;
      while (Date.now() < deadline) {
        const stRes = await runCli(cli, ['status', '--json'], 3000);
        const parsed = parseStatusJson(stRes.stdout);
        if (parsed.ok && parsed.running) {
          isRunning = true;
          break;
        }
        if (parsed.ok && parsed.backendState === 'NeedsLogin') {
          return {
            ok: false,
            errKey: 'err.tsNeedsLogin',
            authUrl: parsed.authUrl || ADMIN_CONSOLE_URL,
            reason: 'NeedsLogin',
          };
        }
        await sleep(300);
      }
      if (!isRunning) {
        return { ok: false, errKey: 'err.tsUpFail', reason: 'Timed out waiting for BackendState=Running' };
      }
    }

    let serveApplied = false;
    let serveWarning = '';
    if (tsCfg.autoServe) {
      const sv = await ensureServeIfRequested(tsCfg, cli);
      serveApplied = sv.serveApplied;
      serveWarning = sv.serveWarning;
    }

    return {
      ok: true,
      mode: wantMode,
      pid: guiPid,
      managed: true,
      at: Date.now(),
      bootAt: bootTime(),
      serveApplied,
      serveWarning,
    };
  }

  async function stop(tsCfg = {}, runtimeRecord = null, { sync = false } = {}) {
    invalidateProbeCache();
    const cli = detectCliFn(tsCfg.cliPath);
    const gui = detectGuiFn(tsCfg.guiPath);
    const effectiveMode = (runtimeRecord && runtimeRecord.mode) || (tsCfg.mode === 'cli' ? 'cli' : 'gui');

    if (sync) {
      if (cli.found) {
        try {
          spawnSync(cli.path, ['down'], {
            env: buildCleanCliEnv(env),
            encoding: 'utf8',
            timeout: 3000,
            windowsHide: true,
          });
        } catch { /* ignore */ }
      }
      if (effectiveMode === 'gui') {
        if (platform === 'darwin') {
          try {
            spawnSync('osascript', ['-e', 'tell application "Tailscale" to quit'], {
              encoding: 'utf8',
              timeout: 2500,
            });
          } catch { /* ignore */ }
        } else if (runtimeRecord && Number.isInteger(runtimeRecord.pid)) {
          launch.killInstances([runtimeRecord.pid]);
        }
      }
      return { ok: true, stoppedMode: effectiveMode, stoppedPid: runtimeRecord?.pid || null };
    }

    let stoppedPid = runtimeRecord?.pid || null;
    if (cli.found) {
      await runCli(cli, ['down'], 8000);
    }

    if (effectiveMode === 'gui') {
      const listBefore = await listProcessesFn();
      const procsBefore = pickTailscaleGuiProcesses(listBefore, { guiPath: gui.path, platform });
      if (procsBefore.length > 0) {
        stoppedPid = procsBefore[0].pid;
        if (platform === 'darwin') {
          await execFileFn('osascript', ['-e', 'tell application "Tailscale" to quit'], { timeout: 4000 });
          const deadline = Date.now() + 3500;
          let alive = true;
          while (Date.now() < deadline) {
            await sleep(250);
            const rem = pickTailscaleGuiProcesses(await listProcessesFn(), { guiPath: gui.path, platform });
            if (rem.length === 0) {
              alive = false;
              break;
            }
          }
          if (alive) {
            const rem = pickTailscaleGuiProcesses(await listProcessesFn(), { guiPath: gui.path, platform });
            if (rem.length > 0) {
              launch.killInstances(rem.map(p => p.pid));
            }
          }
        } else {
          launch.killInstances(procsBefore.map(p => p.pid));
        }
      }
    }

    return {
      ok: true,
      stoppedMode: effectiveMode,
      stoppedPid,
    };
  }

  async function toggleServe(tsCfg = {}, { enable } = {}) {
    invalidateProbeCache();
    const cli = detectCliFn(tsCfg.cliPath);
    if (!cli.found) {
      return { ok: false, errKey: 'err.tsCliMissing', reason: 'tailscale CLI not found' };
    }
    const servePort = Number(tsCfg.servePort) || DEFAULT_SERVE_PORT;
    const httpsPort = Number(tsCfg.serveHttpsPort) || DEFAULT_SERVE_HTTPS_PORT;

    const beforeRes = await runCli(cli, ['serve', 'status', '--json'], 4000);
    const beforeServe = parseServeStatusJson(beforeRes.stdout, servePort, httpsPort);
    const wantEnable = enable !== undefined ? Boolean(enable) : !beforeServe.active;

    const args = wantEnable
      ? ['serve', '--bg', `--https=${httpsPort}`, String(servePort)]
      : ['serve', `--https=${httpsPort}`, 'off'];

    const res = await runCli(cli, args, 10000);
    const afterRes = await runCli(cli, ['serve', 'status', '--json'], 4000);
    const afterServe = parseServeStatusJson(afterRes.stdout, servePort, httpsPort);

    if (!res.ok) {
      return {
        ok: false,
        enabled: wantEnable,
        serve: afterServe,
        reason: (res.stderr || res.stdout || 'tailscale serve failed').trim().slice(0, 240),
      };
    }

    return {
      ok: true,
      enabled: wantEnable,
      serve: afterServe,
      reason: '',
    };
  }

  async function openUi(tsCfg = {}) {
    if (tsCfg.mode === 'cli') {
      return { ok: false, errKey: 'err.tsCliModeNoUi' };
    }
    const gui = detectGuiFn(tsCfg.guiPath);
    if (gui.found) {
      const list = await listProcessesFn();
      const procs = pickTailscaleGuiProcesses(list, { guiPath: gui.path, platform });
      if (procs.length === 0) {
        try {
          await spawnGuiApp(gui);
        } catch (err) {
          return { ok: false, errKey: 'err.tsSpawnFail', reason: err.message };
        }
      }
    }
    if (openExternalFn) {
      await openExternalFn(ADMIN_CONSOLE_URL);
    }
    return { ok: true, url: ADMIN_CONSOLE_URL };
  }

  async function runTest(tsCfg = {}, runtimeRecord = null) {
    const status = await getStatus(tsCfg, runtimeRecord, null, { forceRefresh: true });
    const cli = detectCliFn(tsCfg.cliPath);
    const steps = [];

    // Step 1: Install & Daemon
    if (!status.cliDetected && !status.guiDetected) {
      steps.push({
        id: 'install',
        ok: false,
        warn: false,
        summary: 'Tailscale binary not found',
        detail: '',
      });
    } else if (status.daemonMissing) {
      steps.push({
        id: 'install',
        ok: false,
        warn: false,
        summary: 'tailscaled daemon unreachable',
        detail: status.cliPath,
      });
    } else {
      const verText = status.version ? `v${status.version}` : 'detected';
      steps.push({
        id: 'install',
        ok: true,
        warn: Boolean(status.versionWarning),
        summary: `Tailscale ${verText} · ${status.mode ? status.mode.toUpperCase() : status.configMode.toUpperCase()}`,
        detail: status.versionWarning ? 'CLI/daemon version mismatch' : (status.cliPath || status.guiPath),
      });
    }

    // Step 2: Tailnet & Serve
    if (!status.running) {
      steps.push({
        id: 'tailnet',
        ok: false,
        warn: false,
        summary: `BackendState=${status.backendState}`,
        detail: status.authUrl || 'not connected',
      });
    } else {
      const serveText = status.serve && status.serve.active
        ? `Serve ${status.serve.url} -> :${status.serve.targetPort}`
        : 'Serve off';
      steps.push({
        id: 'tailnet',
        ok: true,
        warn: false,
        summary: `${status.ipv4 || 'no IP'} · ${status.dnsName || 'Tailnet'} · ${status.onlinePeerCount} peer(s) online`,
        detail: serveText,
      });
    }

    // Step 3: Peer Ping
    let pingResult = null;
    let summary = '';
    const targetPeer = pickDefaultTestPeer(status.peers, tsCfg.testPeer);

    if (!status.running || !cli.found) {
      steps.push({
        id: 'ping',
        ok: false,
        warn: false,
        summary: 'Skipped (Tailscale not Running)',
        detail: '',
      });
      summary = `State: ${status.backendState}`;
    } else if (!targetPeer) {
      steps.push({
        id: 'ping',
        ok: false,
        warn: true,
        summary: 'No online peer found — set Test Peer in Config',
        detail: '',
      });
      summary = 'No online peer';
    } else {
      const pingRes = await runCli(cli, ['ping', '--c', '2', '--timeout', '4s', targetPeer], 12000);
      pingResult = parsePingOutput(pingRes.stdout, pingRes.stderr);
      if (pingResult.ok) {
        const isDirect = pingResult.kind === 'direct';
        steps.push({
          id: 'ping',
          ok: true,
          warn: !isDirect,
          summary: `${targetPeer} ${pingResult.routeLabel} · ${pingResult.rttMs}ms`,
          detail: pingResult.ip || '',
        });
        summary = isDirect
          ? `${targetPeer} direct ${pingResult.rttMs}ms`
          : `${targetPeer} ${pingResult.relay ? `relay(${pingResult.relay})` : pingResult.routeLabel} ${pingResult.rttMs}ms`;
      } else {
        steps.push({
          id: 'ping',
          ok: false,
          warn: false,
          summary: `${targetPeer} ping failed`,
          detail: pingResult.reason || '',
        });
        summary = `${targetPeer} ping failed`;
      }
    }

    const ok = steps.length === 3 && steps.every(s => s.ok);
    return {
      ok,
      steps,
      summary,
      status,
      pingResult,
      targetPeer,
    };
  }

  return {
    dataDir,
    getStatus,
    start,
    stop,
    toggleServe,
    openUi,
    runTest,
    clearCache: () => {
      cachedVer = null;
      cachedVerAt = 0;
      invalidateProbeCache();
    },
  };
}

module.exports = {
  DEFAULT_SERVE_PORT,
  DEFAULT_SERVE_HTTPS_PORT,
  ADMIN_CONSOLE_URL,
  MAC_EXTENSION_BUNDLE_ID,
  MAC_LOCALAPI_DIR,
  UNIX_LOCALAPI_SOCKETS,
  STATUS_CACHE_TTL_MS,
  detectGuiBinary,
  detectCliBinary,
  pickTailscaleGuiProcesses,
  isMacAppBundleCli,
  hasStandaloneTailscaled,
  discoverLocalApiEndpoint,
  requestLocalApi,
  parseVersionOutput,
  parseStatusJson,
  parseServeStatusJson,
  parsePingOutput,
  buildUpArgs,
  pickDefaultTestPeer,
  buildCleanCliEnv,
  createManager,
};
