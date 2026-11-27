const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const Config = require('./core/config');
const appResolve = require('./core/app-resolve');
const proxy = require('./core/proxy');
const launch = require('./core/launch');

let win = null;
let cfg = null;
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
      return { byAppId };
    })().finally(() => { statusInFlight = null; });
  }
  return statusInFlight;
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

ipcMain.handle('boot', () => ({
  platform: process.platform,
  appVersion: app.getVersion(),
  config: cfg.data,
  name: APP_NAME,
  noProxy: launch.NO_PROXY_VALUE,
  templates: appResolve.TEMPLATE_META,
  state: win ? winState() : { maximized: false, fullscreen: false, minimized: false, visible: true },
}));

ipcMain.handle('probe', async () => {
  const out = { proxyBest: null, results: [], noProxy: launch.NO_PROXY_VALUE, byAppId: {} };
  lastPreflight = null;

  const best = await proxy.scan(cfg.data.proxyUrl, r => {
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
  lastBestProxy = best.best;
  lastProxyScanAt = best.best ? Date.now() : 0;
  out.results = best.results;

  log(best.best ? 'ok' : 'err', best.best ? 'log.proxyOk' : 'log.proxyNone',
    best.best && {
      ep: launch.redact(best.best),
      kind: best.best.kind,
      openai: best.best.secondaryOk ? 'log.proxyOk.yes' : 'log.proxyOk.no',
    });

  const statusRes = await processStatus();
  out.byAppId = statusRes.byAppId;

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
    return lastBestProxy;
  }
  if (!proxyScanInFlight) {
    proxyScanInFlight = proxy.scan(cfg.data.proxyUrl)
      .then(r => {
        lastBestProxy = r.best;
        lastProxyScanAt = r.best ? Date.now() : 0;
        return r.best;
      })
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

    const best = await resolveLaunchProxy();
    if (!best) return { ok: false, errKey: 'err.noProxy', appId: appProfile.id };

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
    return {
      ok: true,
      app: saved,
      apps: cfg.data.apps,
      activeAppId: cfg.data.activeAppId,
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
  return {
    ok: true,
    apps,
    activeAppId: cfg.data.activeAppId,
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
    return { ok: true, ...res, status: await processStatus() };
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
    const scanRes = await proxy.scan(cfg.data.proxyUrl);
    best = scanRes.best;
    lastBestProxy = best;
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
    const scanRes = await proxy.scan(cfg.data.proxyUrl);
    best = scanRes.best;
    lastBestProxy = best;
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

ipcMain.handle('get-proxy-commands', async () => {
  let best = lastBestProxy;
  if (!best) {
    const scanRes = await proxy.scan(cfg.data.proxyUrl);
    best = scanRes.best;
    lastBestProxy = best;
  }
  return launch.buildProxyCommands(best);
});

ipcMain.handle('set-proxy', (e, url) => {
  cfg.set({ proxyUrl: url || null });
  lastBestProxy = null;
  lastProxyScanAt = 0;
  lastPreflight = null;
  log('ok', url ? 'log.manualProxy' : 'log.clearedProxy', url && { url });
  return cfg.data;
});

ipcMain.handle('set-preflight', (e, on) => {
  cfg.set({ preflight: !!on });
  log('ok', on ? 'log.preflightOn' : 'log.preflightOff');
  return cfg.data.preflight;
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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
