const fs = require('fs');
const path = require('path');

const DEFAULT_MIHOMO_CONFIG = {
  binPath: '',
  sourceType: 'url',
  subscriptionUrl: '',
  localConfigPath: '',
  usSyncTargetPath: '/opt/homebrew/etc/mihomo/config.yaml',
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
};

const DEFAULT_PROXYBRIDGE_CONFIG = {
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
};

const DEFAULT_MOBILEBRIDGE_CONFIG = {
  launchMode: 'serve',
  nodePath: '',
  entryScript: '',
  stateDir: '',
  port: 58470,
  allowSleep: false,
  stopOnQuit: false,
};

const DEFAULT_TAILSCALE_CONFIG = {
  mode: 'gui',
  guiPath: '',
  cliPath: '',
  cliArgs: '',
  autoServe: false,
  servePort: 58470,
  serveHttpsPort: 443,
  testPeer: '',
  stopOnQuit: false,
};

const DEFAULT_UI_PANELS = {
  tunnel: false,
  envmap: false,
  console: true,
  mobilebridge: true,
  tailscale: true,
};

function generateAppId() {
  return `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizePort(val, fallback) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : fallback;
}

function sanitizeAnyPort(val, fallback) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : fallback;
}

function sanitizeOptionalBandwidthMbps(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : null;
}

class Config {
  constructor(dir) {
    this.file = path.join(dir, 'config.json');
    this.migratedToManagedPipeline = false;
    this.data = {
      version: 2,
      proxyMode: 'mihomo',
      proxyUrl: null,
      preflight: true,
      workDir: null,
      activeAppId: null,
      apps: [],
      launchedDesktops: {},
      mihomo: { ...DEFAULT_MIHOMO_CONFIG },
      mihomoRuntime: null,
      proxybridge: { ...DEFAULT_PROXYBRIDGE_CONFIG },
      proxybridgeRuntime: null,
      mobilebridge: { ...DEFAULT_MOBILEBRIDGE_CONFIG },
      mobilebridgeRuntime: null,
      tailscale: { ...DEFAULT_TAILSCALE_CONFIG },
      tailscaleRuntime: null,
      uiPanels: { ...DEFAULT_UI_PANELS },
    };
    this.load();
  }

  sanitizeMobileBridge(raw) {
    const src = isPlainObject(raw) ? raw : {};
    return {
      launchMode: src.launchMode === 'launchagent' ? 'launchagent' : 'serve',
      nodePath: typeof src.nodePath === 'string' ? src.nodePath.trim() : '',
      entryScript: typeof src.entryScript === 'string' ? src.entryScript.trim() : '',
      stateDir: typeof src.stateDir === 'string' ? src.stateDir.trim() : '',
      port: sanitizePort(src.port, DEFAULT_MOBILEBRIDGE_CONFIG.port),
      allowSleep: Boolean(src.allowSleep),
      stopOnQuit: Boolean(src.stopOnQuit),
    };
  }

  sanitizeProxyBridge(raw) {
    const src = isPlainObject(raw) ? raw : {};
    const mode = src.mode === 'gui' ? 'gui' : (src.mode === 'cli' ? 'cli' : DEFAULT_PROXYBRIDGE_CONFIG.mode);
    const guiPath = typeof src.guiPath === 'string' ? src.guiPath.trim() : '';
    const cliPath = typeof src.cliPath === 'string' ? src.cliPath.trim() : '';
    const cliArgs = src.cliArgs === undefined
      ? DEFAULT_PROXYBRIDGE_CONFIG.cliArgs
      : (typeof src.cliArgs === 'string' ? src.cliArgs.trim() : '');
    const rawTestUrl = typeof src.testUrl === 'string' ? src.testUrl.trim() : '';
    const testUrl = /^https?:\/\/.+/i.test(rawTestUrl) ? rawTestUrl : DEFAULT_PROXYBRIDGE_CONFIG.testUrl;
    return {
      mode,
      guiPath,
      cliPath,
      cliArgs,
      stopOnQuit: Boolean(src.stopOnQuit),
      testUrl,
      managedProfile: src.managedProfile !== false,
      fastDnsOff: src.fastDnsOff !== false,
      reclaimSysProxy: src.reclaimSysProxy !== false,
      unwrapPort: sanitizePort(src.unwrapPort, DEFAULT_PROXYBRIDGE_CONFIG.unwrapPort),
    };
  }

  sanitizeTailscale(raw) {
    const src = isPlainObject(raw) ? raw : {};
    return {
      mode: src.mode === 'cli' ? 'cli' : 'gui',
      guiPath: typeof src.guiPath === 'string' ? src.guiPath.trim() : '',
      cliPath: typeof src.cliPath === 'string' ? src.cliPath.trim() : '',
      cliArgs: typeof src.cliArgs === 'string' ? src.cliArgs.trim() : '',
      autoServe: Boolean(src.autoServe),
      servePort: sanitizePort(src.servePort, DEFAULT_TAILSCALE_CONFIG.servePort),
      serveHttpsPort: sanitizeAnyPort(src.serveHttpsPort, DEFAULT_TAILSCALE_CONFIG.serveHttpsPort),
      testPeer: typeof src.testPeer === 'string' ? src.testPeer.trim() : '',
      stopOnQuit: Boolean(src.stopOnQuit),
    };
  }

  sanitizeUiPanels(raw) {
    const src = isPlainObject(raw) ? raw : {};
    return {
      tunnel: typeof src.tunnel === 'boolean' ? src.tunnel : DEFAULT_UI_PANELS.tunnel,
      envmap: typeof src.envmap === 'boolean' ? src.envmap : DEFAULT_UI_PANELS.envmap,
      console: typeof src.console === 'boolean' ? src.console : DEFAULT_UI_PANELS.console,
      mobilebridge: typeof src.mobilebridge === 'boolean' ? src.mobilebridge : DEFAULT_UI_PANELS.mobilebridge,
      tailscale: typeof src.tailscale === 'boolean' ? src.tailscale : DEFAULT_UI_PANELS.tailscale,
    };
  }

  sanitizeMihomo(raw) {
    const src = isPlainObject(raw) ? raw : {};
    const port = sanitizePort(src.port, DEFAULT_MIHOMO_CONFIG.port);
    let ctrlPort = sanitizePort(src.ctrlPort, DEFAULT_MIHOMO_CONFIG.ctrlPort);
    if (ctrlPort === port) {
      ctrlPort = port === 19090 ? 19091 : 19090;
    }
    return {
      binPath: typeof src.binPath === 'string' ? src.binPath.trim() : '',
      sourceType: src.sourceType === 'file' ? 'file' : 'url',
      subscriptionUrl: typeof src.subscriptionUrl === 'string' ? src.subscriptionUrl.trim() : '',
      localConfigPath: typeof src.localConfigPath === 'string' ? src.localConfigPath.trim() : '',
      usSyncTargetPath: typeof src.usSyncTargetPath === 'string' && src.usSyncTargetPath.trim()
        ? src.usSyncTargetPath.trim()
        : DEFAULT_MIHOMO_CONFIG.usSyncTargetPath,
      port,
      ctrlPort,
      secret: typeof src.secret === 'string' ? src.secret.trim() : '',
      stopOnQuit: Boolean(src.stopOnQuit),
      lastSubUpdatedAt: Number.isFinite(Number(src.lastSubUpdatedAt)) && Number(src.lastSubUpdatedAt) > 0
        ? Number(src.lastSubUpdatedAt)
        : null,
      perfOptimize: src.perfOptimize !== false,
      anytlsPool: src.anytlsPool !== false,
      autoFailover: src.autoFailover !== false,
      hy2UpMbps: sanitizeOptionalBandwidthMbps(src.hy2UpMbps),
      hy2DownMbps: sanitizeOptionalBandwidthMbps(src.hy2DownMbps),
    };
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (isPlainObject(raw)) {
        this.data = {
          ...this.data,
          ...raw,
          version: 2,
          proxyMode: raw.proxyMode === 'external' ? 'external' : 'mihomo',
          apps: Array.isArray(raw.apps) ? raw.apps.map(a => this.sanitizeApp(a)).filter(Boolean) : [],
          launchedDesktops: isPlainObject(raw.launchedDesktops) ? raw.launchedDesktops : {},
          mihomo: this.sanitizeMihomo(raw.mihomo),
          mihomoRuntime: isPlainObject(raw.mihomoRuntime) ? raw.mihomoRuntime : null,
          proxybridge: this.sanitizeProxyBridge(raw.proxybridge),
          proxybridgeRuntime: isPlainObject(raw.proxybridgeRuntime) ? raw.proxybridgeRuntime : null,
          mobilebridge: this.sanitizeMobileBridge(raw.mobilebridge),
          mobilebridgeRuntime: isPlainObject(raw.mobilebridgeRuntime) ? raw.mobilebridgeRuntime : null,
          tailscale: this.sanitizeTailscale(raw.tailscale),
          tailscaleRuntime: isPlainObject(raw.tailscaleRuntime) ? raw.tailscaleRuntime : null,
          uiPanels: this.sanitizeUiPanels(raw.uiPanels),
        };

        // One-time upgrade to the v2 managed pipeline. A pre-v2 config has no
        // `managedProfile` key; in GUI mode ProxyBridge loads its own saved rules,
        // so the generated profile and the system-proxy unwrap would never apply.
        const pbRaw = isPlainObject(raw.proxybridge) ? raw.proxybridge : null;
        if (pbRaw && !Object.prototype.hasOwnProperty.call(pbRaw, 'managedProfile')) {
          this.data.proxybridge.mode = 'cli';
          this.migratedToManagedPipeline = pbRaw.mode === 'gui';
        }
      }
    } catch {
      /* first run or unreadable config */
    }
    if (this.data.activeAppId && !this.data.apps.some(a => a.id === this.data.activeAppId)) {
      this.data.activeAppId = this.data.apps[0]?.id || null;
    }
    return this;
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  set(patch) {
    const next = { ...this.data, ...patch };
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'proxyMode')) {
      next.proxyMode = patch.proxyMode === 'external' ? 'external' : 'mihomo';
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'mihomo')) {
      next.mihomo = this.sanitizeMihomo({ ...this.data.mihomo, ...patch.mihomo });
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'proxybridge')) {
      next.proxybridge = this.sanitizeProxyBridge({ ...this.data.proxybridge, ...patch.proxybridge });
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'mobilebridge')) {
      next.mobilebridge = this.sanitizeMobileBridge({ ...this.data.mobilebridge, ...patch.mobilebridge });
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'tailscale')) {
      next.tailscale = this.sanitizeTailscale({ ...this.data.tailscale, ...patch.tailscale });
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'uiPanels')) {
      next.uiPanels = this.sanitizeUiPanels({ ...this.data.uiPanels, ...patch.uiPanels });
    }
    this.data = next;
    this.save();
    return this.data;
  }

  setMihomo(patch) {
    this.data.mihomo = this.sanitizeMihomo({ ...this.data.mihomo, ...(isPlainObject(patch) ? patch : {}) });
    this.save();
    return this.data.mihomo;
  }

  setMihomoRuntime(record) {
    this.data.mihomoRuntime = isPlainObject(record) ? { ...record } : null;
    this.save();
    return this.data.mihomoRuntime;
  }

  setProxyBridge(patch) {
    this.data.proxybridge = this.sanitizeProxyBridge({ ...this.data.proxybridge, ...(isPlainObject(patch) ? patch : {}) });
    this.save();
    return this.data.proxybridge;
  }

  setProxyBridgeRuntime(record) {
    this.data.proxybridgeRuntime = isPlainObject(record) ? { ...record } : null;
    this.save();
    return this.data.proxybridgeRuntime;
  }

  setMobileBridge(patch) {
    this.data.mobilebridge = this.sanitizeMobileBridge({ ...this.data.mobilebridge, ...(isPlainObject(patch) ? patch : {}) });
    this.save();
    return this.data.mobilebridge;
  }

  setMobileBridgeRuntime(record) {
    this.data.mobilebridgeRuntime = isPlainObject(record) ? { ...record } : null;
    this.save();
    return this.data.mobilebridgeRuntime;
  }

  setTailscale(patch) {
    this.data.tailscale = this.sanitizeTailscale({ ...this.data.tailscale, ...(isPlainObject(patch) ? patch : {}) });
    this.save();
    return this.data.tailscale;
  }

  setTailscaleRuntime(record) {
    this.data.tailscaleRuntime = isPlainObject(record) ? { ...record } : null;
    this.save();
    return this.data.tailscaleRuntime;
  }

  setUiPanels(patch) {
    this.data.uiPanels = this.sanitizeUiPanels({ ...this.data.uiPanels, ...(isPlainObject(patch) ? patch : {}) });
    this.save();
    return this.data.uiPanels;
  }

  sanitizeApp(raw) {
    if (!isPlainObject(raw)) return null;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const appPath = typeof raw.path === 'string' ? raw.path.trim() : '';
    if (!name || !appPath) return null;

    const kind = raw.kind === 'cli' ? 'cli' : 'desktop';
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateAppId();
    const bundlePath = typeof raw.bundlePath === 'string' && raw.bundlePath.trim()
      ? raw.bundlePath.trim()
      : null;
    const injectChromiumFlags = kind === 'desktop' ? raw.injectChromiumFlags !== false : false;
    const routeMode = ['auto', 'direct-mihomo', 'proxybridge', 'hybrid'].includes(raw.routeMode)
      ? raw.routeMode
      : 'auto';
    const blockQuic = raw.blockQuic !== false;
    const nodeEnvProxy = raw.nodeEnvProxy !== false;

    const extraArgs = Array.isArray(raw.extraArgs)
      ? raw.extraArgs.map(a => String(a).trim()).filter(Boolean)
      : [];

    const extraEnv = {};
    if (isPlainObject(raw.extraEnv)) {
      for (const [k, v] of Object.entries(raw.extraEnv)) {
        const key = String(k).trim();
        if (key) extraEnv[key] = v === undefined || v === null ? '' : String(v);
      }
    }

    return {
      id,
      name,
      kind,
      path: appPath,
      bundlePath,
      injectChromiumFlags,
      routeMode,
      blockQuic,
      nodeEnvProxy,
      extraArgs,
      extraEnv,
    };
  }

  saveApp(rawApp) {
    const clean = this.sanitizeApp(rawApp);
    if (!clean) throw new Error('Invalid app profile: name and path are required');

    const idx = this.data.apps.findIndex(a => a.id === clean.id);
    if (idx >= 0) {
      this.data.apps[idx] = clean;
    } else {
      this.data.apps.push(clean);
    }
    if (!this.data.activeAppId || !this.data.apps.some(a => a.id === this.data.activeAppId)) {
      this.data.activeAppId = clean.id;
    }
    this.save();
    return clean;
  }

  deleteApp(appId) {
    this.data.apps = this.data.apps.filter(a => a.id !== appId);
    if (this.data.launchedDesktops && this.data.launchedDesktops[appId]) {
      const nextLaunched = { ...this.data.launchedDesktops };
      delete nextLaunched[appId];
      this.data.launchedDesktops = nextLaunched;
    }
    if (this.data.activeAppId === appId) {
      this.data.activeAppId = this.data.apps[0]?.id || null;
    }
    this.save();
    return this.data.apps;
  }

  setLaunched(appId, record) {
    this.data.launchedDesktops = {
      ...this.data.launchedDesktops,
      [appId]: record,
    };
    this.save();
    return this.data.launchedDesktops;
  }

  clearLaunched(appId) {
    if (!this.data.launchedDesktops || !this.data.launchedDesktops[appId]) return this.data.launchedDesktops;
    const next = { ...this.data.launchedDesktops };
    delete next[appId];
    this.data.launchedDesktops = next;
    this.save();
    return this.data.launchedDesktops;
  }

  exportAppsPayload() {
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      apps: this.data.apps.map(a => ({ ...a })),
    };
  }

  importAppsPayload(payload) {
    if (!isPlainObject(payload) || !Array.isArray(payload.apps)) {
      throw new Error('Invalid apps JSON format: missing apps array');
    }

    let imported = 0;
    let updated = 0;
    const nextApps = [...this.data.apps];

    for (const raw of payload.apps) {
      const clean = this.sanitizeApp(raw);
      if (!clean) continue;
      const idx = nextApps.findIndex(a => a.id === clean.id);
      if (idx >= 0) {
        nextApps[idx] = clean;
        updated += 1;
      } else {
        nextApps.push(clean);
        imported += 1;
      }
    }

    this.data.apps = nextApps;
    if (!this.data.activeAppId || !this.data.apps.some(a => a.id === this.data.activeAppId)) {
      this.data.activeAppId = this.data.apps[0]?.id || null;
    }
    this.save();
    return {
      imported,
      updated,
      total: this.data.apps.length,
      apps: this.data.apps,
      activeAppId: this.data.activeAppId,
    };
  }
}

module.exports = Config;
module.exports.generateAppId = generateAppId;
module.exports.DEFAULT_PROXYBRIDGE_CONFIG = DEFAULT_PROXYBRIDGE_CONFIG;
module.exports.DEFAULT_MOBILEBRIDGE_CONFIG = DEFAULT_MOBILEBRIDGE_CONFIG;
module.exports.DEFAULT_TAILSCALE_CONFIG = DEFAULT_TAILSCALE_CONFIG;
module.exports.DEFAULT_UI_PANELS = DEFAULT_UI_PANELS;
