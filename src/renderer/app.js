const $ = id => document.getElementById(id);
const t = (k, p) => window.I18N.t(k, p);
const tunnel = document.querySelector('.tunnel');

const els = {
  root: document.documentElement,
  chassis: $('chassis'),
  osChip: $('osChip'), revChip: $('revChip'), langSeg: $('langSeg'), themeSeg: $('themeSeg'),
  modulesWrap: $('modulesWrap'), btnModulesMenu: $('btnModulesMenu'),
  modCountBadge: $('modCountBadge'), modPopCount: $('modPopCount'), modulesPopover: $('modulesPopover'),
  panelTunnel: $('panelTunnel'), panelEnvmap: $('panelEnvmap'), panelConsole: $('panelConsole'),
  nodeLocal: $('nodeLocal'), nodeProxy: $('nodeProxy'),
  localIpReadout: $('localIpReadout'),
  proxyReadout: $('proxyReadout'), proxyKindReadout: $('proxyKindReadout'),
  laneGoogle: $('laneGoogle'), laneGithub: $('laneGithub'), laneCloudflare: $('laneCloudflare'), laneOpenai: $('laneOpenai'),
  rttGoogle: $('rttGoogle'), rttGithub: $('rttGithub'), rttCloudflare: $('rttCloudflare'), rttOpenai: $('rttOpenai'),
  btnToggleIp: $('btnToggleIp'), btnDiagnose: $('btnDiagnose'),
  proxyModeSeg: $('proxyModeSeg'),
  ch01: $('ch01'), ch01Value: $('ch01Value'), ch01Meta: $('ch01Meta'),
  mihomoRow: $('mihomoRow'), extProxyRow: $('extProxyRow'),
  mihomoStatusVal: $('mihomoStatusVal'), mihomoLockBadge: $('mihomoLockBadge'),
  btnMihomoToggle: $('btnMihomoToggle'), btnMihomoRestart: $('btnMihomoRestart'),
  btnMihomoWebUI: $('btnMihomoWebUI'), btnMihomoUpdateSub: $('btnMihomoUpdateSub'),
  btnMihomoConfig: $('btnMihomoConfig'),
  mihomoMetaBin: $('mihomoMetaBin'), mihomoMetaSource: $('mihomoMetaSource'), mihomoMetaStrict: $('mihomoMetaStrict'),
  ch02: $('ch02'), pbStatusVal: $('pbStatusVal'), pbModeBadge: $('pbModeBadge'), pbSourceBadge: $('pbSourceBadge'),
  btnPbToggle: $('btnPbToggle'), btnPbTest: $('btnPbTest'), btnPbOpenUi: $('btnPbOpenUi'), btnPbConfig: $('btnPbConfig'),
  pbMetaVer: $('pbMetaVer'), pbMetaExt: $('pbMetaExt'), pbMetaCfg: $('pbMetaCfg'), pbMetaTest: $('pbMetaTest'),
  btnRetarget: $('btnRetarget'), btnProxyManual: $('btnProxyManual'), preflightToggle: $('preflightToggle'),
  proxyForm: $('proxyForm'), proxyInput: $('proxyInput'), proxyApply: $('proxyApply'), proxyClear: $('proxyClear'),
  deckGrid: $('deckGrid'), btnAddApp: $('btnAddApp'), btnImportApps: $('btnImportApps'), btnExportApps: $('btnExportApps'),
  copyBar: $('copyBar'), envTitleCn: $('envTitleCn'), envGrid: $('envGrid'), argsPreview: $('argsPreview'),
  consoleBody: $('consoleBody'), plateCn: $('plateCn'), btnMax: $('btnMax'), btnFull: $('btnFull'),

  appModal: $('appModal'), modalTitle: $('modalTitle'), templateBar: $('templateBar'),
  templateHint: $('templateHint'), fName: $('fName'), fKindSeg: $('fKindSeg'),
  fPath: $('fPath'), btnPickPath: $('btnPickPath'), fBundleHint: $('fBundleHint'),
  fChromiumRow: $('fChromiumRow'), fChromium: $('fChromium'),
  fArgs: $('fArgs'), fEnv: $('fEnv'), modalErr: $('modalErr'),
  btnModalClose: $('btnModalClose'), btnModalDelete: $('btnModalDelete'),
  btnModalCancel: $('btnModalCancel'), btnModalSave: $('btnModalSave'),

  mihomoModal: $('mihomoModal'), btnMihomoModalClose: $('btnMihomoModalClose'),
  mBinPath: $('mBinPath'), btnPickMihomoBin: $('btnPickMihomoBin'), mBinHint: $('mBinHint'),
  mSourceSeg: $('mSourceSeg'), mUrlGroup: $('mUrlGroup'), mFileGroup: $('mFileGroup'),
  mSubUrl: $('mSubUrl'), mLocalYaml: $('mLocalYaml'), btnPickMihomoYaml: $('btnPickMihomoYaml'),
  mPort: $('mPort'), mCtrlPort: $('mCtrlPort'), mSecret: $('mSecret'),
  mOverridePreview: $('mOverridePreview'), mStopOnQuit: $('mStopOnQuit'),
  mModalErr: $('mModalErr'), btnMihomoModalCancel: $('btnMihomoModalCancel'), btnMihomoModalSave: $('btnMihomoModalSave'),

  pbModal: $('proxybridgeModal'), btnPbModalClose: $('btnPbModalClose'),
  pbModeSeg: $('pbModeSeg'), pbGuiPath: $('pbGuiPath'), btnPickPbGui: $('btnPickPbGui'), pbGuiHint: $('pbGuiHint'),
  pbCliPath: $('pbCliPath'), btnPickPbCli: $('btnPickPbCli'), pbCliHint: $('pbCliHint'),
  pbCliArgsBox: $('pbCliArgsBox'), pbCliArgs: $('pbCliArgs'), pbTestUrl: $('pbTestUrl'), pbStopOnQuit: $('pbStopOnQuit'),
  pbModalErr: $('pbModalErr'), btnPbModalCancel: $('btnPbModalCancel'), btnPbModalSave: $('btnPbModalSave'),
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
    port: 7890,
    ctrlPort: 19090,
    secret: '',
    stopOnQuit: false,
    lastSubUpdatedAt: null,
  },
  mihomoStatus: null,
  mihomoBusy: null, // 'starting' | 'stopping' | 'restarting' | 'updating' | null
  pbConfig: {
    mode: 'gui',
    guiPath: '',
    cliPath: '',
    cliArgs: '--profile Default',
    stopOnQuit: false,
    testUrl: 'https://www.google.com/generate_204',
  },
  pbStatus: null,
  pbBusy: null, // 'starting' | 'stopping' | 'testing' | null
  pbLastTest: '—',
  pbLastTestOk: null,
  uiPanels: { tunnel: false, envmap: false, console: true },
  lockedReason: 'stopped', // 'stopped' | 'unreachable' | null
  best: null,
  noProxy: 'localhost,127.0.0.1,::1',
  templates: [],
  apps: [],
  activeAppId: null,
  statusByAppId: {},
  cardStateByAppId: {},
  ownCliByAppId: {},
  ipInfo: { direct: null, proxy: null },
  pings: [],
  diagnosing: false,
  ipMasked: localStorage.getItem('pl.ipMasked') !== 'false',
  probing: false,
  logs: [],
  modal: { open: false, editId: null, kind: 'desktop', bundlePath: null, templateId: null },
  mihomoModal: { open: false, sourceType: 'url' },
  pbModal: { open: false, mode: 'gui' },
};

let statusBusy = false;
const OS_LABEL = { win32: 'WINDOWS', darwin: 'MACOS', linux: 'LINUX' };
const url = ep => ep && `${ep.scheme}://${ep.host}:${ep.port}`;
const activeApp = () => state.apps.find(a => a.id === state.activeAppId) || state.apps[0] || null;
const appStatus = id => state.statusByAppId[id] || { exists: true, running: [], launchedPid: null, sessions: [] };
const cardState = id => state.cardStateByAppId[id] || { busy: null, stage: '', error: '' };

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
  if (res && res.proxybridgeStatus) {
    state.pbStatus = res.proxybridgeStatus;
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
    renderDeck();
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
  els.btnMihomoUpdateSub.disabled = busy === 'updating' || busy === 'starting' || busy === 'restarting' || (mc.sourceType === 'file') || !mc.subscriptionUrl;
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
  const { tunnel: showTunnel, envmap: showEnv, console: showCon } = state.uiPanels || {};
  if (els.panelTunnel) els.panelTunnel.hidden = !showTunnel;
  if (els.panelEnvmap) els.panelEnvmap.hidden = !showEnv;
  if (els.panelConsole) els.panelConsole.hidden = !showCon;
  if (els.chassis) els.chassis.dataset.hasConsole = String(Boolean(showCon));

  const count = [showTunnel, showEnv, showCon].filter(Boolean).length;
  if (els.modCountBadge) els.modCountBadge.textContent = `${count}/3`;
  if (els.modPopCount) els.modPopCount.textContent = `${count} / 3`;

  if (els.modulesPopover) {
    els.modulesPopover.querySelectorAll('input[data-panel]').forEach(inp => {
      inp.checked = Boolean(state.uiPanels[inp.dataset.panel]);
    });
    const isCompact = !showTunnel && !showEnv && Boolean(showCon);
    const isFull = Boolean(showTunnel) && Boolean(showEnv) && Boolean(showCon);
    const isMinimal = !showTunnel && !showEnv && !showCon;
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
    ? `Cfg: CLI (${pc.cliArgs || '--profile Default'})`
    : `Cfg: GUI (${ps.guiBundlePath || ps.guiPath || pc.guiPath || 'auto'})`;
  if (ps.configMismatch) {
    cfgSummary += t('pb.cfgMismatch');
    els.pbMetaCfg.className = 'warn';
  } else {
    els.pbMetaCfg.className = '';
  }
  els.pbMetaCfg.textContent = cfgSummary;
  els.pbMetaTest.textContent = `Test: ${state.pbLastTest || '—'}`;
}

function renderTunnel() {
  const b = state.best;
  const isMihomo = state.proxyMode === 'mihomo';
  const mPort = (state.mihomoStatus && state.mihomoStatus.port) || (state.mihomoConfig && state.mihomoConfig.port) || 7890;
  const mRunning = Boolean(state.mihomoStatus && state.mihomoStatus.running);

  tunnel.classList.toggle('scanning', state.probing || state.diagnosing || state.mihomoBusy === 'starting' || state.mihomoBusy === 'restarting');
  tunnel.classList.toggle('live', Boolean(b) && !state.probing);
  setState(els.nodeLocal, state.probing ? 'scan' : 'live');

  if (els.btnToggleIp) {
    els.btnToggleIp.innerHTML = state.ipMasked ? EYE_ICONS.hide : EYE_ICONS.show;
    els.btnToggleIp.classList.toggle('on', !state.ipMasked);
  }

  if (state.ipInfo && state.ipInfo.direct) {
    const d = state.ipInfo.direct;
    const ipStr = state.ipMasked ? maskIp(d.ip) : d.ip;
    els.localIpReadout.textContent = `${ipStr} · ${d.city || d.country || ''}`;
  } else {
    els.localIpReadout.textContent = '127.0.0.1';
  }

  if (!b) {
    if (isMihomo) {
      const broken = mRunning && !state.probing && state.lockedReason === 'unreachable';
      setState(els.nodeProxy, (state.probing || state.mihomoBusy === 'starting') ? 'scan' : (broken ? 'dead' : 'idle'));
      els.proxyReadout.textContent = `:${mPort}`;
      els.proxyKindReadout.textContent = (state.probing || state.mihomoBusy === 'starting')
        ? t('node.proxyIdle')
        : (broken ? t('mihomo.nodeBlocked') : t('mihomo.nodeWaiting'));
    } else {
      setState(els.nodeProxy, state.probing ? 'scan' : 'dead');
      els.proxyKindReadout.textContent = state.probing ? t('node.proxyIdle') : '—';
      if (!state.probing) els.proxyReadout.textContent = ':—';
    }
    setState(els.laneGoogle, 'idle');
    setState(els.laneGithub, 'idle');
    setState(els.laneCloudflare, 'idle');
    setState(els.laneOpenai, 'idle');
    if (els.rttGoogle) els.rttGoogle.textContent = '—';
    if (els.rttGithub) els.rttGithub.textContent = '—';
    if (els.rttCloudflare) els.rttCloudflare.textContent = '—';
    if (els.rttOpenai) els.rttOpenai.textContent = '—';
    return;
  }

  setState(els.nodeProxy, 'live');
  els.proxyReadout.textContent = `:${b.port}`;

  if (state.ipInfo && state.ipInfo.proxy) {
    const p = state.ipInfo.proxy;
    const ipStr = state.ipMasked ? maskIp(p.ip) : p.ip;
    els.proxyKindReadout.textContent = `${b.kind.toUpperCase()} · ${ipStr} (${p.country || ''})`;
  } else {
    els.proxyKindReadout.textContent = b.kind.toUpperCase();
  }

  setState(els.laneGoogle, 'open');
  setState(els.laneGithub, 'open');
  setState(els.laneCloudflare, 'open');
  setState(els.laneOpenai, b.secondaryOk ? 'open' : 'blocked');

  if (state.pings && state.pings.length) {
    const byId = Object.fromEntries(state.pings.map(x => [x.id, x]));
    if (byId.google && els.rttGoogle) els.rttGoogle.textContent = byId.google.ok ? `${byId.google.rtt}ms` : 'FAIL';
    if (byId.github && els.rttGithub) els.rttGithub.textContent = byId.github.ok ? `${byId.github.rtt}ms` : 'FAIL';
    if (byId.cloudflare && els.rttCloudflare) els.rttCloudflare.textContent = byId.cloudflare.ok ? `${byId.cloudflare.rtt}ms` : 'FAIL';
    if (byId.openai && els.rttOpenai) {
      els.rttOpenai.textContent = byId.openai.ok ? `${byId.openai.rtt}ms` : 'FAIL';
      setState(els.laneOpenai, byId.openai.ok ? 'open' : 'blocked');
    }
  }
}

function buildAppTags(app) {
  const tags = [];
  if (app.kind === 'cli') {
    tags.push({ text: t('card.tagTerminal'), cls: '' });
  } else if (app.injectChromiumFlags) {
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

function renderDeck() {
  els.deckGrid.replaceChildren();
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
    els.deckGrid.appendChild(empty);
    return;
  }

  for (const app of state.apps) {
    const st = appStatus(app.id);
    const cs = cardState(app.id);
    const isSelected = Boolean(selected && selected.id === app.id);
    const isCli = app.kind === 'cli';
    const running = st.running || [];
    const sessions = st.sessions || [];
    const isLaunchedDesktop = !isCli && st.launchedPid && running.some(r => r.pid === st.launchedPid);
    const isStale = !isCli && !isLaunchedDesktop && running.length > 0;
    const isMissing = st.exists === false;

    const card = document.createElement('article');
    card.className = 'app-card glass' + (isSelected ? ' selected' : '');
    card.addEventListener('pointermove', trackSpotlight);
    card.addEventListener('click', () => selectApp(app.id));

    // Header row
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

    const badge = document.createElement('span');
    badge.className = 'card-badge';
    badge.textContent = isCli ? 'CLI' : 'APP';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-copy card-edit';
    editBtn.textContent = t('app.edit');
    editBtn.addEventListener('click', e => {
      e.stopPropagation();
      openAppModal(app);
    });

    head.append(lamp, nameEl, badge, editBtn);

    // Path line
    const pathEl = document.createElement('div');
    pathEl.className = 'card-path mono';
    pathEl.title = app.path;
    pathEl.textContent = app.path;

    // Tags row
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

    // Actions row
    const actionsEl = document.createElement('div');
    actionsEl.className = 'card-actions';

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
      fixBtn.addEventListener('click', e => {
        e.stopPropagation();
        openAppModal(app);
      });
      actionsEl.appendChild(fixBtn);
    } else if (isLaunchedDesktop) {
      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'card-btn running';
      focusBtn.textContent = t('card.focusRunning', { pid: st.launchedPid });
      focusBtn.addEventListener('click', e => {
        e.stopPropagation();
        selectApp(app.id);
        focusApp(app);
      });

      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'card-btn stop';
      stopBtn.textContent = t('card.stop');
      stopBtn.addEventListener('click', e => {
        e.stopPropagation();
        selectApp(app.id);
        stopApp(app, running.map(r => r.pid));
      });
      actionsEl.append(focusBtn, stopBtn);
    } else if (isStale) {
      const killBtn = document.createElement('button');
      killBtn.type = 'button';
      killBtn.className = 'card-btn stale-kill';
      killBtn.textContent = t('card.killStale');
      killBtn.addEventListener('click', e => {
        e.stopPropagation();
        selectApp(app.id);
        stopApp(app, running.map(r => r.pid));
      });

      const restartBtn = document.createElement('button');
      restartBtn.type = 'button';
      restartBtn.className = 'card-btn stale-restart';
      restartBtn.disabled = !state.best || state.probing;
      restartBtn.textContent = t('card.killAndRestart');
      restartBtn.addEventListener('click', e => {
        e.stopPropagation();
        selectApp(app.id);
        restartStaleApp(app, running.map(r => r.pid));
      });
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
      launchBtn.addEventListener('click', e => {
        e.stopPropagation();
        selectApp(app.id);
        launchApp(app);
      });
      actionsEl.appendChild(launchBtn);
    }

    card.append(head, pathEl, tagsEl, statusEl, actionsEl);
    els.deckGrid.appendChild(card);
  }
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
  if (app && app.kind === 'desktop' && app.injectChromiumFlags && b) {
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
  state.activeAppId = res.app ? res.app.id : res.activeAppId;
  if (res.app) delete state.cardStateByAppId[res.app.id];
  await window.launcher.selectApp({ appId: state.activeAppId });
  applyStatus(res.status, false);
  closeAppModal();
  repaint();
});

els.btnModalDelete.addEventListener('click', async () => {
  if (!state.modal.editId) return;
  const res = await window.launcher.deleteApp({ appId: state.modal.editId });
  if (res && res.ok) {
    delete state.cardStateByAppId[state.modal.editId];
    delete state.ownCliByAppId[state.modal.editId];
    state.apps = res.apps || [];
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
  els.mPort.value = mc.port || 7890;
  els.mCtrlPort.value = mc.ctrlPort || 19090;
  els.mSecret.value = mc.secret || '';
  els.mStopOnQuit.checked = Boolean(mc.stopOnQuit);
  updateOverridePreview();

  els.mihomoModal.hidden = false;
  els.mSubUrl.focus();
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
    port,
    ctrlPort,
    secret: els.mSecret.value.trim(),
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
  const res = await window.launcher.setUiPanels(nextPanels);
  state.uiPanels = (res && res.uiPanels) || nextPanels;
  renderUiPanels();
  if (!wasTunnel && state.uiPanels.tunnel && (state.best || state.proxyMode === 'external')) {
    doDiagnose();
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
    if (p === 'compact') updateUiPanels({ tunnel: false, envmap: false, console: true });
    else if (p === 'full') updateUiPanels({ tunnel: true, envmap: true, console: true });
    else updateUiPanels({ tunnel: false, envmap: false, console: false });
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
  state.pbModal.open = true;
  if (els.pbModalErr) {
    els.pbModalErr.hidden = true;
    els.pbModalErr.textContent = '';
  }
  syncPbModalMode(pc.mode || 'gui');
  els.pbGuiPath.value = pc.guiPath || '';
  els.pbCliPath.value = pc.cliPath || '';
  els.pbCliArgs.value = pc.cliArgs !== undefined ? pc.cliArgs : '--profile Default';
  els.pbTestUrl.value = pc.testUrl || 'https://www.google.com/generate_204';
  els.pbStopOnQuit.checked = Boolean(pc.stopOnQuit);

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
    closePbModal();
    renderProxyBridge();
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
    if (res && res.ok) state.pbLastTestOk = null;
  } finally {
    state.pbBusy = null;
    renderProxyBridge();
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
if (els.btnPbTest) els.btnPbTest.addEventListener('click', handlePbTest);
if (els.btnPbOpenUi) els.btnPbOpenUi.addEventListener('click', handlePbOpenUi);
if (els.btnPbConfig) els.btnPbConfig.addEventListener('click', openPbModal);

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
    if (state.mihomoModal.open) closeMihomoModal();
    if (state.pbModal.open) closePbModal();
  }
});

els.btnRetarget.addEventListener('click', doProbe);
els.btnToggleIp.addEventListener('click', () => {
  state.ipMasked = !state.ipMasked;
  localStorage.setItem('pl.ipMasked', String(state.ipMasked));
  renderTunnel();
});
els.btnDiagnose.addEventListener('click', doDiagnose);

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
  if (info.config && info.config.uiPanels) {
    state.uiPanels = { ...state.uiPanels, ...info.config.uiPanels };
  }
  state.mihomoStatus = info.mihomoStatus || null;
  state.pbStatus = info.proxybridgeStatus || null;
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
