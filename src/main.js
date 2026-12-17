const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const Config = require('./core/config');
const appResolve = require('./core/app-resolve');
const proxy = require('./core/proxy');
const launch = require('./core/launch');
const mihomo = require('./core/mihomo');
const proxybridge = require('./core/proxybridge');
const mobilebridge = require('./core/mobilebridge');
const tailscale = require('./core/tailscale');
const unwrap = require('./core/unwrap-bridge');

let win = null;
let cfg = null;
let mihomoMgr = null;
let pbMgr = null;
let mbMgr = null;
let tsMgr = null;
let unwrapBridge = null;
let lastRuntimePb = null;
let lastBestProxy = null;
let proxyScanInFlight = null;
let lastProxyScanAt = 0;
let preflightInFlight = null;
let lastPreflight = null;
const launchingApps = new Set();
// Per-app launched desktop records: appId -> { pid, at, bootAt, verified }.
const launchedMap = new Map();

const PROXY_CACHE_TTL_MS = 10000;
const PREFLIGHT_CACHE_TTL_MS = 15000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bootTime = () => Date.now() - os.uptime() * 1000;
const endpointKey = ep => (ep ? `${ep.scheme}://${ep.host}:${ep.port}|${ep.kind}` : '');

function buildRouteMetaByAppId() {
  const out = {};
  if (!cfg || !Array.isArray(cfg.data.apps)) return out;
  for (const a of cfg.data.apps) {
    out[a.id] = {
      effectiveRouteMode: appResolve.resolveEffectiveRouteMode(a),
      processNames: appResolve.extractAppProcessNames(a),
      chromiumAutoInjected: launch.shouldInjectChromiumFlags(a),
    };
  }
  return out;
}

async function syncUnwrapAndPbProfile({ restartPbIfManaged = false } = {}) {
  if (!cfg || !pbMgr) return null;
  if (!unwrapBridge) unwrapBridge = unwrap.createUnwrapBridge();

  const pbCfg = cfg.data.proxybridge || {};
  const isMihomo = cfg.data.proxyMode === 'mihomo';
  const upstreamHost = (!isMihomo && lastBestProxy && lastBestProxy.host) ? lastBestProxy.host : '127.0.0.1';
  const upstreamPort = (!isMihomo && lastBestProxy && lastBestProxy.port)
    ? Number(lastBestProxy.port)
    : Number(cfg.data.mihomo?.port || 7890);

  const curStatus = unwrapBridge.getStatus();
  const desiredPort = Number(pbCfg.unwrapPort) || 17890;
  const conflicts = pbCfg.reclaimSysProxy !== false
    ? proxy.detectConflictingSystemProxyPorts({ excludePorts: [upstreamPort, curStatus.port || desiredPort, desiredPort] })
    : { ports: [], endpoints: [] };

  if (!curStatus.running) {
    await unwrapBridge.start({
      port: desiredPort,
      host: '127.0.0.1',
      upstreamHost,
      upstreamPort,
      trapPorts: conflicts.ports,
      fallbackToRandom: true,
    });
  } else {
    unwrapBridge.updateTargets({
      upstreamHost,
      upstreamPort,
      trapPorts: conflicts.ports,
    });
  }

  const activeBridge = unwrapBridge.getStatus();
  lastRuntimePb = proxybridge.buildRuntimePbProfile({
    apps: cfg.data.apps,
    proxyHost: activeBridge.host || '127.0.0.1',
    proxyPort: activeBridge.port || desiredPort,
    trapPorts: activeBridge.trapPorts,
    dnsEnabled: pbCfg.fastDnsOff === false,
  });
  pbMgr.writeRuntimeProfile(lastRuntimePb.profile);

  if (
    restartPbIfManaged
    && process.platform === 'darwin'
    && pbCfg.mode === 'cli'
    && pbCfg.managedProfile !== false
  ) {
    const liveSt = await pbMgr.getStatus(pbCfg, cfg.data.proxybridgeRuntime);
    if (liveSt.running && liveSt.mode === 'cli') {
      const rRes = await pbMgr.restart(pbCfg, cfg.data.proxybridgeRuntime, {
        runtimeProfile: lastRuntimePb.profile,
      });
      if (rRes.ok && rRes.pid) {
        cfg.setProxyBridgeRuntime({
          pid: rRes.pid,
          mode: 'cli',
          at: rRes.at || Date.now(),
          bootAt: rRes.bootAt || bootTime(),
        });
        log('ok', 'log.pbSynced', { rules: lastRuntimePb.ruleCount, traps: activeBridge.trapPorts.join(',') || 'none' });
      }
    }
  }

  return { unwrapStatus: activeBridge, runtimePb: lastRuntimePb };
}

function forgetLaunched(appId) {
  launchedMap.delete(appId);
  if (cfg) cfg.clearLaunched(appId);
}

async function launchedPidAmong(appId, running) {
  const rec = launchedMap.get(appId);
  if (!rec) return null;
  if (!running.some(r => r.pid === rec.pid)) {
    forgetLaunched(appId);
    return null;
  }
  if (!rec.verified) {
    let mine = false;
    if (process.platform === 'win32') {
      const startedAt = await launch.processStartEpoch(rec.pid);
      mine = launchedMap.get(appId) === rec && startedAt !== null && Math.abs(startedAt - rec.at) < 15000;
    } else {
      mine = Math.abs(bootTime() - rec.bootAt) < 3600 * 1000;
    }
    if (!mine) {
      forgetLaunched(appId);
      return null;
    }
    rec.verified = true;
  }
  return rec.pid;
}

let statusInFlight = null;
function processStatus() {
  if (!statusInFlight) {
    statusInFlight = (async () => {
      const list = await launch.listProcesses();
      const byAppId = {};
      for (const appProfile of cfg.data.apps) {
        const exists = appResolve.existsFile(appProfile.path);
        if (appProfile.kind === 'cli') {
          byAppId[appProfile.id] = {
            exists,
            running: [],
            launchedPid: null,
            sessions: launch.pickCliSessions(list, appProfile),
          };
        } else {
          const running = launch.pickRunning(list, appProfile);
          byAppId[appProfile.id] = {
            exists,
            running,
            launchedPid: await launchedPidAmong(appProfile.id, running),
            sessions: [],
          };
        }
      }
      const mbVisible = !cfg.data.uiPanels || cfg.data.uiPanels.mobilebridge !== false;
      const tsVisible = !cfg.data.uiPanels || cfg.data.uiPanels.tailscale !== false;
      const [mihomoStatus, proxybridgeStatus, mobilebridgeStatus, tailscaleStatus] = await Promise.all([
        mihomoMgr ? mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list) : null,
        pbMgr ? pbMgr.getStatus(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, list) : null,
        mbMgr ? mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { skipHealth: !mbVisible }) : null,
        tsMgr ? tsMgr.getStatus(cfg.data.tailscale, cfg.data.tailscaleRuntime, list, { skipProbe: !tsVisible }) : null,
      ]);
      if (proxybridgeStatus && !proxybridgeStatus.running && cfg.data.proxybridgeRuntime) {
        cfg.setProxyBridgeRuntime(null);
      }
      if (mobilebridgeStatus && !mobilebridgeStatus.skipped && !mobilebridgeStatus.running && cfg.data.mobilebridgeRuntime) {
        cfg.setMobileBridgeRuntime(null);
      }
      if (tailscaleStatus && !tailscaleStatus.skipped && !tailscaleStatus.running && !tailscaleStatus.guiRunning && cfg.data.tailscaleRuntime) {
        cfg.setTailscaleRuntime(null);
      }
      return {
        byAppId,
        routeMetaByAppId: buildRouteMetaByAppId(),
        unwrapStatus: unwrapBridge ? unwrapBridge.getStatus() : null,
        mihomoStatus,
        proxybridgeStatus,
        mobilebridgeStatus,
        tailscaleStatus,
      };
    })().finally(() => { statusInFlight = null; });
  }
  return statusInFlight;
}

function invalidateProxyCache() {
  lastBestProxy = null;
  lastProxyScanAt = 0;
  lastPreflight = null;
}

async function scanActiveProxy(onEach) {
  if (cfg.data.proxyMode === 'mihomo') {
    const list = await launch.listProcesses();
    const st = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
    if (!st.running) {
      lastBestProxy = null;
      lastProxyScanAt = 0;
      return { best: null, results: [], mihomoStatus: st, lockedReason: 'stopped' };
    }
    if (st.pid && (!cfg.data.mihomoRuntime || cfg.data.mihomoRuntime.pid !== st.pid)) {
      cfg.setMihomoRuntime({
        pid: st.pid,
        at: Date.now(),
        bootAt: bootTime(),
        port: st.port,
        ctrlPort: st.ctrlPort,
      });
    }
    const targetUrl = `http://127.0.0.1:${st.port}`;
    const scanRes = await proxy.scan(targetUrl, onEach, { strict: true, origin: 'mihomo' });
    lastBestProxy = scanRes.best;
    lastProxyScanAt = scanRes.best ? Date.now() : 0;
    return {
      ...scanRes,
      mihomoStatus: st,
      lockedReason: scanRes.best ? null : 'unreachable',
    };
  }

  const scanRes = await proxy.scan(cfg.data.proxyUrl, onEach);
  lastBestProxy = scanRes.best;
  lastProxyScanAt = scanRes.best ? Date.now() : 0;
  return { ...scanRes, mihomoStatus: null, lockedReason: null };
}

const APP_NAME = { en: 'Proxy Launcher', zh: '代理注入启动器' };

const emit = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};
const log = (level, k, p) => emit('log', { level, k, p, ts: Date.now() });

const winState = () => ({
  maximized: win.isMaximized(),
  fullscreen: win.isFullScreen(),
  minimized: win.isMinimized(),
  visible: !win.isMinimized() && win.isVisible() && !win.isDestroyed(),
});

function bringToForeground() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (process.platform === 'win32') {
    win.setAlwaysOnTop(true);
    win.setAlwaysOnTop(false);
    win.moveTop();
  }
  win.focus();
}

function createWindow() {
  const isMac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 920,
    minHeight: 640,
    show: false,
    backgroundColor: '#0a0c0d',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    title: `${APP_NAME.en} · ${APP_NAME.zh}`,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 20, y: 20 } }
      : { frame: false }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    win.show();
    bringToForeground();
  });

  const pushState = () => emit('win-state', winState());
  const pushVisible = () => emit('visibility', winState());
  for (const ev of ['minimize', 'restore', 'show', 'hide', 'focus', 'blur']) win.on(ev, pushVisible);
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, pushState);

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
}

ipcMain.handle('boot', async () => {
  await syncUnwrapAndPbProfile();
  const list = await launch.listProcesses();
  const mbVisible = !cfg.data.uiPanels || cfg.data.uiPanels.mobilebridge !== false;
  const tsVisible = !cfg.data.uiPanels || cfg.data.uiPanels.tailscale !== false;
  const [mihomoStatus, proxybridgeStatus, mobilebridgeStatus, tailscaleStatus] = await Promise.all([
    mihomoMgr ? mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list) : null,
    pbMgr ? pbMgr.getStatus(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, list, { includeExt: true, includeVersion: true }) : null,
    mbMgr ? mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { skipHealth: !mbVisible, forceDetect: true }) : null,
    tsMgr ? tsMgr.getStatus(cfg.data.tailscale, cfg.data.tailscaleRuntime, list, { skipProbe: !tsVisible }) : null,
  ]);
  if (mihomoStatus && mihomoStatus.running && mihomoStatus.pid && (!cfg.data.mihomoRuntime || cfg.data.mihomoRuntime.pid !== mihomoStatus.pid)) {
    cfg.setMihomoRuntime({
      pid: mihomoStatus.pid,
      at: Date.now(),
      bootAt: bootTime(),
      port: mihomoStatus.port,
      ctrlPort: mihomoStatus.ctrlPort,
    });
  } else if (mihomoStatus && !mihomoStatus.running && cfg.data.mihomoRuntime) {
    cfg.setMihomoRuntime(null);
  }
  if (proxybridgeStatus && !proxybridgeStatus.running && cfg.data.proxybridgeRuntime) {
    cfg.setProxyBridgeRuntime(null);
  }
  if (mobilebridgeStatus && !mobilebridgeStatus.skipped && !mobilebridgeStatus.running && cfg.data.mobilebridgeRuntime) {
    cfg.setMobileBridgeRuntime(null);
  }
  if (tailscaleStatus && !tailscaleStatus.skipped && !tailscaleStatus.running && !tailscaleStatus.guiRunning && cfg.data.tailscaleRuntime) {
    cfg.setTailscaleRuntime(null);
  }
  return {
    platform: process.platform,
    appVersion: app.getVersion(),
    config: cfg.data,
    name: APP_NAME,
    noProxy: launch.NO_PROXY_VALUE,
    templates: appResolve.TEMPLATE_META,
    routeMetaByAppId: buildRouteMetaByAppId(),
    unwrapStatus: unwrapBridge ? unwrapBridge.getStatus() : null,
    mihomoStatus,
    proxybridgeStatus,
    mobilebridgeStatus,
    tailscaleStatus,
    state: win ? winState() : { maximized: false, fullscreen: false, minimized: false, visible: true },
  };
});

ipcMain.handle('probe', async () => {
  const out = {
    proxyBest: null,
    results: [],
    noProxy: launch.NO_PROXY_VALUE,
    byAppId: {},
    proxyMode: cfg.data.proxyMode,
    mihomoStatus: null,
    lockedReason: null,
  };
  lastPreflight = null;

  const best = await scanActiveProxy(r => {
    emit('probe:candidate', {
      host: r.host,
      port: r.port,
      scheme: r.scheme,
      endpoint: `${r.scheme}://${r.host}:${r.port}`,
      origin: r.origin,
      kind: r.kind,
      primaryOk: r.primaryOk,
      secondaryOk: r.secondaryOk,
      loginOk: r.loginOk,
      openaiOk: r.openaiOk,
      detail: r.detail,
    });
  });
  out.proxyBest = best.best;
  out.results = best.results;
  out.mihomoStatus = best.mihomoStatus;
  out.lockedReason = best.lockedReason;

  if (cfg.data.proxyMode === 'mihomo') {
    if (best.lockedReason === 'stopped') {
      log('sys', 'log.mihomoWaitManual', { port: cfg.data.mihomo.port });
    } else if (best.lockedReason === 'unreachable') {
      log('err', 'log.mihomoStrictBlocked', { port: cfg.data.mihomo.port });
    } else if (best.best) {
      log('ok', 'log.proxyOk', {
        ep: launch.redact(best.best),
        kind: best.best.kind,
        openai: best.best.secondaryOk ? 'log.proxyOk.yes' : 'log.proxyOk.no',
      });
    }
  } else {
    log(best.best ? 'ok' : 'err', best.best ? 'log.proxyOk' : 'log.proxyNone',
      best.best && {
        ep: launch.redact(best.best),
        kind: best.best.kind,
        openai: best.best.secondaryOk ? 'log.proxyOk.yes' : 'log.proxyOk.no',
      });
  }

  const statusRes = await processStatus();
  out.byAppId = statusRes.byAppId;
  out.routeMetaByAppId = statusRes.routeMetaByAppId;
  out.unwrapStatus = statusRes.unwrapStatus;
  out.proxybridgeStatus = statusRes.proxybridgeStatus;
  out.mobilebridgeStatus = statusRes.mobilebridgeStatus;
  out.tailscaleStatus = statusRes.tailscaleStatus;
  await syncUnwrapAndPbProfile();

  const active = cfg.data.apps.find(a => a.id === cfg.data.activeAppId) || cfg.data.apps[0];
  if (active && active.kind === 'desktop') {
    const st = out.byAppId[active.id] || { running: [], launchedPid: null };
    if (st.launchedPid) {
      log('ok', 'log.runningLaunched', { name: active.name, pid: st.launchedPid });
    } else if (st.running.length) {
      log('warn', 'log.running', { name: active.name, n: st.running.length, pids: st.running.map(r => r.pid).join(', ') });
    } else {
      log('ok', 'log.clean', { name: active.name });
    }
  }

  return out;
});

async function resolveLaunchProxy() {
  if (lastBestProxy && (Date.now() - lastProxyScanAt < PROXY_CACHE_TTL_MS)) {
    if (cfg.data.proxyMode === 'mihomo') {
      const ctrl = await mihomo.queryControllerVersion(cfg.data.mihomo.ctrlPort, cfg.data.mihomo.secret, 800);
      if (ctrl.ok) return { best: lastBestProxy, lockedReason: null };
      invalidateProxyCache();
    } else {
      return { best: lastBestProxy, lockedReason: null };
    }
  }
  if (!proxyScanInFlight) {
    proxyScanInFlight = scanActiveProxy()
      .then(r => ({ best: r.best, lockedReason: r.lockedReason }))
      .finally(() => { proxyScanInFlight = null; });
  }
  return proxyScanInFlight;
}

async function runPreflight(appId, best) {
  emit('launch:stage', { appId, stage: 'preflight' });
  const key = endpointKey(best);
  if (lastPreflight && lastPreflight.ok && lastPreflight.epKey === key && (Date.now() - lastPreflight.at < PREFLIGHT_CACHE_TTL_MS)) {
    return true;
  }
  if (!preflightInFlight) {
    preflightInFlight = (async () => {
      const check = await proxy.checkPreflight(best, {
        onAttempt: a => { if (!a.ok) log('warn', 'log.preflightTry', { n: a.attempt, reason: a.reason }); },
      });
      log(check.ok ? 'ok' : 'err', check.ok ? 'log.preflightOk' : 'log.preflightFail',
        check.ok ? { ep: launch.redact(best), status: check.status, ms: check.ms }
          : { ep: launch.redact(best), reason: check.reason });
      if (check.ok) {
        lastPreflight = { epKey: key, ok: true, at: Date.now() };
      } else {
        lastPreflight = null;
      }
      return check.ok;
    })().finally(() => { preflightInFlight = null; });
  }
  return preflightInFlight;
}

async function waitForNewSession(before, appProfile) {
  let own = [];
  for (let i = 0; i < 15 && !own.length; i += 1) {
    await sleep(400);
    const list = await launch.listProcesses();
    own = launch.pickCliSessions(list, appProfile).filter(s => !before.has(s.pid));
  }
  const latest = launch.pickCliSessions(await launch.listProcesses(), appProfile);
  return { sessions: latest, own: own.map(s => s.pid) };
}

ipcMain.handle('launch', async (e, { appId } = {}) => {
  const id = appId || cfg.data.activeAppId;
  const appProfile = cfg.data.apps.find(a => a.id === id);
  if (!appProfile) return { ok: false, errKey: 'err.noAppSelected' };
  if (!appResolve.existsFile(appProfile.path)) {
    return { ok: false, errKey: 'err.appBinaryMissing', appId: appProfile.id };
  }
  if (launchingApps.has(appProfile.id)) {
    return { ok: false, busy: true, appId: appProfile.id };
  }

  launchingApps.add(appProfile.id);
  try {
    const isCli = appProfile.kind === 'cli';
    if (!isCli) {
      const running = launch.pickRunning(await launch.listProcesses(), appProfile);
      if (running.length) {
        return {
          ok: false,
          needsQuit: true,
          appId: appProfile.id,
          running,
          launchedPid: await launchedPidAmong(appProfile.id, running),
          errKey: 'err.stale',
        };
      }
    }

    const { best, lockedReason } = await resolveLaunchProxy();
    if (!best) {
      const errKey = lockedReason === 'stopped'
        ? 'err.mihomoStopped'
        : lockedReason === 'unreachable'
          ? 'err.mihomoUnreachable'
          : 'err.noProxy';
      return { ok: false, errKey, appId: appProfile.id };
    }

    if (cfg.data.preflight) {
      if (!(await runPreflight(appProfile.id, best))) {
        return { ok: false, errKey: 'err.googleUnreachable', reason: 'preflight', appId: appProfile.id };
      }
    } else {
      log('sys', 'log.preflightSkip');
    }
    emit('launch:stage', { appId: appProfile.id, stage: 'spawning' });

    if (isCli) {
      const before = new Set(launch.pickCliSessions(await launch.listProcesses(), appProfile).map(s => s.pid));
      const res = launch.launchCli(best, appProfile, { workDir: cfg.data.workDir });
      log('ok', 'log.launchedCli', { name: appProfile.name, dir: res.dir, ep: launch.redact(best) });
      const { sessions, own } = await waitForNewSession(before, appProfile);
      if (!own.length) log('warn', 'log.cliNotSeen', { name: appProfile.name });
      return {
        ok: true,
        cli: true,
        appId: appProfile.id,
        sessions,
        own,
        endpoint: launch.redact(best),
        kind: best.kind,
      };
    }

    const res = await launch.launchDesktop(
      best,
      appProfile,
      msg => log('sys', 'log.raised', { name: appProfile.name, msg }),
      pid => {
        launchedMap.set(appProfile.id, { pid, at: Date.now(), bootAt: bootTime(), verified: true });
      },
    );
    if (res.spawnError) {
      forgetLaunched(appProfile.id);
      log('err', 'log.spawnFail', { name: appProfile.name, msg: res.spawnError.message });
      return { ok: false, errKey: 'err.spawnFail', appId: appProfile.id };
    }
    if (res.earlyExit) {
      forgetLaunched(appProfile.id);
      log('err', 'log.earlyExit', { name: appProfile.name, code: res.earlyExit.code });
      const running = launch.pickRunning(await launch.listProcesses(), appProfile);
      return { ok: false, errKey: 'err.earlyExit', earlyExit: res.earlyExit, running, appId: appProfile.id };
    }

    log('ok', 'log.launched', { name: appProfile.name, pid: res.pid, ep: launch.redact(best) });
    const rec = launchedMap.get(appProfile.id);
    if (rec) {
      cfg.setLaunched(appProfile.id, { pid: rec.pid, at: rec.at, bootAt: rec.bootAt });
    }
    return {
      ok: true,
      appId: appProfile.id,
      pid: res.pid,
      launchedPid: res.pid,
      running: launch.pickRunning(await launch.listProcesses(), appProfile),
      endpoint: launch.redact(best),
      kind: best.kind,
    };
  } finally {
    launchingApps.delete(appProfile.id);
  }
});

ipcMain.handle('status', () => processStatus());

ipcMain.handle('quit-instances', async (e, payload) => {
  const pids = (Array.isArray(payload) ? payload : (payload && payload.pids) || [])
    .map(Number)
    .filter(p => Number.isInteger(p) && p > 0);
  const appId = !Array.isArray(payload) && payload ? payload.appId : null;
  launch.killInstances(pids);
  if (appId) forgetLaunched(appId);
  log('warn', 'log.killed', { pids: pids.join(', ') });

  const targetSet = new Set(pids);
  for (let i = 0; i < 6; i += 1) {
    await sleep(350);
    const list = await launch.listProcesses();
    if (!list.some(p => targetSet.has(p.pid))) break;
  }
  return processStatus();
});

ipcMain.handle('app:focus', async (e, payload) => {
  const appId = typeof payload === 'string' ? payload : payload && payload.appId;
  const appProfile = cfg.data.apps.find(a => a.id === appId);
  if (!appProfile || appProfile.kind === 'cli') return { ok: false };

  let pid = launchedMap.get(appId)?.pid;
  if (!pid) {
    const running = launch.pickRunning(await launch.listProcesses(), appProfile);
    pid = running[0]?.pid;
  }
  if (!pid) return { ok: false };

  const targetName = appProfile.bundlePath
    ? path.basename(appProfile.bundlePath, '.app')
    : appProfile.name;
  launch.raiseWindow(pid, targetName, msg => log('sys', 'log.raised', { name: appProfile.name, msg }));
  return { ok: true, pid };
});

ipcMain.handle('app:save', async (e, payload) => {
  try {
    const saved = cfg.saveApp(payload);
    log('ok', 'log.appSaved', { name: saved.name, kind: saved.kind });
    await syncUnwrapAndPbProfile({ restartPbIfManaged: true });
    return {
      ok: true,
      app: saved,
      apps: cfg.data.apps,
      activeAppId: cfg.data.activeAppId,
      routeMetaByAppId: buildRouteMetaByAppId(),
      status: await processStatus(),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('app:delete', async (e, payload) => {
  const appId = typeof payload === 'string' ? payload : payload && payload.appId;
  const target = cfg.data.apps.find(a => a.id === appId);
  launchedMap.delete(appId);
  const apps = cfg.deleteApp(appId);
  if (target) log('warn', 'log.appDeleted', { name: target.name });
  await syncUnwrapAndPbProfile({ restartPbIfManaged: true });
  return {
    ok: true,
    apps,
    activeAppId: cfg.data.activeAppId,
    routeMetaByAppId: buildRouteMetaByAppId(),
    status: await processStatus(),
  };
});

ipcMain.handle('app:select', (e, payload) => {
  const appId = typeof payload === 'string' ? payload : payload && payload.appId;
  if (cfg.data.apps.some(a => a.id === appId)) {
    cfg.set({ activeAppId: appId });
  }
  return { ok: true, activeAppId: cfg.data.activeAppId };
});

ipcMain.handle('app:pick-path', async (e, { kind = 'desktop' } = {}) => {
  const isWin = process.platform === 'win32';
  const filters = isWin && kind === 'desktop'
    ? [{ name: 'Executables', extensions: ['exe', 'cmd', 'bat'] }, { name: 'All files', extensions: ['*'] }]
    : [{ name: 'All files', extensions: ['*'] }];

  const r = await dialog.showOpenDialog(win, {
    title: kind === 'cli' ? 'Select CLI Executable' : 'Select Application',
    properties: ['openFile'],
    filters,
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };

  const resolved = appResolve.resolveSelectedPath(r.filePaths[0]);
  return { canceled: false, ...resolved };
});

ipcMain.handle('app:detect-template', (e, { templateId } = {}) => {
  return appResolve.detectTemplate(templateId);
});

ipcMain.handle('app:export-json', async () => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Export App Profiles',
    defaultPath: 'proxy-launcher-apps.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  const payload = cfg.exportAppsPayload();
  fs.writeFileSync(r.filePath, JSON.stringify(payload, null, 2), 'utf8');
  log('ok', 'log.appsExported', { n: payload.apps.length, path: r.filePath });
  return { ok: true, count: payload.apps.length, filePath: r.filePath };
});

ipcMain.handle('app:import-json', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Import App Profiles',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
  try {
    const raw = fs.readFileSync(r.filePaths[0], 'utf8');
    const parsed = JSON.parse(raw);
    const res = cfg.importAppsPayload(parsed);
    log('ok', 'log.appsImported', { imported: res.imported, updated: res.updated, total: res.total });
    await syncUnwrapAndPbProfile({ restartPbIfManaged: true });
    return { ok: true, ...res, routeMetaByAppId: buildRouteMetaByAppId(), status: await processStatus() };
  } catch (err) {
    log('err', 'log.appsImportFail', { reason: err.message });
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('choose-work-dir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Select Working Directory / 选择工作目录',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: cfg.data.workDir || app.getPath('home'),
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const chosen = r.filePaths[0];
  cfg.set({ workDir: chosen });
  log('ok', 'log.workDirSet', { path: chosen });
  return chosen;
});

ipcMain.handle('open-terminal', async (e, { type } = {}) => {
  let best = lastBestProxy;
  if (!best) {
    const scanRes = await scanActiveProxy();
    best = scanRes.best;
  }
  if (cfg.data.proxyMode === 'mihomo' && !best) {
    log('warn', 'log.mihomoNeedForTerminal');
    return { ok: false, errKey: 'err.mihomoStopped' };
  }
  const active = cfg.data.apps.find(a => a.id === cfg.data.activeAppId);
  const res = launch.openTerminal({
    type: type || 'powershell',
    workDir: cfg.data.workDir,
    ep: best,
    extraEnv: active ? active.extraEnv : {},
  });
  log('ok', 'log.terminalOpened', {
    type: (type || 'powershell').toUpperCase(),
    dir: res.dir,
    ep: best ? launch.redact(best) : 'DIRECT',
  });
  return res;
});

ipcMain.handle('diagnose-network', async () => {
  let best = lastBestProxy;
  if (!best) {
    const scanRes = await scanActiveProxy();
    best = scanRes.best;
  }
  if (cfg.data.proxyMode === 'mihomo' && !best) {
    const ipInfo = await proxy.fetchIpInfo(null);
    if (ipInfo.direct) {
      log('ok', 'log.directIp', { ip: ipInfo.direct.ip, country: ipInfo.direct.country || '' });
    }
    return { pings: [], ipInfo, proxy: null };
  }
  const [pings, ipInfo] = await Promise.all([
    proxy.pingTargets(best),
    proxy.fetchIpInfo(best),
  ]);

  if (ipInfo.direct) {
    log('ok', 'log.directIp', { ip: ipInfo.direct.ip, country: ipInfo.direct.country || '' });
  }
  if (ipInfo.proxy) {
    log('ok', 'log.proxyIp', { ip: ipInfo.proxy.ip, country: ipInfo.proxy.country || '' });
  }
  for (const p of pings) {
    if (p.ok) {
      log('ok', 'log.pingOk', { label: p.label, rtt: `${p.rtt}ms` });
    } else {
      log('warn', 'log.pingFail', { label: p.label, reason: p.reason });
    }
  }

  return { pings, ipInfo, proxy: best };
});

ipcMain.handle('chain:benchmark', async () => {
  let best = lastBestProxy;
  if (!best) {
    const scanRes = await scanActiveProxy();
    best = scanRes.best;
  }
  if (!best) {
    log('warn', 'log.benchNoProxy');
    return { ok: false, reason: 'No active proxy endpoint' };
  }
  log('sys', 'log.benchStart', { ep: launch.redact(best) });
  const res = await proxy.benchmarkProxyChain(best, { samples: 5 });
  if (res.ok) {
    log('ok', 'log.benchDone', {
      httpMs: res.localHttpMs ?? '—',
      socksMs: res.localSocksMs ?? '—',
      coldMs: res.coldMs,
      warmMs: res.warmMs,
      ratio: res.speedupRatio ? `${res.speedupRatio}x` : '—',
    });
  } else {
    log('err', 'log.benchFail', { reason: res.reason || 'failed' });
  }
  return res;
});

ipcMain.handle('get-proxy-commands', async () => {
  let best = lastBestProxy;
  if (!best) {
    const scanRes = await scanActiveProxy();
    best = scanRes.best;
  }
  return launch.buildProxyCommands(best);
});

ipcMain.handle('set-proxy', async (e, url) => {
  cfg.set({ proxyUrl: url || null });
  invalidateProxyCache();
  await syncUnwrapAndPbProfile();
  log('ok', url ? 'log.manualProxy' : 'log.clearedProxy', url && { url });
  return cfg.data;
});

ipcMain.handle('set-proxy-mode', async (e, mode) => {
  const nextMode = mode === 'external' ? 'external' : 'mihomo';
  cfg.set({ proxyMode: nextMode });
  invalidateProxyCache();
  await syncUnwrapAndPbProfile();
  log('sys', nextMode === 'mihomo' ? 'log.modeMihomo' : 'log.modeExternal', { port: cfg.data.mihomo.port });
  return { ok: true, proxyMode: cfg.data.proxyMode };
});

ipcMain.handle('set-preflight', (e, on) => {
  cfg.set({ preflight: !!on });
  log('ok', on ? 'log.preflightOn' : 'log.preflightOff');
  return cfg.data.preflight;
});

ipcMain.handle('set-ui-panels', (e, payload) => {
  const uiPanels = cfg.setUiPanels(payload);
  log('sys', 'log.uiPanelsUpdated', {
    mobilebridge: uiPanels.mobilebridge ? 'on' : 'off',
    tailscale: uiPanels.tailscale ? 'on' : 'off',
    tunnel: uiPanels.tunnel ? 'on' : 'off',
    envmap: uiPanels.envmap ? 'on' : 'off',
    console: uiPanels.console ? 'on' : 'off',
  });
  return { ok: true, uiPanels };
});

ipcMain.handle('mihomo:status', async () => {
  const list = await launch.listProcesses();
  return mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
});

ipcMain.handle('mihomo:save-config', async (e, payload) => {
  const candidateBin = payload && typeof payload.binPath === 'string' ? payload.binPath.trim() : '';
  if (candidateBin && mihomo.isClashVergePath(candidateBin)) {
    return { ok: false, errKey: 'err.mihomoRejectedClashVerge' };
  }
  const saved = cfg.setMihomo(payload);
  if (!saved.secret) {
    cfg.setMihomo({ secret: mihomo.generateSecret() });
  }
  invalidateProxyCache();
  await syncUnwrapAndPbProfile();
  log('ok', 'log.mihomoConfigSaved', { port: cfg.data.mihomo.port, ctrlPort: cfg.data.mihomo.ctrlPort });
  const list = await launch.listProcesses();
  const status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
  return { ok: true, mihomo: cfg.data.mihomo, status };
});

ipcMain.handle('mihomo:audit', async () => {
  return mihomoMgr.auditSourceConfig(cfg.data.mihomo);
});

ipcMain.handle('mihomo:start', async () => {
  log('sys', 'log.mihomoStarting', { port: cfg.data.mihomo.port, ctrlPort: cfg.data.mihomo.ctrlPort });
  const res = await mihomoMgr.start(cfg.data.mihomo);
  if (!res.ok) {
    log('err', 'log.mihomoStartFail', { reason: res.reason || res.errKey });
    return res;
  }
  if (!res.alreadyRunning && res.pid) {
    cfg.setMihomoRuntime({
      pid: res.pid,
      at: res.at,
      bootAt: res.bootAt,
      port: res.port,
      ctrlPort: res.ctrlPort,
    });
  }
  invalidateProxyCache();
  await syncUnwrapAndPbProfile();
  const list = await launch.listProcesses();
  const status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
  log('ok', 'log.mihomoStarted', {
    pid: status.pid || res.pid || '—',
    port: status.port,
    ctrlPort: status.ctrlPort,
  });
  return { ok: true, status };
});

ipcMain.handle('mihomo:stop', async () => {
  const oldPid = cfg.data.mihomoRuntime?.pid;
  await mihomoMgr.stop(cfg.data.mihomo, cfg.data.mihomoRuntime);
  cfg.setMihomoRuntime(null);
  invalidateProxyCache();
  await syncUnwrapAndPbProfile();
  const list = await launch.listProcesses();
  const status = await mihomoMgr.getStatus(cfg.data.mihomo, null, list);
  log('warn', 'log.mihomoStopped', { pid: oldPid || '—' });
  return { ok: true, status };
});

ipcMain.handle('mihomo:restart', async () => {
  log('sys', 'log.mihomoRestarting', { port: cfg.data.mihomo.port });
  const res = await mihomoMgr.reloadOrRestart(cfg.data.mihomo, cfg.data.mihomoRuntime);
  if (!res.ok) {
    log('err', 'log.mihomoStartFail', { reason: res.reason || res.errKey });
    return res;
  }
  if (res.pid) {
    cfg.setMihomoRuntime({
      pid: res.pid,
      at: res.at || Date.now(),
      bootAt: res.bootAt || bootTime(),
      port: cfg.data.mihomo.port,
      ctrlPort: cfg.data.mihomo.ctrlPort,
    });
  }
  invalidateProxyCache();
  await syncUnwrapAndPbProfile();
  const list = await launch.listProcesses();
  const status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
  log('ok', res.reloaded ? 'log.mihomoReloaded' : 'log.mihomoStarted', {
    pid: status.pid || res.pid || '—',
    port: status.port,
    ctrlPort: status.ctrlPort,
  });
  return { ok: true, reloaded: Boolean(res.reloaded), status };
});

ipcMain.handle('mihomo:update-sub', async () => {
  // 本地 YAML 文件模式：直接同步 US 节点到目标配置（原生实现，等价 update_mihomo_us.py）
  if (cfg.data.mihomo.sourceType === 'file') {
    log('sys', 'log.mihomoUsSyncRunning');
    try {
      const res = await mihomoMgr.syncUsNodes(cfg.data.mihomo);
      const list = await launch.listProcesses();
      const status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
      log('ok', 'log.mihomoUsSyncOk', {
        added: res.added,
        updated: res.updated,
        removed: res.removed,
        count: res.usCount,
      });
      return { ok: true, mode: 'us-sync', mihomo: cfg.data.mihomo, status, result: res };
    } catch (err) {
      log('err', 'log.mihomoUsSyncFail', { reason: err.message });
      return { ok: false, reason: err.message };
    }
  }

  log('sys', 'log.mihomoSubUpdating');
  try {
    const res = await mihomoMgr.updateSubscription(cfg.data.mihomo);
    cfg.setMihomo({ lastSubUpdatedAt: res.updatedAt });
    const list = await launch.listProcesses();
    let status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
    let reloaded = false;
    if (status.running && cfg.data.mihomo.sourceType === 'url') {
      const reloadRes = await mihomoMgr.reloadOrRestart(cfg.data.mihomo, cfg.data.mihomoRuntime);
      if (reloadRes.ok) {
        reloaded = true;
        if (reloadRes.pid) {
          cfg.setMihomoRuntime({
            pid: reloadRes.pid,
            at: reloadRes.at || Date.now(),
            bootAt: reloadRes.bootAt || bootTime(),
            port: cfg.data.mihomo.port,
            ctrlPort: cfg.data.mihomo.ctrlPort,
          });
        }
        invalidateProxyCache();
        status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, await launch.listProcesses());
      }
    }
    log('ok', 'log.mihomoSubUpdated', { kb: Math.max(1, Math.round(res.bytes / 1024)) });
    return { ok: true, reloaded, mihomo: cfg.data.mihomo, status };
  } catch (err) {
    log('err', 'log.mihomoSubFail', { reason: err.message });
    return { ok: false, reason: err.message };
  }
});

ipcMain.handle('mihomo:open-web-ui', async () => {
  const status = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime);
  if (!status.running) {
    return { ok: false, errKey: 'err.mihomoStopped' };
  }
  const uiRes = await mihomo.ensureLocalUi(mihomoMgr.dataDir);
  const url = mihomo.buildWebUiUrl({
    ctrlPort: cfg.data.mihomo.ctrlPort,
    secret: cfg.data.mihomo.secret,
    local: uiRes.ok,
  });
  await shell.openExternal(url);
  if (uiRes.ok) {
    log('ok', uiRes.downloaded ? 'log.mihomoWebUiDownloaded' : 'log.mihomoWebUiLocal', {
      url: `http://127.0.0.1:${cfg.data.mihomo.ctrlPort}/ui`,
    });
  } else {
    log('warn', 'log.mihomoWebUiFallback', { reason: uiRes.reason || 'download failed' });
  }
  return { ok: true, local: uiRes.ok, url };
});

ipcMain.handle('mihomo:pick-binary', async () => {
  const isWin = process.platform === 'win32';
  const r = await dialog.showOpenDialog(win, {
    title: 'Select standalone mihomo binary',
    properties: ['openFile'],
    filters: isWin
      ? [{ name: 'Mihomo executable', extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }]
      : [{ name: 'All files', extensions: ['*'] }],
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const picked = r.filePaths[0];
  if (mihomo.isClashVergePath(picked)) {
    return { canceled: false, rejectedClashVerge: true, path: picked };
  }
  return { canceled: false, rejectedClashVerge: false, path: picked };
});

ipcMain.handle('mihomo:pick-yaml', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Select Clash / Mihomo YAML profile',
    properties: ['openFile'],
    filters: [
      { name: 'YAML', extensions: ['yaml', 'yml'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  return { canceled: false, path: r.filePaths[0] };
});

ipcMain.handle('proxybridge:status', async () => {
  const list = await launch.listProcesses();
  return pbMgr.getStatus(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, list, {
    includeExt: true,
    includeVersion: true,
  });
});

ipcMain.handle('proxybridge:save-config', async (e, payload) => {
  const nextMode = payload && payload.mode === 'cli' ? 'cli' : 'gui';
  const nextCliArgs = payload && typeof payload.cliArgs === 'string' ? payload.cliArgs.trim() : '';
  const nextTestUrl = payload && typeof payload.testUrl === 'string' ? payload.testUrl.trim() : '';
  if (nextMode === 'cli' && !appResolve.parseArgsString(nextCliArgs).length) {
    return { ok: false, errKey: 'err.pbCliArgsEmpty' };
  }
  if (nextTestUrl && !/^https?:\/\/.+/i.test(nextTestUrl)) {
    return { ok: false, errKey: 'err.pbInvalidTestUrl' };
  }
  const saved = cfg.setProxyBridge(payload);
  await syncUnwrapAndPbProfile({ restartPbIfManaged: true });
  const list = await launch.listProcesses();
  const status = await pbMgr.getStatus(saved, cfg.data.proxybridgeRuntime, list, {
    includeExt: true,
    includeVersion: true,
  });
  log('ok', 'log.pbConfigSaved', {
    mode: saved.mode.toUpperCase(),
    args: saved.mode === 'cli'
      ? (saved.managedProfile !== false ? 'managed(--profile -)' : saved.cliArgs)
      : 'GUI',
  });
  return { ok: true, proxybridge: saved, status, unwrapStatus: unwrapBridge ? unwrapBridge.getStatus() : null };
});

ipcMain.handle('proxybridge:start', async () => {
  const pbCfg = cfg.data.proxybridge;
  const syncRes = await syncUnwrapAndPbProfile();
  const useManaged = Boolean(process.platform === 'darwin' && pbCfg.mode === 'cli' && pbCfg.managedProfile !== false);
  log('sys', 'log.pbStarting', {
    mode: pbCfg.mode.toUpperCase(),
    detail: pbCfg.mode === 'cli'
      ? (useManaged ? `managed(${syncRes?.runtimePb?.ruleCount || 0} rules)` : pbCfg.cliArgs)
      : (pbCfg.guiPath || 'auto'),
  });
  const res = await pbMgr.start(pbCfg, cfg.data.proxybridgeRuntime, {
    runtimeProfile: useManaged ? syncRes?.runtimePb?.profile : null,
  });
  if (!res.ok) {
    if (res.errKey === 'err.pbMutexCliRunning') {
      log('err', 'log.pbMutexCli');
    } else if (res.errKey && !res.reason) {
      log('err', res.errKey);
    } else {
      log('err', 'log.pbStartFail', { reason: res.reason || res.errKey });
    }
    return res;
  }
  if (!res.alreadyRunning && res.pid) {
    cfg.setProxyBridgeRuntime({
      pid: res.pid,
      mode: res.mode,
      at: res.at,
      bootAt: res.bootAt,
    });
  }
  const list = await launch.listProcesses();
  const status = await pbMgr.getStatus(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, list, {
    includeExt: true,
    includeVersion: true,
  });
  log('ok', 'log.pbStarted', {
    mode: (status.mode || res.mode || pbCfg.mode).toUpperCase(),
    pid: status.pid || res.pid || '—',
  });
  if (cfg.data.proxyMode === 'mihomo' && mihomoMgr) {
    const mSt = await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list);
    if (!mSt.running) {
      log('warn', 'log.pbUpstreamMihomoStopped', { port: cfg.data.mihomo.port });
    }
  }
  return { ok: true, status, unwrapStatus: unwrapBridge ? unwrapBridge.getStatus() : null };
});

ipcMain.handle('proxybridge:restart', async () => {
  const pbCfg = cfg.data.proxybridge;
  const syncRes = await syncUnwrapAndPbProfile();
  const useManaged = Boolean(process.platform === 'darwin' && pbCfg.mode === 'cli' && pbCfg.managedProfile !== false);
  log('sys', 'log.pbStarting', {
    mode: pbCfg.mode.toUpperCase(),
    detail: pbCfg.mode === 'cli'
      ? (useManaged ? `managed(${syncRes?.runtimePb?.ruleCount || 0} rules)` : pbCfg.cliArgs)
      : (pbCfg.guiPath || 'auto'),
  });
  const res = await pbMgr.restart(pbCfg, cfg.data.proxybridgeRuntime, {
    runtimeProfile: useManaged ? syncRes?.runtimePb?.profile : null,
  });
  if (!res.ok) {
    log('err', 'log.pbStartFail', { reason: res.reason || res.errKey });
    return res;
  }
  if (res.pid) {
    cfg.setProxyBridgeRuntime({
      pid: res.pid,
      mode: res.mode,
      at: res.at,
      bootAt: res.bootAt,
    });
  }
  const list = await launch.listProcesses();
  const status = await pbMgr.getStatus(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, list, {
    includeExt: true,
    includeVersion: true,
  });
  log('ok', 'log.pbStarted', {
    mode: (status.mode || res.mode || pbCfg.mode).toUpperCase(),
    pid: status.pid || res.pid || '—',
  });
  return { ok: true, status, unwrapStatus: unwrapBridge ? unwrapBridge.getStatus() : null };
});

ipcMain.handle('proxybridge:stop', async () => {
  const res = await pbMgr.stop(cfg.data.proxybridge, cfg.data.proxybridgeRuntime);
  cfg.setProxyBridgeRuntime(null);
  const list = await launch.listProcesses();
  const status = await pbMgr.getStatus(cfg.data.proxybridge, null, list);
  log('warn', 'log.pbStopped', {
    mode: (res.stoppedMode || cfg.data.proxybridge.mode).toUpperCase(),
    pid: res.stoppedPid || '—',
  });
  return { ok: true, status };
});

ipcMain.handle('proxybridge:open-ui', async () => {
  const res = await pbMgr.openUi(cfg.data.proxybridge, cfg.data.proxybridgeRuntime);
  if (!res.ok) {
    log('err', res.errKey === 'err.pbMutexCliRunning' ? 'log.pbMutexCli' : 'log.pbStartFail', {
      reason: res.errKey,
    });
    return res;
  }
  log('sys', 'log.pbOpenedUi', { pid: res.pid || '—' });
  return res;
});

ipcMain.handle('proxybridge:test', async () => {
  log('sys', 'log.pbTestStart');
  const upstreamChecker = async () => {
    if (cfg.data.proxyMode === 'mihomo') {
      const list = await launch.listProcesses();
      const mSt = mihomoMgr ? await mihomoMgr.getStatus(cfg.data.mihomo, cfg.data.mihomoRuntime, list) : null;
      if (!mSt || !mSt.running) {
        return {
          ok: false,
          warn: true,
          summary: `Mihomo 127.0.0.1:${cfg.data.mihomo.port} stopped`,
          detail: 'weak link only',
        };
      }
      const scanRes = await proxy.scan(`http://127.0.0.1:${mSt.port}`, null, { strict: true, origin: 'mihomo' });
      return {
        ok: Boolean(scanRes.best),
        warn: !scanRes.best,
        summary: scanRes.best
          ? `Mihomo 127.0.0.1:${mSt.port} reachable (${scanRes.best.kind})`
          : `Mihomo 127.0.0.1:${mSt.port} unreachable`,
        detail: 'weak link only',
      };
    }
    const best = lastBestProxy || (await proxy.scan(cfg.data.proxyUrl)).best;
    return {
      ok: Boolean(best),
      warn: !best,
      summary: best ? `External ${launch.redact(best)} reachable` : 'No external proxy detected',
      detail: 'weak link only',
    };
  };

  const res = await pbMgr.runTest(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, {
    upstreamChecker,
    expectedUpstreamPort: cfg.data.proxyMode === 'mihomo' ? cfg.data.mihomo.port : null,
  });
  const stepLabels = {
    install: 'pb.stepInstall',
    process: 'pb.stepProcess',
    upstream: 'pb.stepUpstream',
    probe: 'pb.stepProbe',
  };
  res.steps.forEach((step, idx) => {
    const lvl = step.ok ? 'ok' : (step.warn ? 'warn' : 'err');
    log(lvl, 'log.pbTestStep', {
      index: idx + 1,
      label: stepLabels[step.id] || step.id,
      summary: step.summary,
      detail: step.detail ? ` (${step.detail})` : '',
    });
  });
  return res;
});

ipcMain.handle('proxybridge:pick-path', async (e, { target = 'gui' } = {}) => {
  const isWin = process.platform === 'win32';
  const filters = isWin
    ? [{ name: 'Executables', extensions: ['exe', 'cmd', 'bat'] }, { name: 'All files', extensions: ['*'] }]
    : [{ name: 'All files', extensions: ['*'] }];

  const r = await dialog.showOpenDialog(win, {
    title: target === 'cli' ? 'Select ProxyBridge CLI Executable' : 'Select ProxyBridge Application',
    properties: ['openFile'],
    filters,
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const picked = r.filePaths[0];
  if (target === 'gui') {
    const resolved = appResolve.resolveSelectedPath(picked);
    return {
      canceled: false,
      path: resolved.ok ? resolved.path : picked,
      bundlePath: resolved.bundlePath || null,
    };
  }
  return { canceled: false, path: picked, bundlePath: null };
});

ipcMain.handle('mobilebridge:status', async () => {
  const list = await launch.listProcesses();
  return mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
});

ipcMain.handle('mobilebridge:save-config', async (e, payload) => {
  const nextNode = payload && typeof payload.nodePath === 'string' ? payload.nodePath.trim() : '';
  if (nextNode && mobilebridge.isElectronExecutable(nextNode)) {
    return { ok: false, errKey: 'err.mbNodeElectron' };
  }
  const rawPort = payload && payload.port !== undefined && payload.port !== '' ? Number(payload.port) : 58470;
  if (!Number.isInteger(rawPort) || rawPort < 1024 || rawPort > 65535) {
    return { ok: false, errKey: 'err.mbInvalidPort' };
  }
  const saved = cfg.setMobileBridge({ ...payload, port: rawPort });
  mbMgr.clearCache();
  const list = await launch.listProcesses();
  const status = await mbMgr.getStatus(saved, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
  log('ok', 'log.mbConfigSaved', {
    mode: saved.launchMode === 'launchagent' ? 'LaunchAgent' : 'serve',
    port: saved.port,
  });
  return { ok: true, mobilebridge: saved, status };
});

ipcMain.handle('mobilebridge:start', async () => {
  const mbCfg = cfg.data.mobilebridge;
  log('sys', 'log.mbStarting', {
    mode: mbCfg.launchMode === 'launchagent' ? 'LaunchAgent' : 'serve',
    port: mbCfg.port,
  });
  const res = await mbMgr.start(mbCfg, cfg.data.mobilebridgeRuntime);
  if (!res.ok) {
    log('err', 'log.mbStartFail', { reason: res.reason || res.errKey });
    const list = await launch.listProcesses();
    const status = await mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
    return { ...res, status };
  }
  if (res.launchMode === 'serve' && !res.alreadyRunning && res.pid) {
    cfg.setMobileBridgeRuntime({
      pid: res.pid,
      launchMode: 'serve',
      port: res.port || mbCfg.port,
      at: res.at || Date.now(),
      bootAt: res.bootAt || bootTime(),
    });
  } else if (res.launchMode === 'launchagent') {
    cfg.setMobileBridgeRuntime(null);
  }
  const list = await launch.listProcesses();
  const status = await mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
  log('ok', 'log.mbStarted', {
    mode: (status.launchType || res.launchMode || mbCfg.launchMode) === 'launchagent' ? 'LaunchAgent' : 'serve',
    pid: status.pid || res.pid || '—',
    port: status.port || mbCfg.port,
  });
  return { ok: true, status };
});

ipcMain.handle('mobilebridge:stop', async () => {
  const res = await mbMgr.stop(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime);
  cfg.setMobileBridgeRuntime(null);
  const list = await launch.listProcesses();
  const status = await mbMgr.getStatus(cfg.data.mobilebridge, null, list, { forceDetect: true });
  log('warn', res.uninstalledAgent ? 'log.mbStoppedAgent' : 'log.mbStopped', {
    pid: res.stoppedPid || '—',
  });
  return { ok: true, status };
});

ipcMain.handle('mobilebridge:restart', async () => {
  const mbCfg = cfg.data.mobilebridge;
  log('sys', 'log.mbRestarting', {
    mode: mbCfg.launchMode === 'launchagent' ? 'LaunchAgent' : 'serve',
    port: mbCfg.port,
  });
  const res = await mbMgr.restart(mbCfg, cfg.data.mobilebridgeRuntime);
  if (!res.ok) {
    log('err', 'log.mbStartFail', { reason: res.reason || res.errKey });
    const list = await launch.listProcesses();
    const status = await mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
    return { ...res, status };
  }
  if (res.launchMode === 'serve' && res.pid) {
    cfg.setMobileBridgeRuntime({
      pid: res.pid,
      launchMode: 'serve',
      port: res.port || mbCfg.port,
      at: res.at || Date.now(),
      bootAt: res.bootAt || bootTime(),
    });
  } else if (res.launchMode === 'launchagent') {
    cfg.setMobileBridgeRuntime(null);
  }
  const list = await launch.listProcesses();
  const status = await mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
  log('ok', 'log.mbStarted', {
    mode: (status.launchType || res.launchMode || mbCfg.launchMode) === 'launchagent' ? 'LaunchAgent' : 'serve',
    pid: status.pid || res.pid || '—',
    port: status.port || mbCfg.port,
  });
  return { ok: true, status };
});

ipcMain.handle('mobilebridge:doctor', async () => {
  log('sys', 'log.mbDoctorStart');
  const res = await mbMgr.runDoctor(cfg.data.mobilebridge);
  const list = await launch.listProcesses();
  const status = await mbMgr.getStatus(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, list, { forceDetect: true });
  if (!res.ok) {
    log('err', 'log.mbDoctorFail', { reason: res.reason || res.errKey });
    return { ...res, status };
  }
  const r = res.report;
  log(r.daemonRunning ? 'ok' : 'warn', 'log.mbDoctorDaemon', {
    daemon: r.daemonRunning ? 'ONLINE' : 'STOPPED',
    agent: r.launchAgentInstalled ? 'installed' : 'none',
    port: r.port,
  });
  log(r.funnelUrl ? 'ok' : 'warn', 'log.mbDoctorNetwork', {
    lan: r.lanUrl || '—',
    tunnel: r.funnelUrl || 'none',
  });
  log(r.agyExists ? 'ok' : 'warn', 'log.mbDoctorAgy', {
    agy: r.agyExists ? r.agyBin : 'missing',
    proxy: r.proxyMode || 'direct',
    sessions: r.sqliteReadonlyCount,
  });
  return { ok: true, report: r, status, elapsedMs: res.elapsedMs };
});

ipcMain.handle('mobilebridge:pick-path', async (e, { target = 'script' } = {}) => {
  const isWin = process.platform === 'win32';
  if (target === 'stateDir') {
    const r = await dialog.showOpenDialog(win, {
      title: 'Select AG Mobile Bridge State Directory',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    return { canceled: false, path: r.filePaths[0] };
  }

  const isNode = target === 'node';
  const filters = isNode
    ? (isWin ? [{ name: 'Node executable', extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }] : [{ name: 'All files', extensions: ['*'] }])
    : [{ name: 'JavaScript Module', extensions: ['mjs', 'js'] }, { name: 'All files', extensions: ['*'] }];

  const r = await dialog.showOpenDialog(win, {
    title: isNode ? 'Select Node.js (>= 22) Executable' : 'Select ag-mobile-bridge.mjs Script',
    properties: ['openFile'],
    filters,
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const picked = r.filePaths[0];
  if (isNode && mobilebridge.isElectronExecutable(picked)) {
    return { canceled: false, rejectedElectron: true, path: picked };
  }
  return { canceled: false, rejectedElectron: false, path: picked };
});

ipcMain.handle('tailscale:status', async () => {
  const list = await launch.listProcesses();
  return tsMgr.getStatus(cfg.data.tailscale, cfg.data.tailscaleRuntime, list, { forceRefresh: true });
});

ipcMain.handle('tailscale:save-config', async (e, payload) => {
  const rawPort = payload && payload.servePort !== undefined && payload.servePort !== '' ? Number(payload.servePort) : 58470;
  if (!Number.isInteger(rawPort) || rawPort < 1024 || rawPort > 65535) {
    return { ok: false, errKey: 'err.tsInvalidServePort' };
  }
  const rawHttpsPort = payload && payload.serveHttpsPort !== undefined && payload.serveHttpsPort !== '' ? Number(payload.serveHttpsPort) : 443;
  if (!Number.isInteger(rawHttpsPort) || rawHttpsPort < 1 || rawHttpsPort > 65535) {
    return { ok: false, errKey: 'err.tsInvalidHttpsPort' };
  }
  const saved = cfg.setTailscale({ ...payload, servePort: rawPort, serveHttpsPort: rawHttpsPort });
  tsMgr.clearCache();
  const list = await launch.listProcesses();
  const status = await tsMgr.getStatus(saved, cfg.data.tailscaleRuntime, list);
  log('ok', 'log.tsConfigSaved', {
    mode: saved.mode.toUpperCase(),
    servePort: saved.servePort,
    peer: saved.testPeer || 'auto',
  });
  return { ok: true, tailscale: saved, status };
});

ipcMain.handle('tailscale:start', async () => {
  const tsCfg = cfg.data.tailscale;
  log('sys', 'log.tsStarting', { mode: tsCfg.mode.toUpperCase() });
  const res = await tsMgr.start(tsCfg, cfg.data.tailscaleRuntime);
  if (!res.ok) {
    if (res.errKey === 'err.tsNeedsLogin') {
      log('warn', 'log.tsNeedsLogin', { url: res.authUrl || tailscale.ADMIN_CONSOLE_URL });
    } else {
      log('err', 'log.tsStartFail', { reason: res.reason || res.errKey });
    }
    const list = await launch.listProcesses();
    const status = await tsMgr.getStatus(cfg.data.tailscale, cfg.data.tailscaleRuntime, list);
    return { ...res, status };
  }
  cfg.setTailscaleRuntime({
    mode: res.mode || tsCfg.mode,
    pid: res.pid || null,
    managed: true,
    at: res.at || Date.now(),
    bootAt: res.bootAt || bootTime(),
  });
  const list = await launch.listProcesses();
  const status = await tsMgr.getStatus(cfg.data.tailscale, cfg.data.tailscaleRuntime, list);
  log('ok', 'log.tsStarted', {
    mode: (status.mode || res.mode || tsCfg.mode).toUpperCase(),
    ip: status.ipv4 || '—',
    dns: status.dnsName || '—',
  });
  if (res.serveWarning) {
    log('warn', 'log.tsServeWarn', { reason: res.serveWarning });
  } else if (res.serveApplied) {
    log('ok', 'log.tsServeEnabled', {
      url: (status.serve && status.serve.url) || `:${tsCfg.serveHttpsPort}`,
      port: tsCfg.servePort,
    });
  }
  return { ok: true, status };
});

ipcMain.handle('tailscale:stop', async () => {
  const res = await tsMgr.stop(cfg.data.tailscale, cfg.data.tailscaleRuntime);
  cfg.setTailscaleRuntime(null);
  const list = await launch.listProcesses();
  const status = await tsMgr.getStatus(cfg.data.tailscale, null, list);
  log('warn', 'log.tsStopped', {
    mode: (res.stoppedMode || cfg.data.tailscale.mode).toUpperCase(),
    pid: res.stoppedPid || '—',
  });
  return { ok: true, status };
});

ipcMain.handle('tailscale:open-ui', async () => {
  const res = await tsMgr.openUi(cfg.data.tailscale, cfg.data.tailscaleRuntime);
  if (!res.ok) {
    log('err', 'log.tsStartFail', { reason: res.reason || res.errKey });
    return res;
  }
  log('sys', 'log.tsOpenedUi', { url: res.url });
  return res;
});

ipcMain.handle('tailscale:serve-toggle', async (e, payload) => {
  const tsCfg = cfg.data.tailscale;
  const res = await tsMgr.toggleServe(tsCfg, payload || {});
  const list = await launch.listProcesses();
  const status = await tsMgr.getStatus(tsCfg, cfg.data.tailscaleRuntime, list);
  if (!res.ok) {
    log('err', 'log.tsServeFail', { reason: res.reason || res.errKey });
    return { ...res, status };
  }
  if (res.enabled) {
    log('ok', 'log.tsServeEnabled', {
      url: (res.serve && res.serve.url) || `:${tsCfg.serveHttpsPort}`,
      port: tsCfg.servePort,
    });
  } else {
    log('warn', 'log.tsServeDisabled', { httpsPort: tsCfg.serveHttpsPort });
  }
  return { ...res, status };
});

ipcMain.handle('tailscale:test', async () => {
  log('sys', 'log.tsTestStart');
  const res = await tsMgr.runTest(cfg.data.tailscale, cfg.data.tailscaleRuntime);
  const stepLabels = {
    install: 'ts.stepInstall',
    tailnet: 'ts.stepTailnet',
    ping: 'ts.stepPing',
  };
  res.steps.forEach((step, idx) => {
    const lvl = step.ok ? (step.warn ? 'warn' : 'ok') : (step.warn ? 'warn' : 'err');
    log(lvl, 'log.tsTestStep', {
      index: idx + 1,
      label: stepLabels[step.id] || step.id,
      summary: step.summary,
      detail: step.detail ? ` (${step.detail})` : '',
    });
  });
  return res;
});

ipcMain.handle('tailscale:pick-path', async (e, { target = 'gui' } = {}) => {
  const isWin = process.platform === 'win32';
  const filters = isWin
    ? [{ name: 'Executables', extensions: ['exe', 'cmd', 'bat'] }, { name: 'All files', extensions: ['*'] }]
    : [{ name: 'All files', extensions: ['*'] }];

  const r = await dialog.showOpenDialog(win, {
    title: target === 'cli' ? 'Select Tailscale CLI Executable' : 'Select Tailscale Application',
    properties: ['openFile'],
    filters,
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  const picked = r.filePaths[0];
  if (target === 'gui') {
    const resolved = appResolve.resolveSelectedPath(picked);
    return {
      canceled: false,
      path: resolved.ok ? resolved.path : picked,
      bundlePath: resolved.bundlePath || null,
    };
  }
  return { canceled: false, path: picked, bundlePath: null };
});

ipcMain.handle('open-external', (e, url) => {
  if (/^https?:\/\//.test(url)) shell.openExternal(url);
});

ipcMain.on('win', (e, action) => {
  if (!win) return;
  if (action === 'minimize') win.minimize();
  else if (action === 'close') win.close();
  else if (action === 'maximize') {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  } else if (action === 'fullscreen') {
    win.setFullScreen(!win.isFullScreen());
  }
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => bringToForeground());
}

app.whenReady().then(() => {
  cfg = new Config(app.getPath('userData'));
  if (cfg.migratedToManagedPipeline) {
    cfg.save();
    log('ok', 'log.pbMigratedToManaged', {});
  }
  mihomoMgr = mihomo.createManager(path.join(app.getPath('userData'), 'mihomo'));
  pbMgr = proxybridge.createManager(path.join(app.getPath('userData'), 'proxybridge'));
  mbMgr = mobilebridge.createManager(path.join(app.getPath('userData'), 'mobilebridge'));
  tsMgr = tailscale.createManager(path.join(app.getPath('userData'), 'tailscale'), {
    openExternal: url => shell.openExternal(url),
  });
  unwrapBridge = unwrap.createUnwrapBridge();
  syncUnwrapAndPbProfile().catch(() => {});
  if (!cfg.data.mihomo.secret) {
    cfg.setMihomo({ secret: mihomo.generateSecret() });
  }
  const savedMap = cfg.data.launchedDesktops || {};
  for (const [appId, rec] of Object.entries(savedMap)) {
    if (rec && Number.isInteger(rec.pid)) {
      launchedMap.set(appId, { ...rec, verified: false });
    }
  }
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else bringToForeground();
  });
});

app.on('before-quit', () => {
  if (unwrapBridge) {
    unwrapBridge.stop().catch(() => {});
  }
  if (cfg && cfg.data.mihomo && cfg.data.mihomo.stopOnQuit && cfg.data.mihomoRuntime && mihomoMgr) {
    mihomoMgr.stop(cfg.data.mihomo, cfg.data.mihomoRuntime, { sync: true });
    cfg.setMihomoRuntime(null);
  }
  if (cfg && cfg.data.proxybridge && cfg.data.proxybridge.stopOnQuit && cfg.data.proxybridgeRuntime && pbMgr) {
    pbMgr.stop(cfg.data.proxybridge, cfg.data.proxybridgeRuntime, { sync: true });
    cfg.setProxyBridgeRuntime(null);
  }
  if (
    cfg && cfg.data.mobilebridge
    && cfg.data.mobilebridge.launchMode === 'serve'
    && cfg.data.mobilebridge.stopOnQuit
    && cfg.data.mobilebridgeRuntime
    && cfg.data.mobilebridgeRuntime.launchMode === 'serve'
    && mbMgr
  ) {
    mbMgr.stop(cfg.data.mobilebridge, cfg.data.mobilebridgeRuntime, { sync: true });
    cfg.setMobileBridgeRuntime(null);
  }
  if (
    cfg && cfg.data.tailscale
    && cfg.data.tailscale.stopOnQuit
    && cfg.data.tailscaleRuntime
    && cfg.data.tailscaleRuntime.managed
    && tsMgr
  ) {
    tsMgr.stop(cfg.data.tailscale, cfg.data.tailscaleRuntime, { sync: true });
    cfg.setTailscaleRuntime(null);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
