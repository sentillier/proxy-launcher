const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const WRAPPER_NAME = /launcher|proxy/i;

function existsFile(p) {
  try {
    return Boolean(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function existsDir(p) {
  try {
    return Boolean(p) && fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readMacInfoPlist(appDir) {
  const plistPath = path.join(appDir, 'Contents', 'Info.plist');
  if (!existsFile(plistPath)) return null;

  if (process.platform === 'darwin') {
    const res = spawnSync('plutil', ['-convert', 'json', '-o', '-', plistPath], {
      encoding: 'utf8',
      timeout: 3000,
    });
    if (res.status === 0 && res.stdout) {
      try {
        return JSON.parse(res.stdout);
      } catch {
        /* fallback to XML parse below */
      }
    }
  }

  try {
    const xml = fs.readFileSync(plistPath, 'utf8');
    const pick = key => {
      const m = xml.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`));
      return m ? m[1].trim() : undefined;
    };
    const out = {};
    for (const k of ['CFBundleExecutable', 'CFBundleDisplayName', 'CFBundleName', 'CFBundleIdentifier']) {
      const val = pick(k);
      if (val) out[k] = val;
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

function isChromiumMacBundle(bundlePath) {
  if (!bundlePath) return false;
  const fw = path.join(bundlePath, 'Contents', 'Frameworks');
  return existsDir(path.join(fw, 'Electron Framework.framework'))
    || existsDir(path.join(fw, 'Chromium Embedded Framework.framework'))
    || existsDir(path.join(fw, 'Google Chrome Framework.framework'));
}

function resolveSelectedPath(inputPath, platform = process.platform) {
  if (!inputPath || typeof inputPath !== 'string') {
    return { ok: false, path: '', bundlePath: null, suggestedName: '', isChromium: null };
  }
  const trimmed = inputPath.trim();

  if (platform === 'darwin') {
    const isBundleDir = existsDir(trimmed) && (
      trimmed.toLowerCase().endsWith('.app')
      || existsFile(path.join(trimmed, 'Contents', 'Info.plist'))
    );

    if (isBundleDir) {
      const plist = readMacInfoPlist(trimmed) || {};
      const baseAppName = path.basename(trimmed, '.app');
      const execName = plist.CFBundleExecutable || baseAppName;
      const execPath = path.join(trimmed, 'Contents', 'MacOS', execName);
      const suggestedName = plist.CFBundleDisplayName || plist.CFBundleName || baseAppName;
      return {
        ok: existsFile(execPath),
        path: execPath,
        bundlePath: trimmed,
        suggestedName,
        isChromium: isChromiumMacBundle(trimmed),
      };
    }

    const innerMatch = trimmed.match(/^(.+\.app)\/Contents\/MacOS\/.+$/i);
    if (innerMatch) {
      const bundlePath = innerMatch[1];
      const plist = readMacInfoPlist(bundlePath) || {};
      const suggestedName = plist.CFBundleDisplayName || plist.CFBundleName || path.basename(bundlePath, '.app');
      return {
        ok: existsFile(trimmed),
        path: trimmed,
        bundlePath,
        suggestedName,
        isChromium: isChromiumMacBundle(bundlePath),
      };
    }
  }

  const ext = path.extname(trimmed);
  return {
    ok: existsFile(trimmed),
    path: trimmed,
    bundlePath: null,
    suggestedName: path.basename(trimmed, ext),
    isChromium: null,
  };
}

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
  return args.map(arg => {
    const s = String(arg);
    if (/\s|"/.test(s)) return `"${s.replace(/"/g, '\\"')}"`;
    return s;
  }).join(' ');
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

function findOnPath(exeName, platform = process.platform) {
  const res = platform === 'win32'
    ? spawnSync('where', [exeName], { encoding: 'utf8', timeout: 3000 })
    : spawnSync('sh', ['-c', `command -v ${exeName}`], { encoding: 'utf8', timeout: 3000 });
  const hit = (res.stdout || '').split(/\r?\n/).map(s => s.trim()).find(Boolean);
  return hit && existsFile(hit) ? hit : null;
}

function scanAppDirsByPattern(dirs, pattern) {
  const hits = [];
  for (const d of dirs) {
    if (!existsDir(d)) continue;
    let names;
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const name of names) {
      if (!name.endsWith('.app')) continue;
      if (WRAPPER_NAME.test(name)) continue;
      if (!pattern.test(name)) continue;
      hits.push(path.join(d, name));
    }
  }
  return hits;
}

const TEMPLATES = {
  antigravity: {
    id: 'antigravity',
    labelKey: 'tpl.antigravity',
    defaults: {
      name: 'Antigravity',
      kind: 'desktop',
      routeMode: 'direct-mihomo',
      blockQuic: true,
      injectChromiumFlags: true,
      extraArgs: ['--remote-debugging-port=0'],
      extraEnv: {},
    },
    probe(platform = process.platform) {
      const home = process.env.HOME || process.env.USERPROFILE || '';
      const la = process.env.LOCALAPPDATA || '';
      const pf = process.env.ProgramFiles || 'C:\\Program Files';
      if (platform === 'darwin') {
        const candidates = [
          '/Applications/Antigravity.app',
          path.join(home, 'Applications', 'Antigravity.app'),
          ...scanAppDirsByPattern(['/Applications', path.join(home, 'Applications')], /antigrav/i),
        ];
        for (const c of candidates) {
          const r = resolveSelectedPath(c, platform);
          if (r.ok && !WRAPPER_NAME.test(path.basename(c))) return r;
        }
      } else if (platform === 'win32') {
        for (const c of [
          path.join(la, 'Programs', 'Antigravity', 'Antigravity.exe'),
          path.join(la, 'Programs', 'antigravity', 'Antigravity.exe'),
          path.join(pf, 'Antigravity', 'Antigravity.exe'),
        ]) {
          if (existsFile(c)) return resolveSelectedPath(c, platform);
        }
      } else {
        for (const c of ['/opt/Antigravity/antigravity', '/usr/local/bin/antigravity', '/usr/bin/antigravity']) {
          if (existsFile(c)) return resolveSelectedPath(c, platform);
        }
      }
      return null;
    },
  },
  't3-code': {
    id: 't3-code',
    labelKey: 'tpl.t3code',
    defaults: {
      name: 'T3 Code',
      kind: 'desktop',
      routeMode: 'direct-mihomo',
      blockQuic: true,
      injectChromiumFlags: true,
      extraArgs: [],
      extraEnv: {},
    },
    probe(platform = process.platform) {
      const home = process.env.HOME || process.env.USERPROFILE || '';
      const la = process.env.LOCALAPPDATA || '';
      if (platform === 'darwin') {
        const candidates = [
          '/Applications/T3 Code (Beta).app',
          '/Applications/T3 Code.app',
          path.join(home, 'Applications', 'T3 Code (Beta).app'),
          path.join(home, 'Applications', 'T3 Code.app'),
          ...scanAppDirsByPattern(['/Applications', path.join(home, 'Applications')], /t3[\s-]*code/i),
        ];
        for (const c of candidates) {
          const r = resolveSelectedPath(c, platform);
          if (r.ok) return r;
        }
      } else if (platform === 'win32') {
        for (const c of [
          path.join(la, 'Programs', 'T3 Code', 'T3 Code.exe'),
          path.join(la, 'Programs', 't3-code', 'T3 Code.exe'),
        ]) {
          if (existsFile(c)) return resolveSelectedPath(c, platform);
        }
      } else {
        for (const c of ['/opt/T3 Code/t3-code', '/usr/local/bin/t3-code', '/usr/bin/t3-code']) {
          if (existsFile(c)) return resolveSelectedPath(c, platform);
        }
      }
      return null;
    },
  },
  gemini: {
    id: 'gemini',
    labelKey: 'tpl.gemini',
    defaults: {
      name: 'Gemini',
      kind: 'desktop',
      routeMode: 'proxybridge',
      blockQuic: true,
      injectChromiumFlags: false,
      extraArgs: [],
      extraEnv: {},
    },
    probe(platform = process.platform) {
      const home = process.env.HOME || process.env.USERPROFILE || '';
      const la = process.env.LOCALAPPDATA || '';
      const pf = process.env.ProgramFiles || 'C:\\Program Files';
      if (platform === 'darwin') {
        const candidates = [
          '/Applications/Gemini.app',
          path.join(home, 'Applications', 'Gemini.app'),
          ...scanAppDirsByPattern(['/Applications', path.join(home, 'Applications')], /^gemini(\s|\.)/i),
        ];
        for (const c of candidates) {
          const r = resolveSelectedPath(c, platform);
          if (r.ok && !WRAPPER_NAME.test(path.basename(c))) return r;
        }
      } else if (platform === 'win32') {
        for (const c of [
          path.join(la, 'Programs', 'Gemini', 'Gemini.exe'),
          path.join(pf, 'Gemini', 'Gemini.exe'),
        ]) {
          if (existsFile(c)) return resolveSelectedPath(c, platform);
        }
      } else {
        for (const c of ['/opt/Gemini/gemini', '/usr/local/bin/gemini']) {
          if (existsFile(c)) return resolveSelectedPath(c, platform);
        }
      }
      return null;
    },
  },
  'codex-cli': {
    id: 'codex-cli',
    labelKey: 'tpl.codexCli',
    defaults: {
      name: 'Codex CLI',
      kind: 'cli',
      routeMode: 'direct-mihomo',
      blockQuic: true,
      injectChromiumFlags: false,
      extraArgs: [],
      extraEnv: {},
    },
    probe(platform = process.platform) {
      const home = process.env.HOME || process.env.USERPROFILE || '';
      const exe = platform === 'win32' ? 'codex.exe' : 'codex';
      const candidates = platform === 'win32'
        ? [path.join(home, '.local', 'bin', exe), path.join(process.env.APPDATA || '', 'npm', 'codex.cmd')]
        : ['/opt/homebrew/bin/codex', '/usr/local/bin/codex', path.join(home, '.local', 'bin', 'codex')];
      for (const c of candidates) {
        if (existsFile(c)) return resolveSelectedPath(c, platform);
      }
      const onPath = findOnPath(exe, platform);
      return onPath ? resolveSelectedPath(onPath, platform) : null;
    },
  },
  'agy-cli': {
    id: 'agy-cli',
    labelKey: 'tpl.agyCli',
    defaults: {
      name: 'agy CLI',
      kind: 'cli',
      routeMode: 'direct-mihomo',
      blockQuic: true,
      injectChromiumFlags: false,
      extraArgs: [],
      extraEnv: {},
    },
    probe(platform = process.platform) {
      const home = process.env.HOME || process.env.USERPROFILE || '';
      const la = process.env.LOCALAPPDATA || '';
      const exe = platform === 'win32' ? 'agy.exe' : 'agy';
      const candidates = [
        path.join(la, 'agy', 'bin', exe),
        path.join(home, '.agy', 'bin', exe),
        path.join(home, '.local', 'bin', exe),
        ...(platform === 'win32' ? [] : ['/opt/homebrew/bin/agy', '/usr/local/bin/agy']),
      ];
      for (const c of candidates) {
        if (existsFile(c)) return resolveSelectedPath(c, platform);
      }
      const onPath = findOnPath(exe, platform);
      return onPath ? resolveSelectedPath(onPath, platform) : null;
    },
  },
  custom: {
    id: 'custom',
    labelKey: 'tpl.custom',
    defaults: {
      name: '',
      kind: 'desktop',
      routeMode: 'auto',
      blockQuic: true,
      injectChromiumFlags: true,
      extraArgs: [],
      extraEnv: {},
    },
    probe() {
      return null;
    },
  },
};

const TEMPLATE_META = Object.values(TEMPLATES).map(({ id, labelKey }) => ({ id, labelKey }));

function inferBundlePath(appProfile, platform = process.platform) {
  if (!appProfile) return null;
  if (appProfile.bundlePath && existsDir(appProfile.bundlePath)) return appProfile.bundlePath;
  if (platform === 'darwin' && typeof appProfile.path === 'string') {
    const m = appProfile.path.match(/^(.+\.app)\/Contents\/MacOS\/.+$/i);
    if (m && existsDir(m[1])) return m[1];
  }
  return null;
}

function extractAppProcessNames(appProfile, platform = process.platform) {
  if (!appProfile) return [];
  const names = new Set();
  const add = val => {
    const s = typeof val === 'string' ? val.trim() : '';
    if (s) names.add(s);
  };

  if (appProfile.path) {
    add(path.basename(appProfile.path));
  }

  if (platform === 'darwin') {
    const bundlePath = inferBundlePath(appProfile, platform);
    if (bundlePath) {
      const mainPlist = readMacInfoPlist(bundlePath);
      if (mainPlist) {
        add(mainPlist.CFBundleIdentifier);
        add(mainPlist.CFBundleExecutable);
      }
      const subDirs = [
        path.join(bundlePath, 'Contents', 'Helpers'),
        path.join(bundlePath, 'Contents', 'Frameworks'),
      ];
      for (const dir of subDirs) {
        if (!existsDir(dir)) continue;
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory() && ent.name.endsWith('.app')) {
            if (dir.endsWith('Frameworks') && !/helper/i.test(ent.name)) continue;
            const subPlist = readMacInfoPlist(full);
            if (subPlist) {
              add(subPlist.CFBundleIdentifier);
              add(subPlist.CFBundleExecutable);
            } else {
              add(path.basename(ent.name, '.app'));
            }
          } else if (ent.isFile() && dir.endsWith('Helpers') && !/crashpad/i.test(ent.name)) {
            // Standalone binaries under Contents/Helpers are auxiliary tools (MCP
            // servers, bundled CLIs). They are NOT the app's network stack, and a
            // name like `agy` would hijack a process the user routed direct-mihomo.
            continue;
          }
        }
      }
    }
  }

  return Array.from(names);
}

function resolveEffectiveRouteMode(appProfile, platform = process.platform) {
  if (!appProfile) return 'proxybridge';
  if (appProfile.routeMode === 'direct-mihomo' || appProfile.routeMode === 'proxybridge' || appProfile.routeMode === 'hybrid') {
    return appProfile.routeMode;
  }
  if (appProfile.kind === 'cli') return 'direct-mihomo';
  const bundlePath = inferBundlePath(appProfile, platform);
  if (bundlePath && isChromiumMacBundle(bundlePath)) return 'direct-mihomo';
  if (platform === 'darwin' && bundlePath) return 'proxybridge';
  return appProfile.injectChromiumFlags ? 'direct-mihomo' : 'proxybridge';
}

function detectTemplate(templateId, platform = process.platform) {
  const tpl = TEMPLATES[templateId] || TEMPLATES.custom;
  const detected = tpl.probe(platform);
  return {
    templateId: tpl.id,
    name: detected?.suggestedName || tpl.defaults.name,
    kind: tpl.defaults.kind,
    routeMode: tpl.defaults.routeMode || 'auto',
    blockQuic: tpl.defaults.blockQuic !== false,
    path: detected?.path || '',
    bundlePath: detected?.bundlePath || null,
    found: Boolean(detected?.ok),
    injectChromiumFlags: tpl.defaults.injectChromiumFlags,
    extraArgs: [...tpl.defaults.extraArgs],
    extraEnv: { ...tpl.defaults.extraEnv },
  };
}

module.exports = {
  WRAPPER_NAME,
  existsFile,
  existsDir,
  readMacInfoPlist,
  isChromiumMacBundle,
  inferBundlePath,
  extractAppProcessNames,
  resolveEffectiveRouteMode,
  resolveSelectedPath,
  parseArgsString,
  formatArgsString,
  parseEnvText,
  formatEnvText,
  TEMPLATES,
  TEMPLATE_META,
  detectTemplate,
};
