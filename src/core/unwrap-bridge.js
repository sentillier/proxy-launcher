const net = require('net');

function isLoopbackHost(host) {
  if (!host) return false;
  const h = String(host).trim().toLowerCase().replace(/^\[|\]$/g, '');
  return h === '127.0.0.1'
    || h === 'localhost'
    || h === '::1'
    || h === '0:0:0:0:0:0:0:1'
    || h.startsWith('127.');
}

function parseAuthority(authority) {
  const s = String(authority || '').trim();
  if (!s) return null;
  if (s.startsWith('[')) {
    const closeIdx = s.indexOf(']');
    if (closeIdx === -1) return null;
    const host = s.slice(1, closeIdx);
    const rest = s.slice(closeIdx + 1);
    const port = rest.startsWith(':') ? Number(rest.slice(1)) : 80;
    return Number.isInteger(port) && port > 0 && port <= 65535 ? { host, port } : null;
  }
  const colonIdx = s.lastIndexOf(':');
  if (colonIdx <= 0) return null;
  const host = s.slice(0, colonIdx);
  const port = Number(s.slice(colonIdx + 1));
  return Number.isInteger(port) && port > 0 && port <= 65535 ? { host, port } : null;
}

function findHeaderEnd(buf) {
  const crlf = buf.indexOf('\r\n\r\n');
  if (crlf !== -1) return { index: crlf, sepLen: 4 };
  const lf = buf.indexOf('\n\n');
  if (lf !== -1) return { index: lf, sepLen: 2 };
  return null;
}

function createUnwrapBridge() {
  let server = null;
  let listenHost = '127.0.0.1';
  let listenPort = 0;
  let upstreamHost = '127.0.0.1';
  let upstreamPort = 7890;
  let trapPorts = new Set();
  const activeSockets = new Set();
  const stats = {
    totalConnections: 0,
    unwrappedConnections: 0,
    passthroughConnections: 0,
    activeConnections: 0,
    lastUnwrappedTarget: null,
    lastAt: null,
  };

  function updateTargets({ upstreamHost: nextHost, upstreamPort: nextPort, trapPorts: nextTraps } = {}) {
    if (typeof nextHost === 'string' && nextHost.trim()) {
      upstreamHost = nextHost.trim();
    }
    const p = Number(nextPort);
    if (Number.isInteger(p) && p > 0 && p <= 65535) {
      upstreamPort = p;
    }
    if (Array.isArray(nextTraps)) {
      const nextSet = new Set();
      for (const raw of nextTraps) {
        const tp = Number(raw);
        if (Number.isInteger(tp) && tp > 0 && tp <= 65535 && tp !== upstreamPort && tp !== listenPort) {
          nextSet.add(tp);
        }
      }
      trapPorts = nextSet;
    }
  }

  function trackSocket(sock) {
    activeSockets.add(sock);
    sock.once('close', () => {
      activeSockets.delete(sock);
    });
  }

  function handleClient(clientSock) {
    clientSock.setNoDelay(true);
    trackSocket(clientSock);
    stats.totalConnections += 1;
    stats.activeConnections += 1;

    let closed = false;
    let upstreamSock = null;
    let rawBuf = Buffer.alloc(0);
    let handshakeTimer = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (handshakeTimer) {
        clearTimeout(handshakeTimer);
        handshakeTimer = null;
      }
      stats.activeConnections = Math.max(0, stats.activeConnections - 1);
      if (!clientSock.destroyed) clientSock.destroy();
      if (upstreamSock && !upstreamSock.destroyed) upstreamSock.destroy();
    };

    clientSock.on('error', cleanup);
    clientSock.once('close', cleanup);

    const openUpstream = (isUnwrap, targetLabel, payloadToWrite) => {
      if (handshakeTimer) {
        clearTimeout(handshakeTimer);
        handshakeTimer = null;
      }
      clientSock.off('data', onInitialData);
      clientSock.pause();

      if (isUnwrap) {
        stats.unwrappedConnections += 1;
        stats.lastUnwrappedTarget = targetLabel;
      } else {
        stats.passthroughConnections += 1;
      }
      stats.lastAt = Date.now();

      upstreamSock = net.connect({ host: upstreamHost, port: upstreamPort });
      upstreamSock.setNoDelay(true);
      trackSocket(upstreamSock);
      upstreamSock.on('error', cleanup);
      upstreamSock.once('close', cleanup);

      upstreamSock.once('connect', () => {
        if (closed || clientSock.destroyed) {
          cleanup();
          return;
        }
        if (isUnwrap) {
          clientSock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        }
        if (payloadToWrite && payloadToWrite.length > 0) {
          upstreamSock.write(payloadToWrite);
        }
        clientSock.resume();
        clientSock.pipe(upstreamSock);
        upstreamSock.pipe(clientSock);
      });
    };

    const onInitialData = chunk => {
      rawBuf = Buffer.concat([rawBuf, chunk]);

      // Non-HTTP traffic (e.g. SOCKS5 starting with 0x05) passes straight through untouched.
      if (rawBuf.length >= 1 && rawBuf[0] === 0x05) {
        openUpstream(false, null, rawBuf);
        return;
      }

      const end = findHeaderEnd(rawBuf);
      if (!end) {
        if (rawBuf.length > 16384) {
          openUpstream(false, null, rawBuf);
        }
        return;
      }

      const headStr = rawBuf.subarray(0, end.index).toString('latin1');
      const firstLine = (headStr.split(/\r?\n/)[0] || '').trim();
      const m = firstLine.match(/^CONNECT\s+([^\s]+)\s+HTTP\/1\.[01]$/i);
      if (m) {
        const parsed = parseAuthority(m[1]);
        if (
          parsed
          && isLoopbackHost(parsed.host)
          && trapPorts.has(parsed.port)
          && parsed.port !== upstreamPort
          && parsed.port !== listenPort
        ) {
          const leftover = rawBuf.subarray(end.index + end.sepLen);
          openUpstream(true, `${parsed.host}:${parsed.port}`, leftover);
          return;
        }
      }

      openUpstream(false, null, rawBuf);
    };

    handshakeTimer = setTimeout(() => {
      if (!upstreamSock) cleanup();
    }, 10000);

    clientSock.on('data', onInitialData);
  }

  async function start({
    port = 17890,
    host = '127.0.0.1',
    upstreamHost: initHost = '127.0.0.1',
    upstreamPort: initPort = 7890,
    trapPorts: initTraps = [],
    fallbackToRandom = true,
  } = {}) {
    if (server && server.listening) {
      updateTargets({ upstreamHost: initHost, upstreamPort: initPort, trapPorts: initTraps });
      return { ok: true, host: listenHost, port: listenPort };
    }

    listenHost = host;
    updateTargets({ upstreamHost: initHost, upstreamPort: initPort, trapPorts: initTraps });

    const tryListen = targetPort => new Promise((resolve, reject) => {
      const srv = net.createServer(handleClient);
      srv.once('error', err => {
        try { srv.close(); } catch { /* ignore */ }
        reject(err);
      });
      srv.listen(targetPort, listenHost, () => {
        server = srv;
        const addr = srv.address();
        listenPort = addr && typeof addr === 'object' ? addr.port : targetPort;
        updateTargets({ trapPorts: Array.from(trapPorts) });
        resolve({ ok: true, host: listenHost, port: listenPort });
      });
    });

    try {
      return await tryListen(Number(port) || 0);
    } catch (err) {
      if (err && err.code === 'EADDRINUSE' && fallbackToRandom && Number(port) !== 0) {
        return tryListen(0);
      }
      return { ok: false, reason: err.message || String(err) };
    }
  }

  async function stop() {
    for (const sock of Array.from(activeSockets)) {
      try { sock.destroy(); } catch { /* ignore */ }
    }
    activeSockets.clear();
    if (!server) {
      listenPort = 0;
      return { ok: true };
    }
    const srv = server;
    server = null;
    listenPort = 0;
    await new Promise(resolve => {
      try {
        srv.close(() => resolve());
      } catch {
        resolve();
      }
    });
    return { ok: true };
  }

  function getStatus() {
    return {
      running: Boolean(server && server.listening),
      host: listenHost,
      port: listenPort,
      upstreamHost,
      upstreamPort,
      trapPorts: Array.from(trapPorts),
      stats: { ...stats },
    };
  }

  return {
    start,
    stop,
    updateTargets,
    getStatus,
  };
}

module.exports = {
  isLoopbackHost,
  parseAuthority,
  createUnwrapBridge,
};
