const net = require('net');
const http = require('http');
const tls = require('tls');
const { spawnSync } = require('child_process');

const PRIMARY_TARGET = { host: 'accounts.google.com', port: 443 };
const SECONDARY_TARGET = { host: 'api.openai.com', port: 443 };
const PREFLIGHT_TARGET = { host: 'www.google.com', port: 443, path: '/generate_204' };

const PING_TARGETS = [
  { host: 'accounts.google.com', port: 443, id: 'google', label: 'Google' },
  { host: 'github.com', port: 443, id: 'github', label: 'GitHub' },
  { host: '1.1.1.1', port: 443, id: 'cloudflare', label: 'Cloudflare' },
  { host: 'api.openai.com', port: 443, id: 'openai', label: 'OpenAI' },
];

const DEFAULT_CANDIDATES = [
  { port: 10808, label: 'v2rayN mixed' },
  { port: 10809, label: 'v2rayN http' },
  { port: 7890, label: 'Clash' },
  { port: 7897, label: 'Clash Verge' },
  { port: 7891, label: 'Clash socks' },
  { port: 1080, label: 'socks default' },
  { port: 20171, label: 'sing-box' },
  { port: 8118, label: 'Privoxy' },
];

function parseProxyUrl(input, fallbackScheme = 'http') {
  if (!input) return null;
  const raw = String(input).trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `${fallbackScheme}://${raw}`;
  try {
    const u = new URL(withScheme);
    const port = Number(u.port) || (u.protocol === 'socks5:' ? 1080 : 80);
    return {
      host: u.hostname,
      port,
      scheme: u.protocol.replace(':', '').toLowerCase(),
      user: decodeURIComponent(u.username || '') || undefined,
      pass: decodeURIComponent(u.password || '') || undefined,
      raw: withScheme,
    };
  } catch {
    return null;
  }
}

function headEnd(buf) {
  const i = buf.indexOf('\r\n\r\n');
  if (i !== -1) return i + 4;
  const j = buf.indexOf('\n\n');
  return j === -1 ? -1 : j + 2;
}

function handOver(sock) {
  sock.setTimeout(0);
  sock.pause();
  sock.removeAllListeners('data');
  sock.removeAllListeners('timeout');
  sock.removeAllListeners('close');
  sock.removeAllListeners('error');
  sock.on('error', () => {});
}

function watch(sock, fail) {
  sock.on('error', () => fail('socket error'));
  sock.on('timeout', () => fail('timeout'));
  sock.on('close', () => fail('connection closed'));
}

function httpTunnel(ep, target, timeout) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: ep.host, port: ep.port, timeout });
    let buf = '';
    const fail = reason => {
      sock.destroy();
      reject(Object.assign(new Error(reason), { rtt: Date.now() - t0 }));
    };
    watch(sock, fail);
    sock.on('data', chunk => {
      buf += chunk.toString('latin1');
      const cut = headEnd(buf);
      if (cut === -1) return;
      const status = buf.match(/HTTP\/\d(?:\.\d)?\s+(\d{3})/i);
      if (!status) return fail('non-HTTP response (not an HTTP proxy?)');
      if (status[1] !== '200') return fail(`CONNECT ${status[1]}`);
      handOver(sock);
      resolve({
        sock,
        rest: Buffer.from(buf.slice(cut), 'latin1'),
        reason: `CONNECT ${status[1]}`,
        rtt: Date.now() - t0,
      });
    });
    const auth = ep.user
      ? `\r\nProxy-Authorization: Basic ${Buffer.from(`${ep.user}:${ep.pass || ''}`).toString('base64')}`
      : '';
    sock.write(`CONNECT ${target.host}:${target.port} HTTP/1.1\r\nHost: ${target.host}:${target.port}${auth}\r\n\r\n`);
  });
}

function socks5Tunnel(ep, target, timeout) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: ep.host, port: ep.port, timeout });
    const fail = reason => {
      sock.destroy();
      reject(Object.assign(new Error(reason), { rtt: Date.now() - t0 }));
    };
    watch(sock, fail);
    const greeting = Buffer.from([0x05, 0x01, 0x00]);
    const hostBuf = Buffer.from(target.host, 'utf8');
    const req = Buffer.concat([
      Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]),
      hostBuf,
      Buffer.from([(target.port >> 8) & 0xff, target.port & 0xff]),
    ]);
    let phase = 0;
    let acc = Buffer.alloc(0);
    sock.on('data', chunk => {
      acc = Buffer.concat([acc, chunk]);
      if (phase === 0) {
        if (acc.length < 2) return;
        if (acc[0] !== 0x05 || acc[1] !== 0x00) {
          const isHttpReply = acc[0] === 0x48;
          return fail(isHttpReply ? 'answered HTTP, not SOCKS5' : `SOCKS5 greeting rejected (05 ${acc[1]})`);
        }
        phase = 1;
        acc = Buffer.alloc(0);
        sock.write(req);
        return;
      }
      if (acc.length < 4) return;
      const rep = acc[1];
      if (rep !== 0x00) return fail(`SOCKS5 reply code ${rep}`);
      const atyp = acc[3];
      const end = atyp === 0x01 ? 10 : atyp === 0x04 ? 22 : atyp === 0x03 ? 7 + (acc[4] || 0) : 4;
      if (acc.length < end) return;
      handOver(sock);
      resolve({
        sock,
        rest: acc.subarray(end),
        reason: 'SOCKS5 CONNECT 00',
        rtt: Date.now() - t0,
      });
    });
    sock.write(greeting);
  });
}

async function probeTunnel(open, ep, target, timeout) {
  try {
    const tun = await open(ep, target, timeout);
    tun.sock.destroy();
    return { ok: true, reason: tun.reason, rtt: tun.rtt };
  } catch (err) {
    return { ok: false, reason: err.message, rtt: err.rtt };
  }
}

const httpConnect = (ep, target, timeout = 3500) => probeTunnel(httpTunnel, ep, target, timeout);
const socks5Connect = (ep, target, timeout = 3500) => probeTunnel(socks5Tunnel, ep, target, timeout);

async function classify(ep, timeout = 2500) {
  const [httpPrimary, socksPrimary] = await Promise.all([
    httpConnect(ep, PRIMARY_TARGET, timeout),
    socks5Connect(ep, PRIMARY_TARGET, timeout),
  ]);
  const kind = httpPrimary.ok && socksPrimary.ok ? 'mixed'
    : httpPrimary.ok ? 'http'
    : socksPrimary.ok ? 'socks5'
    : 'dead';
  const usable = kind === 'mixed' || kind === 'http' ? httpPrimary
    : kind === 'socks5' ? socksPrimary
    : { ok: false, reason: httpPrimary.reason || socksPrimary.reason || 'unreachable' };
  const secondary = kind === 'dead'
    ? { ok: false, reason: 'proxy unreachable' }
    : kind === 'socks5'
      ? await socks5Connect(ep, SECONDARY_TARGET, timeout)
      : await httpConnect(ep, SECONDARY_TARGET, timeout);

  const primaryOk = kind !== 'dead' && usable.ok;
  const secondaryOk = secondary.ok;

  return {
    ...ep,
    kind,
    primaryOk,
    secondaryOk,
    loginOk: primaryOk,
    openaiOk: secondaryOk,
    detail: kind === 'dead' ? (httpPrimary.reason || 'no reply') : `${kind} verified`,
    secondaryDetail: secondary.reason,
  };
}

function winSystemProxy() {
  const r = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', timeout: 4000 });
  const text = r.stdout || '';
  if (!/ProxyEnable\s+REG_DWORD\s+0x1/.test(text)) return [];
  const m = text.match(/ProxyServer\s+REG_SZ\s+(.+)/);
  if (!m) return [];
  const out = [];
  for (const part of m[1].trim().split(';')) {
    const kv = part.includes('=') ? part.split('=') : ['http', part];
    const key = (kv[0] || '').trim().toLowerCase();
    const val = (kv[1] || '').trim();
    if (!val) continue;
    const ep = parseProxyUrl(val, key === 'socks' ? 'socks5' : 'http');
    if (ep && !out.some(o => o.host === ep.host && o.port === ep.port)) out.push({ ...ep, origin: 'system proxy' });
  }
  if (!out.length) {
    const ep = parseProxyUrl(m[1].trim(), 'http');
    if (ep) out.push({ ...ep, origin: 'system proxy' });
  }
  return out;
}

function macSystemProxy() {
  const r = spawnSync('scutil', ['--proxy'], { encoding: 'utf8', timeout: 4000 });
  const text = r.stdout || '';
  const get = k => (text.match(new RegExp(`${k}\\s*:\\s*(.+)`)) || [])[1]?.trim();
  const out = [];
  const push = (scheme, hostKey, portKey) => {
    if (get(`${scheme.toUpperCase()}Enable`) !== '1') return;
    const host = get(hostKey);
    const port = get(portKey);
    if (!host || !port) return;
    const ep = parseProxyUrl(`${scheme}://${host}:${port}`, scheme);
    if (ep) out.push({ ...ep, origin: 'system proxy' });
  };
  push('http', 'HTTPProxy', 'HTTPPort');
  push('http', 'HTTPSProxy', 'HTTPSPort');
  push('socks5', 'SOCKSProxy', 'SOCKSPort');
  return out;
}

function linuxSystemProxy() {
  const out = [];
  const gs = (schema, key) => {
    const r = spawnSync('gsettings', ['get', schema, key], { encoding: 'utf8', timeout: 3000 });
    return r.status === 0 ? (r.stdout || '').replace(/[']:|'/g, '').trim() : '';
  };
  const mode = gs('org.gnome.system.proxy', 'mode');
  if (mode && mode !== 'none') {
    const host = gs('org.gnome.system.proxy.http', 'host');
    const port = gs('org.gnome.system.proxy.http', 'port');
    if (host && port && port !== '0') {
      const ep = parseProxyUrl(`http://${host}:${port}`, 'http');
      if (ep) out.push({ ...ep, origin: 'GNOME settings' });
    }
    const sh = gs('org.gnome.system.proxy.socks', 'host');
    const sp = gs('org.gnome.system.proxy.socks', 'port');
    if (sh && sp && sp !== '0') {
      const ep = parseProxyUrl(`socks5://${sh}:${sp}`, 'socks5');
      if (ep) out.push({ ...ep, origin: 'GNOME settings' });
    }
  }
  for (const v of [process.env.HTTPS_PROXY, process.env.https_proxy, process.env.HTTP_PROXY, process.env.http_proxy, process.env.ALL_PROXY]) {
    const ep = parseProxyUrl(v, 'http');
    if (ep) out.push({ ...ep, origin: 'environment' });
  }
  return out;
}

function systemProxies() {
  if (process.platform === 'win32') return winSystemProxy();
  if (process.platform === 'darwin') return macSystemProxy();
  return linuxSystemProxy();
}

function dedupe(list) {
  const seen = new Set();
  return list.filter(ep => {
    const k = `${ep.host}:${ep.port}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function buildCandidates(manual, sysOverride, opts = {}) {
  const manualEp = parseProxyUrl(manual, 'http');
  if (opts && opts.strict) {
    return manualEp ? [{ ...manualEp, origin: opts.origin || 'mihomo' }] : [];
  }
  const head = [];
  if (manualEp) head.push({ ...manualEp, origin: 'manual' });
  head.push(...(Array.isArray(sysOverride) ? sysOverride : systemProxies()));
  const tail = DEFAULT_CANDIDATES.map(c => ({
    host: '127.0.0.1',
    port: c.port,
    scheme: 'http',
    raw: `http://127.0.0.1:${c.port}`,
    origin: c.label,
  }));
  return dedupe([...head, ...tail]);
}

async function scan(manual, onEach, opts = {}) {
  const candidates = buildCandidates(manual, undefined, opts);
  const results = await Promise.all(candidates.map(async ep => {
    const r = await classify(ep);
    if (onEach) onEach(r);
    return r;
  }));
  const usable = results.filter(r => r.primaryOk);
  return {
    results,
    best: usable.sort((a, b) => Number(b.secondaryOk) - Number(a.secondaryOk))[0] || null,
  };
}

function tlsTargetOptions(host, extra = {}) {
  return net.isIP(host)
    ? { host, ...extra }
    : { servername: host, ...extra };
}

function tlsPingDirect(target, timeout = 5000, tlsOpts = {}) {
  const t0 = Date.now();
  return new Promise(resolve => {
    const secure = tls.connect({
      host: target.host,
      port: target.port,
      ...tlsTargetOptions(target.host),
      ...tlsOpts,
    });
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      secure.destroy();
      resolve(result);
    };
    const fail = reason => finish({ ...target, ok: false, reason, rtt: Date.now() - t0 });

    secure.setTimeout(timeout);
    secure.once('secureConnect', () => finish({ ...target, ok: true, reason: 'TLS', rtt: Date.now() - t0 }));
    secure.on('error', err => fail(err.code || err.message || 'tls error'));
    secure.on('timeout', () => fail('timeout'));
    secure.on('close', () => fail('connection closed'));
  });
}

async function tlsPingOverProxy(ep, target, timeout = 5000, tlsOpts = {}) {
  const t0 = Date.now();
  let sock;
  let rest;
  try {
    ({ sock, rest } = await (ep.kind === 'socks5' ? socks5Tunnel : httpTunnel)(ep, target, timeout));
  } catch (err) {
    return {
      ok: false,
      reason: err.message,
      rtt: typeof err.rtt === 'number' ? err.rtt : (Date.now() - t0),
    };
  }

  const left = timeout - (Date.now() - t0);
  if (left <= 0) {
    sock.destroy();
    return { ok: false, reason: 'timeout', rtt: Date.now() - t0 };
  }

  return new Promise(resolve => {
    if (rest && rest.length) sock.unshift(rest);
    const secure = tls.connect({
      socket: sock,
      ...tlsTargetOptions(target.host),
      ...tlsOpts,
    });
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      secure.destroy();
      sock.destroy();
      resolve(result);
    };
    const fail = reason => finish({ ok: false, reason, rtt: Date.now() - t0 });

    sock.on('error', err => fail(err.code || 'socket error'));
    secure.setTimeout(left);
    secure.once('secureConnect', () => finish({ ok: true, reason: 'TLS', rtt: Date.now() - t0 }));
    secure.on('error', err => fail(err.code || err.message || 'tls error'));
    secure.on('timeout', () => fail('timeout'));
    secure.on('close', () => fail('connection closed'));
  });
}

const RETRYABLE_TLS_ERRORS = new Set([
  'ECONNRESET',
  'EPIPE',
  'connection closed',
  'socket error',
  'socket hang up',
]);

function isRetryableProbeError(reason) {
  return RETRYABLE_TLS_ERRORS.has(String(reason || ''));
}

async function pingTargets(ep, timeout = 5000, opts = {}) {
  const targets = Array.isArray(opts.targets) ? opts.targets : PING_TARGETS;
  const tlsOpts = opts.tlsOptions || {};
  const attempts = Number.isInteger(opts.attempts) && opts.attempts >= 1 ? opts.attempts : 2;
  if (!ep) {
    return Promise.all(targets.map(target => tlsPingDirect(target, timeout, tlsOpts)));
  }

  return Promise.all(targets.map(async target => {
    let res = null;
    for (let i = 0; i < attempts; i += 1) {
      res = await tlsPingOverProxy(ep, target, timeout, tlsOpts);
      if (res.ok || !isRetryableProbeError(res.reason)) break;
    }
    return {
      ...target,
      ok: res.ok,
      rtt: res.rtt,
      reason: res.reason,
    };
  }));
}

async function httpsOverProxy(ep, target, timeout = 6000) {
  const t0 = Date.now();
  const { sock, rest } = await (ep.kind === 'socks5' ? socks5Tunnel : httpTunnel)(ep, target, timeout);
  const left = Math.max(timeout - (Date.now() - t0), 500);

  return new Promise((resolve, reject) => {
    if (rest.length) sock.unshift(rest);
    const secure = tls.connect({ socket: sock, ...tlsTargetOptions(target.host) });
    let settled = false;
    let head = '';
    const fail = reason => {
      if (settled) return;
      settled = true;
      secure.destroy();
      reject(new Error(reason));
    };
    sock.on('error', () => fail('socket error'));
    secure.setTimeout(left);
    secure.on('error', err => fail(err.code || 'socket hang up'));
    secure.on('timeout', () => fail('timeout'));
    secure.on('close', () => fail('connection closed'));
    secure.once('secureConnect', () => {
      secure.write(`GET ${target.path} HTTP/1.1\r\nHost: ${target.host}\r\nConnection: close\r\n\r\n`);
    });
    secure.on('data', chunk => {
      head += chunk.toString('latin1');
      if (!head.includes('\n')) return;
      const status = head.match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/);
      if (!status) return fail('non-HTTP response');
      if (Number(status[1]) >= 500) return fail(`HTTP ${status[1]}`);
      settled = true;
      secure.destroy();
      resolve({ status: Number(status[1]), ms: Date.now() - t0 });
    });
  });
}

async function checkPreflight(ep, { attempts = 2, timeout = 6000, onAttempt } = {}) {
  let reason = 'not attempted';
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const { status, ms } = await httpsOverProxy(ep, PREFLIGHT_TARGET, timeout);
      const out = { ok: true, attempt, attempts, status, ms };
      if (onAttempt) onAttempt(out);
      return out;
    } catch (err) {
      reason = err.message;
      if (onAttempt) onAttempt({ ok: false, attempt, attempts, reason });
    }
  }
  return { ok: false, attempts, reason };
}

function queryJsonOverHttp(options, timeout = 4000) {
  return new Promise(resolve => {
    const req = http.get(options, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ ok: true, data: JSON.parse(data) });
        } catch {
          resolve({ ok: false, reason: 'parse error' });
        }
      });
    });
    req.on('error', err => resolve({ ok: false, reason: err.message }));
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, reason: 'timeout' }); });
    req.setTimeout(timeout);
  });
}

async function fetchIpInfo(ep) {
  const directPromise = queryJsonOverHttp('http://ip-api.com/json?fields=status,message,country,countryCode,city,query');

  let proxyPromise = Promise.resolve(null);
  if (ep) {
    if (ep.kind === 'socks5') {
      proxyPromise = new Promise(resolve => {
        const sock = net.connect({ host: ep.host, port: ep.port, timeout: 4000 });
        let resolved = false;
        const done = r => { if (!resolved) { resolved = true; sock.destroy(); resolve(r); } };
        sock.on('error', err => done({ ok: false, reason: err.message }));
        sock.on('timeout', () => done({ ok: false, reason: 'timeout' }));

        const greeting = Buffer.from([0x05, 0x01, 0x00]);
        const hostBuf = Buffer.from('ip-api.com', 'utf8');
        const req = Buffer.concat([
          Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]),
          hostBuf,
          Buffer.from([(80 >> 8) & 0xff, 80 & 0xff]),
        ]);

        let phase = 0;
        let acc = Buffer.alloc(0);
        let httpBuf = '';

        sock.on('data', chunk => {
          if (phase === 0) {
            acc = Buffer.concat([acc, chunk]);
            if (acc.length < 2) return;
            if (acc[0] !== 0x05 || acc[1] !== 0x00) return done({ ok: false, reason: 'socks greeting reject' });
            phase = 1;
            acc = Buffer.alloc(0);
            sock.write(req);
            return;
          }
          if (phase === 1) {
            acc = Buffer.concat([acc, chunk]);
            if (acc.length < 4) return;
            if (acc[1] !== 0x00) return done({ ok: false, reason: `socks connect fail: ${acc[1]}` });
            phase = 2;
            sock.write('GET /json?fields=status,message,country,countryCode,city,query HTTP/1.1\r\nHost: ip-api.com\r\nConnection: close\r\n\r\n');
            return;
          }
          httpBuf += chunk.toString('utf8');
          const bodyIndex = httpBuf.indexOf('\r\n\r\n');
          if (bodyIndex !== -1) {
            const body = httpBuf.slice(bodyIndex + 4);
            try {
              done({ ok: true, data: JSON.parse(body) });
            } catch { /* wait for more */ }
          }
        });
        sock.write(greeting);
      });
    } else {
      proxyPromise = queryJsonOverHttp({
        host: ep.host,
        port: ep.port,
        path: 'http://ip-api.com/json?fields=status,message,country,countryCode,city,query',
        headers: { Host: 'ip-api.com' },
      });
    }
  }

  const [directRes, proxyRes] = await Promise.all([directPromise, proxyPromise]);

  return {
    direct: directRes && directRes.ok && directRes.data.status === 'success' ? {
      ip: directRes.data.query,
      country: directRes.data.country,
      city: directRes.data.city,
      countryCode: directRes.data.countryCode,
    } : null,
    proxy: proxyRes && proxyRes.ok && proxyRes.data.status === 'success' ? {
      ip: proxyRes.data.query,
      country: proxyRes.data.country,
      city: proxyRes.data.city,
      countryCode: proxyRes.data.countryCode,
    } : null,
  };
}

function isLoopbackAddress(host) {
  const h = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h.startsWith('127.');
}

function detectConflictingSystemProxyPorts({ excludePorts = [], sysOverride = null, platform = process.platform } = {}) {
  const excludeSet = new Set((Array.isArray(excludePorts) ? excludePorts : []).map(Number).filter(n => Number.isInteger(n) && n > 0));
  const rawList = Array.isArray(sysOverride)
    ? sysOverride
    : (platform === 'win32' ? winSystemProxy() : (platform === 'darwin' ? macSystemProxy() : linuxSystemProxy()));

  const ports = [];
  const endpoints = [];
  const seen = new Set();
  for (const ep of rawList) {
    if (!ep || !isLoopbackAddress(ep.host)) continue;
    const p = Number(ep.port);
    if (!Number.isInteger(p) || p <= 0 || p > 65535 || excludeSet.has(p)) continue;
    if (!seen.has(p)) {
      seen.add(p);
      ports.push(p);
      endpoints.push({ host: ep.host, port: p, scheme: ep.scheme || 'http' });
    }
  }
  return { ports, endpoints };
}

function medianNumber(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

async function measureColdAndWarmHttps(ep, target, timeoutMs = 8000, tlsOpts = {}) {
  const t0 = Date.now();
  const useSocks = ep.kind === 'socks5';
  const { sock, rest } = await (useSocks ? socks5Tunnel : httpTunnel)(ep, target, timeoutMs);
  const left = Math.max(timeoutMs - (Date.now() - t0), 800);

  return new Promise((resolve, reject) => {
    if (rest && rest.length) sock.unshift(rest);
    const secure = tls.connect({
      socket: sock,
      ...tlsTargetOptions(target.host),
      ...tlsOpts,
    });
    let settled = false;
    let stage = 0; // 0: waiting cold reply, 1: waiting warm reply
    let buf = '';
    let reqStart = t0;
    let coldMs = null;

    const fail = reason => {
      if (settled) return;
      settled = true;
      secure.destroy();
      reject(new Error(reason));
    };

    const sendReq = () => {
      secure.write(`GET ${target.path || '/generate_204'} HTTP/1.1\r\nHost: ${target.host}\r\nConnection: keep-alive\r\n\r\n`);
    };

    sock.on('error', () => fail('socket error'));
    secure.setTimeout(left);
    secure.on('error', err => fail(err.code || err.message || 'tls error'));
    secure.on('timeout', () => fail('timeout'));
    secure.on('close', () => {
      if (!settled) fail('connection closed');
    });

    secure.once('secureConnect', () => {
      sendReq();
    });

    secure.on('data', chunk => {
      buf += chunk.toString('latin1');
      const endIdx = headEnd(buf);
      if (endIdx === -1) return;
      const head = buf.slice(0, endIdx);
      const statusM = head.match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/);
      if (!statusM) return fail('non-HTTP response');
      const status = Number(statusM[1]);
      if (status >= 500) return fail(`HTTP ${status}`);

      // Consume any Content-Length body if present before reusing connection
      const clM = head.match(/Content-Length:\s*(\d+)/i);
      const cl = clM ? Number(clM[1]) : 0;
      if (buf.length < endIdx + cl) return;

      if (stage === 0) {
        coldMs = Date.now() - reqStart;
        stage = 1;
        buf = buf.slice(endIdx + cl);
        reqStart = Date.now();
        sendReq();
      } else {
        const warmMs = Math.max(1, Date.now() - reqStart);
        settled = true;
        secure.destroy();
        resolve({ ok: true, status, coldMs, warmMs });
      }
    });
  });
}

async function benchmarkProxyChain(ep, {
  samples = 5,
  target = PREFLIGHT_TARGET,
  timeoutMs = 8000,
  tlsOptions = {},
} = {}) {
  if (!ep || !ep.host || !ep.port) {
    return { ok: false, reason: 'No proxy endpoint available' };
  }

  const httpTimes = [];
  const socksTimes = [];
  if (ep.kind === 'mixed' || ep.kind === 'http') {
    for (let i = 0; i < samples; i += 1) {
      const r = await httpConnect(ep, PRIMARY_TARGET, Math.min(timeoutMs, 3500));
      if (r.ok && Number.isFinite(r.rtt)) httpTimes.push(r.rtt);
    }
  }
  if (ep.kind === 'mixed' || ep.kind === 'socks5') {
    for (let i = 0; i < samples; i += 1) {
      const r = await socks5Connect(ep, PRIMARY_TARGET, Math.min(timeoutMs, 3500));
      if (r.ok && Number.isFinite(r.rtt)) socksTimes.push(r.rtt);
    }
  }

  let coldMs = null;
  let warmMs = null;
  let status = null;
  let reason = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const cw = await measureColdAndWarmHttps(ep, target, timeoutMs, tlsOptions);
      coldMs = cw.coldMs;
      warmMs = cw.warmMs;
      status = cw.status;
      reason = '';
      break;
    } catch (err) {
      reason = err.message || 'benchmark failed';
      if (!isRetryableProbeError(reason)) break;
    }
  }

  const localHttpMs = medianNumber(httpTimes);
  const localSocksMs = medianNumber(socksTimes);
  const speedupRatio = coldMs && warmMs ? Number((coldMs / warmMs).toFixed(1)) : null;

  return {
    ok: coldMs !== null && warmMs !== null,
    status,
    reason,
    localHttpMs,
    localSocksMs,
    coldMs,
    warmMs,
    speedupRatio,
  };
}

module.exports = {
  scan,
  classify,
  buildCandidates,
  parseProxyUrl,
  httpConnect,
  socks5Connect,
  pingTargets,
  tlsPingOverProxy,
  fetchIpInfo,
  httpsOverProxy,
  checkPreflight,
  checkGoogle: checkPreflight,
  detectConflictingSystemProxyPorts,
  benchmarkProxyChain,
  PRIMARY_TARGET,
  SECONDARY_TARGET,
  LOGIN_TARGET: PRIMARY_TARGET,
  MODEL_TARGET: SECONDARY_TARGET,
  PING_TARGETS,
  DEFAULT_CANDIDATES,
  PREFLIGHT_TARGET,
};
