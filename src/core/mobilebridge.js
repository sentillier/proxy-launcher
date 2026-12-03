const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn, spawnSync, execFile } = require('child_process');
const launch = require('./launch');

const DEFAULT_PORT = 58470;
const DEFAULT_LAUNCH_LABEL = 'dev.agmobile.bridge';
const MIN_NODE_MAJOR = 22;
const DETECT_CACHE_TTL_MS = 15000;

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

function expandHome(rawPath, homeDir = os.homedir()) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return homeDir;
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(homeDir, trimmed.slice(2));
  }
  return trimmed;
}

function resolveStateDir(configuredStateDir, homeDir = os.homedir(), env = process.env) {
  const expanded = expandHome(configuredStateDir, homeDir);
  if (expanded) return path.resolve(expanded);
  if (env && env.AG_MOBILE_STATE_DIR && String(env.AG_MOBILE_STATE_DIR).trim()) {
    return path.resolve(expandHome(String(env.AG_MOBILE_STATE_DIR), homeDir));
  }
  return path.join(homeDir, '.gemini', 'ag-mobile-bridge');
}

function getLaunchAgentPlistPath(homeDir = os.homedir(), env = process.env) {
  const agentsDir = path.join(homeDir, 'Library', 'LaunchAgents');
  if (env && env.AG_MOBILE_LAUNCH_LABEL && String(env.AG_MOBILE_LAUNCH_LABEL).trim()) {
    const label = String(env.AG_MOBILE_LAUNCH_LABEL).trim();
    return { label, path: path.join(agentsDir, `${label}.plist`) };
  }
  try {
    if (isDir(agentsDir)) {
      const existing = fs
        .readdirSync(agentsDir)
        .find(name => name === `${DEFAULT_LAUNCH_LABEL}.plist` || name.endsWith('.ag-mobile-bridge.plist'));
      if (existing) {
        return {
          label: existing.replace(/\.plist$/, ''),
          path: path.join(agentsDir, existing),
        };
      }
    }
  } catch { /* ignore */ }
  return {
    label: DEFAULT_LAUNCH_LABEL,
    path: path.join(agentsDir, `${DEFAULT_LAUNCH_LABEL}.plist`),
  };
}

function getSystemdUnitPath(homeDir = os.homedir()) {
  return path.join(homeDir, '.config', 'systemd', 'user', 'ag-mobile-bridge.service');
}

function getAgentInfo(platform = process.platform, homeDir = os.homedir(), env = process.env) {
  if (platform === 'darwin') {
    const info = getLaunchAgentPlistPath(homeDir, env);
    return { supported: true, kind: 'launchagent', label: info.label, path: info.path };
  }
  if (platform === 'linux') {
    return {
      supported: true,
      kind: 'systemd',
      label: 'ag-mobile-bridge.service',
      path: getSystemdUnitPath(homeDir),
    };
  }
  return { supported: false, kind: null, label: null, path: '' };
}

function parseNodeVersion(rawText) {
  const m = String(rawText || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!m) {
    return { raw: String(rawText || '').trim(), major: 0, minor: 0, patch: 0, ok: false };
  }
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  return {
    raw: `v${major}.${minor}.${patch}`,
    major,
    minor,
    patch,
    ok: major >= MIN_NODE_MAJOR,
  };
}

function isElectronExecutable(binPath) {
  if (!binPath || typeof binPath !== 'string') return false;
  const norm = binPath.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(norm);
  if (base === 'electron' || base === 'electron.exe' || base.includes('proxy launcher') || base.includes('proxy-launcher')) {
    return true;
  }
  if (norm.includes('electron.app/contents/macos/') || norm.includes('/electron/dist/')) {
    return true;
  }
  return false;
}

function parsePlistProgramNode(xmlText) {
  if (!xmlText || typeof xmlText !== 'string') return null;
  const m = xmlText.match(/<key>\s*ProgramArguments\s*<\/key>\s*<array>([\s\S]*?)<\/array>/i);
  if (!m) return null;
  const first = m[1].match(/<string>([^<]+)<\/string>/i);
  return first ? first[1].trim() : null;
}

function buildEnrichedEnv({ stateDir, baseEnv = process.env, homeDir = os.homedir(), platform = process.platform } = {}) {
  const env = { ...(baseEnv || {}) };
  delete env.ELECTRON_RUN_AS_NODE;
  env.AG_MOBILE_BRIDGE_CHILD = '0';

  if (platform !== 'win32') {
    const preferred = [
      path.join(homeDir, '.local', 'bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
      '/usr/sbin',
      '/sbin',
    ];
    const existing = String(env.PATH || '').split(':').filter(Boolean);
    env.PATH = Array.from(new Set([...preferred, ...existing])).join(':');
  }

  if (stateDir) {
    env.AG_MOBILE_STATE_DIR = stateDir;
  }
  return env;
}

function buildServeArgs(entryScript, mbCfg = {}) {
  const port = Number.isInteger(Number(mbCfg.port)) && Number(mbCfg.port) >= 1024 && Number(mbCfg.port) <= 65535
    ? Number(mbCfg.port)
    : DEFAULT_PORT;
  const args = [entryScript, 'serve', '--port', String(port)];
  if (mbCfg.allowSleep) {
    args.push('--allow-sleep');
  }
  return args;
}

function readBridgeConfigSafe(stateDir) {
  const configPath = path.join(stateDir, 'config.json');
  if (!isRegularFile(configPath)) {
    return {
      exists: false,
      configPath,
      port: DEFAULT_PORT,
      hostName: '',
      namedTunnelConfigured: false,
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const port = Number.isInteger(Number(raw.port)) && Number(raw.port) >= 1024 && Number(raw.port) <= 65535
      ? Number(raw.port)
      : DEFAULT_PORT;
    return {
      exists: true,
      configPath,
      port,
      hostName: typeof raw.hostName === 'string' ? raw.hostName : '',
      namedTunnelConfigured: Boolean(raw.cloudflareTunnelToken && raw.funnelUrlOverride),
    };
  } catch {
    return {
      exists: true,
      configPath,
      port: DEFAULT_PORT,
      hostName: '',
      namedTunnelConfigured: false,
    };
  }
}

function queryNodeVersionSync(nodeBin, env) {
  try {
    const r = spawnSync(nodeBin, ['-v'], {
      encoding: 'utf8',
      timeout: 2500,
      env,
      windowsHide: true,
    });
    if (r.status !== 0) return null;
    return parseNodeVersion(r.stdout || r.stderr || '');
  } catch {
    return null;
  }
}

function collectNvmNodeCandidates(homeDir, platform) {
  if (platform === 'win32') return [];
  const candidates = [];
  const nvmDir = path.join(homeDir, '.nvm', 'versions', 'node');
  try {
    if (isDir(nvmDir)) {
      const dirs = fs.readdirSync(nvmDir)
        .filter(d => /^v?\d+/.test(d))
        .sort((a, b) => {
          const pa = parseNodeVersion(a);
          const pb = parseNodeVersion(b);
          if (pb.major !== pa.major) return pb.major - pa.major;
          if (pb.minor !== pa.minor) return pb.minor - pa.minor;
          return pb.patch - pa.patch;
        });
      for (const d of dirs) {
        candidates.push(path.join(nvmDir, d, 'bin', 'node'));
      }
    }
  } catch { /* ignore */ }
  candidates.push(path.join(homeDir, '.volta', 'bin', 'node'));
  candidates.push(path.join(homeDir, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node'));
  return candidates;
}

function findInPathWithEnv(binName, platform, env) {
  const cmd = platform === 'win32' ? 'where' : 'which';
  try {
    const r = spawnSync(cmd, [binName], {
      encoding: 'utf8',
      timeout: 2500,
      env,
      windowsHide: true,
    });
    if (r.status !== 0 || !r.stdout) return [];
    return r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function detectNodeBinary(configuredPath, {
  platform = process.platform,
  homeDir = os.homedir(),
  plistPath = '',
  env = process.env,
  queryVersion = null,
} = {}) {
  const enrichedEnv = buildEnrichedEnv({ baseEnv: env, homeDir, platform });
  const checkVersion = queryVersion || (bin => queryNodeVersionSync(bin, enrichedEnv));

  const tryCandidate = (candPath, source) => {
    const expanded = expandHome(candPath, homeDir);
    if (!expanded) return null;
    if (isElectronExecutable(expanded)) {
      return { found: false, ok: false, path: expanded, version: '', major: 0, source: 'rejected_electron', reason: 'electron_binary' };
    }
    if (!isRegularFile(expanded)) return null;
    const ver = checkVersion(expanded);
    if (!ver || !ver.major) return null;
    return {
      found: true,
      ok: ver.ok,
      path: expanded,
      version: ver.raw,
      major: ver.major,
      source,
      reason: ver.ok ? null : 'version_too_old',
    };
  };

  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    const expanded = expandHome(trimmed, homeDir);
    if (isElectronExecutable(expanded)) {
      return { found: false, ok: false, path: expanded, version: '', major: 0, source: 'rejected_electron', reason: 'electron_binary' };
    }
    const res = tryCandidate(expanded, 'configured');
    if (res) return res;
    return { found: false, ok: false, path: expanded, version: '', major: 0, source: 'missing', reason: 'not_found' };
  }

  const ordered = [];
  if (platform === 'darwin' && plistPath && isRegularFile(plistPath)) {
    try {
      const fromPlist = parsePlistProgramNode(fs.readFileSync(plistPath, 'utf8'));
      if (fromPlist) ordered.push({ path: fromPlist, source: 'plist' });
    } catch { /* ignore */ }
  }

  if (platform === 'darwin') {
    ordered.push(
      { path: '/opt/homebrew/bin/node', source: 'detected' },
      { path: '/usr/local/bin/node', source: 'detected' },
      { path: '/usr/bin/node', source: 'detected' },
    );
  } else if (platform === 'win32') {
    const progFiles = (env && env.ProgramFiles) || 'C:\\Program Files';
    ordered.push({ path: path.join(progFiles, 'nodejs', 'node.exe'), source: 'detected' });
  } else {
    ordered.push(
      { path: '/usr/local/bin/node', source: 'detected' },
      { path: '/usr/bin/node', source: 'detected' },
    );
  }

  for (const p of collectNvmNodeCandidates(homeDir, platform)) {
    ordered.push({ path: p, source: 'detected' });
  }
  for (const p of findInPathWithEnv('node', platform, enrichedEnv)) {
    ordered.push({ path: p, source: 'path' });
  }

  const seen = new Set();
  let tooOldFallback = null;
  for (const item of ordered) {
    const expanded = expandHome(item.path, homeDir);
    if (!expanded || seen.has(expanded)) continue;
    seen.add(expanded);
    const res = tryCandidate(expanded, item.source);
    if (!res) continue;
    if (res.ok) return res;
    if (res.found && !tooOldFallback) tooOldFallback = res;
  }

  if (tooOldFallback) return tooOldFallback;
  return { found: false, ok: false, path: '', version: '', major: 0, source: 'missing', reason: 'not_found' };
}

function detectEntryScript(configuredPath, {
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
} = {}) {
  const trimmed = typeof configuredPath === 'string' ? configuredPath.trim() : '';
  if (trimmed) {
    const expanded = expandHome(trimmed, homeDir);
    return {
      found: isRegularFile(expanded),
      path: expanded,
      source: isRegularFile(expanded) ? 'configured' : 'missing',
    };
  }

  const defaultScript = path.join(homeDir, '.local', 'share', 'ag-mobile-bridge', 'bin', 'ag-mobile-bridge.mjs');
  if (isRegularFile(defaultScript)) {
    return { found: true, path: defaultScript, source: 'detected' };
  }

  const enrichedEnv = buildEnrichedEnv({ baseEnv: env, homeDir, platform });
  for (const p of findInPathWithEnv('ag-mobile-bridge', platform, enrichedEnv)) {
    if (isRegularFile(p)) {
      let resolved = p;
      try { resolved = fs.realpathSync(p); } catch { /* keep p */ }
      return { found: true, path: resolved, source: 'path' };
    }
  }

  return { found: false, path: defaultScript, source: 'missing' };
}

function sanitizeHealthPayload(raw) {
  if (!raw || typeof raw !== 'object' || raw.ok !== true) return null;
  if (raw.service && raw.service !== 'ag-mobile-bridge') return null;
  return {
    ok: true,
    service: 'ag-mobile-bridge',
    version: typeof raw.version === 'string' ? raw.version : '',
    hostName: typeof raw.hostName === 'string' ? raw.hostName : '',
    port: Number.isInteger(Number(raw.port)) ? Number(raw.port) : null,
    lanUrl: typeof raw.lanUrl === 'string' ? raw.lanUrl : null,
    tailscaleUrl: typeof raw.tailscaleUrl === 'string' ? raw.tailscaleUrl : null,
    funnelUrl: typeof raw.funnelUrl === 'string' ? raw.funnelUrl : null,
    tunnelVerified: Boolean(raw.tunnelVerified),
    rendezvousAccepted: Boolean(raw.rendezvousAccepted),
    rendezvousSynced: Boolean(raw.rendezvousSynced),
    acpReady: Boolean(raw.acpReady),
    inFlightCount: Number.isFinite(Number(raw.inFlightCount)) ? Number(raw.inFlightCount) : 0,
  };
}

function sanitizeDoctorReport(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    ok: Boolean(raw.ok),
    platform: typeof raw.platform === 'string' ? raw.platform : process.platform,
    daemonRunning: Boolean(raw.daemonRunning),
    launchAgentInstalled: Boolean(raw.launchAgentInstalled),
    stateDir: typeof raw.stateDir === 'string' ? raw.stateDir : '',
    port: Number.isInteger(Number(raw.port)) ? Number(raw.port) : DEFAULT_PORT,
    lanUrl: typeof raw.lanUrl === 'string' ? raw.lanUrl : null,
    tailscaleUrl: typeof raw.tailscaleUrl === 'string' ? raw.tailscaleUrl : null,
    funnelUrl: typeof raw.funnelUrl === 'string' ? raw.funnelUrl : null,
    namedTunnelConfigured: Boolean(raw.namedTunnelConfigured),
    desktopLauncher: typeof raw.desktopLauncher === 'string' ? raw.desktopLauncher : null,
    agyBin: typeof raw.agyBin === 'string' ? raw.agyBin : '',
    agyExists: Boolean(raw.agyExists),
    proxyMode: typeof raw.proxyMode === 'string' ? raw.proxyMode : 'direct',
    sqliteReadonlyCount: Number.isFinite(Number(raw.sqliteReadonlyCount)) ? Number(raw.sqliteReadonlyCount) : 0,
  };
}

function probeHealth(port, timeoutMs = 1000) {
  const p = Number(port);
  if (!Number.isInteger(p) || p < 1 || p > 65535) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    const done = val => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const req = http.request({
      host: '127.0.0.1',
      port: p,
      path: '/api/health',
      method: 'GET',
      headers: { Accept: 'application/json' },
    }, res => {
      if (res.statusCode !== 200) {
        res.resume();
        done(null);
        return;
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          done(sanitizeHealthPayload(parsed));
        } catch {
          done(null);
        }
      });
      res.on('error', () => done(null));
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      done(null);
    });
    req.on('error', () => done(null));
    req.end();
  });
}

function isCandidateBridgeProc(p, selfPid = process.pid) {
  if (!p || !Number.isInteger(p.pid) || p.pid <= 0 || p.pid === selfPid) return false;
  const name = String(p.name || '').toLowerCase();
  const comm = String(p.comm || '').toLowerCase();
  return name === 'node'
    || name === 'node.exe'
    || name === 'cloudflared'
    || name === 'cloudflared.exe'
    || name === 'caffeinate'
    || comm.includes('ag-mobile-bridge');
}

function pickMobileBridgeProcesses(procList, argsMap, { entryScript = '', port = DEFAULT_PORT, selfPid = process.pid } = {}) {
  const daemonProcs = [];
  const scriptBase = entryScript ? path.basename(entryScript).toLowerCase() : 'ag-mobile-bridge.mjs';

  for (const p of (procList || [])) {
    if (!p || p.pid === selfPid) continue;
    const cmdLine = String((argsMap && argsMap.get(p.pid)) || p.comm || '').toLowerCase();
    const mentionsBridge = cmdLine.includes('ag-mobile-bridge') || (scriptBase && cmdLine.includes(scriptBase));
    if (!mentionsBridge) continue;
    // Only match the running `serve` daemon, never helper commands like install-agent / doctor.
    if (/\bserve\b/.test(cmdLine) && !/\b(install-agent|uninstall-agent|doctor|pair|pin)\b/.test(cmdLine)) {
      daemonProcs.push({
        pid: p.pid,
        ppid: p.ppid,
        cmdLine: String((argsMap && argsMap.get(p.pid)) || p.comm || ''),
        allowSleep: /\s--allow-sleep(\s|$)/.test(cmdLine),
      });
    }
  }

  const daemonPidSet = new Set(daemonProcs.map(d => d.pid));
  const cloudflaredPids = [];
  const caffeinatePids = [];

  for (const p of (procList || [])) {
    if (!p || p.pid === selfPid) continue;
    const name = String(p.name || '').toLowerCase();
    const cmdLine = String((argsMap && argsMap.get(p.pid)) || p.comm || '');
    if (name === 'cloudflared' || name === 'cloudflared.exe') {
      if (daemonPidSet.has(p.ppid) || cmdLine.includes(`127.0.0.1:${port}`)) {
        cloudflaredPids.push(p.pid);
      }
    } else if (name === 'caffeinate') {
      if (daemonPidSet.has(p.ppid) || daemonProcs.some(d => cmdLine.includes(`-w ${d.pid}`))) {
        caffeinatePids.push(p.pid);
      }
    }
  }

  return {
    daemonProcs,
    daemonPids: daemonProcs.map(d => d.pid),
    cloudflaredPids,
    caffeinatePids,
  };
}

function classifyBridgeState({ running, agentInstalled, runtimeRecord, daemonPid, bootAtNow = bootTime() }) {
  if (running && agentInstalled) {
    return { state: 'ok', source: 'launchagent', launchType: 'launchagent' };
  }
  if (running && !agentInstalled) {
    const matchesRuntime = Boolean(
      runtimeRecord
      && Number.isInteger(runtimeRecord.pid)
      && daemonPid
      && runtimeRecord.pid === daemonPid
      && (!runtimeRecord.bootAt || Math.abs(bootAtNow - runtimeRecord.bootAt) < 3600 * 1000),
    );
    return {
      state: 'ok',
      source: matchesRuntime ? 'managed' : 'external',
      launchType: 'serve',
    };
  }
  if (!running && agentInstalled) {
    return { state: 'fail', source: 'launchagent', launchType: 'launchagent' };
  }
  return { state: 'idle', source: null, launchType: null };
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

function readTail(filePath, maxBytes = 1200) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size <= 0) return '';
    const start = Math.max(0, st.size - maxBytes);
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(st.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf.toString('utf8').trim();
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

function killPidBestEffort(pid, signal = 'SIGTERM', platform = process.platform) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0 || n === process.pid) return;
  if (platform === 'win32') {
    spawnSync('taskkill', ['/F', '/T', '/PID', String(n)], { encoding: 'utf8', windowsHide: true });
    return;
  }
  try {
    process.kill(n, signal);
  } catch { /* already gone */ }
}

function createManager(dataDir, deps = {}) {
  const platform = deps.platform || process.platform;
  const homeDir = deps.homeDir || os.homedir();
  const env = deps.env || process.env;
  const listProcessesFn = deps.listProcesses || launch.listProcesses;
  const getProcessArgsFn = deps.getProcessArgs || (pids => launch.getProcessArgs(pids, platform));
  const probeHealthFn = deps.probeHealth || probeHealth;
  const execFileFn = deps.execFile || execFileAsync;
  const spawnFn = deps.spawn || spawn;
  const detectNodeFn = deps.detectNodeBinary || detectNodeBinary;
  const detectScriptFn = deps.detectEntryScript || detectEntryScript;
  const agentInfoFn = deps.getAgentInfo || (() => getAgentInfo(platform, homeDir, env));
  const fileExistsFn = deps.fileExists || isRegularFile;

  let detectCache = null;

  function resolveEnvAndBins(mbCfg = {}, { force = false } = {}) {
    const stateDir = resolveStateDir(mbCfg.stateDir, homeDir, env);
    const agent = agentInfoFn();
    const cacheKey = `${mbCfg.nodePath || ''}|${mbCfg.entryScript || ''}|${agent.path || ''}|${stateDir}`;
    const now = Date.now();
    if (!force && detectCache && detectCache.key === cacheKey && (now - detectCache.at) < DETECT_CACHE_TTL_MS) {
      return detectCache.value;
    }

    const nodeInfo = detectNodeFn(mbCfg.nodePath, {
      platform,
      homeDir,
      plistPath: agent.kind === 'launchagent' ? agent.path : '',
      env,
    });
    const scriptInfo = detectScriptFn(mbCfg.entryScript, {
      platform,
      homeDir,
      env,
    });
    const bridgeCfg = readBridgeConfigSafe(stateDir);
    const value = { stateDir, agent, nodeInfo, scriptInfo, bridgeCfg };
    detectCache = { key: cacheKey, at: now, value };
    return value;
  }

  function resolveEffectivePort(mbCfg, bridgeCfg) {
    const cfgPort = Number(mbCfg && mbCfg.port);
    if (Number.isInteger(cfgPort) && cfgPort >= 1024 && cfgPort <= 65535) return cfgPort;
    if (bridgeCfg && Number.isInteger(bridgeCfg.port)) return bridgeCfg.port;
    return DEFAULT_PORT;
  }

  async function inspectProcesses(procList, entryScript, port) {
    const list = Array.isArray(procList) ? procList : await listProcessesFn();
    const candPids = list.filter(p => isCandidateBridgeProc(p)).map(p => p.pid);
    const argsMap = candPids.length ? await getProcessArgsFn(candPids) : new Map();
    return pickMobileBridgeProcesses(list, argsMap, { entryScript, port });
  }

  async function getStatus(mbCfg = {}, runtimeRecord = null, procList = null, { skipHealth = false, forceDetect = false } = {}) {
    const { stateDir, agent, nodeInfo, scriptInfo, bridgeCfg } = resolveEnvAndBins(mbCfg, { force: forceDetect });
    const configuredLaunchMode = mbCfg.launchMode === 'launchagent' ? 'launchagent' : 'serve';
    const port = resolveEffectivePort(mbCfg, bridgeCfg);
    const agentInstalled = Boolean(agent.supported && agent.path && fileExistsFn(agent.path));

    if (skipHealth) {
      return {
        skipped: true,
        running: false,
        state: 'idle',
        source: null,
        launchType: null,
        configuredLaunchMode,
        agentInstalled,
        agentSupported: agent.supported,
        agentPath: agent.path,
        pid: null,
        cloudflaredPid: null,
        cloudflaredRunning: false,
        caffeinateRunning: false,
        allowSleepActive: Boolean(mbCfg.allowSleep),
        port,
        hostName: bridgeCfg.hostName || '',
        version: '',
        lanUrl: null,
        tailscaleUrl: null,
        funnelUrl: null,
        tunnelVerified: false,
        rendezvousSynced: false,
        acpReady: false,
        inFlightCount: 0,
        stateDir,
        bridgeConfigExists: bridgeCfg.exists,
        nodeDetected: nodeInfo.found,
        nodeOk: nodeInfo.ok,
        nodePath: nodeInfo.path,
        nodeVersion: nodeInfo.version,
        nodeReason: nodeInfo.reason,
        scriptDetected: scriptInfo.found,
        scriptPath: scriptInfo.path,
        configMismatch: false,
      };
    }

    const [health, procs] = await Promise.all([
      probeHealthFn(port, 1000),
      inspectProcesses(procList, scriptInfo.path, port),
    ]);

    const daemonProc = procs.daemonProcs[0] || null;
    const daemonPid = daemonProc ? daemonProc.pid : null;
    const running = Boolean(health && health.ok);
    const cls = classifyBridgeState({
      running,
      agentInstalled,
      runtimeRecord,
      daemonPid,
    });
    const configMismatch = Boolean(
      running
      && cls.launchType
      && cls.launchType !== configuredLaunchMode,
    );

    return {
      skipped: false,
      running,
      state: cls.state,
      source: cls.source,
      launchType: cls.launchType,
      configuredLaunchMode,
      agentInstalled,
      agentSupported: agent.supported,
      agentPath: agent.path,
      pid: daemonPid,
      cloudflaredPid: procs.cloudflaredPids[0] || null,
      cloudflaredRunning: procs.cloudflaredPids.length > 0,
      caffeinateRunning: procs.caffeinatePids.length > 0,
      allowSleepActive: daemonProc ? daemonProc.allowSleep : Boolean(mbCfg.allowSleep),
      port: (health && health.port) || port,
      hostName: (health && health.hostName) || bridgeCfg.hostName || '',
      version: (health && health.version) || '',
      lanUrl: (health && health.lanUrl) || null,
      tailscaleUrl: (health && health.tailscaleUrl) || null,
      funnelUrl: (health && health.funnelUrl) || null,
      tunnelVerified: Boolean(health && health.tunnelVerified),
      rendezvousSynced: Boolean(health && health.rendezvousSynced),
      acpReady: Boolean(health && health.acpReady),
      inFlightCount: (health && health.inFlightCount) || 0,
      stateDir,
      bridgeConfigExists: bridgeCfg.exists,
      nodeDetected: nodeInfo.found,
      nodeOk: nodeInfo.ok,
      nodePath: nodeInfo.path,
      nodeVersion: nodeInfo.version,
      nodeReason: nodeInfo.reason,
      scriptDetected: scriptInfo.found,
      scriptPath: scriptInfo.path,
      configMismatch,
    };
  }

  function validatePrereqs(mbCfg) {
    const resolved = resolveEnvAndBins(mbCfg, { force: true });
    if (!resolved.nodeInfo.found) {
      return {
        ok: false,
        errKey: resolved.nodeInfo.reason === 'electron_binary' ? 'err.mbNodeElectron' : 'err.mbNodeMissing',
        resolved,
      };
    }
    if (!resolved.nodeInfo.ok) {
      return {
        ok: false,
        errKey: 'err.mbNodeTooOld',
        reason: `detected ${resolved.nodeInfo.version || 'unknown'}, need >= v${MIN_NODE_MAJOR}`,
        resolved,
      };
    }
    if (!resolved.scriptInfo.found) {
      return {
        ok: false,
        errKey: 'err.mbScriptMissing',
        resolved,
      };
    }
    return { ok: true, resolved };
  }

  async function start(mbCfg = {}, runtimeRecord = null) {
    const check = validatePrereqs(mbCfg);
    if (!check.ok) return { ok: false, errKey: check.errKey, reason: check.reason };
    const { stateDir, agent, nodeInfo, scriptInfo, bridgeCfg } = check.resolved;
    const launchMode = mbCfg.launchMode === 'launchagent' ? 'launchagent' : 'serve';
    const port = resolveEffectivePort(mbCfg, bridgeCfg);

    if (launchMode === 'launchagent' && !agent.supported) {
      return { ok: false, errKey: 'err.mbAgentUnsupported' };
    }

    const cur = await getStatus(mbCfg, runtimeRecord, null, { forceDetect: true });
    if (cur.running && !cur.configMismatch) {
      return {
        ok: true,
        alreadyRunning: true,
        pid: cur.pid,
        launchMode: cur.launchType || launchMode,
        port: cur.port,
      };
    }
    if (cur.running || cur.agentInstalled) {
      await stop(mbCfg, runtimeRecord);
    }

    const enrichedEnv = buildEnrichedEnv({ stateDir, baseEnv: env, homeDir, platform });

    if (launchMode === 'launchagent') {
      const res = await execFileFn(
        nodeInfo.path,
        [scriptInfo.path, 'install-agent', '--port', String(port)],
        { env: enrichedEnv, timeout: 35000 },
      );
      if (!res.ok) {
        return {
          ok: false,
          errKey: 'err.mbInstallAgentFail',
          reason: (res.stderr || res.stdout || (res.error && res.error.message) || 'install-agent failed').trim().slice(0, 260),
        };
      }
      const health = await probeHealthFn(port, 1500);
      if (!health || !health.ok) {
        return { ok: false, errKey: 'err.mbHealthTimeout', reason: `port ${port} not responding` };
      }
      const procs = await inspectProcesses(null, scriptInfo.path, port);
      return {
        ok: true,
        alreadyRunning: false,
        pid: procs.daemonPids[0] || null,
        launchMode: 'launchagent',
        port: health.port || port,
        at: Date.now(),
        bootAt: bootTime(),
      };
    }

    // serve mode: managed detached process without writing LaunchAgent plist
    const logsDir = path.join(stateDir, 'logs');
    let outPath = path.join(logsDir, 'stdout.log');
    let errPath = path.join(logsDir, 'stderr.log');
    try {
      fs.mkdirSync(logsDir, { recursive: true, mode: 0o700 });
    } catch {
      fs.mkdirSync(dataDir, { recursive: true });
      outPath = path.join(dataDir, 'stdout.log');
      errPath = path.join(dataDir, 'stderr.log');
    }

    let outFd = null;
    let errFd = null;
    try {
      outFd = fs.openSync(outPath, 'a');
      errFd = fs.openSync(errPath, 'a');
    } catch (e) {
      return { ok: false, errKey: 'err.mbSpawnFail', reason: e.message };
    }

    const serveArgs = buildServeArgs(scriptInfo.path, { ...mbCfg, port });
    let child;
    let spawnErr = null;
    let earlyExitCode = null;
    try {
      child = spawnFn(nodeInfo.path, serveArgs, {
        detached: true,
        stdio: ['ignore', outFd, errFd],
        env: enrichedEnv,
        windowsHide: true,
      });
      child.on('error', err => { spawnErr = err; });
      child.on('exit', code => { earlyExitCode = code; });
      child.unref();
    } catch (err) {
      try { fs.closeSync(outFd); } catch { /* ignore */ }
      try { fs.closeSync(errFd); } catch { /* ignore */ }
      return { ok: false, errKey: 'err.mbSpawnFail', reason: err.message };
    }
    try { fs.closeSync(outFd); } catch { /* ignore */ }
    try { fs.closeSync(errFd); } catch { /* ignore */ }

    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (spawnErr) {
        return { ok: false, errKey: 'err.mbSpawnFail', reason: spawnErr.message };
      }
      if (earlyExitCode !== null) {
        const tail = readTail(errPath, 400);
        return {
          ok: false,
          errKey: 'err.mbEarlyExit',
          reason: tail || `exit code ${earlyExitCode}`,
        };
      }
      const h = await probeHealthFn(port, 800);
      if (h && h.ok) {
        return {
          ok: true,
          alreadyRunning: false,
          pid: child.pid || null,
          launchMode: 'serve',
          port: h.port || port,
          at: Date.now(),
          bootAt: bootTime(),
        };
      }
      await sleep(250);
    }

    return {
      ok: false,
      errKey: 'err.mbHealthTimeout',
      reason: readTail(errPath, 300) || `port ${port} timed out`,
    };
  }

  async function stop(mbCfg = {}, runtimeRecord = null, { sync = false } = {}) {
    if (sync) {
      // Used only during app before-quit for serve mode when stopOnQuit === true.
      // Never uninstall LaunchAgent on app quit.
      if (runtimeRecord && runtimeRecord.launchMode === 'serve' && Number.isInteger(runtimeRecord.pid)) {
        killPidBestEffort(runtimeRecord.pid, 'SIGTERM', platform);
      }
      return { ok: true, stoppedPid: runtimeRecord ? runtimeRecord.pid : null, uninstalledAgent: false };
    }

    const { stateDir, agent, nodeInfo, scriptInfo, bridgeCfg } = resolveEnvAndBins(mbCfg, { force: true });
    const port = resolveEffectivePort(mbCfg, bridgeCfg);
    const enrichedEnv = buildEnrichedEnv({ stateDir, baseEnv: env, homeDir, platform });

    let uninstalledAgent = false;
    let stoppedMode = null;
    let stoppedPid = null;

    const beforeProcs = await inspectProcesses(null, scriptInfo.path, port);
    if (beforeProcs.daemonPids.length) stoppedPid = beforeProcs.daemonPids[0];
    else if (runtimeRecord && runtimeRecord.pid) stoppedPid = runtimeRecord.pid;

    const hasAgentFile = Boolean(agent.supported && agent.path && fileExistsFn(agent.path));
    if (hasAgentFile) {
      stoppedMode = 'launchagent';
      if (nodeInfo.found && nodeInfo.ok && scriptInfo.found) {
        await execFileFn(nodeInfo.path, [scriptInfo.path, 'uninstall-agent'], {
          env: enrichedEnv,
          timeout: 15000,
        });
      }
      // Fallback cleanup if plist still exists (e.g. script missing or launchctl race)
      if (agent.kind === 'launchagent' && fileExistsFn(agent.path)) {
        try {
          const uid = typeof process.getuid === 'function' ? process.getuid() : '';
          if (uid !== '') {
            await execFileFn('/bin/launchctl', ['bootout', `gui/${uid}/${agent.label}`], { timeout: 5000 });
          }
        } catch { /* ignore */ }
        try { fs.unlinkSync(agent.path); } catch { /* ignore */ }
      }
      uninstalledAgent = true;
    }

    // Clean up any direct serve process still alive (or externally started `serve`)
    const afterAgentProcs = await inspectProcesses(null, scriptInfo.path, port);
    const pidsToKill = new Set(afterAgentProcs.daemonPids);
    if (runtimeRecord && Number.isInteger(runtimeRecord.pid) && beforeProcs.daemonPids.includes(runtimeRecord.pid)) {
      pidsToKill.add(runtimeRecord.pid);
    }
    if (pidsToKill.size > 0) {
      if (!stoppedMode) stoppedMode = 'serve';
      for (const pid of pidsToKill) {
        stoppedPid = stoppedPid || pid;
        killPidBestEffort(pid, 'SIGTERM', platform);
      }
    }

    const deadline = Date.now() + 3500;
    while (Date.now() < deadline) {
      const [h, rem] = await Promise.all([
        probeHealthFn(port, 500),
        inspectProcesses(null, scriptInfo.path, port),
      ]);
      if (!h && rem.daemonPids.length === 0) {
        return {
          ok: true,
          stoppedPid,
          uninstalledAgent,
          stoppedMode: stoppedMode || (mbCfg.launchMode === 'launchagent' ? 'launchagent' : 'serve'),
        };
      }
      await sleep(250);
    }

    // Force-kill stubborn serve daemon if still lingering after 3.5s
    const stubborn = await inspectProcesses(null, scriptInfo.path, port);
    for (const pid of stubborn.daemonPids) {
      killPidBestEffort(pid, 'SIGKILL', platform);
    }

    return {
      ok: true,
      stoppedPid,
      uninstalledAgent,
      stoppedMode: stoppedMode || (mbCfg.launchMode === 'launchagent' ? 'launchagent' : 'serve'),
    };
  }

  async function restart(mbCfg = {}, runtimeRecord = null) {
    const check = validatePrereqs(mbCfg);
    if (!check.ok) return { ok: false, errKey: check.errKey, reason: check.reason };
    const { stateDir, nodeInfo, scriptInfo, bridgeCfg } = check.resolved;
    const launchMode = mbCfg.launchMode === 'launchagent' ? 'launchagent' : 'serve';
    const port = resolveEffectivePort(mbCfg, bridgeCfg);
    const cur = await getStatus(mbCfg, runtimeRecord, null, { forceDetect: true });

    if (launchMode === 'launchagent' && cur.launchType === 'launchagent') {
      const enrichedEnv = buildEnrichedEnv({ stateDir, baseEnv: env, homeDir, platform });
      const res = await execFileFn(
        nodeInfo.path,
        [scriptInfo.path, 'install-agent', '--force', '--port', String(port)],
        { env: enrichedEnv, timeout: 35000 },
      );
      if (!res.ok) {
        return {
          ok: false,
          errKey: 'err.mbInstallAgentFail',
          reason: (res.stderr || res.stdout || (res.error && res.error.message) || 'restart failed').trim().slice(0, 260),
        };
      }
      const health = await probeHealthFn(port, 1500);
      if (!health || !health.ok) {
        return { ok: false, errKey: 'err.mbHealthTimeout', reason: `port ${port} not responding` };
      }
      const procs = await inspectProcesses(null, scriptInfo.path, port);
      return {
        ok: true,
        pid: procs.daemonPids[0] || null,
        launchMode: 'launchagent',
        port: health.port || port,
        at: Date.now(),
        bootAt: bootTime(),
      };
    }

    await stop(mbCfg, runtimeRecord);
    return start(mbCfg, null);
  }

  async function runDoctor(mbCfg = {}) {
    const startedAt = Date.now();
    const check = validatePrereqs(mbCfg);
    if (!check.ok) {
      return {
        ok: false,
        errKey: check.errKey,
        reason: check.reason || '',
        elapsedMs: Date.now() - startedAt,
      };
    }
    const { stateDir, nodeInfo, scriptInfo } = check.resolved;
    const enrichedEnv = buildEnrichedEnv({ stateDir, baseEnv: env, homeDir, platform });
    const res = await execFileFn(nodeInfo.path, [scriptInfo.path, 'doctor'], {
      env: enrichedEnv,
      timeout: 15000,
    });
    if (!res.ok) {
      return {
        ok: false,
        errKey: 'err.mbDoctorFail',
        reason: (res.stderr || res.stdout || (res.error && res.error.message) || 'doctor failed').trim().slice(0, 260),
        elapsedMs: Date.now() - startedAt,
      };
    }
    let parsed = null;
    try {
      const jsonStart = res.stdout.indexOf('{');
      const jsonEnd = res.stdout.lastIndexOf('}');
      if (jsonStart >= 0 && jsonEnd > jsonStart) {
        parsed = sanitizeDoctorReport(JSON.parse(res.stdout.slice(jsonStart, jsonEnd + 1)));
      }
    } catch { /* fall through */ }

    if (!parsed) {
      return {
        ok: false,
        errKey: 'err.mbDoctorFail',
        reason: 'invalid JSON output from doctor',
        elapsedMs: Date.now() - startedAt,
      };
    }

    return {
      ok: true,
      report: parsed,
      nodeVersion: nodeInfo.version,
      elapsedMs: Date.now() - startedAt,
    };
  }

  return {
    dataDir,
    getStatus,
    start,
    stop,
    restart,
    runDoctor,
    clearCache: () => { detectCache = null; },
  };
}

module.exports = {
  DEFAULT_PORT,
  DEFAULT_LAUNCH_LABEL,
  MIN_NODE_MAJOR,
  expandHome,
  resolveStateDir,
  getLaunchAgentPlistPath,
  getSystemdUnitPath,
  getAgentInfo,
  parseNodeVersion,
  isElectronExecutable,
  parsePlistProgramNode,
  buildEnrichedEnv,
  buildServeArgs,
  readBridgeConfigSafe,
  detectNodeBinary,
  detectEntryScript,
  sanitizeHealthPayload,
  sanitizeDoctorReport,
  probeHealth,
  pickMobileBridgeProcesses,
  classifyBridgeState,
  createManager,
};
