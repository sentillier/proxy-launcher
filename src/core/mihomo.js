const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const DEFAULT_MIHOMO_PORT = 7890;
const DEFAULT_CTRL_PORT = 19090;
const METACUBEXD_ARCHIVE_URL = 'https://github.com/MetaCubeX/metacubexd/releases/latest/download/compressed-dist.tgz';
const ONLINE_METACUBEXD_BASE = 'https://metacubex.github.io/metacubexd';

const CONFLICT_TOP_KEYS = new Set([
  'port',
  'socks-port',
  'redir-port',
  'tproxy-port',
  'mixed-port',
  'allow-lan',
  'bind-address',
  'external-controller',
  'external-controller-tls',
  'external-controller-unix',
  'external-controller-pipe',
  'secret',
  'external-ui',
  'external-ui-name',
  'external-ui-url',
  'tun',
]);

function isClashVergePath(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const lower = filePath.toLowerCase();
  return lower.includes('clash verge')
    || lower.includes('clash-verge')
    || lower.includes('verge-mihomo');
}

function isRegularFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function generateSecret() {
  return `pl_${crypto.randomBytes(6).toString('hex')}`;
}

function defaultBinaryCandidates(platform = process.platform) {
  const home = os.homedir();
  if (platform === 'darwin') {
    return [
      '/opt/homebrew/bin/mihomo',
      '/usr/local/bin/mihomo',
      path.join(home, '.local', 'bin', 'mihomo'),
      path.join(home, 'bin', 'mihomo'),
    ];
  }
  if (platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    return [
      path.join(progFiles, 'mihomo', 'mihomo.exe'),
      path.join(localAppData, 'mihomo', 'mihomo.exe'),
      path.join(home, 'scoop', 'shims', 'mihomo.exe'),
      path.join(home, 'bin', 'mihomo.exe'),
    ];
  }
  return [
    '/usr/local/bin/mihomo',
    '/usr/bin/mihomo',
    path.join(home, '.local', 'bin', 'mihomo'),
  ];
}

function findInPath(binName = 'mihomo', platform = process.platform) {
  const cmd = platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(cmd, [binName], { encoding: 'utf8', timeout: 3000, windowsHide: true });
  if (r.status !== 0 || !r.stdout) return null;
  const lines = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  for (const p of lines) {
    if (!isClashVergePath(p) && isRegularFile(p)) return p;
  }
  return null;
}

function detectBinary(configuredPath, platform = process.platform) {
  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    if (isClashVergePath(trimmed)) {
      return { found: false, path: trimmed, source: 'rejected_clash_verge' };
    }
    if (isRegularFile(trimmed)) {
      return { found: true, path: trimmed, source: 'configured' };
    }
    return { found: false, path: trimmed, source: 'missing' };
  }

  for (const candidate of defaultBinaryCandidates(platform)) {
    if (!isClashVergePath(candidate) && isRegularFile(candidate)) {
      return { found: true, path: candidate, source: 'detected' };
    }
  }

  const fromPath = findInPath(platform === 'win32' ? 'mihomo.exe' : 'mihomo', platform);
  if (fromPath) {
    return { found: true, path: fromPath, source: 'path' };
  }

  return { found: false, path: '', source: 'missing' };
}

function validateSubscriptionYaml(text) {
  if (typeof text !== 'string') {
    return { ok: false, reason: 'Empty subscription content' };
  }
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) {
    return { ok: false, reason: 'Subscription YAML is empty' };
  }
  const lowerHead = clean.slice(0, 256).toLowerCase();
  if (lowerHead.startsWith('<!doctype') || lowerHead.startsWith('<html') || lowerHead.startsWith('<?xml')) {
    return { ok: false, reason: 'Received HTML/XML error page instead of Clash YAML' };
  }
  const hasClashSection = /^(proxies|proxy-providers|proxy-groups|rules|rule-providers)\s*:/m.test(clean);
  if (!hasClashSection) {
    return { ok: false, reason: 'Missing Clash YAML sections (proxies / proxy-providers / proxy-groups / rules)' };
  }
  return { ok: true };
}

function escapeYamlDoubleQuoted(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function stripConflictTopKeys(rawYaml) {
  const normalized = String(rawYaml || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const kept = [];
  let skippingBlock = false;
  let seenContent = false;

  for (const line of lines) {
    if (!seenContent && line.trim() === '---') {
      continue;
    }
    if (line.trim() !== '') {
      seenContent = true;
    }

    const isTopLevelNonComment = line.length > 0 && !/^\s/.test(line) && !line.startsWith('#');
    if (isTopLevelNonComment) {
      if (line === '...' || line === '---') {
        skippingBlock = false;
        continue;
      }
      const keyMatch = line.match(/^([A-Za-z0-9_.-]+)\s*:/);
      if (keyMatch) {
        const key = keyMatch[1].trim().toLowerCase();
        if (CONFLICT_TOP_KEYS.has(key)) {
          skippingBlock = true;
          continue;
        }
        skippingBlock = false;
      } else if (!line.startsWith('-')) {
        skippingBlock = false;
      }
    }

    if (skippingBlock) continue;
    kept.push(line);
  }

  return kept.join('\n').replace(/^\n+/, '');
}

function buildRuntimeYaml(rawYaml, {
  port = DEFAULT_MIHOMO_PORT,
  ctrlPort = DEFAULT_CTRL_PORT,
  secret = '',
  uiDirName = 'ui',
} = {}) {
  const safePort = Number.isInteger(Number(port)) && Number(port) > 0 ? Number(port) : DEFAULT_MIHOMO_PORT;
  const safeCtrlPort = Number.isInteger(Number(ctrlPort)) && Number(ctrlPort) > 0 ? Number(ctrlPort) : DEFAULT_CTRL_PORT;
  const body = stripConflictTopKeys(rawYaml);
  const headerLines = [
    '# Auto-generated by Proxy Launcher — source config is never modified',
    `mixed-port: ${safePort}`,
    'allow-lan: false',
    'bind-address: 127.0.0.1',
    `external-controller: 127.0.0.1:${safeCtrlPort}`,
    `secret: "${escapeYamlDoubleQuoted(secret)}"`,
    `external-ui: "${escapeYamlDoubleQuoted(uiDirName)}"`,
    'tun:',
    '  enable: false',
    '',
  ];
  return headerLines.join('\n') + body;
}

function fetchDirect(urlStr, {
  timeoutMs = 15000,
  maxRedirects = 5,
  headers = {},
  asBuffer = false,
} = {}) {
  return new Promise((resolve, reject) => {
    const visit = (currentUrl, remaining) => {
      let parsed;
      try {
        parsed = new URL(currentUrl);
      } catch {
        reject(new Error(`Invalid URL: ${currentUrl}`));
        return;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        reject(new Error(`Unsupported URL protocol: ${parsed.protocol}`));
        return;
      }

      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(parsed, {
        headers: {
          'User-Agent': 'clash.meta/mihomo',
          Accept: '*/*',
          ...headers,
        },
        timeout: timeoutMs,
      }, res => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          if (remaining <= 0) {
            reject(new Error('Too many redirects'));
            return;
          }
          let nextUrl;
          try {
            nextUrl = new URL(res.headers.location, parsed).toString();
          } catch {
            reject(new Error(`Invalid redirect location: ${res.headers.location}`));
            return;
          }
          visit(nextUrl, remaining - 1);
          return;
        }

        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (status < 200 || status >= 300) {
            reject(new Error(`HTTP ${status}`));
            return;
          }
          resolve({
            status,
            headers: res.headers,
            data: asBuffer ? buf : buf.toString('utf8'),
          });
        });
      });

      req.on('timeout', () => {
        req.destroy(new Error('Request timeout'));
      });
      req.on('error', err => reject(err));
    };

    visit(urlStr, maxRedirects);
  });
}

function requestController(ctrlPort, secret, method, apiPath, bodyObj = null, timeoutMs = 1500) {
  return new Promise(resolve => {
    const headers = {};
    if (secret) headers.Authorization = `Bearer ${secret}`;
    let payload = null;
    if (bodyObj !== null && bodyObj !== undefined) {
      payload = JSON.stringify(bodyObj);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request({
      hostname: '127.0.0.1',
      port: Number(ctrlPort),
      path: apiPath,
      method,
      headers,
      timeout: timeoutMs,
    }, res => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        const status = res.statusCode || 0;
        if (status >= 200 && status < 300) {
          let json = null;
          try { json = raw ? JSON.parse(raw) : {}; } catch { json = {}; }
          resolve({ ok: true, status, data: json, raw });
        } else {
          resolve({ ok: false, status, reason: `HTTP ${status}${raw ? `: ${raw.slice(0, 120)}` : ''}` });
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, reason: 'timeout' });
    });
    req.on('error', err => {
      resolve({ ok: false, reason: err.code || err.message || 'connection error' });
    });

    if (payload) req.write(payload);
    req.end();
  });
}

async function queryControllerVersion(ctrlPort, secret, timeoutMs = 1500) {
  const res = await requestController(ctrlPort, secret, 'GET', '/version', null, timeoutMs);
  if (!res.ok) return { ok: false, reason: res.reason };
  return {
    ok: true,
    version: (res.data && res.data.version) ? String(res.data.version) : 'mihomo',
  };
}

async function reloadControllerConfig(ctrlPort, secret, runtimeYamlPath, timeoutMs = 5000) {
  const res = await requestController(
    ctrlPort,
    secret,
    'PUT',
    '/configs?force=true',
    { path: runtimeYamlPath },
    timeoutMs,
  );
  if (!res.ok) return { ok: false, reason: res.reason };
  return { ok: true };
}

function hasLocalUi(dataDir) {
  return isRegularFile(path.join(dataDir, 'ui', 'index.html'));
}

function flattenSingleUiSubdir(uiDir) {
  if (isRegularFile(path.join(uiDir, 'index.html'))) return true;
  let entries;
  try {
    entries = fs.readdirSync(uiDir, { withFileTypes: true });
  } catch {
    return false;
  }
  const dirs = entries.filter(e => e.isDirectory());
  if (dirs.length !== 1) return false;
  const inner = path.join(uiDir, dirs[0].name);
  if (!isRegularFile(path.join(inner, 'index.html'))) return false;
  for (const item of fs.readdirSync(inner)) {
    fs.renameSync(path.join(inner, item), path.join(uiDir, item));
  }
  fs.rmdirSync(inner);
  return isRegularFile(path.join(uiDir, 'index.html'));
}

async function ensureLocalUi(dataDir, { archiveUrl = METACUBEXD_ARCHIVE_URL, timeoutMs = 20000 } = {}) {
  if (hasLocalUi(dataDir)) {
    return { ok: true, local: true, downloaded: false };
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const uiDir = path.join(dataDir, 'ui');
  const stageDir = path.join(dataDir, `.ui-stage-${Date.now()}`);
  const archiveFile = path.join(dataDir, `.ui-dist-${Date.now()}.tgz`);

  try {
    const res = await fetchDirect(archiveUrl, {
      timeoutMs,
      asBuffer: true,
      headers: { 'User-Agent': 'proxy-launcher' },
    });
    fs.writeFileSync(archiveFile, res.data);
    fs.mkdirSync(stageDir, { recursive: true });

    const tarRes = spawnSync('tar', ['-xzf', archiveFile, '-C', stageDir], {
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
    });
    if (tarRes.status !== 0) {
      throw new Error(tarRes.stderr || tarRes.error?.message || `tar exited with ${tarRes.status}`);
    }
    if (!flattenSingleUiSubdir(stageDir)) {
      throw new Error('Extracted Metacubexd archive is missing index.html');
    }

    fs.rmSync(uiDir, { recursive: true, force: true });
    fs.renameSync(stageDir, uiDir);
    return { ok: true, local: true, downloaded: true };
  } catch (err) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    return { ok: false, local: false, reason: err.message || String(err) };
  } finally {
    fs.rmSync(archiveFile, { force: true });
  }
}

function buildWebUiUrl({ ctrlPort = DEFAULT_CTRL_PORT, secret = '', local = true } = {}) {
  const port = Number(ctrlPort) || DEFAULT_CTRL_PORT;
  const params = new URLSearchParams({
    http: 'true',
    hostname: '127.0.0.1',
    port: String(port),
  });
  if (secret) params.set('secret', secret);
  const base = local ? `http://127.0.0.1:${port}/ui` : ONLINE_METACUBEXD_BASE;
  return `${base}/#/setup?${params.toString()}`;
}

function isPidAliveInList(pid, list, binPath) {
  if (!Number.isInteger(pid) || pid <= 0 || !Array.isArray(list)) return false;
  const hit = list.find(p => p && p.pid === pid);
  if (!hit) return false;
  if (binPath) {
    const base = path.basename(binPath).toLowerCase();
    return String(hit.name || '').toLowerCase() === base;
  }
  return String(hit.name || '').toLowerCase().includes('mihomo');
}

function createManager(dataDir) {
  const subPath = path.join(dataDir, 'subscription.yaml');
  const runtimePath = path.join(dataDir, 'runtime.yaml');
  const logPath = path.join(dataDir, 'mihomo.log');

  function readLogTail(maxLines = 12) {
    try {
      const text = fs.readFileSync(logPath, 'utf8');
      const lines = text.trim().split(/\r?\n/).filter(Boolean);
      return lines.slice(-maxLines).join('\n');
    } catch {
      return '';
    }
  }

  async function updateSubscription(mihomoCfg) {
    const url = typeof mihomoCfg?.subscriptionUrl === 'string' ? mihomoCfg.subscriptionUrl.trim() : '';
    if (!url) {
      throw new Error('Subscription URL is empty');
    }
    const res = await fetchDirect(url, { timeoutMs: 20000 });
    const valid = validateSubscriptionYaml(res.data);
    if (!valid.ok) {
      throw new Error(valid.reason);
    }
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(subPath, res.data, 'utf8');
    return {
      ok: true,
      bytes: Buffer.byteLength(res.data, 'utf8'),
      updatedAt: Date.now(),
      subPath,
    };
  }

  async function prepareRuntimeConfig(mihomoCfg) {
    const sourceType = mihomoCfg?.sourceType === 'file' ? 'file' : 'url';
    let rawYaml = '';

    if (sourceType === 'file') {
      const localPath = typeof mihomoCfg.localConfigPath === 'string' ? mihomoCfg.localConfigPath.trim() : '';
      if (!localPath || !isRegularFile(localPath)) {
        throw new Error('Local YAML file does not exist');
      }
      rawYaml = fs.readFileSync(localPath, 'utf8');
      const valid = validateSubscriptionYaml(rawYaml);
      if (!valid.ok) {
        throw new Error(valid.reason);
      }
    } else {
      if (!isRegularFile(subPath)) {
        await updateSubscription(mihomoCfg);
      }
      rawYaml = fs.readFileSync(subPath, 'utf8');
      const valid = validateSubscriptionYaml(rawYaml);
      if (!valid.ok) {
        throw new Error(valid.reason);
      }
    }

    const runtimeContent = buildRuntimeYaml(rawYaml, {
      port: mihomoCfg.port || DEFAULT_MIHOMO_PORT,
      ctrlPort: mihomoCfg.ctrlPort || DEFAULT_CTRL_PORT,
      secret: mihomoCfg.secret || '',
      uiDirName: 'ui',
    });

    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(runtimePath, runtimeContent, 'utf8');
    return { runtimePath, sourceType };
  }

  async function getStatus(mihomoCfg = {}, runtimeRecord = null, processList = null) {
    const bin = detectBinary(mihomoCfg.binPath);
    const port = Number(mihomoCfg.port) || DEFAULT_MIHOMO_PORT;
    const ctrlPort = Number(mihomoCfg.ctrlPort) || DEFAULT_CTRL_PORT;
    const secret = mihomoCfg.secret || '';
    const ctrl = await queryControllerVersion(ctrlPort, secret, 1000);

    let pid = null;
    if (ctrl.ok && runtimeRecord && Number.isInteger(runtimeRecord.pid)) {
      if (!processList || isPidAliveInList(runtimeRecord.pid, processList, bin.path)) {
        pid = runtimeRecord.pid;
      }
    }
    if (ctrl.ok && !pid && Array.isArray(processList)) {
      const base = bin.path ? path.basename(bin.path).toLowerCase() : 'mihomo';
      const match = processList.find(p => p && String(p.name || '').toLowerCase() === base && !isClashVergePath(p.comm));
      if (match) pid = match.pid;
    }

    return {
      running: ctrl.ok,
      pid,
      version: ctrl.ok ? ctrl.version : null,
      port,
      ctrlPort,
      binDetected: bin.found,
      binPath: bin.path,
      binSource: bin.source,
      localUiReady: hasLocalUi(dataDir),
      hasCachedSub: isRegularFile(subPath),
      sourceType: mihomoCfg.sourceType === 'file' ? 'file' : 'url',
      dataDir,
    };
  }

  async function start(mihomoCfg = {}) {
    const bin = detectBinary(mihomoCfg.binPath);
    if (!bin.found) {
      return {
        ok: false,
        errKey: bin.source === 'rejected_clash_verge' ? 'err.mihomoRejectedClashVerge' : 'err.mihomoBinMissing',
        binSource: bin.source,
      };
    }

    const port = Number(mihomoCfg.port) || DEFAULT_MIHOMO_PORT;
    const ctrlPort = Number(mihomoCfg.ctrlPort) || DEFAULT_CTRL_PORT;
    const secret = mihomoCfg.secret || '';

    const already = await queryControllerVersion(ctrlPort, secret, 1000);
    if (already.ok) {
      return {
        ok: true,
        alreadyRunning: true,
        pid: null,
        version: already.version,
        port,
        ctrlPort,
      };
    }

    try {
      await prepareRuntimeConfig(mihomoCfg);
    } catch (err) {
      return {
        ok: false,
        errKey: 'err.mihomoConfigFail',
        reason: err.message,
      };
    }

    fs.mkdirSync(dataDir, { recursive: true });
    let logFd = null;
    try {
      logFd = fs.openSync(logPath, 'w');
    } catch (err) {
      return { ok: false, errKey: 'err.mihomoSpawnFail', reason: err.message };
    }

    let child;
    try {
      child = spawn(bin.path, ['-d', dataDir, '-f', runtimePath], {
        cwd: dataDir,
        detached: true,
        stdio: ['ignore', logFd, logFd],
        windowsHide: true,
      });
    } catch (err) {
      try { fs.closeSync(logFd); } catch { /* ignore */ }
      return { ok: false, errKey: 'err.mihomoSpawnFail', reason: err.message };
    }
    try { fs.closeSync(logFd); } catch { /* ignore */ }

    let spawnError = null;
    let exitInfo = null;
    child.on('error', err => { spawnError = err; });
    child.on('exit', (code, signal) => { exitInfo = { code, signal }; });
    child.unref();

    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      if (spawnError) {
        return { ok: false, errKey: 'err.mihomoSpawnFail', reason: spawnError.message };
      }
      if (exitInfo) {
        return {
          ok: false,
          errKey: 'err.mihomoEarlyExit',
          reason: readLogTail(8) || `exit code ${exitInfo.code ?? exitInfo.signal}`,
        };
      }
      const probe = await queryControllerVersion(ctrlPort, secret, 700);
      if (probe.ok) {
        return {
          ok: true,
          alreadyRunning: false,
          pid: child.pid,
          version: probe.version,
          port,
          ctrlPort,
          at: Date.now(),
          bootAt: Date.now() - os.uptime() * 1000,
        };
      }
      await new Promise(r => setTimeout(r, 250));
    }

    try { if (child.pid) process.kill(child.pid, 'SIGTERM'); } catch { /* ignore */ }
    return {
      ok: false,
      errKey: 'err.mihomoCtrlTimeout',
      reason: readLogTail(8) || `127.0.0.1:${ctrlPort} did not respond in time`,
    };
  }

  async function stop(mihomoCfg = {}, runtimeRecord = null, { sync = false } = {}) {
    const pid = runtimeRecord && Number.isInteger(runtimeRecord.pid) ? runtimeRecord.pid : null;
    const ctrlPort = Number(mihomoCfg.ctrlPort) || DEFAULT_CTRL_PORT;
    const secret = mihomoCfg.secret || '';

    if (pid && pid !== process.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { encoding: 'utf8', windowsHide: true });
      } else {
        try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
      }
    }

    if (sync) return { ok: true, stoppedPid: pid };

    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const ctrl = await queryControllerVersion(ctrlPort, secret, 500);
      if (!ctrl.ok) break;
      await new Promise(r => setTimeout(r, 200));
    }
    return { ok: true, stoppedPid: pid };
  }

  async function reloadOrRestart(mihomoCfg = {}, runtimeRecord = null) {
    const ctrlPort = Number(mihomoCfg.ctrlPort) || DEFAULT_CTRL_PORT;
    const secret = mihomoCfg.secret || '';

    await prepareRuntimeConfig(mihomoCfg);
    const ctrl = await queryControllerVersion(ctrlPort, secret, 1000);
    if (ctrl.ok) {
      const reloaded = await reloadControllerConfig(ctrlPort, secret, runtimePath, 5000);
      if (reloaded.ok) {
        return { ok: true, reloaded: true, version: ctrl.version };
      }
    }

    await stop(mihomoCfg, runtimeRecord);
    return start(mihomoCfg);
  }

  return {
    dataDir,
    subPath,
    runtimePath,
    logPath,
    readLogTail,
    updateSubscription,
    prepareRuntimeConfig,
    getStatus,
    start,
    stop,
    reloadOrRestart,
  };
}

module.exports = {
  DEFAULT_MIHOMO_PORT,
  DEFAULT_CTRL_PORT,
  METACUBEXD_ARCHIVE_URL,
  ONLINE_METACUBEXD_BASE,
  CONFLICT_TOP_KEYS,
  isClashVergePath,
  generateSecret,
  defaultBinaryCandidates,
  detectBinary,
  validateSubscriptionYaml,
  stripConflictTopKeys,
  buildRuntimeYaml,
  fetchDirect,
  queryControllerVersion,
  reloadControllerConfig,
  hasLocalUi,
  ensureLocalUi,
  buildWebUiUrl,
  createManager,
};
