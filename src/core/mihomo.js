const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const yaml = require('js-yaml');

const DEFAULT_MIHOMO_PORT = 7890;
const DEFAULT_CTRL_PORT = 19090;
const DEFAULT_FAILOVER_GROUP = '⚡Auto-Best';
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

const PERF_OVERRIDE_TOP_KEYS = new Set([
  'tcp-concurrent',
  'find-process-mode',
  'keep-alive-interval',
  'keep-alive-idle',
]);

const PRIMARY_SELECT_GROUP_NAMES = new Set([
  'Proxies',
  'Proxy',
  '✈️Final',
  'Final',
  '🚀 节点选择',
  '节点选择',
]);

const INFO_NODE_RE = /剩余流量|到期|官网|套餐|重置|expire|traffic/i;

// US 节点识别：名字带 🇺🇸 旗标，或含独立的 US 词（例如 'US高倍' / '[Hy2]US 01'）。
const US_FLAG = '🇺🇸';
const US_WORD_RE = /(?<![A-Za-z])US(?![A-Za-z])/;

function isUsNodeName(name) {
  if (typeof name !== 'string') return false;
  return name.includes(US_FLAG) || US_WORD_RE.test(name);
}

// 把对象序列化成单行 flow 风格 YAML（对应 py 脚本的 flow_line）。
function flowLine(obj) {
  return yaml.dump(obj, { flowLevel: 0, noRefs: true, sortKeys: false, lineWidth: -1 }).replace(/\n$/, '');
}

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

function stripConflictTopKeys(rawYaml, extraStripKeys = []) {
  const stripSet = new Set(CONFLICT_TOP_KEYS);
  for (const k of extraStripKeys) stripSet.add(String(k).toLowerCase());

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
        if (stripSet.has(key)) {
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

function unquoteYamlScalar(val) {
  const s = String(val || '').trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    const inner = s.slice(1, -1);
    return s.startsWith("'") ? inner.replace(/''/g, "'") : inner.replace(/\\"/g, '"');
  }
  return s;
}

function quoteYamlSingle(str) {
  return `'${String(str || '').replace(/'/g, "''")}'`;
}

function findTopLevelRange(lines, keyName) {
  const re = new RegExp(`^${keyName}\\s*:`);
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.length > 0 && !/^\s/.test(line) && !line.startsWith('#')) {
      if (start !== -1) return { start, end: i };
      if (re.test(line)) start = i;
    }
  }
  if (start !== -1) return { start, end: lines.length };
  return null;
}

function ensureSnifferOverride(yamlText, { createIfMissing = true } = {}) {
  const lines = String(yamlText || '').split('\n');
  const range = findTopLevelRange(lines, 'sniffer');
  if (!range) {
    if (!createIfMissing) return yamlText;
    const block = [
      'sniffer:',
      '  enable: true',
      '  parse-pure-ip: true',
      '  override-destination: true',
      '  sniff:',
      '    HTTP: { ports: [80, 8080-8880], override-destination: true }',
      '    TLS: { ports: [443, 8443] }',
    ];
    return `${block.join('\n')}\n${yamlText}`;
  }

  let hasOverride = false;
  let hasParsePureIp = false;
  let childIndent = '  ';
  for (let i = range.start + 1; i < range.end; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = line.match(/^(\s+)([A-Za-z0-9_.-]+)\s*:/);
    if (m) {
      if (childIndent === '  ') childIndent = m[1];
      if (m[1].length === childIndent.length) {
        const key = m[2].toLowerCase();
        if (key === 'override-destination') {
          hasOverride = true;
          lines[i] = `${m[1]}override-destination: true`;
        } else if (key === 'parse-pure-ip') {
          hasParsePureIp = true;
          lines[i] = `${m[1]}parse-pure-ip: true`;
        }
      }
    }
  }
  const toInsert = [];
  if (!hasParsePureIp) toInsert.push(`${childIndent}parse-pure-ip: true`);
  if (!hasOverride) toInsert.push(`${childIndent}override-destination: true`);
  if (toInsert.length) {
    lines.splice(range.start + 1, 0, ...toInsert);
  }
  return lines.join('\n');
}

function parseFlowField(inner, key) {
  const re = new RegExp(`(?:^|,)\\s*${key}\\s*:\\s*('(?:[^']|'')*'|"(?:\\\\.|[^"])*"|[^,}]+)`, 'i');
  const m = inner.match(re);
  return m ? unquoteYamlScalar(m[1]) : null;
}

function upsertFlowField(inner, key, valueStr) {
  const re = new RegExp(`((?:^|,)\\s*${key}\\s*:\\s*)('(?:[^']|'')*'|"(?:\\\\.|[^"])*"|[^,}]+)`, 'i');
  if (re.test(inner)) {
    return inner.replace(re, `$1${valueStr}`);
  }
  const trimmed = inner.replace(/\s+$/, '');
  const sep = trimmed && !trimmed.endsWith(',') ? ', ' : '';
  return `${trimmed}${sep}${key}: ${valueStr} `;
}

function transformProxiesForPerf(yamlText, { anytlsPool = true, hy2UpMbps = null, hy2DownMbps = null } = {}) {
  const lines = String(yamlText || '').split('\n');
  const range = findTopLevelRange(lines, 'proxies');
  if (!range) return { text: yamlText, proxyNames: [], stats: { anytlsPatched: 0, hy2Patched: 0 } };

  const proxyNames = [];
  let anytlsPatched = 0;
  let hy2Patched = 0;

  const patchBlockItem = (itemLines) => {
    let name = null;
    let type = null;
    let fieldIndent = '    ';
    let hasMinIdle = false;
    let hasIdleTimeout = false;
    let hasIdleCheck = false;
    let upIdx = -1;
    let downIdx = -1;

    for (let k = 0; k < itemLines.length; k += 1) {
      const l = itemLines[k];
      const nameM = l.match(/^\s*(?:-\s*)?name\s*:\s*(.+?)\s*(?:#.*)?$/);
      if (nameM && name === null) name = unquoteYamlScalar(nameM[1]);
      const typeM = l.match(/^(\s*)(?:-\s*)?type\s*:\s*(.+?)\s*(?:#.*)?$/);
      if (typeM && type === null) {
        type = unquoteYamlScalar(typeM[2]).toLowerCase();
        if (k > 0) fieldIndent = typeM[1];
      }
      if (/^\s+min-idle-session\s*:/i.test(l)) hasMinIdle = true;
      if (/^\s+idle-session-timeout\s*:/i.test(l)) hasIdleTimeout = true;
      if (/^\s+idle-session-check-interval\s*:/i.test(l)) hasIdleCheck = true;
      if (/^\s+up\s*:/i.test(l)) upIdx = k;
      if (/^\s+down\s*:/i.test(l)) downIdx = k;
    }

    if (name && !INFO_NODE_RE.test(name)) {
      proxyNames.push(name);
    }

    if (type === 'anytls' && anytlsPool) {
      const toAppend = [];
      if (!hasMinIdle) toAppend.push(`${fieldIndent}min-idle-session: 2`);
      if (!hasIdleTimeout) toAppend.push(`${fieldIndent}idle-session-timeout: 300`);
      if (!hasIdleCheck) toAppend.push(`${fieldIndent}idle-session-check-interval: 30`);
      if (toAppend.length) {
        itemLines.push(...toAppend);
        anytlsPatched += 1;
      }
    } else if (type === 'hysteria2') {
      let patched = false;
      if (Number.isInteger(hy2UpMbps) && hy2UpMbps > 0) {
        if (upIdx >= 0) itemLines[upIdx] = `${fieldIndent}up: ${hy2UpMbps}`;
        else itemLines.push(`${fieldIndent}up: ${hy2UpMbps}`);
        patched = true;
      }
      if (Number.isInteger(hy2DownMbps) && hy2DownMbps > 0) {
        if (downIdx >= 0) itemLines[downIdx] = `${fieldIndent}down: ${hy2DownMbps}`;
        else itemLines.push(`${fieldIndent}down: ${hy2DownMbps}`);
        patched = true;
      }
      if (patched) hy2Patched += 1;
    }
    return itemLines;
  };

  const rebuiltSection = [lines[range.start]];
  let i = range.start + 1;
  while (i < range.end) {
    const line = lines[i];
    const flowM = line.match(/^(\s*-\s*\{)(.*)(\}\s*(?:#.*)?)$/);
    if (flowM) {
      let inner = flowM[2];
      const name = parseFlowField(inner, 'name');
      const type = (parseFlowField(inner, 'type') || '').toLowerCase();
      if (name && !INFO_NODE_RE.test(name)) {
        proxyNames.push(name);
      }
      if (type === 'anytls' && anytlsPool) {
        let changed = false;
        if (!parseFlowField(inner, 'min-idle-session')) {
          inner = upsertFlowField(inner, 'min-idle-session', '2');
          changed = true;
        }
        if (!parseFlowField(inner, 'idle-session-timeout')) {
          inner = upsertFlowField(inner, 'idle-session-timeout', '300');
          changed = true;
        }
        if (!parseFlowField(inner, 'idle-session-check-interval')) {
          inner = upsertFlowField(inner, 'idle-session-check-interval', '30');
          changed = true;
        }
        if (changed) anytlsPatched += 1;
      } else if (type === 'hysteria2') {
        let changed = false;
        if (Number.isInteger(hy2UpMbps) && hy2UpMbps > 0) {
          inner = upsertFlowField(inner, 'up', String(hy2UpMbps));
          changed = true;
        }
        if (Number.isInteger(hy2DownMbps) && hy2DownMbps > 0) {
          inner = upsertFlowField(inner, 'down', String(hy2DownMbps));
          changed = true;
        }
        if (changed) hy2Patched += 1;
      }
      rebuiltSection.push(`${flowM[1]}${inner}${flowM[3]}`);
      i += 1;
      continue;
    }

    const blockStart = line.match(/^(\s*)-\s+(.*)$/);
    if (blockStart) {
      const baseIndentLen = blockStart[1].length;
      const itemLines = [line];
      let j = i + 1;
      while (j < range.end) {
        const nextLine = lines[j];
        if (nextLine.trim() && !nextLine.trim().startsWith('#')) {
          const indentLen = (nextLine.match(/^(\s*)/) || ['', ''])[1].length;
          if (indentLen <= baseIndentLen && /^\s*-\s+/.test(nextLine)) break;
        }
        itemLines.push(nextLine);
        j += 1;
      }
      rebuiltSection.push(...patchBlockItem(itemLines));
      i = j;
      continue;
    }

    rebuiltSection.push(line);
    i += 1;
  }

  const outLines = [
    ...lines.slice(0, range.start),
    ...rebuiltSection,
    ...lines.slice(range.end),
  ];
  return {
    text: outLines.join('\n'),
    proxyNames: Array.from(new Set(proxyNames)),
    stats: { anytlsPatched, hy2Patched },
  };
}

function injectAutoFailoverGroup(yamlText, proxyNames, { groupName = DEFAULT_FAILOVER_GROUP } = {}) {
  if (!Array.isArray(proxyNames) || proxyNames.length < 2) return yamlText;
  const lines = String(yamlText || '').split('\n');
  const range = findTopLevelRange(lines, 'proxy-groups');
  if (!range) return yamlText;

  // The source list indentation is authoritative: YAML rejects mismatched
  // indentation between sibling sequence items, so mirror whatever the file uses.
  let itemIndent = '  ';
  for (let i = range.start + 1; i < range.end; i += 1) {
    const m = lines[i].match(/^(\s*)-\s+\S/);
    if (m) {
      itemIndent = m[1];
      break;
    }
  }

  const quotedGroup = quoteYamlSingle(groupName);
  const alreadyHasGroup = lines.slice(range.start + 1, range.end).some(l => l.includes(groupName));

  for (let i = range.start + 1; i < range.end; i += 1) {
    const line = lines[i];
    const flowM = line.match(/^(\s*-\s*\{)(.*)(\}\s*(?:#.*)?)$/);
    if (flowM) {
      const inner = flowM[2];
      const gName = parseFlowField(inner, 'name');
      const gType = (parseFlowField(inner, 'type') || '').toLowerCase();
      if (gType === 'select' && gName && PRIMARY_SELECT_GROUP_NAMES.has(gName)) {
        const proxiesM = inner.match(/(proxies\s*:\s*\[)([^\]]*)(\])/i);
        if (proxiesM && !proxiesM[2].includes(groupName)) {
          const existing = proxiesM[2].trim();
          const updatedProxies = existing ? `${quotedGroup}, ${existing}` : quotedGroup;
          const updatedInner = inner.replace(proxiesM[0], `${proxiesM[1]}${updatedProxies}${proxiesM[3]}`);
          lines[i] = `${flowM[1]}${updatedInner}${flowM[3]}`;
        }
      }
      continue;
    }

    const blockStart = line.match(/^(\s*)-\s+name\s*:\s*(.+?)\s*(?:#.*)?$/);
    if (blockStart) {
      const gName = unquoteYamlScalar(blockStart[2]);
      if (!PRIMARY_SELECT_GROUP_NAMES.has(gName)) continue;
      let gType = '';
      let proxiesLineIdx = -1;
      let alreadyHas = false;
      for (let j = i + 1; j < range.end; j += 1) {
        const sub = lines[j];
        if (/^\s*-\s+name\s*:/.test(sub) || (sub.length > 0 && !/^\s/.test(sub))) break;
        const tM = sub.match(/^\s+type\s*:\s*(.+?)\s*(?:#.*)?$/);
        if (tM) gType = unquoteYamlScalar(tM[1]).toLowerCase();
        if (/^\s+proxies\s*:\s*$/.test(sub)) proxiesLineIdx = j;
        if (sub.includes(groupName)) alreadyHas = true;
      }
      if (gType === 'select' && proxiesLineIdx >= 0 && !alreadyHas) {
        let blockItemIndent = `${blockStart[1]}  `;
        for (let j = proxiesLineIdx + 1; j < range.end; j += 1) {
          const m = lines[j].match(/^(\s*)-\s+\S/);
          if (m) { blockItemIndent = m[1]; break; }
          if (lines[j].length > 0 && !/^\s/.test(lines[j])) break;
        }
        lines.splice(proxiesLineIdx + 1, 0, `${blockItemIndent}- ${quotedGroup}`);
        range.end += 1;
      }
    }
  }

  if (!alreadyHasGroup) {
    const autoGroupLine = `${itemIndent}- { name: ${quotedGroup}, type: url-test, url: 'https://www.gstatic.com/generate_204', interval: 120, tolerance: 50, lazy: false, proxies: [${proxyNames.map(quoteYamlSingle).join(', ')}] }`;
    lines.splice(range.start + 1, 0, autoGroupLine);
  }
  return lines.join('\n');
}

function ensureIpRulesNoResolve(yamlText) {
  const lines = String(yamlText || '').split('\n');
  const rpRange = findTopLevelRange(lines, 'rule-providers');
  const ipcidrProviders = new Set();

  if (rpRange) {
    let curProvider = null;
    for (let i = rpRange.start + 1; i < rpRange.end; i += 1) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith('#')) continue;
      const provM = line.match(/^  ([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
      if (provM) {
        curProvider = provM[1];
        if (/behavior\s*:\s*['"]?ipcidr['"]?/i.test(provM[2]) || /^(geoip|ipcidr)-/i.test(curProvider)) {
          ipcidrProviders.add(curProvider);
        }
      } else if (curProvider && /^\s+behavior\s*:\s*['"]?ipcidr['"]?/i.test(line)) {
        ipcidrProviders.add(curProvider);
      }
    }
  }

  const rulesRange = findTopLevelRange(lines, 'rules');
  if (!rulesRange) return yamlText;

  const ipRuleKinds = new Set(['GEOIP', 'IP-CIDR', 'IP-CIDR6', 'IP-ASN']);
  for (let i = rulesRange.start + 1; i < rulesRange.end; i += 1) {
    const line = lines[i];
    const m = line.match(/^(\s*-\s*)(.+?)(\s*(#.*)?)$/);
    if (!m) continue;
    const prefix = m[1];
    const rawBody = m[2].trim();
    const suffix = m[3] || '';

    let quoteChar = '';
    let inner = rawBody;
    if ((rawBody.startsWith("'") && rawBody.endsWith("'")) || (rawBody.startsWith('"') && rawBody.endsWith('"'))) {
      quoteChar = rawBody[0];
      inner = rawBody.slice(1, -1);
    }

    const parts = inner.split(',').map(s => s.trim());
    const kind = (parts[0] || '').toUpperCase();
    const isIpRule = ipRuleKinds.has(kind) && parts.length >= 3;
    const isIpcidrRuleSet = kind === 'RULE-SET' && parts.length >= 3 && (
      ipcidrProviders.has(parts[1]) || /^(geoip|ipcidr)-/i.test(parts[1])
    );
    if (!isIpRule && !isIpcidrRuleSet) continue;
    if (parts.slice(3).some(p => p.toLowerCase() === 'no-resolve')) continue;

    const updated = `${inner},no-resolve`;
    lines[i] = `${prefix}${quoteChar ? `${quoteChar}${updated}${quoteChar}` : updated}${suffix}`;
  }
  return lines.join('\n');
}

function auditYamlPerformance(rawYaml) {
  const text = String(rawYaml || '');
  const lines = text.split('\n');
  const findings = [];

  const anytlsMatches = text.match(/type\s*:\s*['"]?anytls['"]?/gi) || [];
  const anytlsWithPool = text.match(/min-idle-session\s*:/gi) || [];
  const hy2Matches = text.match(/type\s*:\s*['"]?hysteria2['"]?/gi) || [];
  const hy2HighBw = (text.match(/(?:up|down)\s*:\s*(?:1000|[5-9]\d{2})\b/gi) || []).length;
  const fakeIpWildcardBypass = /fake-ip-filter\s*:[^\n]*'\*'/.test(text) || /fake-ip-filter\s*:[^\n]*"\*"/.test(text);
  const dnsIpv6 = /dns\s*:[\s\S]*?^\s+ipv6\s*:\s*true/m.test(text);

  let dnsServerCount = 0;
  const dnsRange = findTopLevelRange(lines, 'dns');
  if (dnsRange) {
    const dnsBlock = lines.slice(dnsRange.start, dnsRange.end).join('\n');
    const urls = dnsBlock.match(/(?:https?|tls|quic):\/\//gi) || [];
    dnsServerCount = urls.length;
  }

  const withNoResolve = ensureIpRulesNoResolve(text);
  const beforeRules = (text.match(/no-resolve/gi) || []).length;
  const afterRules = (withNoResolve.match(/no-resolve/gi) || []).length;
  const ipRulesMissingNoResolve = Math.max(0, afterRules - beforeRules);

  if (anytlsMatches.length > anytlsWithPool.length) {
    findings.push({
      id: 'anytls-pool',
      level: 'warn',
      detail: `${anytlsMatches.length - anytlsWithPool.length} AnyTLS node(s) missing min-idle-session (causes 30s idle cold-start stalls)`,
    });
  }
  if (ipRulesMissingNoResolve > 0) {
    findings.push({
      id: 'ip-no-resolve',
      level: 'warn',
      detail: `${ipRulesMissingNoResolve} GEOIP/IP-CIDR rule(s) missing no-resolve (triggers blocking local DNS)`,
    });
  }
  if (fakeIpWildcardBypass) {
    findings.push({
      id: 'fake-ip-bypass',
      level: 'info',
      detail: "fake-ip-filter includes '*' (Fake-IP disabled in source YAML)",
    });
  }
  if (hy2HighBw > 0) {
    findings.push({
      id: 'hy2-bw',
      level: 'info',
      detail: `Hysteria2 configured with high bandwidth (${hy2HighBw} entries >= 500 Mbps); calibrate to real uplink if packet loss occurs`,
    });
  }
  if (dnsIpv6 || dnsServerCount > 3) {
    findings.push({
      id: 'dns-fanout',
      level: 'info',
      detail: `DNS config: ipv6=${dnsIpv6}, encrypted nameservers=${dnsServerCount}`,
    });
  }
  if (!findings.length) {
    findings.push({ id: 'ok', level: 'ok', detail: 'No major source YAML bottlenecks detected' });
  }

  return {
    findings,
    stats: {
      anytlsCount: anytlsMatches.length,
      hy2Count: hy2Matches.length,
      hy2HighBwCount: hy2HighBw,
      ipRulesMissingNoResolve,
      dnsServerCount,
      fakeIpWildcardBypass,
    },
  };
}

function buildRuntimeYaml(rawYaml, {
  port = DEFAULT_MIHOMO_PORT,
  ctrlPort = DEFAULT_CTRL_PORT,
  secret = '',
  uiDirName = 'ui',
  perfOptimize = true,
  anytlsPool = true,
  autoFailover = true,
  hy2UpMbps = null,
  hy2DownMbps = null,
  forceSniffer = false,
} = {}) {
  const safePort = Number.isInteger(Number(port)) && Number(port) > 0 ? Number(port) : DEFAULT_MIHOMO_PORT;
  const safeCtrlPort = Number.isInteger(Number(ctrlPort)) && Number(ctrlPort) > 0 ? Number(ctrlPort) : DEFAULT_CTRL_PORT;
  const extraStrip = [];
  if (perfOptimize) extraStrip.push(...PERF_OVERRIDE_TOP_KEYS);
  if (autoFailover) extraStrip.push('unified-delay');

  let body = stripConflictTopKeys(rawYaml, extraStrip);
  if (perfOptimize) {
    body = ensureSnifferOverride(body, { createIfMissing: Boolean(forceSniffer) });
    body = ensureIpRulesNoResolve(body);
  }
  const transformed = transformProxiesForPerf(body, {
    anytlsPool: Boolean(anytlsPool),
    hy2UpMbps,
    hy2DownMbps,
  });
  body = transformed.text;
  if (autoFailover) {
    body = injectAutoFailoverGroup(body, transformed.proxyNames);
  }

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
  ];
  if (perfOptimize) {
    headerLines.push(
      'tcp-concurrent: true',
      "find-process-mode: 'off'",
      'keep-alive-interval: 15',
      'keep-alive-idle: 600',
    );
  }
  if (autoFailover) {
    headerLines.push('unified-delay: false');
  }
  headerLines.push('');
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

  // 原生移植 update_mihomo_us.py：把 runtime.yaml 里的 US 节点同步到目标 mihomo
  // config.yaml（整体替换 proxies 段、刷新 proxy-groups 的 US 引用），写前备份、写后校验。
  function syncUsNodes(mihomoCfg = {}) {
    const targetPath = (typeof mihomoCfg.usSyncTargetPath === 'string' && mihomoCfg.usSyncTargetPath.trim())
      ? mihomoCfg.usSyncTargetPath.trim()
      : '/opt/homebrew/etc/mihomo/config.yaml';

    if (!isRegularFile(runtimePath)) {
      throw new Error('runtime.yaml 不存在，请先启动/刷新一次米哈游托管配置后再同步');
    }
    if (!isRegularFile(targetPath)) {
      throw new Error(`目标配置文件不存在: ${targetPath}`);
    }

    const srcData = yaml.load(fs.readFileSync(runtimePath, 'utf8')) || {};
    const srcProxies = Array.isArray(srcData.proxies) ? srcData.proxies : [];
    const usNodes = srcProxies.filter(p => p && isUsNodeName(p.name));
    if (!usNodes.length) {
      throw new Error('runtime.yaml 中没有识别到任何 US 节点，未做修改');
    }
    const usNames = usNodes.map(p => p.name);

    const tgtText = fs.readFileSync(targetPath, 'utf8');
    const lines = tgtText.split('\n');
    const proxiesRange = findTopLevelRange(lines, 'proxies');
    const groupsRange = findTopLevelRange(lines, 'proxy-groups');
    const anchorRange = findTopLevelRange(lines, 'rule-anchor');
    if (!proxiesRange || !groupsRange || !anchorRange) {
      throw new Error('目标文件缺少 proxies / proxy-groups / rule-anchor 顶层段，无法安全定位');
    }

    const tgtData = yaml.load(tgtText) || {};
    const tgtProxies = Array.isArray(tgtData.proxies) ? tgtData.proxies : [];
    const tgtGroups = Array.isArray(tgtData['proxy-groups']) ? tgtData['proxy-groups'] : [];
    const oldUsNames = new Set(tgtProxies.filter(p => p && isUsNodeName(p.name)).map(p => p.name));

    // 差异统计（用于日志）
    const oldByName = new Map(tgtProxies.filter(p => p && p.name).map(p => [p.name, p]));
    let added = 0;
    let updated = 0;
    for (const n of usNodes) {
      const old = oldByName.get(n.name);
      if (!old) {
        added += 1;
        continue;
      }
      const changed = Object.keys(n).some(k => JSON.stringify(old[k]) !== JSON.stringify(n[k]));
      if (changed) updated += 1;
    }
    const removed = [...oldUsNames].filter(n => !usNames.includes(n)).length;

    const newProxiesLines = usNodes.map(node => '    - ' + flowLine(node));
    const newGroupsLines = tgtGroups.map(grp => {
      const members = Array.isArray(grp.proxies) ? grp.proxies : [];
      const rebuilt = [];
      let inserted = false;
      for (const m of members) {
        if (oldUsNames.has(m)) {
          if (!inserted) {
            rebuilt.push(...usNames);
            inserted = true;
          }
          // 旧 US 名丢弃（已被新集合替代）
        } else {
          rebuilt.push(m);
        }
      }
      const grp2 = { ...grp };
      grp2.proxies = inserted ? rebuilt : members;
      return '    - ' + flowLine(grp2);
    });

    const newText = [
      ...lines.slice(0, proxiesRange.start),
      'proxies:',
      ...newProxiesLines,
      lines[groupsRange.start],
      ...newGroupsLines,
      ...lines.slice(anchorRange.start),
    ].join('\n');

    // 校验：重新解析并比对 proxies 名序列
    let parsed;
    try {
      parsed = yaml.load(newText);
    } catch (err) {
      throw new Error(`生成的新内容 YAML 解析失败，未写盘：${err.message}`);
    }
    const gotNames = Array.isArray(parsed && parsed.proxies) ? parsed.proxies.map(p => p && p.name) : [];
    if (JSON.stringify(gotNames) !== JSON.stringify(usNames)) {
      throw new Error('生成结果校验不一致，未写盘');
    }

    // 备份 + 写入
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const backupPath = `${targetPath}.bak.${stamp}`;
    fs.copyFileSync(targetPath, backupPath);
    fs.writeFileSync(targetPath, newText, 'utf8');

    return {
      ok: true,
      usCount: usNodes.length,
      added,
      updated,
      unchanged: usNodes.length - added - updated,
      removed,
      backupPath,
      targetPath,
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
      perfOptimize: mihomoCfg.perfOptimize !== false,
      anytlsPool: mihomoCfg.anytlsPool !== false,
      autoFailover: mihomoCfg.autoFailover !== false,
      hy2UpMbps: mihomoCfg.hy2UpMbps || null,
      hy2DownMbps: mihomoCfg.hy2DownMbps || null,
      forceSniffer: mihomoCfg.perfOptimize !== false,
    });

    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(runtimePath, runtimeContent, 'utf8');
    return { runtimePath, sourceType };
  }

  function auditSourceConfig(mihomoCfg) {
    const sourceType = mihomoCfg?.sourceType === 'file' ? 'file' : 'url';
    let targetPath = '';
    if (sourceType === 'file') {
      targetPath = typeof mihomoCfg.localConfigPath === 'string' ? mihomoCfg.localConfigPath.trim() : '';
    } else if (isRegularFile(subPath)) {
      targetPath = subPath;
    }
    if (!targetPath || !isRegularFile(targetPath)) {
      return { ok: false, reason: 'No source YAML available to audit', findings: [], stats: null };
    }
    try {
      const rawYaml = fs.readFileSync(targetPath, 'utf8');
      const audit = auditYamlPerformance(rawYaml);
      return { ok: true, sourceType, path: targetPath, ...audit };
    } catch (err) {
      return { ok: false, reason: err.message, findings: [], stats: null };
    }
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
    syncUsNodes,
    prepareRuntimeConfig,
    auditSourceConfig,
    getStatus,
    start,
    stop,
    reloadOrRestart,
  };
}

module.exports = {
  DEFAULT_MIHOMO_PORT,
  DEFAULT_CTRL_PORT,
  DEFAULT_FAILOVER_GROUP,
  METACUBEXD_ARCHIVE_URL,
  ONLINE_METACUBEXD_BASE,
  CONFLICT_TOP_KEYS,
  PERF_OVERRIDE_TOP_KEYS,
  isClashVergePath,
  generateSecret,
  defaultBinaryCandidates,
  detectBinary,
  isUsNodeName,
  validateSubscriptionYaml,
  stripConflictTopKeys,
  ensureSnifferOverride,
  transformProxiesForPerf,
  injectAutoFailoverGroup,
  ensureIpRulesNoResolve,
  auditYamlPerformance,
  buildRuntimeYaml,
  fetchDirect,
  queryControllerVersion,
  reloadControllerConfig,
  hasLocalUi,
  ensureLocalUi,
  buildWebUiUrl,
  createManager,
};
