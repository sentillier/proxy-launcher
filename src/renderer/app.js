const $ = id => document.getElementById(id);
const t = (k, p) => window.I18N.t(k, p);

const els = {
  root: document.documentElement,
  chassis: $('chassis'),
  osChip: $('osChip'), revChip: $('revChip'), langSeg: $('langSeg'), themeSeg: $('themeSeg'),
  modulesWrap: $('modulesWrap'), btnModulesMenu: $('btnModulesMenu'),
  modCountBadge: $('modCountBadge'), modPopCount: $('modPopCount'), modulesPopover: $('modulesPopover'),
  panelEnvmap: $('panelEnvmap'), panelConsole: $('panelConsole'),
  topoDeck: $('topoDeck'), deckTitleEn: $('deckTitleEn'), deckTitleCn: $('deckTitleCn'),
  topoScroll: $('topoScroll'), topoCanvas: $('topoCanvas'), topoWires: $('topoWires'),
  nodeLocal: $('nodeLocal'), localIpReadout: $('localIpReadout'), topoAppList: $('topoAppList'),
  nodeProxy: $('nodeProxy'), topoCh01Title: $('topoCh01Title'), proxyReadout: $('proxyReadout'), proxyKindReadout: $('proxyKindReadout'),
  nodeProxyBridge: $('nodeProxyBridge'), topoPbMode: $('topoPbMode'), topoPbSub: $('topoPbSub'),
  nodeMobileBridge: $('nodeMobileBridge'), topoMbPort: $('topoMbPort'), topoMbSub: $('topoMbSub'),
  nodeVps: $('nodeVps'), topoVpsCountry: $('topoVpsCountry'), topoVpsIp: $('topoVpsIp'), topoVpsSub: $('topoVpsSub'),
  nodeTailscale: $('nodeTailscale'), topoTsTag: $('topoTsTag'), topoTsSub: $('topoTsSub'),
  nodePhone: $('nodePhone'), topoPhoneRtt: $('topoPhoneRtt'), topoPhoneSub: $('topoPhoneSub'),
  laneGoogle: $('laneGoogle'), laneGithub: $('laneGithub'), laneCloudflare: $('laneCloudflare'), laneOpenai: $('laneOpenai'),
  rttGoogle: $('rttGoogle'), rttGithub: $('rttGithub'), rttCloudflare: $('rttCloudflare'), rttOpenai: $('rttOpenai'),
  btnToggleIp: $('btnToggleIp'), btnDiagnose: $('btnDiagnose'), btnBenchmark: $('btnBenchmark'),
  proxyModeSeg: $('proxyModeSeg'),
  ch01: $('ch01'), ch01Value: $('ch01Value'), ch01Meta: $('ch01Meta'),
  mihomoRow: $('mihomoRow'), extProxyRow: $('extProxyRow'),
  mihomoStatusVal: $('mihomoStatusVal'), mihomoLockBadge: $('mihomoLockBadge'),
  btnMihomoToggle: $('btnMihomoToggle'), btnMihomoRestart: $('btnMihomoRestart'),
  btnMihomoWebUI: $('btnMihomoWebUI'), btnMihomoUpdateSub: $('btnMihomoUpdateSub'),
  btnMihomoConfig: $('btnMihomoConfig'),
  mihomoMetaBin: $('mihomoMetaBin'), mihomoMetaSource: $('mihomoMetaSource'), mihomoMetaStrict: $('mihomoMetaStrict'),
  ch02: $('ch02'), pbStatusVal: $('pbStatusVal'), pbModeBadge: $('pbModeBadge'), pbSourceBadge: $('pbSourceBadge'),
  btnPbToggle: $('btnPbToggle'), btnPbRestart: $('btnPbRestart'), btnPbTest: $('btnPbTest'), btnPbOpenUi: $('btnPbOpenUi'), btnPbConfig: $('btnPbConfig'),
  pbMetaVer: $('pbMetaVer'), pbMetaExt: $('pbMetaExt'), pbMetaCfg: $('pbMetaCfg'), pbMetaTest: $('pbMetaTest'),
  ch03: $('ch03'), mbStatusVal: $('mbStatusVal'), mbModeBadge: $('mbModeBadge'), mbTunnelBadge: $('mbTunnelBadge'),
  btnMbToggle: $('btnMbToggle'), btnMbRestart: $('btnMbRestart'), btnMbDoctor: $('btnMbDoctor'), btnMbConfig: $('btnMbConfig'),
  mbMetaVer: $('mbMetaVer'), mbMetaNet: $('mbMetaNet'), mbMetaGuard: $('mbMetaGuard'),
  ch04: $('ch04'), tsStatusVal: $('tsStatusVal'), tsModeBadge: $('tsModeBadge'), tsSourceBadge: $('tsSourceBadge'),
  btnTsToggle: $('btnTsToggle'), btnTsTest: $('btnTsTest'), btnTsOpenUi: $('btnTsOpenUi'), btnTsConfig: $('btnTsConfig'),
  tsMetaVer: $('tsMetaVer'), tsMetaNet: $('tsMetaNet'), tsMetaServe: $('tsMetaServe'), tsMetaTest: $('tsMetaTest'),
  btnRetarget: $('btnRetarget'), btnProxyManual: $('btnProxyManual'), preflightToggle: $('preflightToggle'),
  proxyForm: $('proxyForm'), proxyInput: $('proxyInput'), proxyApply: $('proxyApply'), proxyClear: $('proxyClear'),
  deckGrid: $('deckGrid'), btnAddApp: $('btnAddApp'), btnImportApps: $('btnImportApps'), btnExportApps: $('btnExportApps'),
  copyBar: $('copyBar'), envTitleCn: $('envTitleCn'), envGrid: $('envGrid'), argsPreview: $('argsPreview'),
  consoleBody: $('consoleBody'), plateCn: $('plateCn'), btnMax: $('btnMax'), btnFull: $('btnFull'),

  appDetailModal: $('appDetailModal'), appDetailCard: $('appDetailCard'),
  appModal: $('appModal'), modalTitle: $('modalTitle'), templateBar: $('templateBar'),
  templateHint: $('templateHint'), fName: $('fName'), fKindSeg: $('fKindSeg'),
  fPath: $('fPath'), btnPickPath: $('btnPickPath'), fBundleHint: $('fBundleHint'),
  fChromiumRow: $('fChromiumRow'), fChromium: $('fChromium'),
  fRouteSeg: $('fRouteSeg'), fBlockQuic: $('fBlockQuic'),
  fArgs: $('fArgs'), fEnv: $('fEnv'), modalErr: $('modalErr'),
  btnModalClose: $('btnModalClose'), btnModalDelete: $('btnModalDelete'),
  btnModalCancel: $('btnModalCancel'), btnModalSave: $('btnModalSave'),

  mihomoModal: $('mihomoModal'), btnMihomoModalClose: $('btnMihomoModalClose'),
  mBinPath: $('mBinPath'), btnPickMihomoBin: $('btnPickMihomoBin'), mBinHint: $('mBinHint'),
  mSourceSeg: $('mSourceSeg'), mUrlGroup: $('mUrlGroup'), mFileGroup: $('mFileGroup'),
  mSubUrl: $('mSubUrl'), mLocalYaml: $('mLocalYaml'), btnPickMihomoYaml: $('btnPickMihomoYaml'),
  mUsSyncTarget: $('mUsSyncTarget'),
  mPort: $('mPort'), mCtrlPort: $('mCtrlPort'), mSecret: $('mSecret'),
  mOverridePreview: $('mOverridePreview'), mStopOnQuit: $('mStopOnQuit'),
  mPerfOptimize: $('mPerfOptimize'), mAnytlsPool: $('mAnytlsPool'), mAutoFailover: $('mAutoFailover'),
  mHy2Up: $('mHy2Up'), mHy2Down: $('mHy2Down'), mAuditHint: $('mAuditHint'),
  mModalErr: $('mModalErr'), btnMihomoModalCancel: $('btnMihomoModalCancel'), btnMihomoModalSave: $('btnMihomoModalSave'),

  pbModal: $('proxybridgeModal'), btnPbModalClose: $('btnPbModalClose'),
  pbModeSeg: $('pbModeSeg'), pbGuiPath: $('pbGuiPath'), btnPickPbGui: $('btnPickPbGui'), pbGuiHint: $('pbGuiHint'),
  pbCliPath: $('pbCliPath'), btnPickPbCli: $('btnPickPbCli'), pbCliHint: $('pbCliHint'),
  pbCliArgsBox: $('pbCliArgsBox'), pbCliArgs: $('pbCliArgs'), pbTestUrl: $('pbTestUrl'), pbStopOnQuit: $('pbStopOnQuit'),
  pbManagedProfile: $('pbManagedProfile'), pbReclaimSysProxy: $('pbReclaimSysProxy'), pbFastDnsOff: $('pbFastDnsOff'), pbManagedHint: $('pbManagedHint'),
  pbModalErr: $('pbModalErr'), btnPbModalCancel: $('btnPbModalCancel'), btnPbModalSave: $('btnPbModalSave'),

  mbModal: $('mobilebridgeModal'), btnMbModalClose: $('btnMbModalClose'),
  mbModeSeg: $('mbModeSeg'), mbModeHint: $('mbModeHint'),
  mbNodePath: $('mbNodePath'), btnPickMbNode: $('btnPickMbNode'), mbNodeHint: $('mbNodeHint'),
  mbScriptPath: $('mbScriptPath'), btnPickMbScript: $('btnPickMbScript'), mbScriptHint: $('mbScriptHint'),
  mbPort: $('mbPort'), mbStateDir: $('mbStateDir'), btnPickMbStateDir: $('btnPickMbStateDir'),
  mbAllowSleepRow: $('mbAllowSleepRow'), mbAllowSleep: $('mbAllowSleep'),
  mbStopOnQuitRow: $('mbStopOnQuitRow'), mbStopOnQuit: $('mbStopOnQuit'), mbAgentOnlyHint: $('mbAgentOnlyHint'),
  mbModalErr: $('mbModalErr'), btnMbModalCancel: $('btnMbModalCancel'), btnMbModalSave: $('btnMbModalSave'),

  tsModal: $('tailscaleModal'), btnTsModalClose: $('btnTsModalClose'),
  tsModeSeg: $('tsModeSeg'), tsModeHint: $('tsModeHint'),
  tsGuiPath: $('tsGuiPath'), btnPickTsGui: $('btnPickTsGui'), tsGuiHint: $('tsGuiHint'),
  tsCliPath: $('tsCliPath'), btnPickTsCli: $('btnPickTsCli'), tsCliHint: $('tsCliHint'),
  tsCliArgsBox: $('tsCliArgsBox'), tsCliArgs: $('tsCliArgs'),
  tsAutoServe: $('tsAutoServe'), tsServePort: $('tsServePort'), tsServeHttpsPort: $('tsServeHttpsPort'),
  tsServeLiveHint: $('tsServeLiveHint'), btnTsServeToggle: $('btnTsServeToggle'),
  tsTestPeer: $('tsTestPeer'), tsPeerChips: $('tsPeerChips'), tsStopOnQuit: $('tsStopOnQuit'),
  tsModalErr: $('tsModalErr'), btnTsModalCancel: $('btnTsModalCancel'), btnTsModalSave: $('btnTsModalSave'),
};

let appName = { en: 'Proxy Launcher', zh: '代理注入启动器' };

const EYE_ICONS = {
  show: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  hide: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
};

function maskIp(ip) {
  if (!ip) return '—';
  const parts = String(ip).trim().split('.');
  if (parts.length === 4) return `${parts[0]}.***.***.${parts[3]}`;
  return ip.length > 7 ? `${ip.slice(0, 3)}****${ip.slice(-3)}` : '****';
}

/* Pure string helpers matching core/app-resolve.js so sandboxed renderer needs no Node require. */
function parseArgsString(str) {
  if (!str || typeof str !== 'string') return [];
  const out = [];
  let cur = '';
  let quote = null;
  let hasToken = false;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < str.length) {
        cur += str[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = null;
      } else {
        cur += ch;
      }
      hasToken = true;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        out.push(cur);
        cur = '';
        hasToken = false;
      }
    } else {
      cur += ch;
      hasToken = true;
    }
  }
  if (hasToken) out.push(cur);
  return out;
}

function formatArgsString(args) {
  if (!Array.isArray(args) || !args.length) return '';
  return args.map(a => (/\s|"/.test(String(a)) ? `"${String(a).replace(/"/g, '\\"')}"` : String(a))).join(' ');
}

function parseEnvText(text) {
  const out = {};
  if (!text || typeof text !== 'string') return out;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      if (val.length >= 2) val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

function formatEnvText(envObj) {
  if (!envObj || typeof envObj !== 'object') return '';
  return Object.entries(envObj)
    .filter(([k]) => String(k).trim())
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

const state = {
  platform: 'win32',
  proxyMode: 'mihomo',
  mihomoConfig: {
    binPath: '',
    sourceType: 'url',
    subscriptionUrl: '',
    localConfigPath: '',
    usSyncTargetPath: '',
    port: 7890,
    ctrlPort: 19090,
    secret: '',
    stopOnQuit: false,
    lastSubUpdatedAt: null,
    perfOptimize: true,
    anytlsPool: true,
    autoFailover: true,
    hy2UpMbps: null,
    hy2DownMbps: null,
  },
  mihomoStatus: null,
  mihomoBusy: null, // 'starting' | 'stopping' | 'restarting' | 'updating' | null
  pbConfig: {
    mode: 'cli',
    guiPath: '',
    cliPath: '',
    cliArgs: '--profile Default',
    stopOnQuit: false,
    testUrl: 'https://www.google.com/generate_204',
    managedProfile: true,
    fastDnsOff: true,
    reclaimSysProxy: true,
    unwrapPort: 17890,
  },
  pbStatus: null,
  unwrapStatus: null,
  routeMetaByAppId: {},
  pbBusy: null, // 'starting' | 'stopping' | 'testing' | null
  pbLastTest: '—',
  pbLastTestOk: null,
  mbConfig: {
    launchMode: 'serve',
    nodePath: '',
    entryScript: '',
    stateDir: '',
    port: 58470,
    allowSleep: false,
    stopOnQuit: false,
  },
  mbStatus: null,
  mbBusy: null, // 'starting' | 'stopping' | 'restarting' | 'doctor' | null
  tsConfig: {
    mode: 'gui',
    guiPath: '',
    cliPath: '',
    cliArgs: '',
    autoServe: false,
    servePort: 58470,
    serveHttpsPort: 443,
    testPeer: '',
    stopOnQuit: false,
  },
  tsStatus: null,
  tsBusy: null, // 'starting' | 'stopping' | 'testing' | 'serve' | null
  tsLastTest: '—',
  tsLastTestOk: null,
  uiPanels: { tunnel: false, envmap: false, console: true, mobilebridge: true, tailscale: true },
  lockedReason: 'stopped', // 'stopped' | 'unreachable' | null
  best: null,
  noProxy: 'localhost,127.0.0.1,::1',
  templates: [],
  apps: [],
  activeAppId: null,
  statusByAppId: {},
  cardStateByAppId: {},
  detailAppId: null,
  ownCliByAppId: {},
  ipInfo: { direct: null, proxy: null },
  pings: [],
  diagnosing: false,
  benchmarking: false,
  ipMasked: localStorage.getItem('pl.ipMasked') !== 'false',
  probing: false,
  logs: [],
  modal: { open: false, editId: null, kind: 'desktop', routeMode: 'auto', bundlePath: null, templateId: null },
  mihomoModal: { open: false, sourceType: 'url' },
  pbModal: { open: false, mode: 'gui' },
  mbModal: { open: false, launchMode: 'serve' },
  tsModal: { open: false, mode: 'gui' },
};

let statusBusy = false;
const OS_LABEL = { win32: 'WINDOWS', darwin: 'MACOS', linux: 'LINUX' };
const url = ep => ep && `${ep.scheme}://${ep.host}:${ep.port}`;
const activeApp = () => state.apps.find(a => a.id === state.activeAppId) || state.apps[0] || null;
const appStatus = id => state.statusByAppId[id] || { exists: true, running: [], launchedPid: null, sessions: [] };
const cardState = id => state.cardStateByAppId[id] || { busy: null, stage: '', error: '' };
function effectiveRouteOf(app) {
  if (!app) return 'proxybridge';
  const meta = state.routeMetaByAppId && state.routeMetaByAppId[app.id];
  if (meta && meta.effectiveRouteMode) return meta.effectiveRouteMode;
  if (app.routeMode && app.routeMode !== 'auto') return app.routeMode;
  if (app.kind === 'cli') return 'direct-mihomo';
  return app.injectChromiumFlags ? 'direct-mihomo' : 'proxybridge';
}

/* --- theme & language ----------------------------------------------------- */

const THEME_KEY = 'pl.theme';
function applyTheme(mode) {
  els.root.dataset.theme = mode;
  localStorage.setItem(THEME_KEY, mode);
  els.themeSeg.querySelectorAll('button').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.theme === mode)));
}

function applyLang(lang) {
  window.I18N.setLang(lang);
  document.body.classList.toggle('lang-zh', lang === 'zh');
  window.I18N.applyStatic(document);
  els.langSeg.querySelectorAll('button').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  repaint();
}

els.themeSeg.addEventListener('click', e => {
  const b = e.target.closest('button[data-theme]');
  if (b) applyTheme(b.dataset.theme);
});
els.langSeg.addEventListener('click', e => {
  const b = e.target.closest('button[data-lang]');
  if (b) applyLang(b.dataset.lang);
});

/* --- spotlight tracking --------------------------------------------------- */

let rafId = null;
const pending = new Map();
function flushSpotlight() {
  rafId = null;
  for (const [el, ev] of pending) {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${Math.round(ev.clientX - r.left)}px`);
    el.style.setProperty('--my', `${Math.round(ev.clientY - r.top)}px`);
  }
  pending.clear();
}
function trackSpotlight(e) {
  if (paused) return;
  pending.set(e.currentTarget, e);
  if (rafId === null) rafId = requestAnimationFrame(flushSpotlight);
}
for (const el of document.querySelectorAll('.glass')) el.addEventListener('pointermove', trackSpotlight);

/* --- window chrome -------------------------------------------------------- */

let winFlags = { maximized: false, fullscreen: false };
function applyWinState(s) {
  winFlags = { maximized: !!s.maximized, fullscreen: !!s.fullscreen };
  els.btnMax.textContent = winFlags.maximized ? '❏' : '▢';
  els.btnMax.title = t(winFlags.maximized ? 'win.restore' : 'win.max');
  els.btnFull.textContent = winFlags.fullscreen ? '⤡' : '⤢';
  els.btnFull.title = t(winFlags.fullscreen ? 'win.unfull' : 'win.full');
  els.btnFull.classList.toggle('on', winFlags.fullscreen);
  els.btnMax.classList.toggle('on', winFlags.maximized);
}
window.launcher.onWinState(applyWinState);

/* --- cost control while hidden -------------------------------------------- */

let paused = false;
function setPaused(v) {
  const next = !!v;
  if (next === paused) return;
  paused = next;
  els.root.classList.toggle('paused', paused);
  if (paused) {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    pending.clear();
  } else {
    refreshStatus();
  }
}
window.launcher.onVisibility(({ visible }) => setPaused(!visible));
document.addEventListener('visibilitychange', () => setPaused(document.hidden));

/* --- console -------------------------------------------------------------- */

function stamp(ts) {
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function pushLog(level, k, p) {
  state.logs.push({ level, k, p, ts: Date.now() });
  if (state.logs.length > 400) state.logs.splice(0, state.logs.length - 400);
  appendLogLine(state.logs[state.logs.length - 1]);
  els.consoleBody.scrollTop = els.consoleBody.scrollHeight;
}

function appendLogLine(entry) {
  const row = document.createElement('div');
  row.className = 'line';
  row.dataset.lvl = entry.level;
  const time = document.createElement('time');
  time.textContent = stamp(entry.ts);
  const msg = document.createElement('span');
  msg.className = 'msg';
  msg.textContent = t(entry.k, entry.p);
  row.append(time, msg);
  els.consoleBody.appendChild(row);
}

function repaintLogs() {
  els.consoleBody.replaceChildren();
  state.logs.forEach(appendLogLine);
  els.consoleBody.scrollTop = els.consoleBody.scrollHeight;
}

window.launcher.onLog(e => pushLog(e.level, e.k, e.p));

/* --- rendering ------------------------------------------------------------ */

function setState(el, s) { if (el) el.dataset.state = s; }

function applyStatus(res, render = true) {
  state.statusByAppId = (res && res.byAppId) || {};
  if (res && res.routeMetaByAppId) {
    state.routeMetaByAppId = res.routeMetaByAppId;
  }
  if (res && res.unwrapStatus) {
    state.unwrapStatus = res.unwrapStatus;
  }
  if (res && res.proxybridgeStatus) {
    state.pbStatus = res.proxybridgeStatus;
  }
  if (res && res.mobilebridgeStatus && !res.mobilebridgeStatus.skipped) {
    state.mbStatus = res.mobilebridgeStatus;
  }
  if (res && res.tailscaleStatus && !res.tailscaleStatus.skipped) {
    state.tsStatus = res.tailscaleStatus;
  }
  if (res && res.mihomoStatus) {
    const wasRunning = state.mihomoStatus && state.mihomoStatus.running;
    state.mihomoStatus = res.mihomoStatus;
    if (state.proxyMode === 'mihomo' && wasRunning && !res.mihomoStatus.running && !state.mihomoBusy) {
      state.best = null;
      state.lockedReason = 'stopped';
      state.pings = [];
      state.ipInfo = { direct: state.ipInfo.direct, proxy: null };
      if (render) {
        renderTunnel();
        renderEnv();
      }
    }
  }
  for (const app of state.apps) {
    if (app.kind === 'cli') {
      const sessions = appStatus(app.id).sessions || [];
      const own = state.ownCliByAppId[app.id] || [];
      state.ownCliByAppId[app.id] = own.filter(pid => sessions.some(s => s.pid === pid));
    }
  }
  if (render) {
    renderProxy();
    renderProxyBridge();
    renderMobileBridge();
    renderTailscale();
    renderDeck();
    if (state.uiPanels && state.uiPanels.tunnel) {
      renderTunnel();
    }
  }
}

function renderProxyMode() {
  const isMihomo = state.proxyMode === 'mihomo';
  if (els.proxyModeSeg) {
    els.proxyModeSeg.querySelectorAll('button[data-mode]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.mode === state.proxyMode)));
  }
  if (els.mihomoRow) els.mihomoRow.hidden = !isMihomo;
  if (els.extProxyRow) els.extProxyRow.hidden = isMihomo;
}

function renderMihomoBar() {
  const mc = state.mihomoConfig || {};
  const ms = state.mihomoStatus || {};
  const port = ms.port || mc.port || 7890;
  const ctrlPort = ms.ctrlPort || mc.ctrlPort || 19090;
  const running = Boolean(ms.running);
  const busy = state.mihomoBusy;
  const broken = running && !state.probing && !state.best && state.lockedReason === 'unreachable';

  if (busy === 'starting' || busy === 'restarting' || state.probing) {
    setState(els.ch01, 'scan');
  } else if (broken) {
    setState(els.ch01, 'fail');
  } else if (running && state.best) {
    setState(els.ch01, 'ok');
  } else {
    setState(els.ch01, 'idle');
  }

  if (busy === 'starting' || busy === 'restarting') {
    els.mihomoStatusVal.textContent = t('mihomo.statusStarting', { port, ctrlPort });
  } else if (broken) {
    els.mihomoStatusVal.textContent = t('mihomo.statusBroken', { pid: ms.pid || '—', port });
  } else if (running) {
    els.mihomoStatusVal.textContent = t('mihomo.statusRunning', { pid: ms.pid || '—', port, ctrlPort });
  } else {
    els.mihomoStatusVal.textContent = t('mihomo.statusIdle', { port, ctrlPort });
  }

  els.mihomoLockBadge.classList.toggle('warn', broken);
  els.btnMihomoToggle.disabled = Boolean(busy);
  if (busy === 'starting' || busy === 'restarting') {
    els.btnMihomoToggle.textContent = t('mihomo.starting');
    els.btnMihomoToggle.className = 'btn-copy';
  } else if (busy === 'stopping') {
    els.btnMihomoToggle.textContent = t('mihomo.stopping');
    els.btnMihomoToggle.className = 'btn-copy';
  } else if (running) {
    els.btnMihomoToggle.textContent = t('mihomo.stop');
    els.btnMihomoToggle.className = 'btn-copy btn-danger';
  } else {
    els.btnMihomoToggle.textContent = t('mihomo.start');
    els.btnMihomoToggle.className = 'btn-copy btn-primary';
  }

  els.btnMihomoRestart.hidden = !running;
  els.btnMihomoRestart.disabled = Boolean(busy);
  els.btnMihomoWebUI.disabled = !running || Boolean(busy);
  els.btnMihomoUpdateSub.disabled = busy === 'updating' || busy === 'starting' || busy === 'restarting' || (mc.sourceType !== 'file' && !mc.subscriptionUrl);
  els.btnMihomoConfig.disabled = Boolean(busy);

  const detectedPath = ms.binPath || mc.binPath;
  els.mihomoMetaBin.textContent = ms.binDetected || detectedPath
    ? t('mihomo.metaBinFound', { path: detectedPath })
    : t('mihomo.metaBinMissing');

  if (mc.sourceType === 'file') {
    if (mc.localConfigPath) {
      const base = mc.localConfigPath.split(/[/\\]/).pop();
      els.mihomoMetaSource.textContent = t('mihomo.metaSrcFile', { file: base });
    } else {
      els.mihomoMetaSource.textContent = t('mihomo.metaSrcUnset');
    }
  } else if (mc.subscriptionUrl) {
    els.mihomoMetaSource.textContent = t(ms.hasCachedSub ? 'mihomo.metaSrcUrlCached' : 'mihomo.metaSrcUrl');
  } else {
    els.mihomoMetaSource.textContent = t('mihomo.metaSrcUnset');
  }

  els.mihomoMetaStrict.textContent = broken
    ? t('mihomo.metaBlocked', { port })
    : t('mihomo.metaStrict', { port });
  els.mihomoMetaStrict.className = broken ? 'strict-err' : 'strict-ok';
}

function renderProxy() {
  renderProxyMode();
  if (state.proxyMode === 'mihomo') {
    renderMihomoBar();
    return;
  }
  const b = state.best;
  if (state.probing) {
    setState(els.ch01, 'scan');
    els.ch01Value.textContent = t('ch01.probing');
    els.ch01Meta.textContent = t('ch01.probeMeta');
    return;
  }
  if (!b) {
    setState(els.ch01, 'fail');
    els.ch01Value.textContent = t('ch01.none');
    els.ch01Meta.textContent = t('ch01.noneMeta');
    return;
  }
  setState(els.ch01, 'ok');
  els.ch01Value.textContent = url(b);
  els.ch01Meta.textContent = t('ch01.okMeta', { kind: b.kind, origin: b.origin });
}

function renderUiPanels() {
  const { tunnel: showTunnel, envmap: showEnv, console: showCon, mobilebridge: showMb, tailscale: showTs } = state.uiPanels || {};
  if (els.ch03) els.ch03.hidden = !showMb;
  if (els.ch04) els.ch04.hidden = !showTs;
  if (els.deckGrid) els.deckGrid.hidden = Boolean(showTunnel);
  if (els.topoScroll) els.topoScroll.hidden = !showTunnel;
  if (els.btnToggleIp) els.btnToggleIp.hidden = !showTunnel;
  if (els.btnDiagnose) els.btnDiagnose.hidden = !showTunnel;
  if (els.btnBenchmark) els.btnBenchmark.hidden = !showTunnel;
  if (els.deckTitleEn) els.deckTitleEn.textContent = showTunnel ? 'TOPOLOGY & LAUNCH DECK' : 'LAUNCH DECK';
  if (els.deckTitleCn) els.deckTitleCn.textContent = showTunnel ? `／ ${t('g.topoDeck')}` : `／ ${t('g.deck')}`;
  if (els.panelEnvmap) els.panelEnvmap.hidden = !showEnv;
  if (els.panelConsole) els.panelConsole.hidden = !showCon;
  if (els.chassis) els.chassis.dataset.hasConsole = String(Boolean(showCon));

  const count = [showMb, showTs, showTunnel, showEnv, showCon].filter(Boolean).length;
  if (els.modCountBadge) els.modCountBadge.textContent = `${count}/5`;
  if (els.modPopCount) els.modPopCount.textContent = `${count} / 5`;

  if (els.modulesPopover) {
    els.modulesPopover.querySelectorAll('input[data-panel]').forEach(inp => {
      inp.checked = Boolean(state.uiPanels[inp.dataset.panel]);
    });
    const isCompact = Boolean(showMb) && Boolean(showTs) && !showTunnel && !showEnv && Boolean(showCon);
    const isFull = Boolean(showMb) && Boolean(showTs) && Boolean(showTunnel) && Boolean(showEnv) && Boolean(showCon);
    const isMinimal = !showMb && !showTs && !showTunnel && !showEnv && !showCon;
    els.modulesPopover.querySelectorAll('button[data-preset]').forEach(btn => {
      const p = btn.dataset.preset;
      const active = (p === 'compact' && isCompact) || (p === 'full' && isFull) || (p === 'minimal' && isMinimal);
      btn.classList.toggle('active', active);
    });
  }
}

function renderProxyBridge() {
  if (!els.ch02) return;
  const pc = state.pbConfig || {};
  const ps = state.pbStatus || {};
  const busy = state.pbBusy;
  const running = Boolean(ps.running);
  const activeMode = ps.mode || null;
  const cfgMode = pc.mode === 'cli' ? 'cli' : 'gui';

  const hasBin = Boolean(ps.guiDetected || ps.cliDetected || pc.guiPath || pc.cliPath);
  const ext = ps.extension;
  const extBad = Boolean(ext && !ext.ok && ext.state !== 'unknown');

  if (busy) {
    setState(els.ch02, 'scan');
  } else if (!hasBin || extBad || ps.configMismatch || state.pbLastTestOk === false) {
    setState(els.ch02, 'fail');
  } else if (running) {
    setState(els.ch02, 'ok');
  } else {
    setState(els.ch02, 'idle');
  }

  if (busy === 'starting') {
    els.pbStatusVal.textContent = t('pb.statusStarting', { mode: cfgMode.toUpperCase() });
  } else if (busy === 'stopping') {
    els.pbStatusVal.textContent = t('pb.statusStopping');
  } else if (running) {
    els.pbStatusVal.textContent = t('pb.statusRunning', { pid: ps.pid || '—' });
  } else {
    els.pbStatusVal.textContent = t('pb.statusStopped');
  }

  if (running) {
    els.pbModeBadge.hidden = false;
    els.pbModeBadge.textContent = (activeMode || 'gui').toUpperCase();
    els.pbModeBadge.className = `badge-pill ${activeMode === 'cli' ? 'warn' : 'ok'}`;
    els.pbSourceBadge.hidden = false;
    els.pbSourceBadge.textContent = t(ps.source === 'managed' ? 'pb.sourceManaged' : 'pb.sourceExternal');
    els.pbSourceBadge.className = `badge-pill ${ps.source === 'managed' ? 'ok' : 'ext'}`;
  } else {
    els.pbModeBadge.hidden = false;
    els.pbModeBadge.textContent = `CFG:${cfgMode.toUpperCase()}`;
    els.pbModeBadge.className = 'badge-pill';
    els.pbSourceBadge.hidden = true;
  }

  els.btnPbToggle.disabled = Boolean(busy);
  if (busy === 'starting') {
    els.btnPbToggle.textContent = t('pb.starting');
    els.btnPbToggle.className = 'btn-copy';
  } else if (busy === 'stopping') {
    els.btnPbToggle.textContent = t('pb.stopping');
    els.btnPbToggle.className = 'btn-copy';
  } else if (running) {
    els.btnPbToggle.textContent = t('pb.stop');
    els.btnPbToggle.className = 'btn-copy btn-danger';
  } else {
    els.btnPbToggle.textContent = t('pb.start');
    els.btnPbToggle.className = 'btn-copy btn-primary';
  }

  els.btnPbTest.disabled = Boolean(busy);
  els.btnPbTest.textContent = t(busy === 'testing' ? 'pb.testing' : 'pb.test');
  if (els.btnPbRestart) {
    els.btnPbRestart.hidden = !running && !ps.configMismatch;
    els.btnPbRestart.disabled = Boolean(busy);
  }

  const cliMutex = running && activeMode === 'cli';
  els.btnPbOpenUi.disabled = !running || cliMutex || Boolean(busy);
  if (cliMutex) {
    els.btnPbOpenUi.title = t('pb.tipCliMutex');
  } else if (!running) {
    els.btnPbOpenUi.title = t('pb.tipStopped');
  } else {
    els.btnPbOpenUi.title = t('pb.tipOpenUi');
  }
  els.btnPbConfig.disabled = Boolean(busy);

  if (ps.version) {
    els.pbMetaVer.textContent = t('pb.metaVerFound', { ver: ps.version });
    els.pbMetaVer.className = '';
  } else if (hasBin) {
    els.pbMetaVer.textContent = 'ProxyBridge';
    els.pbMetaVer.className = '';
  } else {
    els.pbMetaVer.textContent = t('pb.metaVerMissing');
    els.pbMetaVer.className = 'warn';
  }

  if (ext && ext.ok) {
    els.pbMetaExt.textContent = t('pb.extActive');
    els.pbMetaExt.className = 'strict-ok';
  } else if (ext && ext.state) {
    els.pbMetaExt.textContent = t('pb.extInactive', { state: ext.state });
    els.pbMetaExt.className = 'warn';
  } else {
    els.pbMetaExt.textContent = t('pb.extUnknown');
    els.pbMetaExt.className = '';
  }

  let cfgSummary = cfgMode === 'cli'
    ? (pc.managedProfile !== false && state.platform === 'darwin'
      ? `Cfg: CLI (--profile - · ${ps.runtimeProfileSummary ? `${ps.runtimeProfileSummary.ruleCount} rules` : 'managed'})`
      : `Cfg: CLI (${pc.cliArgs || '--profile Default'})`)
    : `Cfg: GUI (${ps.guiBundlePath || ps.guiPath || pc.guiPath || 'auto'})`;
  if (state.unwrapStatus && Array.isArray(state.unwrapStatus.trapPorts) && state.unwrapStatus.trapPorts.length) {
    cfgSummary += ` · Trap:${state.unwrapStatus.trapPorts.join(',')}→:${state.unwrapStatus.port}`;
  }
  if (ps.configMismatch) {
    cfgSummary += t('pb.cfgMismatch');
    els.pbMetaCfg.className = 'warn';
  } else {
    els.pbMetaCfg.className = '';
  }
  els.pbMetaCfg.textContent = cfgSummary;
  els.pbMetaTest.textContent = `Test: ${state.pbLastTest || '—'}`;
}

function renderMobileBridge() {
  if (!els.ch03) return;
  const mc = state.mbConfig || {};
  const ms = state.mbStatus || {};
  const busy = state.mbBusy;
  const running = Boolean(ms.running);
  const port = ms.port || mc.port || 58470;
  const cfgMode = mc.launchMode === 'launchagent' ? 'launchagent' : 'serve';
  const prereqBad = ms.nodeDetected !== undefined && (!ms.nodeOk || !ms.scriptDetected);
  const agentOffline = !running && Boolean(ms.agentInstalled);

  if (busy) {
    setState(els.ch03, 'scan');
  } else if (prereqBad || agentOffline) {
    setState(els.ch03, 'fail');
  } else if (running) {
    setState(els.ch03, 'ok');
  } else {
    setState(els.ch03, 'idle');
  }

  const modeLabel = cfgMode === 'launchagent' ? 'LaunchAgent' : 'serve';
  if (busy === 'starting') {
    els.mbStatusVal.textContent = t('mb.statusStarting', { mode: modeLabel, port });
  } else if (busy === 'stopping') {
    els.mbStatusVal.textContent = t('mb.statusStopping');
  } else if (busy === 'restarting') {
    els.mbStatusVal.textContent = t('mb.statusRestarting', { mode: modeLabel, port });
  } else if (running) {
    els.mbStatusVal.textContent = t('mb.statusRunning', { pid: ms.pid || '—', port });
  } else if (agentOffline) {
    els.mbStatusVal.textContent = t('mb.statusAgentDown', { port });
  } else {
    els.mbStatusVal.textContent = t('mb.statusStopped', { port });
  }

  if (running) {
    els.mbModeBadge.hidden = false;
    if (ms.launchType === 'launchagent') {
      els.mbModeBadge.textContent = t('mb.badgeAgent');
      els.mbModeBadge.className = 'badge-pill ext';
    } else if (ms.source === 'external') {
      els.mbModeBadge.textContent = t('mb.badgeExternal');
      els.mbModeBadge.className = 'badge-pill warn';
    } else {
      els.mbModeBadge.textContent = t('mb.badgeServe');
      els.mbModeBadge.className = 'badge-pill ok';
    }
    els.mbTunnelBadge.hidden = false;
    if (ms.funnelUrl) {
      els.mbTunnelBadge.textContent = t('mb.badgeTunnelOk');
      els.mbTunnelBadge.className = `badge-pill ${ms.tunnelVerified ? 'ok' : 'warn'}`;
    } else {
      els.mbTunnelBadge.textContent = t('mb.badgeTunnelLan');
      els.mbTunnelBadge.className = 'badge-pill';
    }
  } else {
    els.mbModeBadge.hidden = false;
    els.mbModeBadge.textContent = t(cfgMode === 'launchagent' ? 'mb.badgeCfgAgent' : 'mb.badgeCfgServe');
    els.mbModeBadge.className = 'badge-pill';
    els.mbTunnelBadge.hidden = true;
  }

  const canStop = running || Boolean(ms.agentInstalled);
  els.btnMbToggle.disabled = Boolean(busy);
  if (busy === 'starting') {
    els.btnMbToggle.textContent = t('mb.starting');
    els.btnMbToggle.className = 'btn-copy';
  } else if (busy === 'stopping') {
    els.btnMbToggle.textContent = t('mb.stopping');
    els.btnMbToggle.className = 'btn-copy';
  } else if (busy === 'restarting') {
    els.btnMbToggle.textContent = t('mb.restarting');
    els.btnMbToggle.className = 'btn-copy';
  } else if (canStop) {
    els.btnMbToggle.textContent = t('mb.stop');
    els.btnMbToggle.className = 'btn-copy btn-danger';
  } else {
    els.btnMbToggle.textContent = t('mb.start');
    els.btnMbToggle.className = 'btn-copy btn-primary';
  }

  els.btnMbRestart.hidden = !running;
  els.btnMbRestart.disabled = Boolean(busy);
  els.btnMbDoctor.disabled = Boolean(busy);
  els.btnMbDoctor.textContent = t(busy === 'doctor' ? 'mb.checking' : 'mb.doctor');
  els.btnMbConfig.disabled = Boolean(busy);

  if (ms.nodeDetected === false) {
    els.mbMetaVer.textContent = t('mb.metaNodeMissing');
    els.mbMetaVer.className = 'warn';
  } else if (ms.nodeDetected && !ms.nodeOk) {
    els.mbMetaVer.textContent = t('mb.metaNodeTooOld', { ver: ms.nodeVersion || '?' });
    els.mbMetaVer.className = 'warn';
  } else if (ms.scriptDetected === false) {
    els.mbMetaVer.textContent = t('mb.metaScriptMissing');
    els.mbMetaVer.className = 'warn';
  } else {
    els.mbMetaVer.textContent = t('mb.metaVerFound', {
      ver: ms.version ? `v${ms.version}` : 'ready',
      node: ms.nodeVersion || '22+',
    });
    els.mbMetaVer.className = '';
  }

  if (running) {
    if (ms.funnelUrl) {
      let hostShort = ms.funnelUrl;
      try { hostShort = new URL(ms.funnelUrl).host; } catch { /* keep raw */ }
      els.mbMetaNet.textContent = t('mb.metaNetOnline', { port, tunnel: hostShort });
      els.mbMetaNet.className = ms.tunnelVerified ? 'strict-ok' : '';
    } else {
      els.mbMetaNet.textContent = t('mb.metaNetLanOnly', { lan: ms.lanUrl || `:${port}` });
      els.mbMetaNet.className = '';
    }
  } else {
    els.mbMetaNet.textContent = t('mb.metaNetIdle');
    els.mbMetaNet.className = '';
  }

  let guardText;
  if (running) {
    if (ms.launchType === 'launchagent') {
      guardText = t('mb.metaGuardAgent');
    } else {
      guardText = t(ms.allowSleepActive ? 'mb.metaGuardAllowSleep' : 'mb.metaGuardPreventSleep');
    }
    if (ms.configMismatch) {
      guardText += t('mb.cfgMismatch');
      els.mbMetaGuard.className = 'warn';
    } else {
      els.mbMetaGuard.className = '';
    }
  } else {
    guardText = t('mb.metaGuardIdle');
    els.mbMetaGuard.className = '';
  }
  els.mbMetaGuard.textContent = guardText;
}

function renderTailscale() {
  if (!els.ch04) return;
  const tc = state.tsConfig || {};
  const ts = state.tsStatus || {};
  const busy = state.tsBusy;
  const running = Boolean(ts.running);
  const guiRunning = Boolean(ts.guiRunning);
  const activeMode = ts.mode || null;
  const cfgMode = tc.mode === 'cli' ? 'cli' : 'gui';
  const hasBin = Boolean(ts.cliDetected || ts.guiDetected || tc.cliPath || tc.guiPath);
  const needsLogin = ts.backendState === 'NeedsLogin';

  if (busy || ts.backendState === 'Starting') {
    setState(els.ch04, 'scan');
  } else if (!hasBin || needsLogin || ts.configMismatch || state.tsLastTestOk === false) {
    setState(els.ch04, 'fail');
  } else if (running) {
    setState(els.ch04, 'ok');
  } else {
    setState(els.ch04, 'idle');
  }

  if (busy === 'starting') {
    els.tsStatusVal.textContent = t('ts.statusStarting', { mode: cfgMode.toUpperCase() });
  } else if (busy === 'stopping') {
    els.tsStatusVal.textContent = t('ts.statusStopping');
  } else if (needsLogin) {
    els.tsStatusVal.textContent = t('ts.statusNeedsLogin');
  } else if (running) {
    els.tsStatusVal.textContent = t('ts.statusRunning', { ip: ts.ipv4 || ts.dnsName || 'Tailnet' });
  } else {
    els.tsStatusVal.textContent = t('ts.statusStopped');
  }

  if (running || guiRunning) {
    const shownMode = activeMode || cfgMode;
    els.tsModeBadge.hidden = false;
    els.tsModeBadge.textContent = shownMode.toUpperCase();
    els.tsModeBadge.className = `badge-pill ${shownMode === 'cli' ? 'warn' : 'ok'}`;
    els.tsSourceBadge.hidden = false;
    els.tsSourceBadge.textContent = t(ts.source === 'managed' ? 'ts.sourceManaged' : 'ts.sourceExternal');
    els.tsSourceBadge.className = `badge-pill ${ts.source === 'managed' ? 'ok' : 'ext'}`;
  } else {
    els.tsModeBadge.hidden = false;
    els.tsModeBadge.textContent = `CFG:${cfgMode.toUpperCase()}`;
    els.tsModeBadge.className = 'badge-pill';
    els.tsSourceBadge.hidden = true;
  }

  const canStop = running || guiRunning;
  els.btnTsToggle.disabled = Boolean(busy);
  if (busy === 'starting') {
    els.btnTsToggle.textContent = t('ts.starting');
    els.btnTsToggle.className = 'btn-copy';
  } else if (busy === 'stopping') {
    els.btnTsToggle.textContent = t('ts.stopping');
    els.btnTsToggle.className = 'btn-copy';
  } else if (canStop) {
    els.btnTsToggle.textContent = t('ts.stop');
    els.btnTsToggle.className = 'btn-copy btn-danger';
  } else {
    els.btnTsToggle.textContent = t('ts.start');
    els.btnTsToggle.className = 'btn-copy btn-primary';
  }

  els.btnTsTest.disabled = Boolean(busy);
  els.btnTsTest.textContent = t(busy === 'testing' ? 'ts.testing' : 'ts.test');

  const isCliMode = cfgMode === 'cli' || (running && activeMode === 'cli' && !guiRunning);
  els.btnTsOpenUi.disabled = isCliMode || Boolean(busy);
  els.btnTsOpenUi.title = t(isCliMode ? 'ts.tipCliMode' : 'ts.tipOpenUi');
  els.btnTsConfig.disabled = Boolean(busy);

  if (ts.version) {
    els.tsMetaVer.textContent = t(ts.versionWarning ? 'ts.metaVerMismatch' : 'ts.metaVerFound', { ver: ts.version });
    els.tsMetaVer.className = ts.versionWarning ? 'warn' : '';
  } else if (hasBin) {
    els.tsMetaVer.textContent = 'Tailscale';
    els.tsMetaVer.className = '';
  } else {
    els.tsMetaVer.textContent = t('ts.metaVerMissing');
    els.tsMetaVer.className = 'warn';
  }

  if (running) {
    let netText = t('ts.metaNetOnline', {
      dns: ts.dnsName || ts.ipv4 || 'Tailnet',
      n: ts.onlinePeerCount || 0,
    });
    if (ts.configMismatch) {
      netText += t('ts.cfgMismatch');
      els.tsMetaNet.className = 'warn';
    } else {
      els.tsMetaNet.className = '';
    }
    els.tsMetaNet.textContent = netText;
  } else {
    els.tsMetaNet.textContent = t('ts.metaNetOffline');
    els.tsMetaNet.className = '';
  }

  const sv = ts.serve || {};
  if (sv.active && sv.url) {
    els.tsMetaServe.textContent = t('ts.metaServeOn', {
      url: sv.url.replace(/^https:\/\//, ''),
      port: sv.targetPort || tc.servePort || 58470,
    });
    els.tsMetaServe.className = 'strict-ok';
  } else {
    els.tsMetaServe.textContent = t('ts.metaServeOff');
    els.tsMetaServe.className = '';
  }

  els.tsMetaTest.textContent = `Test: ${state.tsLastTest || '—'}`;
}

function wireStrokeColor(tone) {
  if (tone === 'live') return 'var(--green)';
  if (tone === 'scan') return 'var(--amber)';
  if (tone === 'dead') return 'var(--red)';
  return 'var(--ink-faint)';
}

function addTopoCurve(svg, d, tone, opts = {}) {
  const color = wireStrokeColor(tone);
  const base = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  base.setAttribute('d', d);
  base.setAttribute('class', 'topo-wire-base');
  base.setAttribute('stroke', color);
  base.setAttribute('stroke-width', opts.width || '1.8');
  base.setAttribute('opacity', tone === 'idle' ? '0.35' : (tone === 'dead' ? '0.68' : '0.42'));
  if (tone === 'idle' || opts.dashed) {
    base.setAttribute('stroke-dasharray', '5 5');
  }
  if (opts.arrow !== false) {
    base.setAttribute('marker-end', `url(#topo-arrow-${tone})`);
  }
  svg.appendChild(base);

  if (tone === 'live' || tone === 'scan') {
    const flow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    flow.setAttribute('d', d);
    flow.setAttribute('class', tone === 'scan' ? 'topo-wire-scan' : 'topo-wire-flow');
    flow.setAttribute('stroke', color);
    flow.setAttribute('stroke-width', opts.width || '2');
    flow.setAttribute('opacity', '0.92');
    svg.appendChild(flow);
  }
}

function topoBezierH(x1, y1, x2, y2) {
  const dx = Math.max(22, Math.abs(x2 - x1) * 0.48);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

let topoWireRaf = null;
function scheduleDrawTopologyWires() {
  if (!state.uiPanels || !state.uiPanels.tunnel) return;
  if (topoWireRaf !== null) cancelAnimationFrame(topoWireRaf);
  topoWireRaf = requestAnimationFrame(() => {
    topoWireRaf = null;
    drawTopologyWires();
  });
}

function drawTopologyWires() {
  if (!state.uiPanels || !state.uiPanels.tunnel) return;
  const canvas = els.topoCanvas;
  const svg = els.topoWires;
  if (!canvas || !svg) return;

  for (const child of [...svg.children]) {
    if (child.tagName.toLowerCase() !== 'defs') child.remove();
  }

  const cRect = canvas.getBoundingClientRect();
  if (!cRect.width || !cRect.height) return;

  const rel = el => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    return {
      left: r.left - cRect.left,
      right: r.right - cRect.left,
      top: r.top - cRect.top,
      bottom: r.bottom - cRect.top,
      cx: (r.left + r.right) / 2 - cRect.left,
      cy: (r.top + r.bottom) / 2 - cRect.top,
    };
  };

  const localBox = rel(els.nodeLocal);
  const ch01Box = rel(els.nodeProxy);
  const ch02Box = rel(els.nodeProxyBridge);
  const ch03Box = rel(els.nodeMobileBridge);
  const vpsBox = rel(els.nodeVps);
  const ch04Box = rel(els.nodeTailscale);
  const phoneBox = rel(els.nodePhone);
  if (!localBox || !ch01Box || !ch02Box || !ch03Box || !vpsBox || !ch04Box || !phoneBox) return;

  const pbRunning = Boolean(state.pbStatus && state.pbStatus.running);
  const ch01Ok = Boolean(state.best) && !state.probing;
  const ch01Busy = Boolean(state.probing || state.diagnosing || state.mihomoBusy === 'starting' || state.mihomoBusy === 'restarting');
  const pbBusy = Boolean(state.pbBusy);
  const mbRunning = Boolean(state.mbStatus && state.mbStatus.running);
  const mbBusy = Boolean(state.mbBusy);
  const mbTunnelOk = mbRunning && Boolean(state.mbStatus && state.mbStatus.tunnelVerified);
  const tsRunning = Boolean(state.tsStatus && state.tsStatus.running);
  const tsBusy = Boolean(state.tsBusy);

  // 1. Outbound: route-aware wiring (direct-mihomo -> CH01, proxybridge -> CH02, hybrid -> both)
  const appCards = [...(els.topoAppList ? els.topoAppList.querySelectorAll('.app-card[data-app-id]') : [])];
  let mobileSrcBox = null;
  let directIdx = 0;
  let pbIdx = 0;
  const directCount = appCards.filter(el => {
    const a = state.apps.find(x => x.id === el.dataset.appId);
    const rm = effectiveRouteOf(a);
    return rm === 'direct-mihomo' || rm === 'hybrid';
  }).length;
  const pbCount = appCards.filter(el => {
    const a = state.apps.find(x => x.id === el.dataset.appId);
    const rm = effectiveRouteOf(a);
    return rm === 'proxybridge' || rm === 'hybrid';
  }).length;

  appCards.forEach(el => {
    const app = state.apps.find(a => a.id === el.dataset.appId);
    const box = rel(el);
    if (!box || !app) return;
    if (/antigravity/i.test(app.name || '') || /antigravity/i.test(app.path || '')) {
      mobileSrcBox = box;
    }

    const st = appStatus(app.id);
    const cs = cardState(app.id);
    const isCli = app.kind === 'cli';
    const running = st.running || [];
    const sessions = st.sessions || [];
    const isLaunched = !isCli && st.launchedPid && running.some(r => r.pid === st.launchedPid);
    const isActive = isLaunched || (isCli && sessions.length > 0);
    const isStale = !isCli && !isLaunched && running.length > 0;
    const isMissing = st.exists === false;
    const route = effectiveRouteOf(app);

    const resolveTone = requiresPb => {
      if (cs.busy || (isActive && (state.diagnosing || (requiresPb && pbBusy)))) return 'scan';
      if (isStale || isMissing) return 'dead';
      if (isActive) {
        if (requiresPb && !pbRunning) return 'idle';
        return ch01Ok ? 'live' : 'dead';
      }
      return 'idle';
    };

    if (route === 'direct-mihomo' || route === 'hybrid') {
      const targetY = ch01Box.cy + (directIdx - (Math.max(1, directCount) - 1) / 2) * 7;
      directIdx += 1;
      addTopoCurve(svg, topoBezierH(box.right, box.cy, ch01Box.left - 3, targetY), resolveTone(false));
    }
    if (route === 'proxybridge' || route === 'hybrid') {
      const spreadY = ch02Box.cy + (pbIdx - (Math.max(1, pbCount) - 1) / 2) * 7;
      pbIdx += 1;
      addTopoCurve(svg, topoBezierH(box.right, box.cy, ch02Box.left - 3, spreadY), resolveTone(true));
    }
  });

  // 2. CH02 ProxyBridge top edge -> CH01 Mihomo bottom edge
  let ch02ToCh01Tone = 'idle';
  if (pbBusy || (pbRunning && ch01Busy)) ch02ToCh01Tone = 'scan';
  else if (pbRunning) ch02ToCh01Tone = ch01Ok ? 'live' : 'dead';
  addTopoCurve(svg, `M ${ch02Box.cx} ${ch02Box.top} L ${ch01Box.cx} ${ch01Box.bottom + 4}`, ch02ToCh01Tone, { width: '2' });

  // 3. CH01 -> VPS
  const ch01State = els.nodeProxy ? els.nodeProxy.dataset.state : 'idle';
  const ch01ToVpsTone = ch01State === 'scan' || state.diagnosing ? 'scan' : (ch01State === 'live' ? 'live' : (ch01State === 'dead' ? 'dead' : 'idle'));
  addTopoCurve(svg, topoBezierH(ch01Box.right, ch01Box.cy, vpsBox.left - 3, vpsBox.cy), ch01ToVpsTone, { width: '2.2' });

  // 4. VPS -> 4 diagnostic lanes
  const laneEls = [els.laneGoogle, els.laneGithub, els.laneCloudflare, els.laneOpenai].filter(Boolean);
  laneEls.forEach((laneEl, idx) => {
    const box = rel(laneEl);
    if (!box) return;
    const st = laneEl.dataset.state;
    const tone = st === 'scan' || state.diagnosing ? 'scan' : (st === 'open' ? 'live' : (st === 'blocked' ? 'dead' : 'idle'));
    const startY = vpsBox.cy + (idx - (laneEls.length - 1) / 2) * 5;
    addTopoCurve(svg, topoBezierH(vpsBox.right, startY, box.left - 3, box.cy), tone);
  });

  // 5. Lower chain: Antigravity left edge -> curve inside LOCAL left gutter -> under cards -> CH03 Mobile Bridge left edge
  const fallbackBox = appCards.length ? rel(appCards[appCards.length - 1]) : localBox;
  const src = mobileSrcBox || fallbackBox || localBox;
  const gutterX = localBox.left + 10;
  const underY = localBox.bottom - 14;
  const lowerInTone = mbBusy ? 'scan' : (mbRunning ? 'live' : (els.nodeMobileBridge?.dataset.state === 'dead' ? 'dead' : 'idle'));
  const lowerPath = [
    `M ${src.left} ${src.cy}`,
    `C ${gutterX} ${src.cy}, ${gutterX} ${src.cy + 14}, ${gutterX} ${Math.min(underY - 12, src.cy + 26)}`,
    `L ${gutterX} ${underY - 12}`,
    `Q ${gutterX} ${underY}, ${gutterX + 16} ${underY}`,
    `L ${localBox.right - 14} ${underY}`,
    `C ${localBox.right + 16} ${underY}, ${ch03Box.left - 22} ${ch03Box.cy}, ${ch03Box.left - 3} ${ch03Box.cy}`,
  ].join(' ');
  addTopoCurve(svg, lowerPath, lowerInTone, { width: '2' });

  // 6. CH03 -> CH04 -> Mobile Phone
  const midTone = (mbBusy || tsBusy)
    ? 'scan'
    : (!mbRunning ? 'idle' : (tsRunning ? 'live' : (mbTunnelOk ? 'scan' : 'idle')));
  addTopoCurve(svg, topoBezierH(ch03Box.right, ch03Box.cy, ch04Box.left - 3, ch04Box.cy), midTone, { width: '2' });
  addTopoCurve(svg, topoBezierH(ch04Box.right, ch04Box.cy, phoneBox.left - 3, phoneBox.cy), midTone, { width: '2' });
}

function renderTunnel() {
  if (els.btnToggleIp) {
    els.btnToggleIp.innerHTML = state.ipMasked ? EYE_ICONS.hide : EYE_ICONS.show;
    els.btnToggleIp.classList.toggle('on', !state.ipMasked);
  }
  if (!state.uiPanels || !state.uiPanels.tunnel) return;

  const b = state.best;
  const isMihomo = state.proxyMode === 'mihomo';
  const mPort = (state.mihomoStatus && state.mihomoStatus.port) || (state.mihomoConfig && state.mihomoConfig.port) || 7890;
  const mRunning = Boolean(state.mihomoStatus && state.mihomoStatus.running);
  const scanning = state.probing || state.diagnosing || state.mihomoBusy === 'starting' || state.mihomoBusy === 'restarting';

  setState(els.nodeLocal, state.probing ? 'scan' : 'live');
  if (els.localIpReadout) {
    if (state.ipInfo && state.ipInfo.direct) {
      const d = state.ipInfo.direct;
      const ipStr = state.ipMasked ? maskIp(d.ip) : d.ip;
      els.localIpReadout.textContent = `${ipStr} · ${d.city || d.country || ''}`;
    } else {
      els.localIpReadout.textContent = '127.0.0.1';
    }
  }

  // CH01 node
  if (els.topoCh01Title) {
    els.topoCh01Title.textContent = isMihomo ? 'CH01 MIHOMO' : 'CH01 PROXY';
  }
  if (!b) {
    if (isMihomo) {
      const broken = mRunning && !state.probing && state.lockedReason === 'unreachable';
      setState(els.nodeProxy, (state.probing || state.mihomoBusy === 'starting') ? 'scan' : (broken ? 'dead' : 'idle'));
      if (els.proxyReadout) els.proxyReadout.textContent = `:${mPort}`;
      if (els.proxyKindReadout) {
        els.proxyKindReadout.textContent = (state.probing || state.mihomoBusy === 'starting')
          ? t('node.proxyIdle')
          : (broken ? t('mihomo.nodeBlocked') : t('mihomo.nodeWaiting'));
      }
    } else {
      setState(els.nodeProxy, state.probing ? 'scan' : 'dead');
      if (els.proxyKindReadout) els.proxyKindReadout.textContent = state.probing ? t('node.proxyIdle') : '—';
      if (els.proxyReadout && !state.probing) els.proxyReadout.textContent = ':—';
    }
  } else {
    setState(els.nodeProxy, scanning ? 'scan' : 'live');
    if (els.proxyReadout) els.proxyReadout.textContent = `:${b.port}`;
    if (els.proxyKindReadout) els.proxyKindReadout.textContent = b.kind.toUpperCase();
  }

  // CH02 ProxyBridge node
  const ps = state.pbStatus || {};
  const pc = state.pbConfig || {};
  const pbRunning = Boolean(ps.running);
  const pbMode = (ps.mode || pc.mode || 'gui').toUpperCase();
  const pbExtBad = Boolean(ps.extension && !ps.extension.ok && ps.extension.state !== 'unknown');
  const pbState = state.pbBusy ? 'scan' : (pbExtBad || ps.configMismatch || state.pbLastTestOk === false ? 'dead' : (pbRunning ? (b ? 'live' : 'dead') : 'idle'));
  setState(els.nodeProxyBridge, pbState);
  if (els.topoPbMode) els.topoPbMode.textContent = pbMode;
  if (els.topoPbSub) {
    if (pbRunning) {
      const traps = state.unwrapStatus && Array.isArray(state.unwrapStatus.trapPorts) ? state.unwrapStatus.trapPorts : [];
      if (b && traps.length && state.unwrapStatus && state.unwrapStatus.port) {
        els.topoPbSub.textContent = t('topo.pbTrapIsolated', {
          mode: pbMode,
          traps: traps.map(p => `:${p}`).join(','),
          port: state.unwrapStatus.port,
        });
      } else {
        els.topoPbSub.textContent = b ? t('topo.pbForward', { mode: pbMode }) : t('topo.pbUpstreamDown');
      }
    } else {
      els.topoPbSub.textContent = t('topo.pbIdle');
    }
  }

  // CH03 Mobile Bridge node
  const ms = state.mbStatus || {};
  const mc = state.mbConfig || {};
  const mbRunning = Boolean(ms.running);
  const mbPort = ms.port || mc.port || 58470;
  const mbBad = Boolean(ms.nodeMissing || ms.scriptMissing || (ms.agentInstalled && !mbRunning));
  const mbState = state.mbBusy ? 'scan' : (mbBad ? 'dead' : (mbRunning ? 'live' : 'idle'));
  setState(els.nodeMobileBridge, mbState);
  if (els.topoMbPort) els.topoMbPort.textContent = `:${mbPort}`;
  if (els.topoMbSub) {
    if (mbRunning) {
      const modeText = ms.launchType === 'launchagent' ? t('mb.badgeAgent') : t('mb.badgeServe');
      const tunText = ms.tunnelVerified ? t('mb.badgeTunnelOk') : t('mb.badgeTunnelLan');
      els.topoMbSub.textContent = `${modeText} · ${tunText}`;
    } else {
      els.topoMbSub.textContent = t('topo.mbIdle');
    }
  }

  // VPS node
  if (!b) {
    setState(els.nodeVps, scanning ? 'scan' : (mRunning && state.lockedReason === 'unreachable' ? 'dead' : 'idle'));
    if (els.topoVpsCountry) els.topoVpsCountry.textContent = '—';
    if (els.topoVpsIp) els.topoVpsIp.textContent = '—';
    if (els.topoVpsSub) {
      els.topoVpsSub.textContent = state.diagnosing
        ? t('topo.vpsScanning')
        : (isMihomo && !mRunning ? t('topo.vpsBlocked') : t('topo.vpsWaiting'));
    }
  } else {
    setState(els.nodeVps, state.diagnosing ? 'scan' : 'live');
    if (state.ipInfo && state.ipInfo.proxy) {
      const p = state.ipInfo.proxy;
      if (els.topoVpsCountry) els.topoVpsCountry.textContent = p.countryCode || p.country || 'EXIT';
      if (els.topoVpsIp) els.topoVpsIp.textContent = state.ipMasked ? maskIp(p.ip) : p.ip;
      if (els.topoVpsSub) els.topoVpsSub.textContent = state.diagnosing ? t('topo.vpsScanning') : (p.country || t('topo.vpsOnline'));
    } else {
      if (els.topoVpsCountry) els.topoVpsCountry.textContent = b.kind.toUpperCase();
      if (els.topoVpsIp) els.topoVpsIp.textContent = `:${b.port}`;
      if (els.topoVpsSub) els.topoVpsSub.textContent = state.diagnosing ? t('topo.vpsScanning') : t('topo.vpsOnline');
    }
  }

  // CH04 Tailscale / Tunnel node
  const ts = state.tsStatus || {};
  const tsRunning = Boolean(ts.running);
  const tsServe = ts.serve || {};
  const cfFallback = mbRunning && Boolean(ms.tunnelVerified);
  const tsState = state.tsBusy ? 'scan' : (ts.needsLogin ? 'dead' : (tsRunning ? 'live' : (cfFallback ? 'scan' : 'idle')));
  setState(els.nodeTailscale, tsState);
  if (els.topoTsTag) {
    els.topoTsTag.textContent = tsRunning
      ? (tsServe.active ? `:${tsServe.httpsPort || 443}` : 'P2P')
      : (cfFallback ? 'CF' : 'CH04');
  }
  if (els.topoTsSub) {
    if (tsRunning) {
      els.topoTsSub.textContent = tsServe.active
        ? t('topo.tsServe', { https: tsServe.httpsPort || 443, target: tsServe.targetPort || mbPort })
        : t('topo.tsConnected');
    } else if (cfFallback) {
      els.topoTsSub.textContent = t('topo.tsFallbackCf');
    } else {
      els.topoTsSub.textContent = t('topo.tsIdle');
    }
  }

  // 4 single-column TLS lanes
  const laneEntries = [
    ['google', els.laneGoogle, els.rttGoogle],
    ['github', els.laneGithub, els.rttGithub],
    ['cloudflare', els.laneCloudflare, els.rttCloudflare],
    ['openai', els.laneOpenai, els.rttOpenai],
  ];
  const byId = state.pings && state.pings.length ? Object.fromEntries(state.pings.map(x => [x.id, x])) : {};
  for (const [id, laneEl, rttEl] of laneEntries) {
    if (state.diagnosing) {
      setState(laneEl, 'scan');
      if (rttEl) rttEl.textContent = '…';
    } else if (!b) {
      setState(laneEl, 'idle');
      if (rttEl) rttEl.textContent = '—';
    } else if (byId[id]) {
      setState(laneEl, byId[id].ok ? 'open' : 'blocked');
      if (rttEl) rttEl.textContent = byId[id].ok ? `${byId[id].rtt}ms` : 'FAIL';
    } else {
      const open = id === 'openai' ? Boolean(b.secondaryOk) : true;
      setState(laneEl, open ? 'open' : 'blocked');
      if (rttEl) rttEl.textContent = '—';
    }
  }

  // Mobile Phone node
  const peers = Array.isArray(ts.peers) ? ts.peers : [];
  const onlinePeer = peers.find(p => p.online) || peers[0] || null;
  const phoneReachable = mbRunning && (tsRunning || cfFallback);
  setState(els.nodePhone, phoneReachable ? 'live' : 'idle');
  if (els.topoPhoneRtt) {
    if (!phoneReachable) {
      els.topoPhoneRtt.textContent = t('topo.phoneOffline');
    } else if (tsRunning) {
      const rttMatch = state.tsLastTest && state.tsLastTest.match(/(\d+\s*ms)/i);
      els.topoPhoneRtt.textContent = rttMatch ? rttMatch[1].replace(/\s+/g, '') : 'ON';
    } else {
      els.topoPhoneRtt.textContent = 'HTTPS';
    }
  }
  if (els.topoPhoneSub) {
    if (phoneReachable && tsRunning) {
      els.topoPhoneSub.textContent = t('topo.phonePeer', { peer: (onlinePeer && onlinePeer.name) || ts.dnsName || 'Tailnet' });
    } else if (phoneReachable) {
      els.topoPhoneSub.textContent = t('topo.phoneTunnel');
    } else if (mbRunning) {
      els.topoPhoneSub.textContent = t('topo.phoneLan');
    } else {
      els.topoPhoneSub.textContent = t('topo.phoneIdle');
    }
  }

  scheduleDrawTopologyWires();
}

function buildAppTags(app) {
  const tags = [];
  const route = effectiveRouteOf(app);
  const routeKey = route === 'direct-mihomo'
    ? 'card.tagRouteDirect'
    : (route === 'hybrid' ? 'card.tagRouteHybrid' : 'card.tagRoutePb');
  tags.push({ text: t(routeKey), cls: route === 'direct-mihomo' ? 'env' : '' });
  if ((route === 'proxybridge' || route === 'hybrid') && app.blockQuic !== false) {
    tags.push({ text: t('card.tagNoQuic'), cls: '' });
  }
  const meta = state.routeMetaByAppId && state.routeMetaByAppId[app.id];
  if (app.kind === 'cli') {
    tags.push({ text: t('card.tagTerminal'), cls: '' });
  } else if (app.injectChromiumFlags || (meta && meta.chromiumAutoInjected)) {
    tags.push({ text: t('card.tagChromium'), cls: '' });
  } else {
    tags.push({ text: t('card.tagNative'), cls: '' });
  }
  const args = Array.isArray(app.extraArgs) ? app.extraArgs : [];
  for (const a of args.slice(0, 2)) {
    tags.push({ text: a, cls: 'arg' });
  }
  if (args.length > 2) {
    tags.push({ text: `+${args.length - 2} args`, cls: 'arg' });
  }
  const envCount = app.extraEnv ? Object.keys(app.extraEnv).length : 0;
  if (envCount > 0) {
    tags.push({ text: t('card.tagEnv', { n: envCount }), cls: 'env' });
  }
  return tags;
}

function openAppDetailModal(appId) {
  state.detailAppId = appId;
  renderDeck();
  renderAppDetailModal();
  if (state.activeAppId !== appId) selectApp(appId);
}

function closeAppDetailModal() {
  if (!state.detailAppId) return;
  state.detailAppId = null;
  if (els.appDetailModal) els.appDetailModal.hidden = true;
  renderDeck();
}

function renderAppDetailModal() {
  if (!els.appDetailModal || !els.appDetailCard) return;
  const app = state.apps.find(a => a.id === state.detailAppId);
  if (!app) {
    state.detailAppId = null;
    els.appDetailModal.hidden = true;
    return;
  }

  els.appDetailModal.hidden = false;
  els.appDetailCard.replaceChildren();

  const st = appStatus(app.id);
  const cs = cardState(app.id);
  const isCli = app.kind === 'cli';
  const running = st.running || [];
  const sessions = st.sessions || [];
  const isLaunchedDesktop = !isCli && st.launchedPid && running.some(r => r.pid === st.launchedPid);
  const isStale = !isCli && !isLaunchedDesktop && running.length > 0;
  const isMissing = st.exists === false;

  // Header
  const head = document.createElement('div');
  head.className = 'modal-head';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'card-head';
  titleWrap.style.flex = '1';
  titleWrap.style.minWidth = '0';

  const lamp = document.createElement('i');
  lamp.className = 'card-lamp';
  if (cs.busy) lamp.dataset.state = 'launching';
  else if (isMissing) lamp.dataset.state = 'missing';
  else if (isLaunchedDesktop || (isCli && sessions.length > 0)) lamp.dataset.state = 'ok';
  else if (isStale) lamp.dataset.state = 'stale';
  else lamp.dataset.state = 'idle';

  const title = document.createElement('h2');
  title.className = 'modal-title';
  title.id = 'detailModalTitle';
  title.style.overflow = 'hidden';
  title.style.textOverflow = 'ellipsis';
  title.style.whiteSpace = 'nowrap';
  title.textContent = app.name;

  const badge = document.createElement('span');
  badge.className = 'card-badge';
  badge.textContent = isCli ? 'CLI' : 'APP';

  titleWrap.append(lamp, title, badge);

  const headActs = document.createElement('div');
  headActs.style.display = 'flex';
  headActs.style.gap = '6px';
  headActs.style.flexShrink = '0';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'btn-copy';
  editBtn.textContent = t('app.edit');
  editBtn.addEventListener('click', () => {
    closeAppDetailModal();
    openAppModal(app);
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-copy';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeAppDetailModal);

  headActs.append(editBtn, closeBtn);
  head.append(titleWrap, headActs);

  // Path
  const pathBlock = document.createElement('div');
  pathBlock.className = 'field';
  const pathLbl = document.createElement('span');
  pathLbl.className = 'field-label';
  pathLbl.textContent = t('detail.pathLabel');
  const pathVal = document.createElement('div');
  pathVal.className = 'detail-path mono';
  pathVal.textContent = app.path;
  pathBlock.append(pathLbl, pathVal);

  // Tags
  const tagsEl = document.createElement('div');
  tagsEl.className = 'card-tags';
  for (const tg of buildAppTags(app)) {
    const chip = document.createElement('span');
    chip.className = 'card-tag' + (tg.cls ? ` ${tg.cls}` : '');
    chip.textContent = tg.text;
    tagsEl.appendChild(chip);
  }

  // Status line
  const statusEl = document.createElement('div');
  statusEl.className = 'card-status mono';
  if (cs.busy) {
    statusEl.dataset.tone = 'scan';
    statusEl.textContent = cs.stage || t('bar.spawning');
  } else if (isMissing) {
    statusEl.dataset.tone = 'fail';
    statusEl.textContent = t('card.statusMissing');
  } else if (isLaunchedDesktop) {
    statusEl.dataset.tone = 'ok';
    statusEl.textContent = t('card.statusLaunched', { pid: st.launchedPid });
  } else if (isStale) {
    statusEl.dataset.tone = 'stale';
    statusEl.textContent = t('card.statusStale', { pids: running.map(r => r.pid).join(', ') });
  } else if (cs.error) {
    statusEl.dataset.tone = 'fail';
    statusEl.textContent = cs.error;
  } else if (isCli) {
    if (sessions.length > 0) {
      statusEl.dataset.tone = 'ok';
      statusEl.textContent = t('card.statusCliActive', { n: sessions.length, pids: sessions.map(r => r.pid).join(', ') });
    } else {
      statusEl.dataset.tone = 'idle';
      statusEl.textContent = t('card.statusCliIdle');
    }
  } else {
    statusEl.dataset.tone = 'idle';
    statusEl.textContent = t('card.statusClean');
  }

  // Actions
  const actionsEl = document.createElement('div');
  actionsEl.className = 'card-actions detail-foot';

  if (cs.busy) {
    const busyBtn = document.createElement('button');
    busyBtn.type = 'button';
    busyBtn.className = 'card-btn launching';
    busyBtn.disabled = true;
    busyBtn.textContent = cs.busy === 'launching'
      ? t('card.launching', { stage: cs.stage || t('bar.spawning') })
      : (cs.stage || t('card.restarting'));
    actionsEl.appendChild(busyBtn);
  } else if (isMissing) {
    const fixBtn = document.createElement('button');
    fixBtn.type = 'button';
    fixBtn.className = 'card-btn missing';
    fixBtn.textContent = t('card.missingAction');
    fixBtn.addEventListener('click', () => {
      closeAppDetailModal();
      openAppModal(app);
    });
    actionsEl.appendChild(fixBtn);
  } else if (isLaunchedDesktop) {
    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'card-btn running';
    focusBtn.textContent = t('card.focusRunning', { pid: st.launchedPid });
    focusBtn.addEventListener('click', () => focusApp(app));

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'card-btn stop';
    stopBtn.textContent = t('card.stop');
    stopBtn.addEventListener('click', () => stopApp(app, running.map(r => r.pid)));
    actionsEl.append(focusBtn, stopBtn);
  } else if (isStale) {
    const killBtn = document.createElement('button');
    killBtn.type = 'button';
    killBtn.className = 'card-btn stale-kill';
    killBtn.textContent = t('card.killStale');
    killBtn.addEventListener('click', () => stopApp(app, running.map(r => r.pid)));

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'card-btn stale-restart';
    restartBtn.disabled = !state.best || state.probing;
    restartBtn.textContent = t('card.killAndRestart');
    restartBtn.addEventListener('click', () => restartStaleApp(app, running.map(r => r.pid)));
    actionsEl.append(killBtn, restartBtn);
  } else {
    const launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'card-btn armed';
    if (!state.best || state.probing) {
      launchBtn.disabled = true;
      if (state.probing) {
        launchBtn.textContent = t('ch01.probing');
      } else if (state.proxyMode === 'mihomo') {
        const mPort = (state.mihomoStatus && state.mihomoStatus.port) || (state.mihomoConfig && state.mihomoConfig.port) || 7890;
        const mRunning = Boolean(state.mihomoStatus && state.mihomoStatus.running);
        launchBtn.textContent = mRunning && state.lockedReason === 'unreachable'
          ? t('card.mihomoBlocked', { port: mPort })
          : t('card.needMihomo');
      } else {
        launchBtn.textContent = t('card.noProxyBtn');
      }
    } else {
      launchBtn.textContent = isCli ? t('card.launchCli') : t('card.launchDesktop');
    }
    launchBtn.addEventListener('click', () => launchApp(app));
    actionsEl.appendChild(launchBtn);
  }

  els.appDetailCard.append(head, pathBlock, tagsEl, statusEl, actionsEl);
}

function renderDeck() {
  const showTunnel = Boolean(state.uiPanels && state.uiPanels.tunnel);
  const hostEl = showTunnel && els.topoAppList ? els.topoAppList : els.deckGrid;
  if (els.deckGrid) els.deckGrid.replaceChildren();
  if (els.topoAppList) els.topoAppList.replaceChildren();

  els.btnExportApps.disabled = state.apps.length === 0;
  const selected = activeApp();

  if (!state.apps.length) {
    const empty = document.createElement('div');
    empty.className = 'deck-empty glass';
    const h3 = document.createElement('h3');
    h3.textContent = t('deck.emptyTitle');
    const p = document.createElement('p');
    p.textContent = t('deck.emptyDesc');
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn';
    addBtn.textContent = t('addFirst');
    addBtn.addEventListener('click', () => openAppModal(null));
    empty.append(h3, p, addBtn);
    empty.addEventListener('pointermove', trackSpotlight);
    if (hostEl) hostEl.appendChild(empty);
    if (state.detailAppId) closeAppDetailModal();
    if (showTunnel) scheduleDrawTopologyWires();
    return;
  }

  for (const app of state.apps) {
    const st = appStatus(app.id);
    const cs = cardState(app.id);
    const isSelected = Boolean(selected && selected.id === app.id);
    const isOpen = state.detailAppId === app.id;
    const isCli = app.kind === 'cli';
    const running = st.running || [];
    const sessions = st.sessions || [];
    const isLaunchedDesktop = !isCli && st.launchedPid && running.some(r => r.pid === st.launchedPid);
    const isStale = !isCli && !isLaunchedDesktop && running.length > 0;
    const isMissing = st.exists === false;

    const card = document.createElement('article');
    card.dataset.appId = app.id;
    card.className = 'app-card glass' + (isSelected ? ' selected' : '') + (isOpen ? ' expanded' : '');
    card.addEventListener('pointermove', trackSpotlight);
    card.addEventListener('click', () => selectApp(app.id));

    const head = document.createElement('div');
    head.className = 'card-head';

    const lamp = document.createElement('i');
    lamp.className = 'card-lamp';
    if (cs.busy) lamp.dataset.state = 'launching';
    else if (isMissing) lamp.dataset.state = 'missing';
    else if (isLaunchedDesktop || (isCli && sessions.length > 0)) lamp.dataset.state = 'ok';
    else if (isStale) lamp.dataset.state = 'stale';
    else lamp.dataset.state = 'idle';

    const nameEl = document.createElement('span');
    nameEl.className = 'card-name';
    nameEl.textContent = app.name;
    nameEl.title = app.name;

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn-copy card-toggle' + (isOpen ? ' expanded' : '');
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    toggleBtn.textContent = isOpen ? t('card.collapse') : t('card.expand');
    toggleBtn.addEventListener('click', e => {
      e.stopPropagation();
      if (state.detailAppId === app.id) {
        closeAppDetailModal();
      } else {
        openAppDetailModal(app.id);
      }
    });

    head.append(lamp, nameEl, toggleBtn);
    card.append(head);
    if (hostEl) hostEl.appendChild(card);
  }

  if (state.detailAppId) renderAppDetailModal();
  if (showTunnel) scheduleDrawTopologyWires();
}

function renderEnv() {
  const b = state.best;
  const httpVal = b && (b.kind === 'socks5' ? `socks5://${b.host}:${b.port}` : `http://${b.host}:${b.port}`);
  const socksVal = b && `socks5://${b.host}:${b.port}`;
  const noProxy = state.noProxy || 'localhost,127.0.0.1,::1';
  const rows = [
    ['HTTPS_PROXY', httpVal, false], ['HTTP_PROXY', httpVal, false], ['ALL_PROXY', socksVal, false],
    ['https_proxy', httpVal, false], ['http_proxy', httpVal, false], ['all_proxy', socksVal, false],
    ['NO_PROXY', noProxy, false], ['no_proxy', noProxy, false],
  ];
  if (b && b.kind !== 'socks5') {
    rows.push(['grpc_proxy', httpVal, false], ['no_grpc_proxy', noProxy, false]);
  }

  const app = activeApp();
  if (els.envTitleCn) {
    els.envTitleCn.textContent = app
      ? `／ ${t('env.previewFor', { name: app.name })}`
      : `／ ${t('env.previewNone')}`;
  }

  if (app && app.extraEnv) {
    for (const [k, v] of Object.entries(app.extraEnv)) {
      const idx = rows.findIndex(r => r[0] === k);
      if (idx >= 0) rows[idx] = [k, v, true];
      else rows.push([k, v, true]);
    }
  }

  els.envGrid.replaceChildren(...rows.map(([k, v, isCustom]) => {
    const cell = document.createElement('div');
    cell.className = 'env-cell' + (v ? '' : ' off') + (isCustom ? ' custom' : '');
    const key = document.createElement('b');
    key.textContent = k;
    const val = document.createElement('span');
    val.textContent = v || '—';
    cell.append(key, val);
    return cell;
  }));

  const args = [];
  const meta = app && state.routeMetaByAppId && state.routeMetaByAppId[app.id];
  const shouldInjectFlags = Boolean(
    app && app.kind === 'desktop' && b && (app.injectChromiumFlags || (meta && meta.chromiumAutoInjected)),
  );
  if (shouldInjectFlags) {
    const scheme = b.kind === 'socks5' ? 'socks5' : 'http';
    args.push(`--proxy-server=${scheme}://${b.host}:${b.port}`, '--proxy-bypass-list=localhost;127.0.0.1;[::1]');
  }
  if (app && Array.isArray(app.extraArgs)) args.push(...app.extraArgs);

  els.argsPreview.replaceChildren();
  const label = document.createElement('b');
  label.textContent = t('argsLabel');
  const val = document.createElement('span');
  val.textContent = args.length ? args.join(' ') : t('argsNone');
  els.argsPreview.append(label, val);
}

function renderAdaptiveButtons() {
  const isWin = state.platform === 'win32';
  els.copyBar.replaceChildren();

  const createActionBtn = (labelKey, tipKey, onClick, extraClass = '') => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-copy ' + extraClass;
    btn.textContent = t(labelKey);
    btn.title = t(tipKey);
    btn.onclick = onClick;
    return btn;
  };

  const createCopyBtn = (labelKey, tipKey, commandGetter, typeDesc) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-copy';
    btn.textContent = t(labelKey);
    btn.title = t(tipKey);
    btn.onclick = async () => {
      const cmds = await window.launcher.getProxyCommands();
      await copyText(commandGetter(cmds), btn, typeDesc);
    };
    return btn;
  };

  if (isWin) {
    els.copyBar.appendChild(createActionBtn('openPwsh', 'tip.openPwsh', () => window.launcher.openTerminal('powershell'), 'btn-action'));
    els.copyBar.appendChild(createActionBtn('openCmd', 'tip.openCmd', () => window.launcher.openTerminal('cmd'), 'btn-action'));
    els.copyBar.appendChild(createCopyBtn('copyPwsh', 'tip.copyPwsh', c => c.powershell, 'PowerShell'));
    els.copyBar.appendChild(createCopyBtn('copyCmd', 'tip.copyCmd', c => c.cmd, 'CMD'));
  } else {
    els.copyBar.appendChild(createActionBtn('openTerminalApp', 'tip.openTerminalApp', () => window.launcher.openTerminal('terminal'), 'btn-action'));
    els.copyBar.appendChild(createCopyBtn('copyShell', 'tip.copyShell', c => c.shell, 'Shell export'));
  }

  els.copyBar.appendChild(createCopyBtn('copyGit', 'tip.copyGit', c => c.git, 'Git'));
  els.copyBar.appendChild(createCopyBtn('copyGitUnset', 'tip.copyGitUnset', c => c.gitUnset, 'Git Unset'));
  els.copyBar.appendChild(createCopyBtn('copySysProxy', 'tip.copySysProxy', c => c.sysProxy, 'System Proxy'));
  els.copyBar.appendChild(createCopyBtn('copySysProxyUnset', 'tip.copySysProxyUnset', c => c.sysProxyUnset, 'Unset System Proxy'));
  els.copyBar.appendChild(createCopyBtn('copyLaunchTerm', 'tip.copyLaunchTerm', c => c.launchTerminalCmd, 'Launch Terminal Command'));
}

function repaint() {
  renderUiPanels();
  renderTunnel();
  renderProxy();
  renderProxyBridge();
  renderMobileBridge();
  renderTailscale();
  renderDeck();
  renderEnv();
  renderAdaptiveButtons();
  applyWinState(winFlags);
  repaintLogs();
}

async function copyText(text, btn, typeName) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    pushLog('ok', 'log.copied', { type: typeName });
    const originalText = btn.textContent;
    btn.textContent = t('copied');
    btn.classList.add('on');
    setTimeout(() => {
      btn.textContent = originalText;
      btn.classList.remove('on');
    }, 1500);
  } catch (err) {
    console.error('Clipboard copy failed:', err);
  }
}

/* --- probe & concurrent card actions -------------------------------------- */

async function selectApp(appId) {
  if (state.activeAppId === appId) return;
  state.activeAppId = appId;
  await window.launcher.selectApp({ appId });
  renderDeck();
  renderEnv();
}

async function refreshStatus() {
  if (statusBusy || state.probing) return;
  statusBusy = true;
  try {
    applyStatus(await window.launcher.status());
  } catch (e) {
    console.error('Status failed:', e);
  } finally {
    statusBusy = false;
  }
}

async function doDiagnose() {
  if (state.diagnosing) return;
  state.diagnosing = true;
  els.btnDiagnose.classList.add('on');
  renderTunnel();
  try {
    const res = await window.launcher.diagnoseNetwork();
    state.ipInfo = res.ipInfo || state.ipInfo;
    state.pings = res.pings || state.pings;
  } catch (e) {
    console.error('Diagnosis failed:', e);
  } finally {
    state.diagnosing = false;
    els.btnDiagnose.classList.remove('on');
    renderTunnel();
  }
}

async function doProbe() {
  state.best = null;
  state.probing = true;
  if (els.proxyForm) els.proxyForm.hidden = true;
  repaint();
  if (state.proxyMode === 'external') {
    pushLog('sys', 'log.startProbe');
  }

  const res = await window.launcher.probe();
  state.probing = false;
  state.best = res.proxyBest;
  state.noProxy = res.noProxy || state.noProxy;
  if (res.mihomoStatus) state.mihomoStatus = res.mihomoStatus;
  if (res.proxybridgeStatus) state.pbStatus = res.proxybridgeStatus;
  if (res.unwrapStatus) state.unwrapStatus = res.unwrapStatus;
  if (res.routeMetaByAppId) state.routeMetaByAppId = res.routeMetaByAppId;
  if (res.mobilebridgeStatus && !res.mobilebridgeStatus.skipped) state.mbStatus = res.mobilebridgeStatus;
  if (res.tailscaleStatus && !res.tailscaleStatus.skipped) state.tsStatus = res.tailscaleStatus;
  state.lockedReason = res.lockedReason || null;
  applyStatus(res, false);
  repaint();
  if (state.uiPanels.tunnel && (state.best || state.proxyMode === 'external')) {
    doDiagnose();
  }
}

window.launcher.onCandidate(c => {
  pushLog(c.primaryOk ? 'ok' : c.kind === 'dead' ? 'err' : 'warn',
    c.primaryOk ? 'log.candidateOk' : 'log.candidateFail',
    {
      ep: c.endpoint,
      origin: c.origin,
      kind: c.kind,
      openai: c.secondaryOk ? 'log.candPass.yes' : 'log.candPass.no',
      detail: c.detail,
    });
  if (c.primaryOk && !state.best) {
    state.best = c;
    renderTunnel();
    renderProxy();
    renderDeck();
    renderEnv();
  }
});

async function launchApp(app) {
  if (!app || !state.best) return;
  const cur = cardState(app.id);
  if (cur.busy) return;

  state.cardStateByAppId[app.id] = { busy: 'launching', stage: t('bar.spawning'), error: '' };
  renderDeck();

  try {
    const r = await window.launcher.launch({ appId: app.id });
    if (r.busy) {
      return;
    }
    if (r.ok) {
      const curSt = appStatus(app.id);
      if (r.cli) {
        curSt.sessions = r.sessions || curSt.sessions;
        state.ownCliByAppId[app.id] = r.own || [];
      } else {
        curSt.launchedPid = r.launchedPid || r.pid || null;
        curSt.running = r.running || curSt.running;
      }
      state.statusByAppId[app.id] = curSt;
      state.cardStateByAppId[app.id] = { busy: null, stage: '', error: '' };
    } else if (r.needsQuit) {
      const curSt = appStatus(app.id);
      curSt.running = r.running || [];
      curSt.launchedPid = r.launchedPid || null;
      state.statusByAppId[app.id] = curSt;
      state.cardStateByAppId[app.id] = { busy: null, stage: '', error: '' };
    } else {
      state.cardStateByAppId[app.id] = {
        busy: null,
        stage: '',
        error: t(r.errKey || 'err.noProxy'),
      };
    }
  } catch (err) {
    state.cardStateByAppId[app.id] = {
      busy: null,
      stage: '',
      error: err.message || t('err.spawnFail'),
    };
  }
  renderDeck();
}

async function focusApp(app) {
  if (!app) return;
  await window.launcher.focusApp({ appId: app.id });
}

async function stopApp(app, pids) {
  if (!app || !pids || !pids.length) return;
  state.cardStateByAppId[app.id] = { busy: 'stopping', stage: t('card.stopping'), error: '' };
  renderDeck();
  try {
    const res = await window.launcher.quitInstances({ appId: app.id, pids });
    state.cardStateByAppId[app.id] = { busy: null, stage: '', error: '' };
    applyStatus(res, true);
  } catch (err) {
    state.cardStateByAppId[app.id] = { busy: null, stage: '', error: err.message || '' };
    renderDeck();
  }
}

async function restartStaleApp(app, pids) {
  if (!app || !pids || !pids.length) return;
  state.cardStateByAppId[app.id] = { busy: 'restarting', stage: t('card.restarting'), error: '' };
  renderDeck();
  try {
    const res = await window.launcher.quitInstances({ appId: app.id, pids });
    applyStatus(res, false);
    const st = appStatus(app.id);
    if ((st.running || []).length > 0) {
      state.cardStateByAppId[app.id] = { busy: null, stage: '', error: t('err.stale') };
      renderDeck();
      return;
    }
    state.cardStateByAppId[app.id] = { busy: null, stage: '', error: '' };
    await launchApp(app);
  } catch (err) {
    state.cardStateByAppId[app.id] = { busy: null, stage: '', error: err.message || t('err.stale') };
    renderDeck();
  }
}

window.launcher.onLaunchStage(payload => {
  const appId = typeof payload === 'string' ? state.activeAppId : payload && payload.appId;
  const stage = typeof payload === 'string' ? payload : payload && payload.stage;
  if (!appId) return;
  const cur = cardState(appId);
  if (cur.busy !== 'launching') return;
  state.cardStateByAppId[appId] = {
    ...cur,
    stage: stage === 'preflight' ? t('bar.preflight') : t('bar.spawning'),
  };
  renderDeck();
});

/* --- app add / edit modal ------------------------------------------------- */

function syncModalKind(kind) {
  state.modal.kind = kind === 'cli' ? 'cli' : 'desktop';
  els.fKindSeg.querySelectorAll('button').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.kind === state.modal.kind)));
  els.fChromiumRow.hidden = state.modal.kind === 'cli';
}

function syncModalRouteMode(routeMode) {
  const mode = ['auto', 'direct-mihomo', 'proxybridge', 'hybrid'].includes(routeMode) ? routeMode : 'auto';
  state.modal.routeMode = mode;
  if (els.fRouteSeg) {
    els.fRouteSeg.querySelectorAll('button[data-route]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.route === mode)));
  }
}

function renderTemplateButtons() {
  els.templateBar.replaceChildren();
  for (const tpl of state.templates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tpl-btn' + (state.modal.templateId === tpl.id ? ' active' : '');
    btn.textContent = t(tpl.labelKey);
    btn.addEventListener('click', () => applyTemplate(tpl.id));
    els.templateBar.appendChild(btn);
  }
}

async function applyTemplate(templateId) {
  state.modal.templateId = templateId;
  renderTemplateButtons();
  const res = await window.launcher.detectTemplate({ templateId });
  els.fName.value = res.name || '';
  syncModalKind(res.kind || 'desktop');
  syncModalRouteMode(res.routeMode || 'auto');
  if (els.fBlockQuic) els.fBlockQuic.checked = res.blockQuic !== false;
  els.fPath.value = res.path || '';
  state.modal.bundlePath = res.bundlePath || null;
  els.fChromium.checked = res.injectChromiumFlags !== false;
  els.fArgs.value = formatArgsString(res.extraArgs || []);
  els.fEnv.value = formatEnvText(res.extraEnv || {});
  if (res.bundlePath) {
    els.fBundleHint.textContent = t('modal.bundleHint', { bundle: res.bundlePath });
    els.fBundleHint.hidden = false;
  } else {
    els.fBundleHint.hidden = true;
  }
  if (templateId === 'custom') {
    els.templateHint.textContent = '';
  } else {
    els.templateHint.textContent = t(res.found ? 'modal.tplFound' : 'modal.tplNotFound', { name: res.name || templateId });
  }
}

function openAppModal(editApp) {
  state.modal.open = true;
  state.modal.editId = editApp ? editApp.id : null;
  state.modal.templateId = null;
  state.modal.bundlePath = editApp ? editApp.bundlePath : null;
  els.modalErr.hidden = true;
  els.modalErr.textContent = '';
  els.templateHint.textContent = '';

  els.modalTitle.textContent = t(editApp ? 'modal.editTitle' : 'modal.addTitle');
  els.btnModalDelete.hidden = !editApp;
  renderTemplateButtons();

  if (editApp) {
    els.fName.value = editApp.name || '';
    syncModalKind(editApp.kind || 'desktop');
    syncModalRouteMode(editApp.routeMode || 'auto');
    if (els.fBlockQuic) els.fBlockQuic.checked = editApp.blockQuic !== false;
    els.fPath.value = editApp.path || '';
    els.fChromium.checked = editApp.injectChromiumFlags !== false;
    els.fArgs.value = formatArgsString(editApp.extraArgs || []);
    els.fEnv.value = formatEnvText(editApp.extraEnv || {});
    if (editApp.bundlePath) {
      els.fBundleHint.textContent = t('modal.bundleHint', { bundle: editApp.bundlePath });
      els.fBundleHint.hidden = false;
    } else {
      els.fBundleHint.hidden = true;
    }
  } else {
    els.fName.value = '';
    syncModalKind('desktop');
    syncModalRouteMode('auto');
    if (els.fBlockQuic) els.fBlockQuic.checked = true;
    els.fPath.value = '';
    els.fChromium.checked = true;
    els.fArgs.value = '';
    els.fEnv.value = '';
    els.fBundleHint.hidden = true;
  }

  els.appModal.hidden = false;
  els.fName.focus();
}

function closeAppModal() {
  state.modal.open = false;
  els.appModal.hidden = true;
}

els.fKindSeg.addEventListener('click', e => {
  const b = e.target.closest('button[data-kind]');
  if (b) syncModalKind(b.dataset.kind);
});
if (els.fRouteSeg) {
  els.fRouteSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-route]');
    if (b) syncModalRouteMode(b.dataset.route);
  });
}

els.btnPickPath.addEventListener('click', async () => {
  const res = await window.launcher.pickAppPath({ kind: state.modal.kind });
  if (!res || res.canceled) return;
  els.fPath.value = res.path || '';
  state.modal.bundlePath = res.bundlePath || null;
  if (!els.fName.value.trim() && res.suggestedName) {
    els.fName.value = res.suggestedName;
  }
  if (state.modal.kind === 'desktop' && typeof res.isChromium === 'boolean') {
    els.fChromium.checked = res.isChromium;
  }
  if (res.bundlePath) {
    els.fBundleHint.textContent = t('modal.bundleHint', { bundle: res.bundlePath });
    els.fBundleHint.hidden = false;
  } else {
    els.fBundleHint.hidden = true;
  }
});

els.btnModalSave.addEventListener('click', async () => {
  const name = els.fName.value.trim();
  const appPath = els.fPath.value.trim();
  if (!name || !appPath) {
    els.modalErr.textContent = t('modal.errRequired');
    els.modalErr.hidden = false;
    return;
  }

  const payload = {
    id: state.modal.editId || undefined,
    name,
    kind: state.modal.kind,
    routeMode: state.modal.routeMode || 'auto',
    blockQuic: els.fBlockQuic ? els.fBlockQuic.checked : true,
    path: appPath,
    bundlePath: state.modal.bundlePath,
    injectChromiumFlags: state.modal.kind === 'desktop' ? els.fChromium.checked : false,
    extraArgs: parseArgsString(els.fArgs.value),
    extraEnv: parseEnvText(els.fEnv.value),
  };

  const res = await window.launcher.saveApp(payload);
  if (!res || !res.ok) {
    els.modalErr.textContent = (res && res.error) || 'Failed to save';
    els.modalErr.hidden = false;
    return;
  }

  state.apps = res.apps || [];
  if (res.routeMetaByAppId) state.routeMetaByAppId = res.routeMetaByAppId;
  state.activeAppId = res.app ? res.app.id : res.activeAppId;
  if (res.app) delete state.cardStateByAppId[res.app.id];
  await window.launcher.selectApp({ appId: state.activeAppId });
  applyStatus(res.status, false);
  closeAppModal();
  repaint();
});

els.btnModalDelete.addEventListener('click', async () => {
  if (!state.modal.editId) return;
  const deletedId = state.modal.editId;
  const res = await window.launcher.deleteApp({ appId: deletedId });
  if (res && res.ok) {
    if (state.detailAppId === deletedId) closeAppDetailModal();
    delete state.cardStateByAppId[deletedId];
    delete state.ownCliByAppId[deletedId];
    state.apps = res.apps || [];
    if (res.routeMetaByAppId) state.routeMetaByAppId = res.routeMetaByAppId;
    state.activeAppId = res.activeAppId || null;
    applyStatus(res.status, false);
    closeAppModal();
    repaint();
  }
});

els.btnModalCancel.addEventListener('click', closeAppModal);
els.btnModalClose.addEventListener('click', closeAppModal);
els.appModal.addEventListener('click', e => {
  if (e.target === els.appModal) closeAppModal();
});

/* --- mihomo engine & modal ------------------------------------------------ */

function syncMihomoSourceSeg(sourceType) {
  state.mihomoModal.sourceType = sourceType === 'file' ? 'file' : 'url';
  els.mSourceSeg.querySelectorAll('button[data-source]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.source === state.mihomoModal.sourceType)));
  els.mUrlGroup.hidden = state.mihomoModal.sourceType === 'file';
  els.mFileGroup.hidden = state.mihomoModal.sourceType !== 'file';
}

function updateOverridePreview() {
  const port = Number(els.mPort.value) || 7890;
  const ctrlPort = Number(els.mCtrlPort.value) || 19090;
  els.mOverridePreview.textContent = `mixed-port: ${port} · external-controller: 127.0.0.1:${ctrlPort} · tun.enable: false · external-ui: ui`;
}

function openMihomoModal(initialErr = '') {
  const mc = state.mihomoConfig || {};
  const ms = state.mihomoStatus || {};
  state.mihomoModal.open = true;
  els.mModalErr.hidden = !initialErr;
  els.mModalErr.textContent = initialErr || '';

  els.mBinPath.value = mc.binPath || '';
  if (ms.binDetected && ms.binPath && !mc.binPath) {
    els.mBinHint.textContent = t('mModal.binAutoFound', { path: ms.binPath });
  } else if (!ms.binDetected && !mc.binPath) {
    els.mBinHint.textContent = t('mModal.binNotFound');
  } else {
    els.mBinHint.textContent = '';
  }

  syncMihomoSourceSeg(mc.sourceType || 'url');
  els.mSubUrl.value = mc.subscriptionUrl || '';
  els.mLocalYaml.value = mc.localConfigPath || '';
  if (els.mUsSyncTarget) els.mUsSyncTarget.value = mc.usSyncTargetPath || '';
  els.mPort.value = mc.port || 7890;
  els.mCtrlPort.value = mc.ctrlPort || 19090;
  els.mSecret.value = mc.secret || '';
  if (els.mPerfOptimize) els.mPerfOptimize.checked = mc.perfOptimize !== false;
  if (els.mAnytlsPool) els.mAnytlsPool.checked = mc.anytlsPool !== false;
  if (els.mAutoFailover) els.mAutoFailover.checked = mc.autoFailover !== false;
  if (els.mHy2Up) els.mHy2Up.value = mc.hy2UpMbps ? String(mc.hy2UpMbps) : '';
  if (els.mHy2Down) els.mHy2Down.value = mc.hy2DownMbps ? String(mc.hy2DownMbps) : '';
  if (els.mAuditHint) els.mAuditHint.textContent = '';
  els.mStopOnQuit.checked = Boolean(mc.stopOnQuit);
  updateOverridePreview();

  els.mihomoModal.hidden = false;
  els.mSubUrl.focus();

  if (window.launcher.mihomoAudit && els.mAuditHint) {
    window.launcher.mihomoAudit().then(audit => {
      if (!state.mihomoModal.open || !audit || !audit.ok) return;
      const msgs = (audit.findings || []).map(f => `[${f.level.toUpperCase()}] ${f.detail}`).join(' · ');
      els.mAuditHint.textContent = msgs;
    }).catch(() => {});
  }
}

function closeMihomoModal() {
  state.mihomoModal.open = false;
  els.mihomoModal.hidden = true;
}

function isMihomoSourceConfigured() {
  const mc = state.mihomoConfig || {};
  if (mc.sourceType === 'file') return Boolean(mc.localConfigPath && mc.localConfigPath.trim());
  return Boolean((mc.subscriptionUrl && mc.subscriptionUrl.trim()) || (state.mihomoStatus && state.mihomoStatus.hasCachedSub));
}

async function handleMihomoStart() {
  if (state.mihomoBusy) return;
  if (!isMihomoSourceConfigured()) {
    openMihomoModal(t(state.mihomoConfig.sourceType === 'file' ? 'mModal.errNeedFile' : 'mModal.errNeedUrl'));
    return;
  }
  state.mihomoBusy = 'starting';
  state.best = null;
  state.lockedReason = null;
  repaint();
  try {
    const res = await window.launcher.mihomoStart();
    if (res && res.status) state.mihomoStatus = res.status;
    state.mihomoBusy = null;
    if (res && res.ok) {
      await doProbe();
      return;
    }
    if (res && res.errKey) {
      pushLog('err', res.errKey);
    }
  } catch (err) {
    state.mihomoBusy = null;
    pushLog('err', 'log.mihomoStartFail', { reason: err.message });
  }
  repaint();
}

async function handleMihomoStop() {
  if (state.mihomoBusy) return;
  state.mihomoBusy = 'stopping';
  repaint();
  try {
    const res = await window.launcher.mihomoStop();
    if (res && res.status) state.mihomoStatus = res.status;
    state.best = null;
    state.lockedReason = 'stopped';
    state.pings = [];
    state.ipInfo = { direct: state.ipInfo.direct, proxy: null };
  } finally {
    state.mihomoBusy = null;
    repaint();
  }
}

async function handleMihomoRestart() {
  if (state.mihomoBusy) return;
  state.mihomoBusy = 'restarting';
  state.best = null;
  repaint();
  try {
    const res = await window.launcher.mihomoRestart();
    if (res && res.status) state.mihomoStatus = res.status;
    state.mihomoBusy = null;
    if (res && res.ok) {
      await doProbe();
      return;
    }
    if (res && res.errKey) pushLog('err', res.errKey);
  } finally {
    state.mihomoBusy = null;
    repaint();
  }
}

async function handleMihomoUpdateSub() {
  if (state.mihomoBusy) return;
  state.mihomoBusy = 'updating';
  renderProxy();
  try {
    const res = await window.launcher.mihomoUpdateSub();
    if (res && res.mihomo) state.mihomoConfig = res.mihomo;
    if (res && res.status) state.mihomoStatus = res.status;
    state.mihomoBusy = null;
    if (res && res.ok && state.mihomoStatus && state.mihomoStatus.running) {
      await doProbe();
      return;
    }
  } finally {
    state.mihomoBusy = null;
    repaint();
  }
}

els.mSourceSeg.addEventListener('click', e => {
  const b = e.target.closest('button[data-source]');
  if (b) syncMihomoSourceSeg(b.dataset.source);
});
els.mPort.addEventListener('input', updateOverridePreview);
els.mCtrlPort.addEventListener('input', updateOverridePreview);

els.btnPickMihomoBin.addEventListener('click', async () => {
  const res = await window.launcher.mihomoPickBinary();
  if (!res || res.canceled) return;
  if (res.rejectedClashVerge) {
    els.mModalErr.textContent = t('mModal.binRejected');
    els.mModalErr.hidden = false;
    return;
  }
  els.mModalErr.hidden = true;
  els.mBinPath.value = res.path || '';
});

els.btnPickMihomoYaml.addEventListener('click', async () => {
  const res = await window.launcher.mihomoPickYaml();
  if (!res || res.canceled) return;
  els.mModalErr.hidden = true;
  els.mLocalYaml.value = res.path || '';
});

els.btnMihomoModalSave.addEventListener('click', async () => {
  const port = Number(els.mPort.value) || 7890;
  const ctrlPort = Number(els.mCtrlPort.value) || 19090;
  if (port === ctrlPort) {
    els.mModalErr.textContent = t('mModal.errPortConflict');
    els.mModalErr.hidden = false;
    return;
  }
  const sourceType = state.mihomoModal.sourceType;
  const subscriptionUrl = els.mSubUrl.value.trim();
  const localConfigPath = els.mLocalYaml.value.trim();
  if (sourceType === 'url' && !subscriptionUrl) {
    els.mModalErr.textContent = t('mModal.errNeedUrl');
    els.mModalErr.hidden = false;
    return;
  }
  if (sourceType === 'file' && !localConfigPath) {
    els.mModalErr.textContent = t('mModal.errNeedFile');
    els.mModalErr.hidden = false;
    return;
  }

  const res = await window.launcher.mihomoSaveConfig({
    binPath: els.mBinPath.value.trim(),
    sourceType,
    subscriptionUrl,
    localConfigPath,
    usSyncTargetPath: els.mUsSyncTarget ? els.mUsSyncTarget.value.trim() : '',
    port,
    ctrlPort,
    secret: els.mSecret.value.trim(),
    perfOptimize: els.mPerfOptimize ? els.mPerfOptimize.checked : true,
    anytlsPool: els.mAnytlsPool ? els.mAnytlsPool.checked : true,
    autoFailover: els.mAutoFailover ? els.mAutoFailover.checked : true,
    hy2UpMbps: els.mHy2Up && els.mHy2Up.value.trim() ? Number(els.mHy2Up.value.trim()) : null,
    hy2DownMbps: els.mHy2Down && els.mHy2Down.value.trim() ? Number(els.mHy2Down.value.trim()) : null,
    stopOnQuit: els.mStopOnQuit.checked,
  });
  if (!res || !res.ok) {
    els.mModalErr.textContent = t((res && res.errKey) || 'mModal.binRejected');
    els.mModalErr.hidden = false;
    return;
  }
  state.mihomoConfig = res.mihomo || state.mihomoConfig;
  if (res.status) state.mihomoStatus = res.status;
  closeMihomoModal();
  repaint();
});

els.btnMihomoModalCancel.addEventListener('click', closeMihomoModal);
els.btnMihomoModalClose.addEventListener('click', closeMihomoModal);
els.mihomoModal.addEventListener('click', e => {
  if (e.target === els.mihomoModal) closeMihomoModal();
});

els.btnMihomoToggle.addEventListener('click', () => {
  if (state.mihomoStatus && state.mihomoStatus.running) handleMihomoStop();
  else handleMihomoStart();
});
els.btnMihomoRestart.addEventListener('click', handleMihomoRestart);
els.btnMihomoUpdateSub.addEventListener('click', handleMihomoUpdateSub);
els.btnMihomoConfig.addEventListener('click', () => openMihomoModal());
els.btnMihomoWebUI.addEventListener('click', () => window.launcher.mihomoOpenWebUi());

els.proxyModeSeg.addEventListener('click', async e => {
  const b = e.target.closest('button[data-mode]');
  if (!b || b.dataset.mode === state.proxyMode) return;
  const nextMode = b.dataset.mode;
  await window.launcher.setProxyMode(nextMode);
  state.proxyMode = nextMode;
  state.best = null;
  state.pings = [];
  state.ipInfo = { direct: state.ipInfo.direct, proxy: null };
  state.lockedReason = nextMode === 'mihomo' && !(state.mihomoStatus && state.mihomoStatus.running) ? 'stopped' : null;
  repaint();
  if (nextMode === 'external' || (state.mihomoStatus && state.mihomoStatus.running)) {
    doProbe();
  }
});

/* --- proxybridge engine, modal & modules menu ----------------------------- */

function toggleModulesPopover(force) {
  if (!els.modulesPopover || !els.btnModulesMenu) return;
  const open = force !== undefined ? Boolean(force) : els.modulesPopover.hidden;
  els.modulesPopover.hidden = !open;
  els.btnModulesMenu.setAttribute('aria-expanded', String(open));
}

if (els.btnModulesMenu) {
  els.btnModulesMenu.addEventListener('click', e => {
    e.stopPropagation();
    toggleModulesPopover();
  });
}

document.addEventListener('click', e => {
  if (els.modulesPopover && !els.modulesPopover.hidden && els.modulesWrap && !els.modulesWrap.contains(e.target)) {
    toggleModulesPopover(false);
  }
});

async function updateUiPanels(nextPanels) {
  const wasTunnel = Boolean(state.uiPanels && state.uiPanels.tunnel);
  const wasMb = Boolean(state.uiPanels && state.uiPanels.mobilebridge);
  const wasTs = Boolean(state.uiPanels && state.uiPanels.tailscale);
  const res = await window.launcher.setUiPanels(nextPanels);
  state.uiPanels = (res && res.uiPanels) || nextPanels;
  renderUiPanels();
  if (wasTunnel !== Boolean(state.uiPanels.tunnel)) {
    renderDeck();
    renderTunnel();
  }
  if (!wasTunnel && state.uiPanels.tunnel && (state.best || state.proxyMode === 'external')) {
    doDiagnose();
  }
  if (!wasMb && state.uiPanels.mobilebridge) {
    window.launcher.mbStatus().then(latest => {
      if (latest) {
        state.mbStatus = latest;
        renderMobileBridge();
      }
    }).catch(() => {});
  }
  if (!wasTs && state.uiPanels.tailscale) {
    window.launcher.tsStatus().then(latest => {
      if (latest) {
        state.tsStatus = latest;
        renderTailscale();
      }
    }).catch(() => {});
  }
}

if (els.modulesPopover) {
  els.modulesPopover.addEventListener('change', e => {
    const inp = e.target.closest('input[data-panel]');
    if (!inp) return;
    updateUiPanels({ ...state.uiPanels, [inp.dataset.panel]: inp.checked });
  });
  els.modulesPopover.addEventListener('click', e => {
    const btn = e.target.closest('button[data-preset]');
    if (!btn) return;
    const p = btn.dataset.preset;
    if (p === 'compact') updateUiPanels({ mobilebridge: true, tailscale: true, tunnel: false, envmap: false, console: true });
    else if (p === 'full') updateUiPanels({ mobilebridge: true, tailscale: true, tunnel: true, envmap: true, console: true });
    else updateUiPanels({ mobilebridge: false, tailscale: false, tunnel: false, envmap: false, console: false });
  });
}

function syncPbModalMode(mode) {
  state.pbModal.mode = mode === 'cli' ? 'cli' : 'gui';
  if (els.pbModeSeg) {
    els.pbModeSeg.querySelectorAll('button[data-pb-mode]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.pbMode === state.pbModal.mode)));
  }
  if (els.pbCliArgsBox) {
    els.pbCliArgsBox.classList.toggle('highlight', state.pbModal.mode === 'cli');
  }
}

function refreshPbModalHints() {
  const ps = state.pbStatus || {};
  if (els.pbGuiHint) {
    if (ps.guiDetected && (ps.guiBundlePath || ps.guiPath)) {
      els.pbGuiHint.textContent = t('pbModal.guiAutoFound', { path: ps.guiBundlePath || ps.guiPath });
      els.pbGuiHint.className = 'field-hint mono ok';
    } else {
      els.pbGuiHint.textContent = t('pbModal.guiNotFound');
      els.pbGuiHint.className = 'field-hint mono';
    }
  }
  if (els.pbCliHint) {
    if (ps.cliDetected && ps.cliPath) {
      els.pbCliHint.textContent = t('pbModal.cliAutoFound', { path: ps.cliPath });
      els.pbCliHint.className = 'field-hint mono ok';
    } else {
      els.pbCliHint.textContent = t('pbModal.cliNotFound');
      els.pbCliHint.className = 'field-hint mono';
    }
  }
}

function openPbModal() {
  const pc = state.pbConfig || {};
  const ps = state.pbStatus || {};
  state.pbModal.open = true;
  if (els.pbModalErr) {
    els.pbModalErr.hidden = true;
    els.pbModalErr.textContent = '';
  }
  syncPbModalMode(pc.mode || 'cli');
  els.pbGuiPath.value = pc.guiPath || '';
  els.pbCliPath.value = pc.cliPath || '';
  els.pbCliArgs.value = pc.cliArgs !== undefined ? pc.cliArgs : '--profile Default';
  els.pbTestUrl.value = pc.testUrl || 'https://www.google.com/generate_204';
  els.pbStopOnQuit.checked = Boolean(pc.stopOnQuit);
  if (els.pbManagedProfile) els.pbManagedProfile.checked = pc.managedProfile !== false;
  if (els.pbReclaimSysProxy) els.pbReclaimSysProxy.checked = pc.reclaimSysProxy !== false;
  if (els.pbFastDnsOff) els.pbFastDnsOff.checked = pc.fastDnsOff !== false;
  if (els.pbManagedHint) {
    const us = state.unwrapStatus;
    const traps = us && Array.isArray(us.trapPorts) && us.trapPorts.length ? us.trapPorts.map(p => `:${p}`).join(', ') : 'none';
    const rulesN = ps.runtimeProfileSummary ? ps.runtimeProfileSummary.ruleCount : 0;
    els.pbManagedHint.textContent = us && us.running
      ? `Unwrap :${us.port} -> :${us.upstreamPort} · SysProxy traps: ${traps} · Managed rules: ${rulesN}`
      : 'Unwrap bridge initializing…';
  }

  refreshPbModalHints();
  els.pbModal.hidden = false;
  els.pbGuiPath.focus();

  window.launcher.pbStatus().then(latest => {
    if (latest) {
      state.pbStatus = latest;
      if (state.pbModal.open) refreshPbModalHints();
      renderProxyBridge();
    }
  }).catch(() => {});
}

function closePbModal() {
  state.pbModal.open = false;
  if (els.pbModal) els.pbModal.hidden = true;
}

if (els.pbModeSeg) {
  els.pbModeSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-pb-mode]');
    if (b) syncPbModalMode(b.dataset.pbMode);
  });
}
if (els.btnPickPbGui) {
  els.btnPickPbGui.addEventListener('click', async () => {
    const r = await window.launcher.pbPickPath({ target: 'gui' });
    if (r && !r.canceled && r.path) {
      els.pbGuiPath.value = r.bundlePath || r.path;
    }
  });
}
if (els.btnPickPbCli) {
  els.btnPickPbCli.addEventListener('click', async () => {
    const r = await window.launcher.pbPickPath({ target: 'cli' });
    if (r && !r.canceled && r.path) {
      els.pbCliPath.value = r.path;
    }
  });
}
if (els.btnPbModalSave) {
  els.btnPbModalSave.addEventListener('click', async () => {
    const mode = state.pbModal.mode === 'cli' ? 'cli' : 'gui';
    const cliArgs = els.pbCliArgs.value.trim();
    const testUrl = els.pbTestUrl.value.trim();
    if (mode === 'cli' && !parseArgsString(cliArgs).length) {
      els.pbModalErr.textContent = t('err.pbCliArgsEmpty');
      els.pbModalErr.hidden = false;
      return;
    }
    if (testUrl && !/^https?:\/\/.+/i.test(testUrl)) {
      els.pbModalErr.textContent = t('err.pbInvalidTestUrl');
      els.pbModalErr.hidden = false;
      return;
    }
    const res = await window.launcher.pbSaveConfig({
      mode,
      guiPath: els.pbGuiPath.value.trim(),
      cliPath: els.pbCliPath.value.trim(),
      cliArgs,
      testUrl,
      managedProfile: els.pbManagedProfile ? els.pbManagedProfile.checked : true,
      reclaimSysProxy: els.pbReclaimSysProxy ? els.pbReclaimSysProxy.checked : true,
      fastDnsOff: els.pbFastDnsOff ? els.pbFastDnsOff.checked : true,
      stopOnQuit: els.pbStopOnQuit.checked,
    });
    if (!res || !res.ok) {
      els.pbModalErr.textContent = t((res && res.errKey) || 'err.pbCliArgsEmpty');
      els.pbModalErr.hidden = false;
      return;
    }
    state.pbConfig = res.proxybridge || state.pbConfig;
    state.pbLastTestOk = null;
    if (res.status) state.pbStatus = res.status;
    if (res.unwrapStatus) state.unwrapStatus = res.unwrapStatus;
    closePbModal();
    renderProxyBridge();
    if (state.uiPanels.tunnel) renderTunnel();
  });
}
if (els.btnPbModalClose) els.btnPbModalClose.addEventListener('click', closePbModal);
if (els.btnPbModalCancel) els.btnPbModalCancel.addEventListener('click', closePbModal);
if (els.pbModal) {
  els.pbModal.addEventListener('click', e => {
    if (e.target === els.pbModal) closePbModal();
  });
}

async function handlePbToggle() {
  if (state.pbBusy) return;
  const running = Boolean(state.pbStatus && state.pbStatus.running);
  if (running) {
    state.pbBusy = 'stopping';
    renderProxyBridge();
    try {
      const res = await window.launcher.pbStop();
      if (res && res.status) state.pbStatus = res.status;
      state.pbLastTestOk = null;
    } finally {
      state.pbBusy = null;
      renderProxyBridge();
    }
    return;
  }

  state.pbBusy = 'starting';
  renderProxyBridge();
  try {
    const res = await window.launcher.pbStart();
    if (res && res.status) state.pbStatus = res.status;
    if (res && res.unwrapStatus) state.unwrapStatus = res.unwrapStatus;
    if (res && res.ok) state.pbLastTestOk = null;
  } finally {
    state.pbBusy = null;
    renderProxyBridge();
    if (state.uiPanels.tunnel) renderTunnel();
  }
}

async function handlePbRestart() {
  if (state.pbBusy) return;
  state.pbBusy = 'starting';
  renderProxyBridge();
  try {
    const res = await window.launcher.pbRestart();
    if (res && res.status) state.pbStatus = res.status;
    if (res && res.unwrapStatus) state.unwrapStatus = res.unwrapStatus;
    if (res && res.ok) state.pbLastTestOk = null;
  } finally {
    state.pbBusy = null;
    renderProxyBridge();
    if (state.uiPanels.tunnel) renderTunnel();
  }
}

async function handlePbTest() {
  if (state.pbBusy) return;
  state.pbBusy = 'testing';
  renderProxyBridge();
  try {
    const res = await window.launcher.pbTest();
    if (res && res.status) state.pbStatus = res.status;
    if (res && res.summary) state.pbLastTest = res.summary;
    state.pbLastTestOk = res ? Boolean(res.ok) : false;
  } finally {
    state.pbBusy = null;
    renderProxyBridge();
  }
}

async function handlePbOpenUi() {
  if (state.pbBusy) return;
  await window.launcher.pbOpenUi();
}

if (els.btnPbToggle) els.btnPbToggle.addEventListener('click', handlePbToggle);
if (els.btnPbRestart) els.btnPbRestart.addEventListener('click', handlePbRestart);
if (els.btnPbTest) els.btnPbTest.addEventListener('click', handlePbTest);
if (els.btnPbOpenUi) els.btnPbOpenUi.addEventListener('click', handlePbOpenUi);
if (els.btnPbConfig) {
  els.btnPbConfig.addEventListener('click', () => {
    // A throw inside the modal builder must never look like a dead button:
    // surface it in the console and leave the modal state consistent.
    try {
      openPbModal();
    } catch (err) {
      console.error('[CH02] failed to open ProxyBridge config modal:', err);
      state.pbModal.open = false;
      if (els.pbModal) els.pbModal.hidden = true;
    }
  });
}

/* --- mobilebridge engine & modal ------------------------------------------ */

function syncMbModalMode(mode) {
  const isAgent = mode === 'launchagent';
  state.mbModal.launchMode = isAgent ? 'launchagent' : 'serve';
  if (els.mbModeSeg) {
    els.mbModeSeg.querySelectorAll('button[data-mb-mode]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.mbMode === state.mbModal.launchMode)));
  }
  if (els.mbModeHint) {
    els.mbModeHint.textContent = t(isAgent ? 'mbModal.modeAgentHint' : 'mbModal.modeServeHint');
  }
  if (els.mbAllowSleep) els.mbAllowSleep.disabled = isAgent;
  if (els.mbStopOnQuit) els.mbStopOnQuit.disabled = isAgent;
  if (els.mbAllowSleepRow) els.mbAllowSleepRow.classList.toggle('disabled', isAgent);
  if (els.mbStopOnQuitRow) els.mbStopOnQuitRow.classList.toggle('disabled', isAgent);
  if (els.mbAgentOnlyHint) els.mbAgentOnlyHint.hidden = !isAgent;
}

function refreshMbModalHints() {
  const ms = state.mbStatus || {};
  if (els.mbNodeHint) {
    if (ms.nodeDetected && ms.nodeOk && ms.nodePath) {
      els.mbNodeHint.textContent = t('mbModal.nodeAutoFound', { path: ms.nodePath, ver: ms.nodeVersion || '22+' });
      els.mbNodeHint.className = 'field-hint mono ok';
    } else if (ms.nodeDetected && !ms.nodeOk) {
      els.mbNodeHint.textContent = t('mbModal.nodeTooOld', { path: ms.nodePath || 'node', ver: ms.nodeVersion || '?' });
      els.mbNodeHint.className = 'field-hint mono warn';
    } else {
      els.mbNodeHint.textContent = t('mbModal.nodeNotFound');
      els.mbNodeHint.className = 'field-hint mono';
    }
  }
  if (els.mbScriptHint) {
    if (ms.scriptDetected && ms.scriptPath) {
      els.mbScriptHint.textContent = t('mbModal.scriptAutoFound', { path: ms.scriptPath });
      els.mbScriptHint.className = 'field-hint mono ok';
    } else {
      els.mbScriptHint.textContent = t('mbModal.scriptNotFound');
      els.mbScriptHint.className = 'field-hint mono';
    }
  }
}

function openMbModal() {
  const mc = state.mbConfig || {};
  state.mbModal.open = true;
  if (els.mbModalErr) {
    els.mbModalErr.hidden = true;
    els.mbModalErr.textContent = '';
  }
  syncMbModalMode(mc.launchMode || 'serve');
  els.mbNodePath.value = mc.nodePath || '';
  els.mbScriptPath.value = mc.entryScript || '';
  els.mbPort.value = String(mc.port || 58470);
  els.mbStateDir.value = mc.stateDir || '';
  els.mbAllowSleep.checked = Boolean(mc.allowSleep);
  els.mbStopOnQuit.checked = Boolean(mc.stopOnQuit);

  refreshMbModalHints();
  els.mbModal.hidden = false;
  els.mbNodePath.focus();

  window.launcher.mbStatus().then(latest => {
    if (latest) {
      state.mbStatus = latest;
      if (state.mbModal.open) refreshMbModalHints();
      renderMobileBridge();
    }
  }).catch(() => {});
}

function closeMbModal() {
  state.mbModal.open = false;
  if (els.mbModal) els.mbModal.hidden = true;
}

if (els.mbModeSeg) {
  els.mbModeSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-mb-mode]');
    if (b) syncMbModalMode(b.dataset.mbMode);
  });
}
if (els.btnPickMbNode) {
  els.btnPickMbNode.addEventListener('click', async () => {
    const r = await window.launcher.mbPickPath({ target: 'node' });
    if (!r || r.canceled) return;
    if (r.rejectedElectron) {
      els.mbModalErr.textContent = t('err.mbNodeElectron');
      els.mbModalErr.hidden = false;
      return;
    }
    if (r.path) {
      els.mbNodePath.value = r.path;
      els.mbModalErr.hidden = true;
    }
  });
}
if (els.btnPickMbScript) {
  els.btnPickMbScript.addEventListener('click', async () => {
    const r = await window.launcher.mbPickPath({ target: 'script' });
    if (r && !r.canceled && r.path) {
      els.mbScriptPath.value = r.path;
    }
  });
}
if (els.btnPickMbStateDir) {
  els.btnPickMbStateDir.addEventListener('click', async () => {
    const r = await window.launcher.mbPickPath({ target: 'stateDir' });
    if (r && !r.canceled && r.path) {
      els.mbStateDir.value = r.path;
    }
  });
}
if (els.btnMbModalSave) {
  els.btnMbModalSave.addEventListener('click', async () => {
    const port = Number(els.mbPort.value);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      els.mbModalErr.textContent = t('err.mbInvalidPort');
      els.mbModalErr.hidden = false;
      return;
    }
    const res = await window.launcher.mbSaveConfig({
      launchMode: state.mbModal.launchMode,
      nodePath: els.mbNodePath.value.trim(),
      entryScript: els.mbScriptPath.value.trim(),
      stateDir: els.mbStateDir.value.trim(),
      port,
      allowSleep: els.mbAllowSleep.checked,
      stopOnQuit: els.mbStopOnQuit.checked,
    });
    if (!res || !res.ok) {
      els.mbModalErr.textContent = t((res && res.errKey) || 'err.mbInvalidPort');
      els.mbModalErr.hidden = false;
      return;
    }
    state.mbConfig = res.mobilebridge || state.mbConfig;
    if (res.status) state.mbStatus = res.status;
    closeMbModal();
    renderMobileBridge();
  });
}
if (els.btnMbModalClose) els.btnMbModalClose.addEventListener('click', closeMbModal);
if (els.btnMbModalCancel) els.btnMbModalCancel.addEventListener('click', closeMbModal);
if (els.mbModal) {
  els.mbModal.addEventListener('click', e => {
    if (e.target === els.mbModal) closeMbModal();
  });
}

async function handleMbToggle() {
  if (state.mbBusy) return;
  const canStop = Boolean(state.mbStatus && (state.mbStatus.running || state.mbStatus.agentInstalled));
  if (canStop) {
    state.mbBusy = 'stopping';
    renderMobileBridge();
    try {
      const res = await window.launcher.mbStop();
      if (res && res.status) state.mbStatus = res.status;
    } finally {
      state.mbBusy = null;
      renderMobileBridge();
    }
    return;
  }

  state.mbBusy = 'starting';
  renderMobileBridge();
  try {
    const res = await window.launcher.mbStart();
    if (res && res.status) state.mbStatus = res.status;
  } finally {
    state.mbBusy = null;
    renderMobileBridge();
  }
}

async function handleMbRestart() {
  if (state.mbBusy) return;
  state.mbBusy = 'restarting';
  renderMobileBridge();
  try {
    const res = await window.launcher.mbRestart();
    if (res && res.status) state.mbStatus = res.status;
  } finally {
    state.mbBusy = null;
    renderMobileBridge();
  }
}

async function handleMbDoctor() {
  if (state.mbBusy) return;
  state.mbBusy = 'doctor';
  renderMobileBridge();
  try {
    const res = await window.launcher.mbDoctor();
    if (res && res.status) state.mbStatus = res.status;
  } finally {
    state.mbBusy = null;
    renderMobileBridge();
  }
}

if (els.btnMbToggle) els.btnMbToggle.addEventListener('click', handleMbToggle);
if (els.btnMbRestart) els.btnMbRestart.addEventListener('click', handleMbRestart);
if (els.btnMbDoctor) els.btnMbDoctor.addEventListener('click', handleMbDoctor);
if (els.btnMbConfig) els.btnMbConfig.addEventListener('click', openMbModal);

/* --- tailscale engine & modal --------------------------------------------- */

function syncTsModalMode(mode) {
  state.tsModal.mode = mode === 'cli' ? 'cli' : 'gui';
  if (els.tsModeSeg) {
    els.tsModeSeg.querySelectorAll('button[data-ts-mode]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.tsMode === state.tsModal.mode)));
  }
  if (els.tsModeHint) {
    els.tsModeHint.textContent = t(state.tsModal.mode === 'cli' ? 'tsModal.modeCliHint' : 'tsModal.modeGuiHint');
  }
  if (els.tsCliArgsBox) {
    els.tsCliArgsBox.classList.toggle('highlight', state.tsModal.mode === 'cli');
  }
}

function renderTsPeerChips() {
  if (!els.tsPeerChips) return;
  els.tsPeerChips.replaceChildren();
  const peers = (state.tsStatus && Array.isArray(state.tsStatus.peers)) ? state.tsStatus.peers : [];
  const curVal = els.tsTestPeer ? els.tsTestPeer.value.trim() : '';
  for (const p of peers.slice(0, 8)) {
    const label = p.name || p.ipv4;
    if (!label) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tpl-btn' + (curVal === label ? ' active' : '');
    btn.textContent = `${p.online ? '● ' : '○ '}${label}`;
    btn.title = `${p.dnsName || label} (${p.ipv4 || '—'})`;
    btn.addEventListener('click', () => {
      if (els.tsTestPeer) els.tsTestPeer.value = label;
      renderTsPeerChips();
    });
    els.tsPeerChips.appendChild(btn);
  }
}

function refreshTsModalHints() {
  const ts = state.tsStatus || {};
  const tc = state.tsConfig || {};
  if (els.tsGuiHint) {
    if (ts.guiDetected && (ts.guiBundlePath || ts.guiPath)) {
      els.tsGuiHint.textContent = t('tsModal.guiAutoFound', { path: ts.guiBundlePath || ts.guiPath });
      els.tsGuiHint.className = 'field-hint mono ok';
    } else {
      els.tsGuiHint.textContent = t('tsModal.guiNotFound');
      els.tsGuiHint.className = 'field-hint mono';
    }
  }
  if (els.tsCliHint) {
    if (ts.cliDetected && ts.cliPath) {
      els.tsCliHint.textContent = t('tsModal.cliAutoFound', { path: ts.cliPath });
      els.tsCliHint.className = 'field-hint mono ok';
    } else {
      els.tsCliHint.textContent = t('tsModal.cliNotFound');
      els.tsCliHint.className = 'field-hint mono';
    }
  }
  const sv = ts.serve || {};
  const targetPort = (els.tsServePort && Number(els.tsServePort.value)) || tc.servePort || 58470;
  if (els.tsServeLiveHint) {
    if (sv.active && sv.url) {
      els.tsServeLiveHint.textContent = t('tsModal.serveLiveOn', { url: sv.url, port: sv.targetPort || targetPort });
      els.tsServeLiveHint.className = 'field-hint mono ok';
    } else {
      els.tsServeLiveHint.textContent = t('tsModal.serveLiveOff', { port: targetPort });
      els.tsServeLiveHint.className = 'field-hint mono';
    }
  }
  if (els.btnTsServeToggle) {
    els.btnTsServeToggle.disabled = Boolean(state.tsBusy) || !ts.running;
    els.btnTsServeToggle.textContent = t(sv.active ? 'tsModal.serveDisable' : 'tsModal.serveEnable');
    els.btnTsServeToggle.className = sv.active ? 'btn-copy btn-danger' : 'btn-copy btn-primary';
  }
  renderTsPeerChips();
}

function openTsModal() {
  const tc = state.tsConfig || {};
  state.tsModal.open = true;
  if (els.tsModalErr) {
    els.tsModalErr.hidden = true;
    els.tsModalErr.textContent = '';
  }
  syncTsModalMode(tc.mode || 'gui');
  els.tsGuiPath.value = tc.guiPath || '';
  els.tsCliPath.value = tc.cliPath || '';
  els.tsCliArgs.value = tc.cliArgs || '';
  els.tsAutoServe.checked = Boolean(tc.autoServe);
  els.tsServePort.value = String(tc.servePort || 58470);
  els.tsServeHttpsPort.value = String(tc.serveHttpsPort || 443);
  els.tsTestPeer.value = tc.testPeer || '';
  els.tsStopOnQuit.checked = Boolean(tc.stopOnQuit);

  refreshTsModalHints();
  els.tsModal.hidden = false;
  els.tsGuiPath.focus();

  window.launcher.tsStatus().then(latest => {
    if (latest) {
      state.tsStatus = latest;
      if (state.tsModal.open) refreshTsModalHints();
      renderTailscale();
    }
  }).catch(() => {});
}

function closeTsModal() {
  state.tsModal.open = false;
  if (els.tsModal) els.tsModal.hidden = true;
}

if (els.tsModeSeg) {
  els.tsModeSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-ts-mode]');
    if (b) syncTsModalMode(b.dataset.tsMode);
  });
}
if (els.tsTestPeer) {
  els.tsTestPeer.addEventListener('input', renderTsPeerChips);
}
if (els.btnPickTsGui) {
  els.btnPickTsGui.addEventListener('click', async () => {
    const r = await window.launcher.tsPickPath({ target: 'gui' });
    if (r && !r.canceled && r.path) {
      els.tsGuiPath.value = r.bundlePath || r.path;
    }
  });
}
if (els.btnPickTsCli) {
  els.btnPickTsCli.addEventListener('click', async () => {
    const r = await window.launcher.tsPickPath({ target: 'cli' });
    if (r && !r.canceled && r.path) {
      els.tsCliPath.value = r.path;
    }
  });
}
if (els.btnTsServeToggle) {
  els.btnTsServeToggle.addEventListener('click', async () => {
    if (state.tsBusy) return;
    const sv = (state.tsStatus && state.tsStatus.serve) || {};
    state.tsBusy = 'serve';
    refreshTsModalHints();
    renderTailscale();
    try {
      const res = await window.launcher.tsServeToggle({ enable: !sv.active });
      if (res && res.status) state.tsStatus = res.status;
      if (res && !res.ok && els.tsModalErr) {
        els.tsModalErr.textContent = res.reason || t(res.errKey || 'err.tsUpFail');
        els.tsModalErr.hidden = false;
      } else if (els.tsModalErr) {
        els.tsModalErr.hidden = true;
      }
    } finally {
      state.tsBusy = null;
      if (state.tsModal.open) refreshTsModalHints();
      renderTailscale();
    }
  });
}
if (els.btnTsModalSave) {
  els.btnTsModalSave.addEventListener('click', async () => {
    const servePort = Number(els.tsServePort.value);
    if (!Number.isInteger(servePort) || servePort < 1024 || servePort > 65535) {
      els.tsModalErr.textContent = t('err.tsInvalidServePort');
      els.tsModalErr.hidden = false;
      return;
    }
    const serveHttpsPort = Number(els.tsServeHttpsPort.value);
    if (!Number.isInteger(serveHttpsPort) || serveHttpsPort < 1 || serveHttpsPort > 65535) {
      els.tsModalErr.textContent = t('err.tsInvalidHttpsPort');
      els.tsModalErr.hidden = false;
      return;
    }
    const res = await window.launcher.tsSaveConfig({
      mode: state.tsModal.mode,
      guiPath: els.tsGuiPath.value.trim(),
      cliPath: els.tsCliPath.value.trim(),
      cliArgs: els.tsCliArgs.value.trim(),
      autoServe: els.tsAutoServe.checked,
      servePort,
      serveHttpsPort,
      testPeer: els.tsTestPeer.value.trim(),
      stopOnQuit: els.tsStopOnQuit.checked,
    });
    if (!res || !res.ok) {
      els.tsModalErr.textContent = t((res && res.errKey) || 'err.tsInvalidServePort');
      els.tsModalErr.hidden = false;
      return;
    }
    state.tsConfig = res.tailscale || state.tsConfig;
    state.tsLastTestOk = null;
    if (res.status) state.tsStatus = res.status;
    closeTsModal();
    renderTailscale();
  });
}
if (els.btnTsModalClose) els.btnTsModalClose.addEventListener('click', closeTsModal);
if (els.btnTsModalCancel) els.btnTsModalCancel.addEventListener('click', closeTsModal);
if (els.tsModal) {
  els.tsModal.addEventListener('click', e => {
    if (e.target === els.tsModal) closeTsModal();
  });
}

async function handleTsToggle() {
  if (state.tsBusy) return;
  const canStop = Boolean(state.tsStatus && (state.tsStatus.running || state.tsStatus.guiRunning));
  if (canStop) {
    state.tsBusy = 'stopping';
    renderTailscale();
    try {
      const res = await window.launcher.tsStop();
      if (res && res.status) state.tsStatus = res.status;
      state.tsLastTestOk = null;
    } finally {
      state.tsBusy = null;
      renderTailscale();
    }
    return;
  }

  state.tsBusy = 'starting';
  renderTailscale();
  try {
    const res = await window.launcher.tsStart();
    if (res && res.status) state.tsStatus = res.status;
    if (res && res.ok) state.tsLastTestOk = null;
  } finally {
    state.tsBusy = null;
    renderTailscale();
  }
}

async function handleTsTest() {
  if (state.tsBusy) return;
  state.tsBusy = 'testing';
  renderTailscale();
  try {
    const res = await window.launcher.tsTest();
    if (res && res.status) state.tsStatus = res.status;
    if (res && res.summary) state.tsLastTest = res.summary;
    state.tsLastTestOk = res ? Boolean(res.ok) : false;
  } finally {
    state.tsBusy = null;
    renderTailscale();
  }
}

async function handleTsOpenUi() {
  if (state.tsBusy) return;
  await window.launcher.tsOpenUi();
}

if (els.btnTsToggle) els.btnTsToggle.addEventListener('click', handleTsToggle);
if (els.btnTsTest) els.btnTsTest.addEventListener('click', handleTsTest);
if (els.btnTsOpenUi) els.btnTsOpenUi.addEventListener('click', handleTsOpenUi);
if (els.btnTsConfig) els.btnTsConfig.addEventListener('click', openTsModal);

/* --- event listeners ------------------------------------------------------ */

els.btnAddApp.addEventListener('click', () => openAppModal(null));
els.btnExportApps.addEventListener('click', () => window.launcher.exportApps());
els.btnImportApps.addEventListener('click', async () => {
  const res = await window.launcher.importApps();
  if (!res || res.canceled) return;
  if (res.ok) {
    state.apps = res.apps || [];
    state.activeAppId = res.activeAppId || state.activeAppId;
    applyStatus(res.status, false);
    repaint();
  }
});

async function togglePreflight(e) {
  e.stopPropagation();
  const next = els.preflightToggle.getAttribute('aria-checked') !== 'true';
  els.preflightToggle.setAttribute('aria-checked', String(next));
  await window.launcher.setPreflight(next);
}

els.preflightToggle.addEventListener('click', togglePreflight);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    toggleModulesPopover(false);
    if (state.modal.open) closeAppModal();
    else if (state.mihomoModal.open) closeMihomoModal();
    else if (state.pbModal.open) closePbModal();
    else if (state.mbModal.open) closeMbModal();
    else if (state.tsModal.open) closeTsModal();
    else if (state.detailAppId) closeAppDetailModal();
  }
});

if (els.appDetailModal) {
  els.appDetailModal.addEventListener('click', e => {
    if (e.target === els.appDetailModal) closeAppDetailModal();
  });
}

function flashEngineChannel(channelEl) {
  if (!channelEl) return;
  if (channelEl.hidden) return;
  channelEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  channelEl.classList.add('channel-flash');
  setTimeout(() => channelEl.classList.remove('channel-flash'), 1100);
}

if (els.nodeProxy) els.nodeProxy.addEventListener('click', () => flashEngineChannel(els.ch01));
if (els.nodeProxyBridge) els.nodeProxyBridge.addEventListener('click', () => flashEngineChannel(els.ch02));
if (els.nodeMobileBridge) els.nodeMobileBridge.addEventListener('click', () => flashEngineChannel(els.ch03));
if (els.nodeTailscale) els.nodeTailscale.addEventListener('click', () => flashEngineChannel(els.ch04));
if (els.nodePhone) {
  els.nodePhone.addEventListener('click', () => {
    if (state.tsStatus && state.tsStatus.running) {
      handleTsTest();
    } else {
      flashEngineChannel(els.ch03 && !els.ch03.hidden ? els.ch03 : els.ch04);
    }
  });
}

if (els.topoCanvas && typeof ResizeObserver !== 'undefined') {
  const topoRo = new ResizeObserver(() => scheduleDrawTopologyWires());
  topoRo.observe(els.topoCanvas);
}
window.addEventListener('resize', scheduleDrawTopologyWires);
if (els.topoScroll) {
  els.topoScroll.addEventListener('scroll', scheduleDrawTopologyWires);
}

els.btnRetarget.addEventListener('click', doProbe);
els.btnToggleIp.addEventListener('click', () => {
  state.ipMasked = !state.ipMasked;
  localStorage.setItem('pl.ipMasked', String(state.ipMasked));
  renderTunnel();
});
els.btnDiagnose.addEventListener('click', doDiagnose);

if (els.btnBenchmark) {
  els.btnBenchmark.addEventListener('click', async () => {
    if (state.benchmarking) return;
    state.benchmarking = true;
    els.btnBenchmark.disabled = true;
    els.btnBenchmark.textContent = t('bench.running');
    try {
      await window.launcher.chainBenchmark();
    } finally {
      state.benchmarking = false;
      els.btnBenchmark.disabled = false;
      els.btnBenchmark.textContent = t('bench.btn');
    }
  });
}

els.btnProxyManual.addEventListener('click', () => {
  els.proxyForm.hidden = !els.proxyForm.hidden;
  if (!els.proxyForm.hidden) els.proxyInput.focus();
});
els.proxyApply.addEventListener('click', async () => {
  const v = els.proxyInput.value.trim();
  if (!v) return;
  await window.launcher.setProxy(v);
  els.proxyForm.hidden = true;
  doProbe();
});
els.proxyClear.addEventListener('click', async () => {
  await window.launcher.setProxy(null);
  els.proxyInput.value = '';
  els.proxyForm.hidden = true;
  doProbe();
});
els.proxyInput.addEventListener('keydown', e => { if (e.key === 'Enter') els.proxyApply.click(); });

document.querySelectorAll('.winctl button').forEach(b =>
  b.addEventListener('click', () => window.launcher.win(b.dataset.act)));

/* --- boot ----------------------------------------------------------------- */

(async function boot() {
  applyTheme(localStorage.getItem(THEME_KEY) || 'auto');
  applyLang(window.I18N.lang);
  const info = await window.launcher.boot();
  state.platform = info.platform || 'win32';
  state.noProxy = info.noProxy || state.noProxy;
  state.templates = info.templates || [];
  state.apps = (info.config && info.config.apps) || [];
  state.activeAppId = (info.config && info.config.activeAppId) || (state.apps[0] && state.apps[0].id) || null;
  state.proxyMode = (info.config && info.config.proxyMode) || 'mihomo';
  if (info.config && info.config.mihomo) {
    state.mihomoConfig = { ...state.mihomoConfig, ...info.config.mihomo };
  }
  if (info.config && info.config.proxybridge) {
    state.pbConfig = { ...state.pbConfig, ...info.config.proxybridge };
  }
  if (info.config && info.config.mobilebridge) {
    state.mbConfig = { ...state.mbConfig, ...info.config.mobilebridge };
  }
  if (info.config && info.config.tailscale) {
    state.tsConfig = { ...state.tsConfig, ...info.config.tailscale };
  }
  if (info.config && info.config.uiPanels) {
    state.uiPanels = { ...state.uiPanels, ...info.config.uiPanels };
  }
  if (info.apps === undefined && info.config && info.config.apps) {
    state.apps = info.config.apps;
  }
  state.routeMetaByAppId = info.routeMetaByAppId || {};
  state.unwrapStatus = info.unwrapStatus || null;
  state.mihomoStatus = info.mihomoStatus || null;
  state.pbStatus = info.proxybridgeStatus || null;
  state.mbStatus = info.mobilebridgeStatus && !info.mobilebridgeStatus.skipped ? info.mobilebridgeStatus : null;
  state.tsStatus = info.tailscaleStatus && !info.tailscaleStatus.skipped ? info.tailscaleStatus : null;
  appName = info.name || appName;

  document.body.className = `platform-${info.platform} lang-${window.I18N.lang}`;
  els.plateCn.textContent = appName.zh;
  document.title = `${appName.en} · ${appName.zh}`;
  applyWinState(info.state || winFlags);
  els.osChip.textContent = OS_LABEL[info.platform] || info.platform.toUpperCase();
  els.revChip.textContent = `REV ${info.appVersion}`;
  if (info.config && info.config.proxyUrl) els.proxyInput.value = info.config.proxyUrl;
  const pfOn = !info.config || info.config.preflight !== false;
  els.preflightToggle.setAttribute('aria-checked', String(pfOn));

  repaint();
  pushLog('sys', 'log.ready');
  pushLog('sys', 'log.viewport', { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, scrollW: document.documentElement.scrollWidth });
  setInterval(() => { if (!paused) refreshStatus(); }, 4000);

  if (state.proxyMode === 'mihomo') {
    if (state.mihomoStatus && state.mihomoStatus.running) {
      pushLog('ok', 'log.mihomoReattached', {
        pid: state.mihomoStatus.pid || '—',
        port: state.mihomoStatus.port || state.mihomoConfig.port,
      });
      doProbe();
    } else {
      state.lockedReason = 'stopped';
      pushLog('sys', 'log.mihomoWaitManual', { port: state.mihomoConfig.port || 7890 });
      await refreshStatus();
      repaint();
    }
  } else {
    doProbe();
  }
})();
