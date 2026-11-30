const fs = require('fs');
const path = require('path');

const DEFAULT_MIHOMO_CONFIG = {
  binPath: '',
  sourceType: 'url',
  subscriptionUrl: '',
  localConfigPath: '',
  port: 7890,
  ctrlPort: 19090,
  secret: '',
  stopOnQuit: false,
  lastSubUpdatedAt: null,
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

class Config {
  constructor(dir) {
    this.file = path.join(dir, 'config.json');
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
    };
    this.load();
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
      port,
      ctrlPort,
      secret: typeof src.secret === 'string' ? src.secret.trim() : '',
      stopOnQuit: Boolean(src.stopOnQuit),
      lastSubUpdatedAt: Number.isFinite(Number(src.lastSubUpdatedAt)) && Number(src.lastSubUpdatedAt) > 0
        ? Number(src.lastSubUpdatedAt)
        : null,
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
        };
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
